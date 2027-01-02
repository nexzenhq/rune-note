package expo.modules.rihaink

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderNode
import android.os.Handler
import android.os.Looper
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.PixelCopy
import android.view.VelocityTracker
import android.view.ViewConfiguration
import android.view.WindowInsets
import android.view.animation.DecelerateInterpolator
import android.widget.OverScroller
import androidx.core.view.ViewCompat
import androidx.input.motionprediction.MotionEventPredictor
import com.facebook.react.uimanager.events.NativeGestureUtil
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.concurrent.thread
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/**
 * The note canvas: pages, camera, touch routing and drawing. Toolbars live in JS and only send
 * settings in and get events out, so ink never crosses the JS bridge.
 */
@SuppressLint("ViewConstructor")
class InkEditorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onHistoryChange by EventDispatcher()
  private val onPageChange by EventDispatcher()
  private val onRest by EventDispatcher()
  private val onPageSaved by EventDispatcher()
  private val onSelectionChange by EventDispatcher()
  private val onEmptyTap by EventDispatcher()
  private val onPullPastEnd by EventDispatcher()
  private val onToolFinished by EventDispatcher()
  private val onTap by EventDispatcher()
  private val onTextEditing by EventDispatcher()
  private val onStylus by EventDispatcher()
  private val onEraserToggle by EventDispatcher()

  val dp = resources.displayMetrics.density
  var accent = 0xFFD9573F.toInt()
  val layoutInfo = PageLayout().apply { gap = 14 * dp }
  private val layers = Layers(::shownItems, isBusy = { action != null }) { invalidate() }
  private val renderer = PageRenderer()
  private val text = TextEditor(this)

  private var documentId = ""
  private var history = History()
  private var initialPage = 0
  private var initialPosition: Position? = null
  private var placed = false
  private var page = -1
  var tool = ToolSpec()
    private set
  var fingerDraws = true
  var highlights: List<Highlight> = emptyList()
    set(value) { field = value; invalidate() }

  private var selection: Selection? = null
  /** Items lifted off the page while they are dragged or edited. */
  private var lifted: Set<Item> = emptySet()
  private var zoomWindow: ZoomWindow? = null

  init {
    setWillNotDraw(false)
    clipChildren = true
    clipToPadding = true
    isHapticFeedbackEnabled = true
    // Without a focused view, Android spends the first pen button press on picking one.
    isFocusableInTouchMode = true
    defaultFocusHighlightEnabled = false
    ViewCompat.addOnUnhandledKeyEventListener(this) { _, event -> penButton(event) }
  }

  /** Xiaomi pens send their side buttons as page keys, repeating while held. */
  private fun penButton(event: KeyEvent): Boolean {
    if (event.keyCode != KeyEvent.KEYCODE_PAGE_DOWN && event.keyCode != KeyEvent.KEYCODE_PAGE_UP) return false
    if (event.action != KeyEvent.ACTION_DOWN || event.repeatCount > 0 || action != null) return true
    if (event.keyCode == KeyEvent.KEYCODE_PAGE_DOWN) onEraserToggle(emptyMap()) else undo()
    return true
  }

  // region Props

  /** Latest props. React sets them in no fixed order, but a new document must land before its pages. */
  class Props {
    var documentId = ""
    var initialPage = 0
    var initialPosition: Position? = null
    var vertical = true
    var pages: List<PageSpec> = emptyList()
    var tool = ToolSpec()
    var zoomWindow = false
    /** In dp. */
    var barTop = 0f
    var barBottom = 0f
    var centered = false
  }
  val next = Props()

  fun applyProps() {
    setDocument(next.documentId)
    initialPage = next.initialPage
    initialPosition = next.initialPosition
    setBars(next.barTop * dp, next.barBottom * dp, next.centered)
    setVertical(next.vertical)
    setPages(next.pages)
    if (tool !== next.tool) setTool(next.tool)
    setZoomWindow(next.zoomWindow)
  }

  private fun setDocument(id: String) {
    if (id == documentId) return
    closeTransient()
    documentId = id
    history = History.of(id)
    placed = false
    page = -1
    emitHistory()
  }

  private fun setPages(pages: List<PageSpec>) {
    if (pages == layoutInfo.pages) return
    text.commit()
    clearSelection()
    val here = layoutInfo.pages.getOrNull(page)?.id
    layoutInfo.pages = pages
    history.retain(pages.mapTo(HashSet()) { it.id })
    zoomWindow?.let { if (it.page >= pages.size) it.page = pages.size - 1 }
    if (width > 0 && placed && pages.isNotEmpty()) {
      // Pages may have been added or moved above; stay on the same paper.
      val now = pages.indexOfFirst { it.id == here }
      if (now >= 0 && now != page) jumpTo(now)
      layoutInfo.clamp(layoutInfo.current)
    }
    page = -1
    place()
    cameraMoved()
  }

  private fun setBars(top: Float, bottom: Float, centered: Boolean) {
    if (top == layoutInfo.barTop && bottom == layoutInfo.barBottom && centered == layoutInfo.centered) return
    layoutInfo.setBars(top, bottom, centered)
    if (width == 0 || !placed) return
    layoutInfo.clamp(layoutInfo.current)
    cameraMoved()
    text.place()
  }

  private fun setVertical(vertical: Boolean) {
    if (vertical == layoutInfo.vertical) return
    val here = layoutInfo.current
    layoutInfo.vertical = vertical
    if (width > 0 && placed) { layoutInfo.zoom = 1f; jumpTo(here); cameraMoved() }
  }

  private fun setTool(next: ToolSpec) {
    val changed = next.type != tool.type
    // Made ahead of time, so the first stroke does not wait for it.
    if (next.penSpec.pen == Pen.PENCIL) thread { Pencil.shader }
    tool = next
    if (changed) {
      if (next.type != "text") text.commit()
      clearSelection()
    } else if (next.type == "text") text.restyle(next.textStyle)
    invalidate()
  }

  private fun setZoomWindow(open: Boolean) {
    if (open == (zoomWindow != null)) return
    if (!open) {
      zoomWindow = null
      layers.zoomWindow = null
      layoutInfo.bottomInset = 0f
      animateTo(layoutInfo.zoom, layoutInfo.x, min(layoutInfo.y, layoutInfo.maxY(layoutInfo.current)))
    } else if (layoutInfo.pages.isNotEmpty() && width > 0) {
      val at = layoutInfo.current
      zoomWindow = ZoomWindow().apply {
        place(layoutInfo.pages[at], at, layoutInfo.viewport(at).y(this@InkEditorView.height * 0.3f), this@InkEditorView.width.toFloat(), this@InkEditorView.height.toFloat(), dp)
        layoutInfo.bottomInset = panel.height()
      }
      zoomWindowMoved()
    }
    invalidate()
  }
  // endregion

  // region Lifecycle

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    val w = (r - l).toFloat(); val h = (b - t).toFloat()
    if (w <= 0 || h <= 0) return
    if (w != layoutInfo.width || h != layoutInfo.height) {
      val keep = if (placed) layoutInfo.current else -1
      val ratioY = if (keep >= 0) layoutInfo.viewport(keep).y(0f) else 0f
      val sameWidth = w == layoutInfo.width
      layoutInfo.resize(w, h)
      if (keep >= 0) {
        // Toolbars showing or hiding only change the height; a rotation re-fits the page.
        if (!sameWidth) { jumpTo(keep); layoutInfo.y += max(0f, ratioY) * layoutInfo.scale(keep) }
        layoutInfo.clamp(keep)
      }
      zoomWindow?.layout(w, h, dp)
    }
    place()
    cameraMoved()
    text.place()
  }

  private fun place() {
    if (placed || width == 0 || layoutInfo.pages.isEmpty()) return
    placed = true
    layoutInfo.zoom = 1f
    val page = initialPage.coerceIn(0, layoutInfo.pages.size - 1)
    initialPosition?.let { layoutInfo.show(page, it.x, it.y, it.zoom) } ?: jumpTo(page)
  }

  private fun jumpTo(index: Int) {
    layoutInfo.x = layoutInfo.minX(index)
    layoutInfo.y = layoutInfo.pageY(index)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    requestFocus()
  }

  override fun onDetachedFromWindow() {
    closeTransient()
    runCatching { PageStore.flush() }
    super.onDetachedFromWindow()
  }

  fun destroy() = layers.release()

  /** Out of sight, only the current page is kept, as Android closes the biggest apps first. */
  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (visibility == VISIBLE) return cameraMoved()
    removeCallbacks(sharpen)
    layers.keepOnly(layoutInfo.visible().mapTo(HashSet()) { layoutInfo.pages[it].id }, emptySet())
    Pictures.clear()
  }

  /** Finishes anything half-done, so nothing is lost when leaving the page. */
  private fun closeTransient() {
    action?.cancel(); action = null
    text.commit()
    clearSelection()
    scroller.abortAnimation()
    settle?.cancel()
  }
  // endregion

  // region Editing

  private fun shownItems(pageId: String): List<Item> {
    val items = PageStore.load(pageId)
    val editing = text.hiddenItem
    if (lifted.isEmpty() && editing == null) return items
    return items.filter { it !in lifted && it !== editing }
  }

  /** Applies a finished change and makes it undoable. */
  fun edit(pageId: String, after: List<Item>) {
    val before = PageStore.load(pageId)
    replace(pageId, after)
    record(Edit(pageId, before, after))
  }

  /** Changes a page without adding an undo step, for gestures still in progress. */
  fun replace(pageId: String, items: List<Item>) {
    if (PageStore.load(pageId) === items) return
    PageStore.set(pageId, items) { post { onPageSaved(mapOf("id" to pageId)) } }
    layers.update(pageId)
    invalidate()
  }

  fun record(edit: Edit) { history.record(edit); emitHistory() }

  fun undo() = step { history.undo()?.let { it.pageId to it.before } }
  fun redo() = step { history.redo()?.let { it.pageId to it.after } }

  private fun step(next: () -> Pair<String, List<Item>>?) {
    if (action != null) return
    text.commit()
    clearSelection()
    val (pageId, items) = next() ?: return
    replace(pageId, items)
    // Show what changed if it is off screen.
    val index = layoutInfo.pages.indexOfFirst { it.id == pageId }
    if (index >= 0 && !layoutInfo.isVisible(index)) goToPage(index, true)
    emitHistory()
  }

  private fun emitHistory() = onHistoryChange(mapOf("canUndo" to history.canUndo, "canRedo" to history.canRedo))

  fun itemsHiddenChanged(page: Int) {
    layoutInfo.pages.getOrNull(page)?.let { layers.update(it.id) }
    invalidate()
  }

  /** What a page shows at a point of the view, in px. Null beside the pages. */
  fun colorAt(x: Float, y: Float, done: (Int?) -> Unit) {
    val window = appContext.currentActivity?.window
    if (window == null || layoutInfo.pageAt(x, y) == null) return done(null)
    val corner = IntArray(2).also(::getLocationInWindow)
    val left = corner[0] + x.toInt(); val top = corner[1] + y.toInt()
    val dot = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)
    // From the screen, as the pages are kept in graphics memory and cannot be read there.
    try {
      PixelCopy.request(window, Rect(left, top, left + 1, top + 1), dot, { result ->
        done(if (result == PixelCopy.SUCCESS) dot.getPixel(0, 0) else null)
      }, Handler(Looper.getMainLooper()))
    } catch (_: IllegalArgumentException) { done(null) } // The window is going away.
  }

  fun clearPage(inkOnly: Boolean) {
    text.commit(); clearSelection()
    val id = layoutInfo.pages.getOrNull(layoutInfo.current)?.id ?: return
    val items = PageStore.load(id)
    val left = if (inkOnly) items.filter { it !is Stroke } else emptyList()
    if (left.size != items.size) edit(id, left)
  }

  fun strokeAdded(viewport: Viewport, stroke: Stroke) {
    val window = zoomWindow ?: return
    if (viewport.left == window.viewport.left && stroke.bounds.right > window.advanceX) {
      removeCallbacks(advance)
      postDelayed(advance, 650)
    }
  }

  private val advance = Runnable { zoomWindowStep("forward") }

  fun eraserFinished() = onToolFinished(emptyMap())
  fun tick() { performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP) }

  fun editText(page: Int, item: TextBox?, x: Float, y: Float, initial: String = "") = text.begin(page, item, x, y, tool.textStyle, initial)

  fun textEditingChanged(active: Boolean, style: TextStyle) {
    onTextEditing(mapOf(
      "active" to active, "color" to style.color, "fontSize" to style.size, "font" to style.font, "bold" to style.bold,
      "italic" to style.italic, "align" to style.align, "background" to style.background,
    ))
    if (active) postDelayed(::avoidKeyboard, 350) else {
      if (zoomWindow == null) layoutInfo.bottomInset = 0f
      settle(0f, 0f)
    }
  }

  private fun avoidKeyboard() {
    if (!text.active || android.os.Build.VERSION.SDK_INT < 30) return
    val keyboard = rootWindowInsets?.getInsets(WindowInsets.Type.ime())?.bottom ?: 0
    val at = IntArray(2).also(::getLocationInWindow)
    val covered = (at[1] + height + keyboard - rootView.height).coerceAtLeast(0).toFloat()
    layoutInfo.bottomInset = covered
    val over = text.bottom + 24 * dp - (height - covered)
    if (over > 0) animateTo(layoutInfo.zoom, layoutInfo.x, layoutInfo.y + over)
  }
  // endregion

  // region Selection

  fun select(next: Selection) {
    selection = next
    emitSelection()
    invalidate()
  }

  fun clearSelection() {
    if (selection == null) return
    val was = selection!!
    selection = null
    if (lifted.isNotEmpty()) { lifted = emptySet(); itemsHiddenChanged(was.page) }
    emitSelection()
    invalidate()
  }

  fun selectionTapped(s: Selection) { if (selection === s) emitSelection() }

  fun transformStarted(s: Selection) {
    lifted = java.util.Collections.newSetFromMap(java.util.IdentityHashMap<Item, Boolean>()).apply { addAll(s.items) }
    itemsHiddenChanged(s.page)
    onSelectionChange(mapOf("active" to false))
  }

  fun transformFinished(s: Selection) {
    val id = layoutInfo.pages[s.page].id
    val old = s.items
    val new = s.commitLive()
    lifted = emptySet()
    swap(id, old, new)
    emitSelection()
  }

  /** Replaces items one for one, keeping their stacking order. */
  private fun swap(pageId: String, old: List<Item>, new: List<Item>) {
    val map = java.util.IdentityHashMap<Item, Item>()
    old.forEachIndexed { i, item -> map[item] = new[i] }
    edit(pageId, PageStore.load(pageId).map { map[it] ?: it })
  }

  private fun emitSelection() {
    val s = selection ?: return onSelectionChange(mapOf("active" to false))
    val vp = layoutInfo.viewport(s.page)
    val f = s.liveFrame()
    val xs = listOf(f[0], f[2], f[4], f[6]); val ys = listOf(f[1], f[3], f[5], f[7])
    onSelectionChange(mapOf(
      "active" to true,
      "x" to (vp.left + xs.min() * vp.scale) / dp, "y" to (vp.top + ys.min() * vp.scale) / dp,
      "width" to (xs.max() - xs.min()) * vp.scale / dp, "height" to (ys.max() - ys.min()) * vp.scale / dp,
      "count" to s.items.size, "hasInk" to s.items.any { it is Stroke }, "resizing" to s.resizing,
      "hasPicture" to s.items.any { it is Picture },
    ))
  }

  fun emptyTap(viewport: Viewport, x: Float, y: Float) {
    clearSelection()
    onEmptyTap(mapOf(
      "x" to (viewport.left + x * viewport.scale) / dp, "y" to (viewport.top + y * viewport.scale) / dp,
      "canPaste" to InkClipboard.items.isNotEmpty(),
    ))
  }

  fun selectionAction(name: String, color: Int?) {
    val s = selection ?: return
    val id = layoutInfo.pages[s.page].id
    fun without() = PageStore.load(id).filter { item -> s.items.none { it === item } }
    when (name) {
      "copy" -> { InkClipboard.items = s.items; clearSelection() }
      "cut" -> { InkClipboard.items = s.items; edit(id, without()); clearSelection() }
      "delete" -> { edit(id, without()); clearSelection() }
      "duplicate" -> add(s.page, s.items.map { it.transformed(Matrix().apply { setTranslate(14f, 14f) }) }, s.resizing)
      "resize" -> { s.resizing = true; emitSelection(); invalidate() }
      "front" -> edit(id, without() + s.items)
      "back" -> edit(id, s.items + without())
      "recolor" -> if (color != null) {
        val new = s.items.map {
          when (it) {
            is Stroke -> it.recolored(color)
            is TextBox -> TextBox(it.text, it.style.copy(color = color), it.width, it.matrix)
            is Picture -> it
          }
        }
        swap(id, s.items, new)
        s.items = new
      }
      "clear" -> clearSelection()
    }
  }

  fun selectedItems(): List<Item> = selection?.items ?: emptyList()

  private fun add(page: Int, items: List<Item>, resizing: Boolean) {
    val id = layoutInfo.pages[page].id
    edit(id, PageStore.load(id) + items)
    select(Selection(page, items, null, items.unionBounds(), resizing))
  }

  /** Drops copied items or an element onto the page, centred on a view position (or the screen). */
  fun insert(items: List<Item>, atX: Float?, atY: Float?, resizing: Boolean) {
    if (items.isEmpty() || layoutInfo.pages.isEmpty()) return
    text.commit(); clearSelection()
    val sx = atX?.times(dp) ?: (width / 2f)
    val sy = atY?.times(dp) ?: (height / 2f)
    val target = layoutInfo.pageAt(sx, sy) ?: layoutInfo.current
    val vp = layoutInfo.viewport(target); val spec = layoutInfo.pages[target]
    val b = items.unionBounds()
    val m = Matrix()
    val fit = min(1f, min(spec.width * 0.95f / b.width(), spec.height * 0.95f / b.height()))
    m.setScale(fit, fit, b.centerX(), b.centerY())
    val hw = b.width() * fit / 2; val hh = b.height() * fit / 2
    val cx = vp.x(sx).coerceIn(hw, max(hw, spec.width - hw)); val cy = vp.y(sy).coerceIn(hh, max(hh, spec.height - hh))
    m.postTranslate(cx - b.centerX(), cy - b.centerY())
    add(target, items.map { it.transformed(m) }, resizing)
  }

  fun insertPicture(file: String, w: Float, h: Float) {
    val spec = layoutInfo.pages.getOrNull(layoutInfo.current) ?: return
    val side = spec.width * 0.55f
    val pw = if (w >= h) side else side * w / h
    insert(listOf(Picture(file, w / h, Matrix().apply { setScale(pw, pw * h / w) })), null, null, true)
  }

  fun insertText(content: String) {
    val s = selection
    val page = s?.page ?: layoutInfo.current
    if (page !in layoutInfo.pages.indices || content.isBlank()) return
    val spec = layoutInfo.pages[page]
    val b = s?.items?.unionBounds()
    clearSelection()
    val style = tool.textStyle
    val x = (b?.left ?: 40f).coerceIn(12f, spec.width - 120f)
    val y = b?.bottom?.plus(8f) ?: layoutInfo.viewport(page).y(height * 0.35f)
    val box = TextBox(content, style, spec.width - x - 24f, Matrix().apply { setTranslate(x, y.coerceIn(8f, spec.height - 40f)) })
    add(page, listOf(box), false)
  }

  /** Picture of the selection on its paper, for sharing. */
  fun selectionSnapshot(): Bitmap? {
    val s = selection ?: return null
    val spec = layoutInfo.pages[s.page]
    val r = s.items.unionBounds().apply { inset(-8f, -8f); if (!intersect(0f, 0f, spec.width, spec.height)) return null }
    val scale = min(4f, 2400f / max(r.width(), r.height()))
    val out = Bitmap.createBitmap((r.width() * scale).toInt().coerceAtLeast(1), (r.height() * scale).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
    val c = Canvas(out)
    c.scale(scale, scale); c.translate(-r.left, -r.top)
    renderer.drawBackground(c, spec, min(scale, 3f))
    renderer.drawItems(c, PageStore.load(spec.id), r)
    return out
  }
  // endregion

  // region Camera

  private val scroller = OverScroller(context)
  private var settle: ValueAnimator? = null

  fun goToPage(index: Int, animated: Boolean) {
    if (index !in layoutInfo.pages.indices) return
    scroller.abortAnimation()
    val x = layoutInfo.minX(index); val y = layoutInfo.pageY(index)
    if (animated && abs(index - layoutInfo.current) <= 2) animateTo(layoutInfo.zoom, x, y)
    else { settle?.cancel(); layoutInfo.x = x; layoutInfo.y = y; cameraMoved() }
  }

  private fun animateTo(zoom: Float, x: Float, y: Float) {
    settle?.cancel()
    val z0 = layoutInfo.zoom; val x0 = layoutInfo.x; val y0 = layoutInfo.y
    if (z0 == zoom && x0 == x && y0 == y) return cameraMoved()
    settle = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = 260
      interpolator = DecelerateInterpolator(1.8f)
      addUpdateListener {
        val t = it.animatedValue as Float
        layoutInfo.zoom = z0 + (zoom - z0) * t; layoutInfo.x = x0 + (x - x0) * t; layoutInfo.y = y0 + (y - y0) * t
        cameraMoved()
      }
      start()
    }
  }

  override fun computeScroll() {
    if (!scroller.computeScrollOffset()) return
    layoutInfo.x = scroller.currX.toFloat(); layoutInfo.y = scroller.currY.toFloat()
    cameraMoved()
  }

  /** Eases to a resting position after the fingers lift, or carries on with a fling. */
  private fun settle(vx: Float, vy: Float) {
    val info = layoutInfo
    if (info.pages.isEmpty()) return
    val zoom = info.zoom.coerceIn(info.minZoom, MAX_ZOOM)
    if (zoom != info.zoom) {
      val z = info.zoom; val x = info.x; val y = info.y
      info.zoomAround(focusX, focusY, zoom)
      info.clamp(info.current)
      val tx = info.x; val ty = info.y
      info.zoom = z; info.x = x; info.y = y
      return animateTo(zoom, tx, ty)
    }
    if (info.vertical) {
      val maxX = info.maxX(0); val maxY = info.maxY(0)
      val slow = hypot(vx, vy) < 200 * dp
      val y = info.restY(0, info.y)
      if (info.x !in 0f..maxX || info.y !in info.minY..maxY || (slow && y != info.y)) return animateTo(zoom, info.x.coerceIn(0f, maxX), y)
      if (slow) return cameraMoved()
      scroller.fling(info.x.toInt(), info.y.toInt(), -vx.toInt(), -vy.toInt(), 0, maxX.toInt(), info.minY.toInt(), maxY.toInt())
      return postInvalidateOnAnimation()
    }
    val from = anchorPage.coerceIn(0, info.pages.size - 1)
    val min = info.minX(from); val max = info.maxX(from); val push = width * 0.22f
    val target = when {
      info.x > max + push || (info.x > max + 4 * dp && vx < -500 * dp) -> from + 1
      info.x < min - push || (info.x < min - 4 * dp && vx > 500 * dp) -> from - 1
      else -> from
    }.coerceIn(0, info.pages.size - 1)
    if (target != from || info.x !in min..max || info.y !in info.minY..info.maxY(from)) {
      val x = if (target < from) info.maxX(target) else if (target > from) info.minX(target) else info.x.coerceIn(min, max)
      return animateTo(zoom, x, info.y.coerceIn(info.minY, info.maxY(target)))
    }
    if (hypot(vx, vy) < 200 * dp) return cameraMoved()
    scroller.fling(info.x.toInt(), info.y.toInt(), -vx.toInt(), -vy.toInt(), min.toInt(), max.toInt(), info.minY.toInt(), info.maxY(from).toInt())
    postInvalidateOnAnimation()
  }

  private fun cameraMoved() {
    if (width == 0 || layoutInfo.pages.isEmpty()) return
    val current = layoutInfo.current
    if (current != page) {
      page = current
      onPageChange(mapOf("index" to current))
    }
    val shown = layoutInfo.visible()
    if (shown.isNotEmpty()) {
      val near = (shown.first() - 1).coerceAtLeast(0)..(shown.last() + 1).coerceAtMost(layoutInfo.pages.size - 1)
      val ids = near.mapTo(HashSet()) { layoutInfo.pages[it].id }
      zoomWindow?.let { ids.add(layoutInfo.pages[it.page].id) }
      layers.keepOnly(ids, shown.mapTo(HashSet()) { layoutInfo.pages[it].id })
      PageStore.trim(ids)
      papers.keys.retainAll(ids)
      for (i in near) {
        val spec = layoutInfo.pages[i]
        layers.requestBase(spec, baseScale(i))
      }
    }
    removeCallbacks(sharpen)
    postDelayed(sharpen, 80)
    text.place()
    if (selection != null) { removeCallbacks(selectionSettled); postDelayed(selectionSettled, 120) }
    invalidate()
  }

  private val selectionSettled = Runnable { if (selection != null && action == null && !navigating) emitSelection() }

  /**
   * Screen width where that is cheap, so a page at zoom 1 needs no second, sharp copy. Wider
   * screens always get that copy, and the base only fills in while scrolling.
   */
  private fun baseScale(i: Int) = if (width <= FULL_BASE_WIDTH) layoutInfo.base(i) else WIDE_BASE_WIDTH / layoutInfo.pages[i].width

  /** Renders the visible part of each page at the current zoom once the camera rests. */
  private val sharpen = Runnable {
    if (layoutInfo.pages.isNotEmpty()) {
      val at = layoutInfo.viewport(layoutInfo.current)
      onRest(mapOf("page" to at.page, "x" to at.x(0f), "y" to at.y(0f), "zoom" to layoutInfo.zoom))
    }
    val shown = layoutInfo.visible()
    for (i in shown) {
      val spec = layoutInfo.pages[i]; val scale = layoutInfo.scale(i)
      if (scale <= baseScale(i) * 1.02f) { layers.detail.remove(spec.id); continue }
      val vp = layoutInfo.viewport(i)
      val view = RectF(vp.x(0f), vp.y(0f), vp.x(width.toFloat()), vp.y(height.toFloat()))
      if (!view.intersect(0f, 0f, spec.width, spec.height)) continue
      val have = layers.detail[spec.id]
      if (have != null && have.spec == spec && abs(have.scale / scale - 1) < 0.02f && have.region.contains(view)) continue
      val region = RectF(view).apply {
        inset(-view.width() * 0.2f, -view.height() * 0.2f)
        intersect(0f, 0f, spec.width, spec.height)
      }
      layers.requestDetail(spec, region, scale)
    }
    invalidate()
  }
  // endregion

  // region Zoom window

  fun zoomWindowMoved() {
    val w = zoomWindow ?: return
    val spec = layoutInfo.pages.getOrNull(w.page) ?: return
    // Render a little extra around the box so nudging it rarely needs a new render.
    val region = RectF(w.box).apply { inset(-w.box.width() * 0.3f, -w.box.height() * 0.3f); intersect(0f, 0f, spec.width, spec.height) }
    val have = layers.zoomWindow
    if (have == null || have.spec != spec || abs(have.scale / w.scale - 1) > 0.02f || !have.region.contains(w.box)) {
      layers.requestZoom(spec, region, w.scale)
    }
    invalidate()
  }

  fun zoomWindowStep(direction: String) {
    val w = zoomWindow ?: return
    val spec = layoutInfo.pages.getOrNull(w.page) ?: return
    if (action != null && direction == "forward") { removeCallbacks(advance); postDelayed(advance, 300); return }
    when (direction) { "forward" -> w.forward(spec); "back" -> w.back(spec); "line" -> w.newLine(spec) }
    zoomWindowMoved()
    // Keep the frame in the free area above the panel.
    val vp = layoutInfo.viewport(w.page)
    val bottom = vp.top + w.box.bottom * vp.scale; val top = vp.top + w.box.top * vp.scale
    if (bottom > w.panel.top - 12 * dp || top < layoutInfo.barTop) {
      val y = (layoutInfo.y + (top + bottom) / 2 - (layoutInfo.barTop + w.panel.top) / 2).coerceIn(layoutInfo.minY, layoutInfo.maxY(w.page))
      animateTo(layoutInfo.zoom, layoutInfo.x, y)
    }
  }
  // endregion

  // region Touch

  private var action: Action? = null
  private var actionPointer = -1
  private var actionStarted = 0L
  private var actionIsPen = false
  private var laser: LaserAction? = null
  private var navigating = false
  private var anchorPage = 0
  private var focusX = 0f
  private var focusY = 0f
  private var span = 0f
  private var velocity: VelocityTracker? = null
  /** When the pen last touched the page or hovered over it. */
  private var lastPenTime = 0L
  /** A palm is part of this touch, so it must not count as a tap. */
  private var palm = false
  private var penSeen = false
  private var fingers = 0
  private var travelled = 0f
  private var downTime = 0L
  private var lastTapTime = 0L
  private var swallow = false
  private val predictor by lazy { MotionEventPredictor.newInstance(this) }
  private val slop = ViewConfiguration.get(context).scaledTouchSlop

  override fun onInterceptTouchEvent(ev: MotionEvent) = !(text.active && text.contains(ev.x, ev.y))

  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(ev: MotionEvent): Boolean {
    when (normalized(ev)) {
      MotionEvent.ACTION_DOWN -> {
        parent?.requestDisallowInterceptTouchEvent(true)
        NativeGestureUtil.notifyNativeGestureStarted(this, ev)
        requestUnbufferedDispatch(ev)
        scroller.abortAnimation(); settle?.cancel()
        fingers = 1; travelled = 0f; downTime = ev.eventTime; palm = false
        swallow = text.active
        if (text.active) text.commit() else pointerDown(ev, 0)
      }
      MotionEvent.ACTION_POINTER_DOWN -> if (!swallow) {
        fingers = max(fingers, ev.pointerCount)
        pointerDown(ev, ev.actionIndex)
      }
      MotionEvent.ACTION_MOVE -> if (!swallow) pointerMove(ev)
      MotionEvent.ACTION_POINTER_UP -> if (!swallow) pointerUp(ev, ev.actionIndex)
      MotionEvent.ACTION_UP -> {
        if (!swallow) pointerUp(ev, ev.actionIndex)
        swallow = false
        NativeGestureUtil.notifyNativeGestureEnded(this, ev)
      }
      MotionEvent.ACTION_CANCEL -> {
        // The system took the touch away, usually a palm or an edge swipe.
        action?.cancel(); action = null
        if (navigating) endNavigation(0f, 0f)
        swallow = false
        invalidate()
      }
    }
    return true
  }

  /** Older Samsung tablets use private action codes while the S Pen button is held. */
  private fun normalized(ev: MotionEvent) = when (ev.actionMasked) {
    211 -> MotionEvent.ACTION_DOWN
    212 -> MotionEvent.ACTION_UP
    213 -> MotionEvent.ACTION_MOVE
    214 -> MotionEvent.ACTION_CANCEL
    else -> ev.actionMasked
  }

  private fun isPen(ev: MotionEvent, i: Int) = when (ev.getToolType(i)) {
    MotionEvent.TOOL_TYPE_STYLUS, MotionEvent.TOOL_TYPE_ERASER, MotionEvent.TOOL_TYPE_MOUSE -> true
    else -> false
  }

  private fun isPalm(ev: MotionEvent) = (0 until ev.pointerCount).any { !isPen(ev, it) && ev.getTouchMajor(it) > PALM_SIZE * dp }

  /** The system rejected this touch, usually as a palm. */
  private fun isRejected(ev: MotionEvent) = android.os.Build.VERSION.SDK_INT >= 33 && ev.flags and MotionEvent.FLAG_CANCELED != 0

  /** A pen just above the page is about to write, so a hand landing now is only resting. */
  override fun onHoverEvent(ev: MotionEvent): Boolean {
    if (ev.getToolType(0) == MotionEvent.TOOL_TYPE_STYLUS) lastPenTime = ev.eventTime
    return super.onHoverEvent(ev)
  }

  private fun pointerDown(ev: MotionEvent, i: Int) {
    if (!text.active && !hasFocus()) requestFocus()
    val pen = isPen(ev, i)
    if (pen) {
      if (!penSeen && ev.getToolType(i) == MotionEvent.TOOL_TYPE_STYLUS) { penSeen = true; onStylus(emptyMap()) }
      // The pen always wins: drop whatever a resting hand had started.
      action?.cancel(); action = null
      if (navigating) { navigating = false; settle(0f, 0f) }
      if (tool.type == "hand") return startNavigation(ev)
      return startAction(ev, i, true)
    }
    if (action != null) {
      // Keep drawing if this is a palm; switch to pan and zoom if a second finger joins right away.
      val ink = action
      val tentative = !actionIsPen && (if (ink is InkAction) ink.isTentative(ev.eventTime - actionStarted) else ev.eventTime - actionStarted < 250)
      if (!tentative) return
      action?.cancel(); action = null
      return startNavigation(ev)
    }
    if (ev.eventTime - lastPenTime < PALM_MS || isPalm(ev)) { palm = true; return }
    if (navigating) return startNavigation(ev)
    val inPanel = zoomWindow?.panel?.contains(ev.getX(i), ev.getY(i)) == true
    if (tool.type != "hand" && (fingerDraws || inPanel || touchesOverlay(ev.getX(i), ev.getY(i)))) startAction(ev, i, false)
    else startNavigation(ev)
  }

  /** Selections and the zoom frame can always be dragged with a finger. */
  private fun touchesOverlay(sx: Float, sy: Float): Boolean {
    selection?.let { val vp = layoutInfo.viewport(it.page); if (it.grab(vp.x(sx), vp.y(sy), dp / vp.scale) != null) return true }
    return zoomBoxGrab(sx, sy) != null
  }

  /** Whether a touch lands on the zoom frame: true to resize, false to move, null for a miss. */
  private fun zoomBoxGrab(sx: Float, sy: Float): Boolean? {
    val w = zoomWindow ?: return null
    if (w.panel.contains(sx, sy)) return null
    val vp = layoutInfo.viewport(w.page); val x = vp.x(sx); val y = vp.y(sy)
    if (hypot(x - w.box.right, y - w.box.bottom) < 24 * dp / vp.scale) return true
    return if (w.box.contains(x, y)) false else null
  }

  private fun startAction(ev: MotionEvent, i: Int, pen: Boolean) {
    val sx = ev.getX(i); val sy = ev.getY(i)
    val window = zoomWindow
    val inPanel = window != null && window.panel.contains(sx, sy)
    val viewport = if (inPanel) window!!.viewport else layoutInfo.pageAt(sx, sy)?.let(layoutInfo::viewport)
    if (viewport == null) { clearSelection(); return startNavigation(ev) }

    val x = viewport.x(sx); val y = viewport.y(sy)
    val erasing = pen && (ev.getToolType(i) == MotionEvent.TOOL_TYPE_ERASER || ev.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY != 0 || ev.actionMasked == 211)
    val held = selection
    val grab = held?.takeIf { it.page == viewport.page }?.grab(x, y, dp / viewport.scale)
    val frame = if (inPanel) null else zoomBoxGrab(sx, sy)
    if (held != null && grab == null) clearSelection()

    action = when {
      frame != null -> ZoomBoxAction(this, viewport, window!!, frame)
      grab != null -> TransformAction(this, viewport, held, grab)
      erasing || tool.type == "eraser" -> EraseAction(this, viewport, tool)
      tool.type == "lasso" -> LassoAction(this, viewport, tool)
      tool.type == "laser" -> LaserAction(this, viewport, tool).also { laser = it }
      tool.type == "text" || tool.type == "picture" -> TapAction(this, viewport, tool)
      else -> InkAction(this, viewport, tool, pen && ev.device?.getMotionRange(MotionEvent.AXIS_PRESSURE) != null && ev.getToolType(i) != MotionEvent.TOOL_TYPE_MOUSE)
    }
    actionPointer = ev.getPointerId(i)
    actionStarted = ev.eventTime
    actionIsPen = pen
    if (action is InkAction) predictor.record(ev)
    removeCallbacks(advance)
    feed(x, y, ev.getPressure(i), ev.eventTime)
  }

  private fun feed(x: Float, y: Float, pressure: Float, time: Long) {
    action?.move(x, y, pressure, time)
    invalidate()
  }

  private fun pointerMove(ev: MotionEvent) {
    val a = action
    if (a != null) {
      val i = ev.findPointerIndex(actionPointer)
      if (i < 0) return
      if (a is InkAction) predictor.record(ev)
      // Android batches fast pen samples; using all of them is what keeps curves round.
      for (h in 0 until ev.historySize) {
        feed(a.viewport.x(ev.getHistoricalX(i, h)), a.viewport.y(ev.getHistoricalY(i, h)), ev.getHistoricalPressure(i, h), ev.getHistoricalEventTime(h))
      }
      feed(a.viewport.x(ev.getX(i)), a.viewport.y(ev.getY(i)), ev.getPressure(i), ev.eventTime)
      if (actionIsPen) lastPenTime = ev.eventTime
      return
    }
    if (!navigating) return
    // A palm lands small and spreads out, so it can only be told apart after a moment.
    if (isPalm(ev)) { palm = true; navigating = false; return settle(0f, 0f) }
    navigate(ev)
  }

  private fun pointerUp(ev: MotionEvent, i: Int) {
    val a = action
    if (a != null) {
      if (ev.getPointerId(i) != actionPointer) return
      action = null
      if (actionIsPen) lastPenTime = ev.eventTime
      if (isRejected(ev)) a.cancel() else {
        a.move(a.viewport.x(ev.getX(i)), a.viewport.y(ev.getY(i)), ev.getPressure(i), ev.eventTime)
        a.end()
      }
      return invalidate()
    }
    if (!navigating) return
    if (isRejected(ev)) palm = true
    if (ev.pointerCount > 1) {
      velocity?.addMovement(ev)
      return trackFingers(ev, skip = i)
    }
    if (!palm && travelled < slop && ev.eventTime - downTime < 260) {
      endNavigation(0f, 0f)
      return tapped(ev)
    }
    velocity?.computeCurrentVelocity(1000, 9000 * dp)
    endNavigation(velocity?.xVelocity ?: 0f, velocity?.yVelocity ?: 0f)
  }

  private fun tapped(ev: MotionEvent) {
    when (fingers) {
      1 -> {
        // With a stylus around, one finger scrolls, but its taps still place text and pick pictures.
        if (selection != null) return clearSelection()
        if (tool.type == "text" || tool.type == "picture") return tapWithTool(ev.x, ev.y)
        val double = ev.eventTime - lastTapTime < 300
        lastTapTime = if (double) 0 else ev.eventTime
        if (double) toggleZoom(ev.x, ev.y) else if (tool.type == "hand") onTap(emptyMap())
      }
      2 -> { undo(); tick() }
      3 -> { redo(); tick() }
    }
  }

  private fun tapWithTool(sx: Float, sy: Float) {
    val viewport = layoutInfo.pageAt(sx, sy)?.let(layoutInfo::viewport) ?: return
    TapAction(this, viewport, tool).run {
      move(viewport.x(sx), viewport.y(sy), 1f, 0)
      end()
    }
  }

  private fun toggleZoom(sx: Float, sy: Float) {
    val info = layoutInfo
    val z = info.zoom; val x = info.x; val y = info.y
    val target = if (z > 1.05f) 1f else 2.2f
    info.zoomAround(sx, sy, target)
    info.clamp(info.current)
    val tx = info.x; val ty = info.y
    info.zoom = z; info.x = x; info.y = y
    animateTo(target, tx, ty)
  }

  private fun startNavigation(ev: MotionEvent) {
    if (!navigating) {
      navigating = true
      anchorPage = layoutInfo.current
      layoutInfo.startPan()
      velocity?.recycle()
      velocity = VelocityTracker.obtain()
      if (selection != null) onSelectionChange(mapOf("active" to false))
    }
    velocity?.addMovement(ev)
    trackFingers(ev, skip = -1)
  }

  /** Remembers where the fingers are, so the next move is measured from here. */
  private fun trackFingers(ev: MotionEvent, skip: Int) {
    var x = 0f; var y = 0f; var n = 0
    for (k in 0 until ev.pointerCount) if (k != skip) { x += ev.getX(k); y += ev.getY(k); n++ }
    if (n == 0) return
    focusX = x / n; focusY = y / n
    span = 0f
    if (n > 1) for (k in 0 until ev.pointerCount) if (k != skip) span += hypot(ev.getX(k) - focusX, ev.getY(k) - focusY) / n
  }

  private fun navigate(ev: MotionEvent) {
    velocity?.addMovement(ev)
    val oldX = focusX; val oldY = focusY; val oldSpan = span
    trackFingers(ev, skip = -1)
    val dx = focusX - oldX; val dy = focusY - oldY
    travelled += hypot(dx, dy) + abs(span - oldSpan)
    // Hold still until it is clearly not a tap, so two-finger undo does not nudge the page.
    if (travelled < slop) return
    val info = layoutInfo
    if (ev.pointerCount > 1 && oldSpan > 20 * dp && span > 0) {
      var next = info.zoom * span / oldSpan
      if (next < info.minZoom || next > MAX_ZOOM) next = info.zoom * (1 + (span / oldSpan - 1) * 0.3f)
      info.zoomAround(focusX, focusY, next.coerceIn(info.minZoom * 0.7f, MAX_ZOOM * 1.2f))
    }
    val page = if (info.vertical) 0 else anchorPage.coerceIn(0, info.pages.size - 1)
    val last = info.pages.size - 1
    val lowX = if (info.vertical || page == 0) info.minX(page) else -Float.MAX_VALUE
    val highX = if (info.vertical || page == last) info.maxX(page) else Float.MAX_VALUE
    info.x -= if ((info.x < lowX && dx > 0) || (info.x > highX && dx < 0)) dx * 0.4f else dx
    val maxY = info.maxY(page)
    info.y -= if ((info.y < info.minY && dy > 0) || (info.y > maxY && dy < 0)) dy * 0.4f else dy
    // Sideways wobble while scrolling a page that already fits is just noise.
    if (info.vertical && info.zoom <= 1.001f && ev.pointerCount == 1) info.x = 0f
    if (!info.vertical && maxY == info.minY) info.y = maxY
    cameraMoved()
  }

  /** How far the user has pulled beyond the last page, 0 to 1. At 1 letting go adds a page. */
  private fun pull(): Float {
    val info = layoutInfo
    if (!navigating || info.pages.isEmpty() || tool.type == "hand") return 0f
    val last = info.pages.size - 1
    val over = if (info.vertical) info.y - info.maxY(last) else info.x - info.maxX(last)
    return (over / (PULL_DP * dp)).coerceIn(0f, 1f)
  }

  private fun endNavigation(vx: Float, vy: Float) {
    val pulled = pull() >= 1f
    navigating = false
    velocity?.recycle(); velocity = null
    if (pulled) onPullPastEnd(emptyMap())
    settle(vx, vy)
  }

  /** Where the pen will probably be when this frame reaches the screen. */
  fun predictedTip(viewport: Viewport, lastX: Float, lastY: Float): Pair<Float, Float>? {
    val event = predictor.predict() ?: return null
    try {
      val i = event.findPointerIndex(actionPointer)
      if (i < 0) return null
      val x = viewport.x(event.getX(i)); val y = viewport.y(event.getY(i))
      val d = hypot(x - lastX, y - lastY)
      // Long guesses overshoot on sharp turns and look like flicker.
      val limit = 14 * dp / viewport.scale
      if (d < 0.01f) return null
      val k = min(1f, limit / d)
      return Pair(lastX + (x - lastX) * k, lastY + (y - lastY) * k)
    } finally { event.recycle() }
  }

  fun fadeLaser(action: LaserAction) {
    if (laser !== action) return
    if (action.done) laser = null else postOnAnimation { fadeLaser(action) }
    invalidate()
  }
  // endregion

  // region Drawing

  private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val shadow = Paint(Paint.ANTI_ALIAS_FLAG)
  private val white = Paint().apply { color = Color.WHITE }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    for (i in layoutInfo.visible()) drawPage(canvas, i)
    drawPull(canvas)
    zoomWindow?.let { drawZoomWindow(canvas, it) }
  }

  private fun drawPage(c: Canvas, i: Int) {
    val spec = layoutInfo.pages[i]; val vp = layoutInfo.viewport(i)
    val w = spec.width * vp.scale; val h = spec.height * vp.scale
    for (k in 3 downTo 1) {
      shadow.color = Color.argb(10, 0, 0, 0)
      c.drawRoundRect(vp.left - k * dp, vp.top - k * dp * 0.4f, vp.left + w + k * dp, vp.top + h + k * dp * 1.3f, k * dp, k * dp, shadow)
    }
    c.save()
    c.clipRect(vp.left, vp.top, vp.left + w, vp.top + h)
    c.translate(vp.left, vp.top); c.scale(vp.scale, vp.scale)
    drawContent(c, spec, i, layers.detail[spec.id], vp)
    zoomWindow?.takeIf { it.page == i }?.drawBox(c, dp / vp.scale, accent)
    selection?.takeIf { it.page == i }?.let {
      if (lifted.isNotEmpty()) {
        c.save(); c.concat(it.live)
        for (rank in 0..2) for (item in it.items) if (PageRenderer.rank(item) == rank) renderer.draw(c, item)
        c.restore()
      }
    }
    c.restore()
    // Handles may stick out past the page edge.
    selection?.takeIf { it.page == i }?.let {
      c.save(); c.translate(vp.left, vp.top); c.scale(vp.scale, vp.scale)
      it.draw(c, dp / vp.scale, accent)
      c.restore()
    }
  }

  private fun drawContent(c: Canvas, spec: PageSpec, index: Int, sharp: Layer?, vp: Viewport) {
    val base = layers.base[spec.id]
    if (spec.file == null) drawPaper(c, spec, vp.scale) else c.drawRect(0f, 0f, spec.width, spec.height, white)
    if (sharp != null) {
      // Never stack the soft and sharp versions: their blended edges would look bold.
      c.save(); c.clipOutRect(sharp.region)
      base?.let { drawLayer(c, it) }
      c.restore()
      drawLayer(c, sharp)
    } else base?.let { drawLayer(c, it) }

    if (highlights.isNotEmpty()) {
      shadow.color = 0x66FFC928
      for (mark in highlights) if (mark.pageId == spec.id) {
        c.drawRoundRect(mark.x - 2, mark.y - 2, mark.x + mark.width + 2, mark.y + mark.height + 2, 3f, 3f, shadow)
      }
    }
    action?.takeIf { it.viewport.page == index && it !is LaserAction }?.draw(c)
    laser?.takeIf { it.viewport.page == index }?.draw(c)
  }

  private class RecordedPaper(val spec: PageSpec, val scale: Float) {
    val node = RenderNode(spec.id).apply {
      setPosition(0, 0, ceil(spec.width).toInt(), ceil(spec.height).toInt())
      Paper.draw(beginRecording(), spec, scale)
      endRecording()
    }
  }
  private val papers = HashMap<String, RecordedPaper>()

  /** Replays the paper pattern: dotted pages have thousands of dots, too many to work out every frame. */
  private fun drawPaper(c: Canvas, spec: PageSpec, scale: Float) {
    if (!c.isHardwareAccelerated) return Paper.draw(c, spec, scale)
    val look = min(scale, Paper.FULL_SCALE)
    val paper = papers[spec.id]?.takeIf { it.spec == spec && it.scale == look && it.node.hasDisplayList() }
      ?: RecordedPaper(spec, look).also { papers[spec.id] = it }
    c.drawRenderNode(paper.node)
  }

  private fun drawLayer(c: Canvas, layer: Layer) {
    layer.background?.let { c.drawBitmap(it, null, layer.region, bitmapPaint) }
    layer.ink?.let {
      c.drawBitmap(it, null, RectF(layer.region.left, layer.region.top, layer.region.left + it.width / layer.scale, layer.region.top + it.height / layer.scale), bitmapPaint)
    }
    if (layer.loose.isEmpty()) return
    c.save(); c.clipRect(layer.region)
    for (item in layer.loose) renderer.draw(c, item)
    c.restore()
  }

  private fun drawZoomWindow(c: Canvas, w: ZoomWindow) {
    val spec = layoutInfo.pages.getOrNull(w.page) ?: return
    val vp = w.viewport
    c.save()
    c.clipRect(w.panel)
    c.drawColor(Color.WHITE)
    c.translate(vp.left, vp.top); c.scale(vp.scale, vp.scale)
    drawContent(c, spec, w.page, layers.zoomWindow, vp)
    shadow.color = accent; shadow.alpha = 22
    c.drawRect(w.advanceX, w.box.top, w.box.right, w.box.bottom, shadow)
    c.restore()
    // A soft edge, so the strip reads as a layer above the page.
    for (step in 1..8) {
      shadow.color = Color.argb(26 - step * 3, 0, 0, 0)
      c.drawRect(w.panel.left, w.panel.top - step * dp, w.panel.right, w.panel.top - (step - 1) * dp, shadow)
    }
    shadow.color = accent
    c.drawRect(w.panel.left, w.panel.top - dp, w.panel.right, w.panel.top + dp, shadow)
  }

  private val label = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }

  private fun drawPull(c: Canvas) {
    val p = pull()
    if (p <= 0.05f) return
    val r = 22 * dp * (0.6f + 0.4f * p)
    val last = layoutInfo.pages.size - 1
    val vp = layoutInfo.viewport(last)
    val cx = if (layoutInfo.vertical) width / 2f else min(width - 34 * dp, vp.left + layoutInfo.pages[last].width * vp.scale + 34 * dp)
    val cy = if (layoutInfo.vertical) min(height - layoutInfo.barBottom - 34 * dp, vp.top + layoutInfo.pages[last].height * vp.scale + 34 * dp) else height / 2f
    label.color = accent; label.alpha = (90 + 165 * p).toInt().coerceAtMost(if (p >= 1f) 255 else 170)
    c.drawCircle(cx, cy, r, label)
    label.color = Color.WHITE; label.strokeWidth = 2.5f * dp; label.strokeCap = Paint.Cap.ROUND
    c.drawLine(cx - r * 0.4f, cy, cx + r * 0.4f, cy, label); c.drawLine(cx, cy - r * 0.4f, cx, cy + r * 0.4f, label)
  }
  // endregion

  private companion object {
    const val MAX_ZOOM = 6f
    const val FULL_BASE_WIDTH = 2200
    const val WIDE_BASE_WIDTH = 1600f
    const val PALM_MS = 400L
    /** Dp across, about 2 cm. Wider than any finger. */
    const val PALM_SIZE = 130f
    const val PULL_DP = 70f
  }
}
