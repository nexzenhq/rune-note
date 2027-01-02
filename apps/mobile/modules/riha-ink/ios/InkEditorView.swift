import ExpoModulesCore
import UIKit

/// The note canvas on iPad: pages, camera, touch routing and drawing. Toolbars live in JS and only
/// send settings in and get events out, so ink never crosses to JS.
///
/// The counterpart of InkEditorView.kt. Reading handwriting and search marks are still to be ported.
final class InkEditorView: ExpoView, UIPencilInteractionDelegate {
  let onHistoryChange = EventDispatcher()
  let onPageChange = EventDispatcher()
  let onRest = EventDispatcher()
  let onPageSaved = EventDispatcher()
  let onSelectionChange = EventDispatcher()
  let onEmptyTap = EventDispatcher()
  let onPullPastEnd = EventDispatcher()
  let onToolFinished = EventDispatcher()
  let onTap = EventDispatcher()
  let onTextEditing = EventDispatcher()
  let onStylus = EventDispatcher()
  let onEraserToggle = EventDispatcher()

  private static let maxZoom: CGFloat = 6
  /// A hand that lands this soon after the pen is only resting.
  private static let palmSeconds = 0.4
  /// Radius in points. Wider than any finger.
  private static let palmRadius: CGFloat = 60
  private static let pullDistance: CGFloat = 70
  /// Sharpest whole-page picture, in pixels across. Beyond it the visible part gets its own.
  private static let maxBaseWidth: CGFloat = 2000
  private static let slop: CGFloat = 8

  private(set) var layout = PageLayout()
  var accent = CGColor.argb(-0x26A8C1)
  var fingerDraws = true
  private var tool = ToolSpec()

  private var documentId = ""
  private var history = History()
  private var initialPage = 0
  private var initialPosition: Position?
  private var placed = false
  private var page = -1
  /// Pages on screen and the ones next to them, by id.
  private var tiles: [String: PageTile] = [:]
  private var selection: Selection?
  /// Off the page while they are dragged.
  private var lifted: Set<ObjectIdentifier> = []
  private lazy var text = TextEditor(self)
  private var zoom: ZoomPanel?
  /// Copied items, shared by all documents while the app runs.
  private static var clipboard: [Item] = []

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    isMultipleTouchEnabled = true
    let pencil = UIPencilInteraction()
    pencil.delegate = self
    addInteraction(pencil)
    layer.addSublayer(pullBadge)
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(keyboardMoved), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    center.addObserver(self, selector: #selector(leavingApp), name: UIApplication.didEnterBackgroundNotification, object: nil)
  }

  /// The app may be stopped from here on, so text that is still being typed is saved too.
  @objc private func leavingApp() {
    still { text.commit() }
    PageStore.shared.flush()
  }

  /// Double-tapping the Apple Pencil works like the eraser button on other pens.
  func pencilInteractionDidTap(_ interaction: UIPencilInteraction) {
    if action == nil { onEraserToggle() }
  }

  /// Turns off the system's three-finger undo, which would fight with ours.
  override var editingInteractionConfiguration: UIEditingInteractionConfiguration { .none }

  // MARK: - Props

  /// Latest props. React sets them in no fixed order, but a new document must land before its pages.
  struct Props {
    var documentId = ""
    var initialPage = 0
    var initialPosition: Position?
    var vertical = true
    var pages: [PageSpec] = []
    var tool = ToolSpec()
    var zoomWindow = false
    var barTop: CGFloat = 0
    var barBottom: CGFloat = 0
    var centered = false
  }
  var nextProps = Props()

  func applyProps() {
    still {
      setDocument(nextProps.documentId)
      initialPage = nextProps.initialPage
      initialPosition = nextProps.initialPosition
      setBars(top: nextProps.barTop, bottom: nextProps.barBottom, centered: nextProps.centered)
      setVertical(nextProps.vertical)
      setPages(nextProps.pages)
      setTool(nextProps.tool)
      setZoomWindow(nextProps.zoomWindow)
    }
  }

  private func setTool(_ next: ToolSpec) {
    let old = tool
    tool = next
    if next.type != old.type {
      text.commit()
      clearSelection()
    } else if next.textStyle != old.textStyle { text.restyle(next.textStyle) }
  }

  private func setDocument(_ id: String) {
    if id == documentId { return }
    closeTransient()
    closeZoomWindow()
    documentId = id
    history = History.of(id)
    placed = false
    page = -1
    emitHistory()
  }

  private func setPages(_ pages: [PageSpec]) {
    if pages == layout.pages { return }
    finishAction()
    if text.active {
      text.commit()
      motion.stop()
    }
    clearSelection()
    let here = layout.pages.indices.contains(page) ? layout.pages[page].id : nil
    let zoomed = zoom.map { layout.pages[$0.window.page].id }
    layout.pages = pages
    if pages.isEmpty { closeZoomWindow() } else if let zoom {
      zoom.window.page = pages.firstIndex { $0.id == zoomed } ?? min(zoom.window.page, pages.count - 1)
      zoomWindowMoved()
    }
    history.retain(Set(pages.map(\.id)))
    if placed && !pages.isEmpty {
      // Pages may have been added or moved above; stay on the same paper.
      if let now = pages.firstIndex(where: { $0.id == here }), now != page { jump(to: now) }
      layout.clamp(layout.current)
    }
    page = -1
    place()
    cameraMoved()
  }

  private func setBars(top: CGFloat, bottom: CGFloat, centered: Bool) {
    if top == layout.barTop && bottom == layout.barBottom && centered == layout.centered { return }
    // A gesture is tied to where the page was, so keep what is drawn so far.
    finishAction()
    motion.stop()
    layout.setBars(top: top, bottom: bottom, centered: centered)
    if !placed || layout.pages.isEmpty { return }
    layout.clamp(layout.current)
    cameraMoved()
  }

  private func setVertical(_ vertical: Bool) {
    if vertical == layout.vertical { return }
    finishAction()
    text.commit()
    motion.stop()
    let here = layout.current
    layout.vertical = vertical
    if placed { layout.zoom = 1; jump(to: here); cameraMoved() }
  }

  // MARK: - Lifecycle

  /// Also runs for every step of a window resize.
  override func layoutSubviews() {
    super.layoutSubviews()
    let size = bounds.size
    if size.width <= 0 || size.height <= 0 || size == layout.size { return }
    still {
      // A gesture is tied to where the page was, so keep what is drawn so far.
      finishAction()
      let keep = placed && !layout.pages.isEmpty ? layout.current : nil
      let paperTop = keep.map { layout.viewport($0).toPage(.zero).y } ?? 0
      let sameWidth = size.width == layout.size.width
      layout.pixels = window?.screen.scale ?? traitCollection.displayScale
      layout.resize(size)
      if let zoom {
        zoom.window.layout(size)
        layout.bottomInset = zoom.window.panel.height
        zoomWindowMoved()
      }
      if let keep {
        // Toolbars showing or hiding only change the height; anything else re-fits the page.
        if !sameWidth { jump(to: keep); layout.y += max(0, paperTop) * layout.scale(keep) }
        layout.clamp(keep)
      }
      place()
      cameraMoved()
      setZoomWindow(nextProps.zoomWindow)
    }
  }

  private func place() {
    if placed || layout.size.width == 0 || layout.pages.isEmpty { return }
    placed = true
    layout.zoom = 1
    let page = min(max(initialPage, 0), layout.pages.count - 1)
    guard let at = initialPosition else { return jump(to: page) }
    layout.show(page, at: CGPoint(x: at.x, y: at.y), zoom: at.zoom)
  }

  private func jump(to index: Int) {
    layout.x = layout.minX(index)
    layout.y = layout.pageY(index)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil { return still { cameraMoved() } }
    closeTransient()
    PageStore.shared.flush()
  }

  /// Finishes anything half-done, so nothing is lost when leaving the page.
  private func closeTransient() {
    finishAction()
    navigating = false
    down = []
    text.commit()
    clearSelection()
    motion.stop()
  }

  /// Layers animate every change by default, which would make ink and pages lag behind the hand.
  func still(_ change: () -> Void) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    change()
    CATransaction.commit()
  }

  // MARK: - Editing

  func refresh(_ pageId: String) {
    let shown = tiles(of: pageId)
    if shown.isEmpty { return }
    var items = PageStore.shared.load(pageId)
    if !lifted.isEmpty || text.original != nil {
      items = items.filter { !lifted.contains(ObjectIdentifier($0)) && $0 !== text.original }
    }
    if let action, action.pageId == pageId { items += action.settled }
    shown.forEach { $0.show(items) }
  }

  /// The page itself, and the zoom window when it shows the same page.
  private func tiles(of pageId: String) -> [PageTile] {
    [tiles[pageId], zoom?.tile].compactMap { $0 }.filter { $0.spec.id == pageId }
  }

  func addLoose(_ items: [Item], to pageId: String) {
    for tile in tiles(of: pageId) { items.forEach(tile.addLoose) }
  }

  /// For items that went off the page or came back (`loose`) without being changed.
  func itemsHiddenChanged(_ page: Int, loose: [Item] = []) {
    let id = layout.pages[page].id
    addLoose(loose, to: id)
    refresh(id)
  }

  /// Applies a finished change and makes it undoable. `loose` shows at once, before the page is redrawn.
  func edit(_ pageId: String, _ after: [Item], loose: [Item] = []) {
    let before = PageStore.shared.load(pageId)
    addLoose(loose, to: pageId)
    replace(pageId, after)
    record(Edit(pageId: pageId, before: before, after: after))
  }

  /// Changes a page without adding an undo step, for gestures still in progress.
  func replace(_ pageId: String, _ items: [Item]) {
    if PageStore.shared.load(pageId).isSame(as: items) { return }
    PageStore.shared.set(pageId, items) { [weak self] in
      DispatchQueue.main.async { self?.onPageSaved(["id": pageId]) }
    }
    refresh(pageId)
  }

  func record(_ edit: Edit) {
    history.record(edit)
    emitHistory()
  }

  func undo() { step { history.undo().map { ($0.pageId, $0.before) } } }
  func redo() { step { history.redo().map { ($0.pageId, $0.after) } } }

  private func step(_ next: () -> (String, [Item])?) {
    if action != nil { return }
    still {
      text.commit()
      clearSelection()
      guard let (pageId, items) = next() else { return }
      replace(pageId, items)
      // Show what changed if it is off screen.
      if let index = layout.pages.firstIndex(where: { $0.id == pageId }), !layout.isVisible(index) { goToPage(index, animated: true) }
      emitHistory()
    }
  }

  private func emitHistory() { onHistoryChange(["canUndo": history.canUndo, "canRedo": history.canRedo]) }

  /// What a page shows at a point of the view, as ARGB. Nil beside the pages.
  func colorAt(_ point: CGPoint) -> Int? {
    guard bounds.contains(point), layout.page(at: point) != nil else { return nil }
    var dot: [UInt8] = [0, 0, 0, 0]
    guard let space = CGColorSpace(name: CGColorSpace.sRGB),
      let context = CGContext(
        data: &dot, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: space,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
    else { return nil }
    context.translateBy(x: -point.x, y: -point.y)
    layer.render(in: context)
    return 0xFF << 24 | Int(dot[0]) << 16 | Int(dot[1]) << 8 | Int(dot[2])
  }

  func clearPage(inkOnly: Bool) {
    if layout.pages.isEmpty { return }
    finishAction()
    text.commit()
    clearSelection()
    let id = layout.pages[layout.current].id
    let items = PageStore.shared.load(id)
    let left = inkOnly ? items.filter { !($0 is Stroke) } : []
    if left.count != items.count { edit(id, left) }
  }

  func tick(at point: CGPoint) {
    if #available(iOS 17.5, *) { UICanvasFeedbackGenerator(view: self).alignmentOccurred(at: point) }
  }

  // MARK: - Text

  func editText(page: Int, _ item: TextBox?, at p: CGPoint) { text.begin(page: page, item, at: p, tool.textStyle) }

  func textEditingChanged(_ active: Bool, _ style: TextStyle) {
    onTextEditing([
      "active": active, "color": Int(style.color), "fontSize": style.size, "font": Int(style.font), "bold": style.bold,
      "italic": style.italic, "align": Int(style.align), "background": Int(style.background),
    ])
    if active { return avoidKeyboard() }
    layout.bottomInset = zoom?.window.panel.height ?? 0
    anchorPage = layout.current
    settle(.zero)
  }

  /// In screen coordinates.
  private var keyboard = CGRect.null

  @objc private func keyboardMoved(_ note: Notification) {
    keyboard = note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect ?? .null
    avoidKeyboard()
  }

  func avoidKeyboard() {
    guard text.active, let window else { return }
    let board = keyboard.isNull ? .null : convert(keyboard, from: window.screen.coordinateSpace)
    // A floating keyboard can be moved out of the way.
    let covered = board.intersects(bounds) && board.maxY >= bounds.maxY - 1 ? bounds.maxY - board.minY : 0
    layout.bottomInset = max(covered, zoom?.window.panel.height ?? 0)
    let over = text.bottom + 24 - (bounds.height - layout.bottomInset)
    if over > 0 { animate(zoom: layout.zoom, x: layout.x, y: layout.y + over) }
  }

  // MARK: - Selection

  private func tile(of selection: Selection) -> PageTile? { tiles[layout.pages[selection.page].id] }

  func select(_ next: Selection) {
    clearSelection()
    selection = next
    showSelection()
    tile(of: next)?.overlay.addSublayer(next.layer)
    emitSelection()
  }

  func showSelection() {
    if let selection { selection.show(dp: 1 / layout.scale(selection.page), accent: accent) }
  }

  func clearSelection() {
    guard let selection else { return }
    self.selection = nil
    selection.layer.removeFromSuperlayer()
    putBack(selection)
    emitSelection()
  }

  /// Takes the selected items off the page while they are dragged.
  func lift(_ selection: Selection) {
    lifted = Set(selection.items.map(ObjectIdentifier.init))
    itemsHiddenChanged(selection.page)
    onSelectionChange(["active": false])
  }

  private func putBack(_ selection: Selection) {
    if lifted.isEmpty { return }
    lifted = []
    itemsHiddenChanged(selection.page, loose: selection.items)
  }

  func drop(_ selection: Selection, moved: Bool) {
    if moved {
      let old = selection.items
      selection.commitLive()
      lifted = []
      swap(layout.pages[selection.page].id, old, selection.items)
    } else { putBack(selection) }
    showSelection()
    emitSelection()
  }

  /// Replaces items one for one, keeping their stacking order.
  private func swap(_ pageId: String, _ old: [Item], _ new: [Item]) {
    let changes = Dictionary(uniqueKeysWithValues: zip(old.map(ObjectIdentifier.init), new))
    let loose = zip(old, new).filter { $0 !== $1 }.map(\.1)
    edit(pageId, PageStore.shared.load(pageId).map { changes[ObjectIdentifier($0)] ?? $0 }, loose: loose)
  }

  private func emitSelection() {
    guard let selection else { return onSelectionChange(["active": false]) }
    let viewport = layout.viewport(selection.page), corners = selection.liveFrame.map(viewport.toView)
    let xs = corners.map(\.x), ys = corners.map(\.y)
    guard let left = xs.min(), let right = xs.max(), let top = ys.min(), let bottom = ys.max() else { return }
    onSelectionChange([
      "active": true, "x": left, "y": top, "width": right - left, "height": bottom - top, "count": selection.items.count,
      "hasInk": selection.items.contains { $0 is Stroke }, "hasPicture": selection.items.contains { $0 is Picture },
      "resizing": selection.resizing,
    ])
  }

  func emptyTap(_ p: CGPoint) {
    clearSelection()
    onEmptyTap(["x": p.x, "y": p.y, "canPaste": !InkEditorView.clipboard.isEmpty])
  }

  func selectionAction(_ name: String, color: Int?) {
    guard let selection else { return }
    let id = layout.pages[selection.page].id, items = selection.items
    var others: [Item] {
      let picked = Set(items.map(ObjectIdentifier.init))
      return PageStore.shared.load(id).filter { !picked.contains(ObjectIdentifier($0)) }
    }
    still {
      switch name {
      case "copy": InkEditorView.clipboard = items; clearSelection()
      case "cut": InkEditorView.clipboard = items; edit(id, others); clearSelection()
      case "delete": edit(id, others); clearSelection()
      case "duplicate": add(items, to: selection.page, CGAffineTransform(translationX: 14, y: 14), resizing: selection.resizing)
      case "resize":
        selection.resizing = true
        showSelection()
        emitSelection()
      case "front": edit(id, others + items)
      case "back": edit(id, items + others)
      case "recolor":
        guard let color = color.map({ Int32(truncatingIfNeeded: $0) }) else { return }
        selection.items = items.map { ($0 as? Stroke)?.recolored(color) ?? ($0 as? TextBox)?.recolored(color) ?? $0 }
        swap(id, items, selection.items)
      default: clearSelection()
      }
    }
  }

  /// Adds moved copies and selects them. Copies are new objects, so pasting twice gives two separate things.
  private func add(_ items: [Item], to page: Int, _ m: CGAffineTransform, resizing: Bool) {
    let id = layout.pages[page].id, copies = items.map { $0.transformed(m) }
    edit(id, PageStore.shared.load(id) + copies, loose: copies)
    select(Selection(page: page, items: copies, resizing: resizing))
  }

  func paste(at point: CGPoint?) { insert(InkEditorView.clipboard, at: point, resizing: false) }

  /// Drops copied items or an element onto the page, centred on a view position or on the middle of the screen.
  func insert(_ items: [Item], at point: CGPoint? = nil, resizing: Bool) {
    if items.isEmpty || layout.pages.isEmpty { return }
    still {
      text.commit()
      clearSelection()
      let spot = point ?? CGPoint(x: bounds.midX, y: (bounds.height - layout.bottomInset) / 2)
      let target = layout.page(at: spot) ?? layout.current
      let spec = layout.pages[target], box = items.unionBounds(), at = layout.viewport(target).toPage(spot)
      let fit = min(1, spec.width * 0.95 / box.width, spec.height * 0.95 / box.height)
      let halfWidth = box.width * fit / 2, halfHeight = box.height * fit / 2
      let x = min(max(at.x, halfWidth), spec.width - halfWidth), y = min(max(at.y, halfHeight), spec.height - halfHeight)
      let m = CGAffineTransform(translationX: -box.midX, y: -box.midY)
        .concatenating(CGAffineTransform(scaleX: fit, y: fit))
        .concatenating(CGAffineTransform(translationX: x, y: y))
      add(items, to: target, m, resizing: resizing)
    }
  }

  func insertPicture(_ file: String, width: CGFloat, height: CGFloat) {
    guard layout.pages.indices.contains(layout.current), width > 0, height > 0 else { return }
    let scale = layout.pages[layout.current].width * 0.55 / max(width, height)
    let matrix = CGAffineTransform(scaleX: width * scale, y: height * scale)
    insert([Picture(file: file, aspect: Float(width / height), matrix: matrix)], resizing: true)
  }

  /// Puts text below the selection, or on the visible part of the page.
  func insertText(_ content: String) {
    let page = selection?.page ?? layout.current
    guard layout.pages.indices.contains(page), !content.allSatisfy(\.isWhitespace) else { return }
    still {
      text.commit()
      let spec = layout.pages[page], box = selection?.items.unionBounds()
      let x = min(max(box?.minX ?? 40, 12), spec.width - 120)
      let y = box.map { $0.maxY + 8 } ?? layout.viewport(page).toPage(CGPoint(x: 0, y: bounds.height * 0.35)).y
      let place = CGAffineTransform(translationX: x, y: min(max(y, 8), spec.height - 40))
      add([TextBox(text: content, style: tool.textStyle, width: Float(spec.width - x - 24), matrix: .identity)], to: page, place, resizing: false)
    }
  }

  var selectedItems: [Item] { selection?.items ?? [] }

  /// Picture of the selection on its paper, for sharing.
  func selectionSnapshot() throws -> CGImage? {
    guard let selection else { return nil }
    let spec = layout.pages[selection.page]
    let region = selection.items.unionBounds().insetBy(dx: -8, dy: -8).intersection(spec.bounds)
    if region.isEmpty { return nil }
    let scale = min(4, 2400 / max(region.width, region.height))
    return try Exporter.picture(PageStore.shared.load(spec.id), on: spec, region: region, scale: scale)
  }

  // MARK: - Zoom window

  private var advancing: DispatchWorkItem?

  private func setZoomWindow(_ open: Bool) {
    if open == (zoom != nil) { return }
    if !open {
      closeZoomWindow()
      return animate(zoom: layout.zoom, x: layout.x, y: min(layout.y, layout.maxY(layout.current)))
    }
    if layout.pages.isEmpty || layout.size.width == 0 { return }
    let page = layout.current, spec = layout.pages[page]
    let window = ZoomWindow(spec, page: page, centerY: layout.viewport(page).toPage(CGPoint(x: 0, y: bounds.height * 0.3)).y, view: layout.size)
    let panel = ZoomPanel(window, spec)
    zoom = panel
    layer.insertSublayer(panel.layer, above: pullBadge)
    layout.bottomInset = window.panel.height
    zoomWindowMoved()
  }

  private func closeZoomWindow() {
    advancing?.cancel()
    zoom?.layer.removeFromSuperlayer()
    zoom?.frame.removeFromSuperlayer()
    zoom = nil
    layout.bottomInset = 0
  }

  private func zoomWindowMoved() {
    guard let zoom else { return }
    let spec = layout.pages[zoom.window.page]
    zoom.show(spec, pixels: layout.pixels, accent: accent)
    refresh(spec.id)
    showZoomFrame()
  }

  /// The movable frame on the page.
  private func showZoomFrame() {
    guard let zoom else { return }
    let page = zoom.window.page, overlay = tiles[layout.pages[page].id]?.overlay
    zoom.showFrame(dp: 1 / layout.scale(page), accent: accent)
    if zoom.frame.superlayer !== overlay { overlay?.addSublayer(zoom.frame) }
  }

  func dragZoomBox(from: CGPoint, to: CGPoint, resizing: Bool) {
    guard let zoom else { return }
    let spec = layout.pages[zoom.window.page]
    if resizing { zoom.window.resize(spec, width: to.x - zoom.window.box.minX) } else {
      zoom.window.move(spec, by: CGPoint(x: to.x - from.x, y: to.y - from.y))
    }
    zoomWindowMoved()
  }

  /// Writing near the right edge of the zoom window moves it on.
  func strokeAdded(_ viewport: Viewport, _ stroke: Stroke) {
    guard let window = zoom?.window, viewport.left == window.viewport.left, stroke.bounds.maxX > window.advanceX else { return }
    later(&advancing, 0.65) { $0.zoomWindowStep("forward") }
  }

  func zoomWindowStep(_ direction: String) {
    guard let zoom else { return }
    if action != nil && direction == "forward" { return later(&advancing, 0.3) { $0.zoomWindowStep("forward") } }
    let page = zoom.window.page, spec = layout.pages[page]
    still {
      switch direction {
      case "back": zoom.window.back(spec)
      case "line": zoom.window.newLine(spec)
      default: zoom.window.forward(spec)
      }
      zoomWindowMoved()
    }
    // Keep the frame in the free area above the panel.
    let viewport = layout.viewport(page), panel = zoom.window.panel
    let top = viewport.toView(zoom.window.box.origin).y, bottom = top + zoom.window.box.height * viewport.scale
    if bottom > panel.minY - 12 || top < layout.barTop {
      let y = layout.y + (top + bottom) / 2 - (layout.barTop + panel.minY) / 2
      animate(zoom: layout.zoom, x: layout.x, y: min(max(y, layout.minY), layout.maxY(page)))
    }
  }

  /// Whether a touch lands on the frame: true to resize, false to move, nil for a miss.
  private func grabsZoomFrame(_ point: CGPoint) -> Bool? {
    guard let window = zoom?.window, !window.panel.contains(point) else { return nil }
    let viewport = layout.viewport(window.page), p = viewport.toPage(point)
    if hypot(p.x - window.box.maxX, p.y - window.box.maxY) < FrameLook.grab / viewport.scale { return true }
    return window.box.contains(p) ? false : nil
  }

  // MARK: - Camera

  private let motion = Motion()

  func goToPage(_ index: Int, animated: Bool) {
    guard layout.pages.indices.contains(index) else { return }
    finishAction()
    motion.stop()
    let x = layout.minX(index), y = layout.pageY(index)
    if animated && abs(index - layout.current) <= 2 { return animate(zoom: layout.zoom, x: x, y: y) }
    layout.x = x
    layout.y = y
    still { cameraMoved() }
  }

  private func animate(zoom: CGFloat, x: CGFloat, y: CGFloat) {
    let from = (zoom: layout.zoom, x: layout.x, y: layout.y)
    var passed = 0.0
    motion.run { [weak self] seconds in
      guard let self else { return false }
      passed += seconds
      let t = 1 - pow(1 - min(passed / 0.26, 1), 3.6)
      layout.zoom = from.zoom + (zoom - from.zoom) * t
      layout.x = from.x + (x - from.x) * t
      layout.y = from.y + (y - from.y) * t
      still { self.cameraMoved() }
      return t < 1
    }
  }

  /// Zooms around a point, ending in a resting position.
  private func animate(zoom: CGFloat, around focus: CGPoint) {
    var target = layout
    target.zoomAround(focus, zoom)
    target.clamp(target.current)
    animate(zoom: zoom, x: target.x, y: target.y)
  }

  private func fling(_ velocity: CGPoint, x: ClosedRange<CGFloat>, y: ClosedRange<CGFloat>) {
    var speed = CGPoint(x: -velocity.x, y: -velocity.y)
    motion.run { [weak self] seconds in
      guard let self else { return false }
      layout.x = min(max(layout.x + speed.x * seconds, x.lowerBound), x.upperBound)
      layout.y = min(max(layout.y + speed.y * seconds, y.lowerBound), y.upperBound)
      // The same friction as the system's own scrolling.
      let drag = pow(0.998, seconds * 1000)
      speed = CGPoint(x: speed.x * drag, y: speed.y * drag)
      still { self.cameraMoved() }
      let stuckX = layout.x == x.lowerBound || layout.x == x.upperBound, stuckY = layout.y == y.lowerBound || layout.y == y.upperBound
      return (!stuckX && abs(speed.x) > 12) || (!stuckY && abs(speed.y) > 12)
    }
  }

  /// Eases to a resting position after the fingers lift, or carries on with a fling.
  private func settle(_ v: CGPoint) {
    if layout.pages.isEmpty { return }
    let zoom = min(max(layout.zoom, layout.minZoom), InkEditorView.maxZoom)
    if zoom != layout.zoom { return animate(zoom: zoom, around: focus) }
    let from = layout.vertical ? 0 : min(max(anchorPage, 0), layout.pages.count - 1)
    let low = layout.minX(from), high = layout.maxX(from)
    var target = from
    if !layout.vertical {
      let push = bounds.width * 0.22
      if layout.x > high + push || (layout.x > high + 4 && v.x < -500) { target += 1 }
      if layout.x < low - push || (layout.x < low - 4 && v.x > 500) { target -= 1 }
      target = min(max(target, 0), layout.pages.count - 1)
    }
    let maxY = layout.maxY(target)
    let slow = hypot(v.x, v.y) < 200
    let y = layout.restY(target, layout.y)
    if target != from || !(low...high).contains(layout.x) || !(layout.minY...maxY).contains(layout.y) || (slow && y != layout.y) {
      let x = target < from ? layout.maxX(target) : target > from ? layout.minX(target) : min(max(layout.x, low), high)
      return animate(zoom: zoom, x: x, y: y)
    }
    if slow { return cameraMoved() }
    fling(v, x: low...high, y: layout.minY...maxY)
  }

  private func cameraMoved() {
    guard layout.size.width > 0, !layout.pages.isEmpty, window != nil else { return }
    let current = layout.current
    if current != page {
      page = current
      onPageChange(["index": current])
    }
    showTiles()
    drawPull()
    later(&sharpening, 0.08) { $0.sharpen() }
    text.place()
    showZoomFrame()
    if selection != nil {
      showSelection()
      later(&selectionSettling, 0.12) { if $0.action == nil && !$0.navigating { $0.emitSelection() } }
    }
  }

  private func showTiles() {
    let shown = layout.visible
    guard let first = shown.first, let last = shown.last else { return }
    let near = max(first - 1, 0)...min(last + 1, layout.pages.count - 1)
    let ids = Set(near.map { layout.pages[$0].id })
    for (id, tile) in tiles where !ids.contains(id) {
      tile.layer.removeFromSuperlayer()
      tiles[id] = nil
    }
    PageStore.shared.trim(keep: ids.union([zoom?.tile.spec.id].compactMap { $0 }))
    for i in near {
      let spec = layout.pages[i]
      var tile = tiles[spec.id]
      if tile?.spec != spec {
        tile?.layer.removeFromSuperlayer()
        let new = PageTile(spec)
        tiles[spec.id] = new
        layer.insertSublayer(new.layer, below: pullBadge)
        if let selection, selection.page == i { new.overlay.addSublayer(selection.layer) }
        tile = new
      }
      tile?.place(layout.frame(i), scale: layout.scale(i))
      tile?.setBase(scale: baseScale(i))
      refresh(spec.id)
    }
  }

  /// Pixels per page point of the whole-page picture.
  private func baseScale(_ i: Int) -> CGFloat {
    min(layout.size.width * layout.pixels, InkEditorView.maxBaseWidth) / layout.pages[i].width
  }

  private var sharpening: DispatchWorkItem?
  private var selectionSettling: DispatchWorkItem?

  /// Runs `work` once this was not called again for `delay` seconds.
  private func later(_ item: inout DispatchWorkItem?, _ delay: TimeInterval, _ work: @escaping (InkEditorView) -> Void) {
    item?.cancel()
    let next = DispatchWorkItem { [weak self] in
      guard let self, window != nil else { return }
      still { work(self) }
    }
    item = next
    DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: next)
  }

  /// Draws the visible part of each page at the current zoom once the camera rests.
  private func sharpen() {
    if !layout.pages.isEmpty {
      let page = layout.current, corner = layout.viewport(page).toPage(.zero)
      onRest(["page": page, "x": corner.x, "y": corner.y, "zoom": layout.zoom])
    }
    let shown = Set(layout.visible)
    for (i, spec) in layout.pages.enumerated() {
      guard let tile = tiles[spec.id] else { continue }
      let scale = layout.scale(i) * layout.pixels
      let viewport = layout.viewport(i), corner = viewport.toPage(CGPoint(x: bounds.maxX, y: bounds.maxY))
      let origin = viewport.toPage(.zero)
      let view = CGRect(x: origin.x, y: origin.y, width: corner.x - origin.x, height: corner.y - origin.y).intersection(spec.bounds)
      if !shown.contains(i) || view.isEmpty || scale <= baseScale(i) * 1.02 { tile.setDetail(nil); continue }
      if tile.hasDetail(for: view, scale: scale) { continue }
      let region = view.insetBy(dx: -view.width * 0.2, dy: -view.height * 0.2).intersection(spec.bounds)
      tile.setDetail(PageTile.Detail(region: region, scale: scale))
    }
  }

  // MARK: - Touch

  private var action: Action?
  private var actionTouch: UITouch?
  private var actionStarted: TimeInterval = 0
  /// Fingers that pan and zoom. Palms and the drawing touch are not in here.
  private var down: [UITouch] = []
  private var navigating = false
  private var anchorPage = 0
  private var focus = CGPoint.zero
  private var span: CGFloat = 0
  private var velocity = VelocityTracker()
  private var lastPenTime: TimeInterval = 0
  private var penSeen = false
  private var fingers = 0
  private var travelled: CGFloat = 0
  /// The touch only closed the text field.
  private var swallow = false
  private var downTime: TimeInterval = 0
  private var lastTapTime: TimeInterval = 0

  /// A mouse or trackpad draws too, but has no pressure.
  private func isPen(_ touch: UITouch) -> Bool { touch.type == .pencil || touch.type == .indirectPointer }

  override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
    still {
      if text.active {
        text.commit()
        swallow = true
      }
      if !swallow { for touch in touches.sorted(by: { $0.timestamp < $1.timestamp }) { began(touch, event) } }
    }
  }

  override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
    still {
      if let actionTouch, touches.contains(actionTouch) { feed(actionTouch, event) }
      guard navigating, touches.contains(where: down.contains) else { return }
      // A palm lands small and spreads out, so it can only be told apart after a moment.
      if down.contains(where: { $0.majorRadius > InkEditorView.palmRadius }) {
        down = []
        return endNavigation(.zero)
      }
      navigate()
    }
  }

  override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) {
    still { for touch in touches { ended(touch, event) } }
    stopSwallowing(event)
  }

  private func stopSwallowing(_ event: UIEvent?) {
    if event?.touches(for: self)?.allSatisfy({ $0.phase == .ended || $0.phase == .cancelled }) != false { swallow = false }
  }

  /// The system took the touch away, usually a palm or an edge swipe.
  override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) {
    still {
      if let actionTouch, touches.contains(actionTouch) { dropAction() }
      let before = down.count
      down.removeAll(where: touches.contains)
      if navigating && down.count < before {
        if down.isEmpty { endNavigation(.zero) } else { trackFingers() }
      }
    }
    stopSwallowing(event)
  }

  private func began(_ touch: UITouch, _ event: UIEvent?) {
    if action == nil && down.isEmpty {
      motion.stop()
      travelled = 0
      downTime = touch.timestamp
      fingers = 0
    }
    if isPen(touch) {
      if !penSeen && touch.type == .pencil { penSeen = true; onStylus() }
      lastPenTime = touch.timestamp
      // The pen always wins: drop whatever a resting hand had started.
      dropAction()
      if navigating {
        down = []
        navigating = false
        layout.clamp(layout.current)
        cameraMoved()
      }
      if canDraw { return startAction(touch, event) }
      return startNavigation(touch)
    }
    if let action {
      // Keep drawing if this is a palm; switch to pan and zoom if a second finger joins right away.
      guard let first = actionTouch, !isPen(first), action.isTentative(age: touch.timestamp - actionStarted) else { return }
      dropAction()
      startNavigation(first)
      return startNavigation(touch)
    }
    if touch.timestamp - lastPenTime < InkEditorView.palmSeconds || touch.majorRadius > InkEditorView.palmRadius { return }
    let point = touch.location(in: self)
    if !navigating && canDraw && (fingerDraws || touchesOverlay(point)) { startAction(touch, event) } else { startNavigation(touch) }
  }

  private var canDraw: Bool { tool.type != "hand" }

  /// The zoom window, its frame and selections always work with a finger.
  private func touchesOverlay(_ point: CGPoint) -> Bool {
    if zoom?.window.panel.contains(point) == true || grabsZoomFrame(point) != nil { return true }
    guard let selection else { return false }
    let viewport = layout.viewport(selection.page)
    return selection.grab(viewport.toPage(point), dp: 1 / viewport.scale) != nil
  }

  private func startAction(_ touch: UITouch, _ event: UIEvent?) {
    let point = touch.location(in: self), inPanel = zoom?.window.panel.contains(point) == true
    guard let viewport = inPanel ? zoom?.window.viewport : layout.page(at: point).map(layout.viewport) else {
      clearSelection()
      return startNavigation(touch)
    }
    let held = selection?.page == viewport.page ? selection?.grab(viewport.toPage(point), dp: 1 / viewport.scale) : nil
    let next: Action
    if held == nil { clearSelection() }
    if let resizing = grabsZoomFrame(point) {
      next = ZoomBoxAction(self, viewport, resizing: resizing)
    } else if let selection, let held {
      next = TransformAction(self, viewport, selection, held)
    } else {
      switch tool.type {
      case "eraser": next = EraseAction(self, viewport, tool)
      case "lasso": next = LassoAction(self, viewport, tool)
      case "laser": next = LaserAction(self, viewport, tool)
      case "text", "picture": next = TapAction(self, viewport, tool)
      default: next = InkAction(self, viewport, tool, hasPressure: touch.type == .pencil)
      }
    }
    advancing?.cancel()
    action = next
    actionTouch = touch
    actionStarted = touch.timestamp
    let page = tiles[next.pageId], panel = zoom?.window.page == viewport.page ? zoom?.tile : nil
    next.tile = inPanel ? panel : page
    next.tile?.overlay.addSublayer(next.layer)
    if next is InkAction, let other = inPanel ? page : panel {
      let mirror = CALayer()
      next.mirror = mirror
      next.mirrorTile = other
      other.overlay.addSublayer(mirror)
    }
    feed(touch, event)
  }

  private func feed(_ touch: UITouch, _ event: UIEvent?) {
    guard let action else { return }
    // Fast pen samples arrive in batches; using all of them is what keeps curves round.
    let samples = event?.coalescedTouches(for: touch) ?? [touch]
    for sample in samples.isEmpty ? [touch] : samples {
      action.move(action.viewport.toPage(sample.preciseLocation(in: self)), pressure: pressure(sample), time: sample.timestamp * 1000)
    }
    if isPen(touch) { lastPenTime = touch.timestamp }
    let predicted = event?.predictedTouches(for: touch)?.last?.preciseLocation(in: self)
    action.refresh(predicted: predicted.map(action.viewport.toPage))
  }

  /// 0 to 1, with an everyday touch near the middle. Apple counts that as a force of 1 out of about 4.
  private func pressure(_ touch: UITouch) -> Float {
    touch.maximumPossibleForce > 0 ? Float(sqrt(touch.force / touch.maximumPossibleForce)) : 0.5
  }

  private func ended(_ touch: UITouch, _ event: UIEvent?) {
    if touch == actionTouch {
      feed(touch, event)
      return finishAction()
    }
    guard navigating, let index = down.firstIndex(of: touch) else { return }
    down.remove(at: index)
    if !down.isEmpty { return trackFingers() }
    if travelled < InkEditorView.slop && touch.timestamp - downTime < 0.26 {
      endNavigation(.zero)
      return tapped(touch)
    }
    endNavigation(velocity.velocity(at: touch.timestamp))
  }

  /// Ends the gesture and keeps its result.
  private func finishAction() {
    guard let action else { return }
    self.action = nil
    actionTouch = nil
    action.layer.removeFromSuperlayer()
    action.mirror?.removeFromSuperlayer()
    action.end()
  }

  private func dropAction() {
    guard let action else { return }
    self.action = nil
    actionTouch = nil
    action.layer.removeFromSuperlayer()
    action.mirror?.removeFromSuperlayer()
    action.cancel()
  }

  func fade(_ laser: CALayer, on page: Int) {
    tiles[layout.pages[page].id]?.overlay.addSublayer(laser)
    CATransaction.begin()
    CATransaction.setCompletionBlock { laser.removeFromSuperlayer() }
    let fade = CABasicAnimation(keyPath: "opacity")
    fade.fromValue = 1
    fade.toValue = 0
    fade.duration = 0.7
    laser.opacity = 0
    laser.add(fade, forKey: "fade")
    CATransaction.commit()
  }

  private func tapped(_ touch: UITouch) {
    switch fingers {
    case 1:
      // With a stylus around, one finger scrolls, but its taps still place text and pick pictures.
      if selection != nil { return clearSelection() }
      if tool.type == "text" || tool.type == "picture" { return tapWithTool(touch.location(in: self)) }
      let double = touch.timestamp - lastTapTime < 0.3
      lastTapTime = double ? 0 : touch.timestamp
      if double { animate(zoom: layout.zoom > 1.05 ? 1 : 2.2, around: touch.location(in: self)) } else if tool.type == "hand" { onTap() }
    case 2: undo()
    case 3: redo()
    default: break
    }
  }

  private func tapWithTool(_ point: CGPoint) {
    guard let page = layout.page(at: point) else { return }
    let viewport = layout.viewport(page), tap = TapAction(self, viewport, tool)
    tap.move(viewport.toPage(point), pressure: 1, time: 0)
    tap.end()
  }

  private func startNavigation(_ touch: UITouch) {
    down.append(touch)
    fingers = max(fingers, down.count)
    if !navigating {
      navigating = true
      anchorPage = layout.current
      layout.startPan()
      velocity = VelocityTracker()
      if selection != nil { onSelectionChange(["active": false]) }
    }
    trackFingers()
  }

  /// Remembers where the fingers are, so the next move is measured from here.
  private func trackFingers() {
    let points = down.map { $0.location(in: self) }, n = CGFloat(points.count)
    if points.isEmpty { return }
    focus = CGPoint(x: points.reduce(0) { $0 + $1.x } / n, y: points.reduce(0) { $0 + $1.y } / n)
    span = points.count > 1 ? points.reduce(0) { $0 + hypot($1.x - focus.x, $1.y - focus.y) } / n : 0
  }

  private func navigate() {
    let old = focus, oldSpan = span
    trackFingers()
    let dx = focus.x - old.x, dy = focus.y - old.y
    velocity.add(CGPoint(x: dx, y: dy), at: down.map(\.timestamp).max() ?? 0)
    travelled += hypot(dx, dy) + abs(span - oldSpan)
    // Hold still until it is clearly not a tap, so two-finger undo does not nudge the page.
    if travelled < InkEditorView.slop || layout.pages.isEmpty { return }
    if down.count > 1 && oldSpan > 20 && span > 0 {
      var next = layout.zoom * span / oldSpan
      if next < layout.minZoom || next > InkEditorView.maxZoom { next = layout.zoom * (1 + (span / oldSpan - 1) * 0.3) }
      layout.zoomAround(focus, min(max(next, layout.minZoom * 0.7), InkEditorView.maxZoom * 1.2))
    }
    let last = layout.pages.count - 1, page = layout.vertical ? 0 : min(max(anchorPage, 0), last)
    let low = layout.vertical || page == 0 ? layout.minX(page) : -.infinity
    let high = layout.vertical || page == last ? layout.maxX(page) : .infinity
    let maxY = layout.maxY(page)
    layout.x -= (layout.x < low && dx > 0) || (layout.x > high && dx < 0) ? dx * 0.4 : dx
    layout.y -= (layout.y < layout.minY && dy > 0) || (layout.y > maxY && dy < 0) ? dy * 0.4 : dy
    // Sideways wobble while scrolling a page that already fits is just noise.
    if layout.vertical && layout.zoom <= 1.001 && down.count == 1 { layout.x = 0 }
    if !layout.vertical && maxY == layout.minY { layout.y = maxY }
    cameraMoved()
  }

  private func endNavigation(_ velocity: CGPoint) {
    let pulled = pull >= 1
    navigating = false
    drawPull()
    if pulled { onPullPastEnd() }
    settle(velocity)
  }

  // MARK: - Pull past the end

  private let pullBadge: CAShapeLayer = {
    let badge = CAShapeLayer(), plus = CAShapeLayer(), lines = CGMutablePath()
    badge.path = CGPath(ellipseIn: CGRect(x: -22, y: -22, width: 44, height: 44), transform: nil)
    lines.addLines(between: [CGPoint(x: -9, y: 0), CGPoint(x: 9, y: 0)])
    lines.addLines(between: [CGPoint(x: 0, y: -9), CGPoint(x: 0, y: 9)])
    plus.path = lines
    plus.strokeColor = CGColor(gray: 1, alpha: 1)
    plus.lineWidth = 2.5
    plus.lineCap = .round
    badge.addSublayer(plus)
    badge.isHidden = true
    return badge
  }()

  /// How far the user has pulled beyond the last page, 0 to 1. At 1 letting go adds a page.
  private var pull: CGFloat {
    if !navigating || layout.pages.isEmpty || tool.type == "hand" { return 0 }
    let last = layout.pages.count - 1
    let over = layout.vertical ? layout.y - layout.maxY(last) : layout.x - layout.maxX(last)
    return min(max(over / InkEditorView.pullDistance, 0), 1)
  }

  private func drawPull() {
    let pull = pull
    pullBadge.isHidden = pull <= 0.05
    if pullBadge.isHidden { return }
    let end = layout.frame(layout.pages.count - 1)
    pullBadge.position = layout.vertical
      ? CGPoint(x: bounds.midX, y: min(bounds.maxY - layout.barBottom - 34, end.maxY + 34))
      : CGPoint(x: min(bounds.maxX - 34, end.maxX + 34), y: bounds.midY)
    pullBadge.fillColor = accent
    pullBadge.opacity = Float(pull >= 1 ? 1 : 0.35 + 0.3 * pull)
    pullBadge.setAffineTransform(CGAffineTransform(scaleX: 0.6 + 0.4 * pull, y: 0.6 + 0.4 * pull))
  }
}
