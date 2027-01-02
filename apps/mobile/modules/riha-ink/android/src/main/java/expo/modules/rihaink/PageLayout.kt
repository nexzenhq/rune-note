package expo.modules.rihaink

import kotlin.math.max
import kotlin.math.min

/** Maps screen pixels to one page and back. Fixed for the length of a gesture. */
class Viewport(val page: Int, val scale: Float, val left: Float, val top: Float) {
  fun x(screenX: Float) = (screenX - left) / scale
  fun y(screenY: Float) = (screenY - top) / scale
}

/**
 * Where every page sits and what part is on screen. At zoom 1 a page is as wide as the view.
 * Vertical mode is one long scroll; horizontal mode gives each page its own slot.
 */
class PageLayout {
  var pages: List<PageSpec> = emptyList()
    set(value) { field = value; measure() }
  var width = 0f
  var height = 0f
  var vertical = true
  var gap = 24f
  var zoom = 1f
  var x = 0f
  var y = 0f
  /** Space the keyboard covers, so text near the bottom can still scroll into view. */
  var bottomInset = 0f
  /**
   * Space that toolbars floating over the view cover. In vertical mode the first page starts at the top of
   * the view, under the toolbar, and can be pulled down clear of it, unless pages are [centered]. In horizontal
   * mode pages sit in between.
   */
  var barTop = 0f
    private set
  var barBottom = 0f
    private set
  /**
   * In vertical mode, whether a page shorter than the view rests in the middle of it, for phones. The middle of the
   * view and not of the free part, so the page stays put when toolbars come and go.
   */
  var centered = false
    private set
  /** Whether the page can be pulled clear of the toolbar, as set by [startPan]. */
  private var pullable = true

  /** Page heights at zoom 1, summed. `offsets[i]` is where page i starts. */
  private var offsets = FloatArray(1)

  fun resize(w: Float, h: Float) { width = w; height = h; measure() }

  /** Only a pull that starts at the top clears the toolbar, so scrolling back up stops there. */
  fun startPan() { pullable = y < 1f }

  /** In horizontal mode a page resting at the top moves along with the bar above it. */
  fun setBars(top: Float, bottom: Float, centered: Boolean = false) {
    val atTop = !vertical && y <= minY
    barTop = top; barBottom = bottom; this.centered = centered
    if (atTop) y = minY
  }

  private fun measure() {
    offsets = FloatArray(pages.size + 1)
    for (i in pages.indices) offsets[i + 1] = offsets[i] + pages[i].height * base(i)
  }

  fun base(i: Int) = width / pages[i].width
  fun scale(i: Int) = base(i) * zoom
  private fun pageHeight(i: Int) = pages[i].height * scale(i)
  private val pageWidth get() = width * zoom
  private val slot get() = max(pageWidth, width) + gap
  /** Height of the view that toolbars leave free. */
  private val freeHeight get() = height - barTop - barBottom
  private val contentHeight get() = offsets.last() * zoom + gap * max(0, pages.size - 1)

  /** Small enough to see one whole page, or half size when scrolling vertically. */
  val minZoom: Float get() {
    if (pages.isEmpty() || width == 0f) return 1f
    val whole = min(1f, freeHeight / (pages.indices.maxOf { pages[it].height * base(it) }))
    return if (vertical) min(whole, 0.5f) else whole
  }

  /** Space above page [i] when it rests in vertical mode. */
  private fun lead(i: Int) = when {
    centered -> max(barTop, (height - pageHeight(i)) / 2)
    barTop > 0 -> 0f
    else -> max(0f, (freeHeight - contentHeight) / 2)
  }

  fun left(i: Int): Float = Math.round(
    if (vertical) max(0f, (width - pageWidth) / 2) - x
    else i * slot + max(0f, (width - pageWidth) / 2) - x,
  ).toFloat()

  fun top(i: Int): Float = Math.round(
    if (vertical) offsets[i] * zoom + gap * i + lead(0) - y
    else max(0f, (freeHeight - pageHeight(i)) / 2) - y,
  ).toFloat()

  fun viewport(i: Int) = Viewport(i, scale(i), left(i), top(i))

  fun minX(page: Int) = if (vertical) 0f else page * slot
  fun maxX(page: Int) = minX(page) + max(0f, pageWidth - width)
  val minY get() = if (vertical && (centered || !pullable)) 0f else -barTop
  fun maxY(page: Int): Float {
    val end = (if (vertical) contentHeight else pageHeight(page)) - height + max(bottomInset, barBottom)
    if (!vertical) return max(minY, end)
    // Far enough for the last page to rest in the middle as well.
    return if (centered) max(restingY(pages.size - 1), end + lead(0)) else max(0f, end)
  }

  /** Scroll offset in vertical mode that leaves [lead] above page [i]. */
  private fun restingY(i: Int) = if (pages.isEmpty()) 0f else max(0f, offsets[i] * zoom + gap * i + lead(0) - lead(i))

  /** Where the page comes to rest near [y]. Pulled down, it ends up clear of the toolbar or back at the top. */
  fun restY(page: Int, y: Float): Float {
    val near = y.coerceIn(minY, maxY(page))
    return if (!vertical || near >= 0f) near else if (near < minY / 2) minY else 0f
  }

  fun clamp(page: Int) {
    x = x.coerceIn(minX(page), maxX(page))
    y = restY(page, y)
  }

  /** Scroll offset that puts page [i] where it rests: at the top of the view, in the middle or below the toolbar. */
  fun pageY(i: Int) = if (vertical) min(restingY(i), maxY(i)) else minY

  val current: Int get() {
    if (pages.isEmpty()) return 0
    if (!vertical) return ((x + width / 2) / slot).toInt().coerceIn(0, pages.size - 1)
    return nearest(width / 2, height / 2)
  }

  fun isVisible(i: Int): Boolean =
    left(i) < width && left(i) + pageWidth > 0 && top(i) < height && top(i) + pageHeight(i) > 0

  fun visible(): List<Int> = pages.indices.filter(::isVisible)

  /** Page under a screen point, or null when the point is between or outside pages. */
  fun pageAt(sx: Float, sy: Float): Int? = visible().firstOrNull {
    sx >= left(it) && sx < left(it) + pageWidth && sy >= top(it) && sy < top(it) + pageHeight(it)
  }

  private fun nearest(sx: Float, sy: Float): Int = visible().minByOrNull {
    val dx = max(0f, max(left(it) - sx, sx - left(it) - pageWidth))
    val dy = max(0f, max(top(it) - sy, sy - top(it) - pageHeight(it)))
    dx + dy
  } ?: 0

  /** Puts a spot of page [i], in points, at the top left of the screen. */
  fun show(i: Int, px: Float, py: Float, zoom: Float) {
    this.zoom = max(zoom, minZoom)
    x = minX(i)
    y = pageY(i)
    x += left(i) + px * scale(i)
    // A centered page that showed its top goes back to the middle.
    if (!vertical || !centered || py > 0) y += top(i) + py * scale(i)
    clamp(i)
    // A note always opens at the top, also when it was left pulled down.
    if (vertical) y = max(0f, y)
  }

  /** Zooms while keeping the paper under (fx, fy) in place. */
  fun zoomAround(fx: Float, fy: Float, next: Float) {
    if (pages.isEmpty()) return
    val page = nearest(fx, fy)
    val before = viewport(page)
    val px = before.x(fx); val py = before.y(fy)
    zoom = next
    x += left(page) + px * scale(page) - fx
    y += top(page) + py * scale(page) - fy
  }
}
