import CoreGraphics
import Foundation

/// Maps view positions to one page and back. Fixed for the length of a gesture.
struct Viewport {
  let page: Int
  let scale: CGFloat
  let left: CGFloat
  let top: CGFloat

  func toPage(_ p: CGPoint) -> CGPoint { CGPoint(x: (p.x - left) / scale, y: (p.y - top) / scale) }
  func toView(_ p: CGPoint) -> CGPoint { CGPoint(x: left + p.x * scale, y: top + p.y * scale) }
}

/// Where every page sits and what part is on screen. At zoom 1 a page is as wide as the view.
/// Vertical mode is one long scroll; horizontal mode gives each page its own slot.
/// A port of PageLayout.kt; keep them alike.
struct PageLayout {
  var pages: [PageSpec] = [] { didSet { measure() } }
  private(set) var size = CGSize.zero
  var vertical = true
  var zoom: CGFloat = 1
  var x: CGFloat = 0
  var y: CGFloat = 0
  /// Pixels per view point. Pages land on whole pixels, so cached pictures stay sharp.
  var pixels: CGFloat = 2
  /// Space the keyboard or the zoom window covers, so the end of a note can still scroll into view.
  var bottomInset: CGFloat = 0
  /// Space that toolbars floating over the view cover. In vertical mode the first page starts at the top of
  /// the view, under the toolbar, and can be pulled down clear of it, unless pages are `centered`. In horizontal
  /// mode pages sit in between.
  private(set) var barTop: CGFloat = 0
  private(set) var barBottom: CGFloat = 0
  /// In vertical mode, whether a page shorter than the view rests in the middle of it, for phones. The middle of the
  /// view and not of the free part, so the page stays put when toolbars come and go.
  private(set) var centered = false
  /// Whether the page can be pulled clear of the toolbar, as set by `startPan`.
  private var pullable = true
  private let gap: CGFloat = 14

  /// Page heights at zoom 1, summed. `offsets[i]` is where page i starts.
  private var offsets: [CGFloat] = [0]

  mutating func resize(_ size: CGSize) {
    self.size = size
    measure()
  }

  /// Only a pull that starts at the top clears the toolbar, so scrolling back up stops there.
  mutating func startPan() { pullable = y < 1 }

  /// In horizontal mode a page resting at the top moves along with the bar above it.
  mutating func setBars(top: CGFloat, bottom: CGFloat, centered: Bool = false) {
    let atTop = !vertical && y <= minY
    barTop = top
    barBottom = bottom
    self.centered = centered
    if atTop { y = minY }
  }

  private mutating func measure() {
    offsets = [0]
    for i in pages.indices { offsets.append(offsets[i] + pages[i].height * base(i)) }
  }

  func base(_ i: Int) -> CGFloat { size.width / pages[i].width }
  func scale(_ i: Int) -> CGFloat { base(i) * zoom }
  private func pageHeight(_ i: Int) -> CGFloat { pages[i].height * scale(i) }
  private var pageWidth: CGFloat { size.width * zoom }
  private var slot: CGFloat { max(pageWidth, size.width) + gap }
  /// Height of the view that toolbars leave free.
  private var freeHeight: CGFloat { size.height - barTop - barBottom }
  private var contentHeight: CGFloat { offsets[pages.count] * zoom + gap * CGFloat(max(0, pages.count - 1)) }

  /// Small enough to see one whole page, or half size when scrolling vertically.
  var minZoom: CGFloat {
    guard size.width > 0, let tallest = pages.indices.map({ pages[$0].height * base($0) }).max() else { return 1 }
    let whole = min(1, freeHeight / tallest)
    return vertical ? min(whole, 0.5) : whole
  }

  private func snap(_ value: CGFloat) -> CGFloat { (value * pixels).rounded() / pixels }

  /// Space above page i when it rests in vertical mode.
  private func lead(_ i: Int) -> CGFloat {
    if centered { return max(barTop, (size.height - pageHeight(i)) / 2) }
    return barTop > 0 ? 0 : max(0, (freeHeight - contentHeight) / 2)
  }

  func left(_ i: Int) -> CGFloat {
    snap((vertical ? 0 : CGFloat(i) * slot) + max(0, (size.width - pageWidth) / 2) - x)
  }

  func top(_ i: Int) -> CGFloat {
    snap(
      vertical
        ? offsets[i] * zoom + gap * CGFloat(i) + lead(0) - y
        : max(0, (freeHeight - pageHeight(i)) / 2) - y
    )
  }

  func frame(_ i: Int) -> CGRect { CGRect(x: left(i), y: top(i), width: pageWidth, height: pageHeight(i)) }
  func viewport(_ i: Int) -> Viewport { Viewport(page: i, scale: scale(i), left: left(i), top: top(i)) }

  func minX(_ page: Int) -> CGFloat { vertical ? 0 : CGFloat(page) * slot }
  func maxX(_ page: Int) -> CGFloat { minX(page) + max(0, pageWidth - size.width) }
  var minY: CGFloat { vertical && (centered || !pullable) ? 0 : -barTop }
  func maxY(_ page: Int) -> CGFloat {
    let end = (vertical ? contentHeight : pageHeight(page)) - size.height + max(bottomInset, barBottom)
    if !vertical { return max(minY, end) }
    // Far enough for the last page to rest in the middle as well.
    return centered ? max(restingY(pages.count - 1), end + lead(0)) : max(0, end)
  }

  /// Scroll offset in vertical mode that leaves `lead` above page i.
  private func restingY(_ i: Int) -> CGFloat {
    pages.isEmpty ? 0 : max(0, offsets[i] * zoom + gap * CGFloat(i) + lead(0) - lead(i))
  }

  /// Where the page comes to rest near `y`. Pulled down, it ends up clear of the toolbar or back at the top.
  func restY(_ page: Int, _ y: CGFloat) -> CGFloat {
    let near = min(max(y, minY), maxY(page))
    return !vertical || near >= 0 ? near : near < minY / 2 ? minY : 0
  }

  mutating func clamp(_ page: Int) {
    x = min(max(x, minX(page)), maxX(page))
    y = restY(page, y)
  }

  /// Scroll offset that puts page i where it rests: at the top of the view, in the middle or below the toolbar.
  func pageY(_ i: Int) -> CGFloat {
    vertical ? min(restingY(i), maxY(i)) : minY
  }

  var current: Int {
    if pages.isEmpty { return 0 }
    if !vertical { return min(max(Int((x + size.width / 2) / slot), 0), pages.count - 1) }
    return nearest(CGPoint(x: size.width / 2, y: size.height / 2))
  }

  func isVisible(_ i: Int) -> Bool { frame(i).intersects(CGRect(origin: .zero, size: size)) }
  var visible: [Int] { pages.indices.filter(isVisible) }

  /// Page under a view point, or nil when the point is between or outside pages.
  func page(at p: CGPoint) -> Int? { visible.first { frame($0).contains(p) } }

  private func nearest(_ p: CGPoint) -> Int {
    func distance(_ i: Int) -> CGFloat {
      let f = frame(i)
      return max(0, f.minX - p.x, p.x - f.maxX) + max(0, f.minY - p.y, p.y - f.maxY)
    }
    return visible.min { distance($0) < distance($1) } ?? 0
  }

  /// Puts a spot of page i, in points, at the top left of the view.
  mutating func show(_ i: Int, at spot: CGPoint, zoom: CGFloat) {
    self.zoom = max(zoom, minZoom)
    x = minX(i)
    y = pageY(i)
    x += left(i) + spot.x * scale(i)
    // A centered page that showed its top goes back to the middle.
    if !vertical || !centered || spot.y > 0 { y += top(i) + spot.y * scale(i) }
    clamp(i)
    // A note always opens at the top, also when it was left pulled down.
    if vertical { y = max(0, y) }
  }

  /// Zooms while keeping the paper under `focus` in place.
  mutating func zoomAround(_ focus: CGPoint, _ next: CGFloat) {
    if pages.isEmpty { return }
    let page = nearest(focus)
    let paper = viewport(page).toPage(focus)
    zoom = next
    x += left(page) + paper.x * scale(page) - focus.x
    y += top(page) + paper.y * scale(page) - focus.y
  }
}
