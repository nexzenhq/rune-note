import CoreGraphics
import CryptoKit
import XCTest

@testable import RihaInkCore

final class CoreTests: XCTestCase {
  /// The Kotlin tests open the same files. If this fails, notes stop moving between iPad and Android.
  func testSharedPageFilesOpenAndSaveUnchanged() throws {
    let fixtures = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
      .appendingPathComponent("../../fixtures").standardized
    func open(_ name: String) throws -> [Item] {
      let data = try Data(contentsOf: fixtures.appendingPathComponent("\(name).ink"))
      let items = try PageFile.decode(data)
      XCTAssertEqual(PageFile.encode(items), data)
      return items
    }
    let page = try open("page-v1")
    XCTAssertEqual((page[0] as? Stroke)?.pts, [10, 20, 1.5, 0, 60, 24, 1.75, 8, 110, 20, 1.25, 16])
    XCTAssertEqual((page[1] as? RihaInkCore.Picture)?.file, "photo.jpg")
    XCTAssertEqual((page[2] as? TextBox)?.text, "Héllo ✏️")
    XCTAssertEqual((page[3] as? Stroke)?.fill, 0x40FF_D15C)
    let pencil = try XCTUnwrap(open("page-v2")[1] as? Stroke)
    XCTAssertEqual(pencil.pen, .pencil)
    XCTAssertEqual(pencil.nib, 1.125)
    XCTAssertEqual(pencil.pts, [10, 140, 1, 0, 90, 150, 1.25, 8])
  }

  func testDamagedAndNewerFilesAreRefused() throws {
    let good = PageFile.encode([stroke(length: 10)])
    for size in 0..<good.count { XCTAssertThrowsError(try PageFile.decode(good.prefix(size))) }
    var newer = good
    newer[7] = 3
    XCTAssertThrowsError(try PageFile.decode(newer))
  }

  func testPagesSurviveARestartAndUnreadableOnesAreSetAside() throws {
    let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: root) }
    func open() -> PageStore {
      let store = PageStore()
      store.start(files: root, cache: root)
      return store
    }
    let store = open()
    store.set("a", [stroke(length: 10)]) {}
    try store.copy(from: "a", to: "b")
    XCTAssertEqual(open().load("a").count, 1)
    XCTAssertEqual(open().load("b").count, 1)

    let file = try store.file("a")
    try Data("not ink".utf8).write(to: file)
    let next = open()
    XCTAssertTrue(next.load("a").isEmpty)
    next.set("a", [stroke(length: 5)]) {}
    next.flush()
    XCTAssertEqual(try Data(contentsOf: file.appendingPathExtension("unreadable")), Data("not ink".utf8))
  }

  func testPageIdsCannotLeaveTheFolder() {
    for id in ["", "..", "../a", "a\\b"] { XCTAssertThrowsError(try PageStore().file(id)) }
  }

  private func stroke(length: Int) -> Stroke {
    Stroke(pen: .fountain, color: -1, pts: (0...length).flatMap { [Float($0), 0, 1, 0] })
  }

  func testEraserCutsAStrokeInTwoAtItsEdge() throws {
    let pieces = try XCTUnwrap(Eraser.cut(stroke(length: 100).pts, 50, 0, 10, minFragment: 0.4))
    XCTAssertEqual(pieces.count, 2)
    XCTAssertEqual(pieces[0][pieces[0].count - inkStride], 39.5, accuracy: 0.05)
    XCTAssertEqual(pieces[1][0], 60.5, accuracy: 0.05)
    XCTAssertEqual(Eraser.cut([0, 0, 1, 0, 100, 0, 1, 0], 50, 0, 5, minFragment: 0.4)?.count, 2)
    XCTAssertNil(Eraser.cut(stroke(length: 100).pts, 50, 30, 10, minFragment: 0.4))
  }

  func testStabilizerCalmsShakeButKeepsBothEnds() {
    func shake(_ amount: Float) -> Float {
      var b = StrokeBuilder(PenSpec(pen: .ball, color: 0, width: 1, stabilization: amount), hasPressure: false)
      for i in 0...100 { b.add(x: Float(i), y: i % 2 == 0 ? 1 : -1, pressure: 0.5, time: Double(i * 4), minGap: 0) }
      let p = b.points(finished: false)
      XCTAssertEqual(p[0], 0, accuracy: 0.001)
      XCTAssertEqual(p[p.count - inkStride], 100, accuracy: 0.001)
      return (20...80).map { abs(p[$0 * inkStride + 1]) }.max()!
    }
    XCTAssertLessThan(shake(1), 0.05)
    XCTAssertLessThanOrEqual(shake(1), shake(0))
  }

  /// Discs and ribbons must wind the same way, or their overlaps turn into holes.
  func testStrokeOutlinesHaveNoHoles() {
    let bent: [Float] = [0, 0, 10, 0, 50, 0, 10, 0, 50, 50, 10, 0, 0, 50, 10, 0]
    let line = StrokeGeometry.paths(bent, constantWidth: false, polyline: false, nib: 0)[0].line
    for x in stride(from: -4.0, through: 53, by: 1) {
      XCTAssertTrue(line.contains(CGPoint(x: x, y: 0.5), using: .winding), "hole at \(x)")
    }
    for y in stride(from: 0.0, through: 50, by: 1) {
      XCTAssertTrue(line.contains(CGPoint(x: 50.5, y: y), using: .winding), "hole at \(y)")
    }
  }

  func testPencilDarkensOnlyWhereItGoesOverItself() throws {
    /// The darkest pixel of a pencil line through `points`.
    func darkest(_ points: [CGPoint]) throws -> UInt8 {
      let line = Stroke(pen: .pencil, color: -0x100_0000, pts: points.flatMap { [Float($0.x), Float($0.y), 6, 0] }, nib: 6)
      let c = try XCTUnwrap(Raster.context(width: 400, height: 400))
      // Not whole pixels per grain tile, so tiles that overlap where they meet would show too.
      c.scaleBy(x: 3.9, y: 3.9)
      PageRenderer.draw(c, [line], clip: CGRect(x: 0, y: 0, width: 100, height: 100))
      let bytes = try XCTUnwrap(c.data).assumingMemoryBound(to: UInt8.self)
      return stride(from: 3, to: c.bytesPerRow * c.height, by: 4).map { bytes[$0] }.max() ?? 0
    }
    // The line and its core in the thickest grain.
    let once = UInt8((255 * (1 - (1 - Pencil.lineAlpha) * (1 - Pencil.coreAlpha))).rounded()) + 1
    let there = stride(from: 20.0, through: 80, by: 2).map { CGPoint(x: $0, y: 50) }
    XCTAssertLessThanOrEqual(try darkest(there), once)
    XCTAssertGreaterThan(try darkest(there + there.reversed().dropFirst()), once + 15)
    // Nearly a full circle, so it has joints between passes but never meets itself.
    let round = stride(from: 0.0, through: 5.5, by: 0.05).map { CGPoint(x: 50 + 30 * cos($0), y: 50 + 30 * sin($0)) }
    XCTAssertLessThanOrEqual(try darkest(round), once)
  }

  /// Passes go to the page while the stroke is still being drawn, so they must be final by then.
  func testSettledPassesStayAsTheyAre() {
    // Wide ink in tight swings: long tapers, and many points skipped when looking for turns.
    for (width, swing) in [(Float(10), 30), (30, 60)] {
      var builder = StrokeBuilder(PenSpec(pen: .pencil, color: 0, width: width, stabilization: 0.6, tipSharpness: 1), hasPressure: true)
      var early: [(points: [Float], turns: [Int])] = []
      for i in 0..<400 {
        builder.add(x: abs(Float(i % swing - swing / 2)) * 2, y: Float(i) * 0.1, pressure: 0.5, time: Double(i) * 4, minGap: 0.1)
        let points = builder.points(finished: false), settled = Array(points.prefix(builder.settled(points) * inkStride))
        early.append((settled, StrokeGeometry.turnarounds(settled, width)))
      }
      let points = builder.points(finished: false), turns = StrokeGeometry.turnarounds(points, width)
      XCTAssertGreaterThan(early.last?.turns.count ?? 0, 2)
      XCTAssertNil(early.firstIndex { !points.starts(with: $0.points) }, "a point moved, width \(width)")
      XCTAssertNil(early.firstIndex { !turns.starts(with: $0.turns) }, "a turn moved, width \(width)")
      // Looking from any pass on finds the same ones after it.
      XCTAssertEqual(StrokeGeometry.turnarounds(points, width, from: turns[0]), Array(turns.dropFirst()))
    }
  }

  func testNotesReopenWhereTheyWereLeft() {
    var left = PageLayout()
    left.pages = Array(repeating: PageSpec(id: "p"), count: 5)
    left.resize(CGSize(width: 800, height: 1000))
    left.zoom = 1.7
    left.x = 210
    left.y = 4321
    let page = left.current, corner = left.viewport(page).toPage(.zero)

    var again = PageLayout()
    again.pages = left.pages
    again.resize(left.size)
    again.show(page, at: corner, zoom: left.zoom)
    XCTAssertEqual(again.x, left.x, accuracy: 0.51)
    XCTAssertEqual(again.y, left.y, accuracy: 0.51)
    XCTAssertEqual(again.current, page)
  }

  private func underToolbars(vertical: Bool, _ count: Int) -> PageLayout {
    var layout = PageLayout()
    layout.vertical = vertical
    layout.pages = Array(repeating: PageSpec(id: "p"), count: count)
    layout.resize(CGSize(width: 800, height: 1000))
    layout.setBars(top: 60, bottom: 80)
    return layout
  }

  func testNotesStartUnderAFloatingToolbarAndCanBePulledClear() {
    for (count, zoom) in [(1, 1), (1, 0.5), (3, 1), (3, 0.5)] as [(Int, CGFloat)] {
      var layout = underToolbars(vertical: true, count)
      layout.zoom = zoom
      XCTAssertEqual(layout.top(0), 0)
      layout.y = -20
      layout.clamp(0)
      XCTAssertEqual(layout.top(0), 0)
      layout.y = -50
      layout.clamp(0)
      XCTAssertEqual(layout.top(0), 60)
      layout.show(0, at: CGPoint(x: 0, y: -60 / layout.scale(0)), zoom: zoom)
      XCTAssertEqual(layout.top(0), 0)
    }
  }

  func testScrollingBackUpStopsAtTheTop() {
    var layout = underToolbars(vertical: true, 3)
    layout.y = 700
    layout.startPan()
    layout.y = -50
    layout.clamp(0)
    XCTAssertEqual(layout.top(0), 0)
    layout.startPan()
    layout.y = -50
    layout.clamp(0)
    XCTAssertEqual(layout.top(0), 60)
  }

  func testPagesRestInTheMiddleOfAPhone() {
    for count in [1, 3] {
      var layout = PageLayout()
      layout.pages = Array(repeating: PageSpec(id: "p"), count: count)
      layout.resize(CGSize(width: 400, height: 900))
      layout.setBars(top: 100, bottom: 80, centered: true)
      let middle = (900 - layout.pages[0].height * layout.scale(0)) / 2
      for i in layout.pages.indices {
        layout.y = layout.pageY(i)
        layout.clamp(i)
        XCTAssertEqual(layout.top(i), middle, accuracy: 1)
        // Toolbars coming and going leave it there, and so does opening the note again.
        layout.setBars(top: 100, bottom: 130, centered: true)
        layout.clamp(i)
        XCTAssertEqual(layout.top(i), middle, accuracy: 1)
        layout.show(i, at: CGPoint(x: 0, y: -middle / layout.scale(i)), zoom: 1)
        XCTAssertEqual(layout.top(i), middle, accuracy: 1)
      }
      // Too tall to fit, it starts below the toolbar.
      layout.zoom = 3
      layout.y = -50
      layout.clamp(0)
      XCTAssertEqual(layout.top(0), 100)
    }
  }

  func testTheLastPageEndsClearOfTheBottomToolbar() {
    for vertical in [true, false] {
      var layout = underToolbars(vertical: vertical, 3)
      layout.y = 1e6
      layout.clamp(2)
      XCTAssertEqual(layout.frame(2).maxY, 1000 - 80, accuracy: 1)
    }
  }

  func testSinglePagesSitBetweenFloatingToolbars() {
    var layout = underToolbars(vertical: false, 3)
    XCTAssertEqual(layout.top(0), 60)
    layout.y = layout.pageY(0)
    layout.setBars(top: 0, bottom: 0)
    XCTAssertEqual(layout.top(0), 0)
  }

  func testZoomKeepsThePaperUnderTheFingers() {
    var layout = PageLayout()
    layout.pages = Array(repeating: PageSpec(id: "p"), count: 3)
    layout.resize(CGSize(width: 800, height: 1000))
    layout.y = 700
    let focus = CGPoint(x: 300, y: 400)
    let before = layout.viewport(layout.page(at: focus)!)
    layout.zoomAround(focus, 2)
    let after = layout.viewport(before.page)
    XCTAssertEqual(after.toPage(focus).x, before.toPage(focus).x, accuracy: 1)
    XCTAssertEqual(after.toPage(focus).y, before.toPage(focus).y, accuracy: 1)
  }

  func testTextIsAsWideAsItsLongestLine() {
    let style = TextStyle(color: -1, size: 16)
    let one = TextLayout.extent("Hello there", style, width: 400)
    XCTAssertEqual(one.lines, 1)
    // Boxes are saved this wide, so the text must still fit on its line.
    XCTAssertEqual(TextLayout.extent("Hello there", style, width: one.width + 3).lines, 1)
    XCTAssertEqual(TextLayout.extent("Hello\nthere", style, width: 400).lines, 2)
    XCTAssertEqual(TextLayout.extent("Hello there", style, width: one.width * 0.7).lines, 2)
    XCTAssertGreaterThan(TextLayout.height("Hello\nthere", style, width: 400), TextLayout.height("Hello", style, width: 400) * 1.7)
  }

  /// Live ink shows the grain at exact places, so finished ink may not round them to whole pixels.
  func testGrainStaysInPlaceAcrossThePage() throws {
    // A tile is 89.5 pixels wide here, so the grain falls on the same pixels again every second tile.
    let scale: CGFloat = 89.5 / Pencil.tileSize
    func pixels(movedBy tiles: (x: CGFloat, y: CGFloat)) throws -> Data {
      let x = tiles.x * Pencil.tileSize, y = tiles.y * Pencil.tileSize
      let line = Stroke(
        pen: .pencil, color: -0x100_0000,
        pts: [Float(x) + 12, Float(y) + 20, 16, 0, Float(x) + 70, Float(y) + 50, 16, 0], shape: true, nib: 16
      )
      let page = try Exporter.picture([line], on: nil, region: PageSpec().bounds, scale: scale)
      let part = try XCTUnwrap(page.cropping(to: CGRect(x: x * scale, y: y * scale, width: 240, height: 180)))
      let copy = try XCTUnwrap(Raster.context(width: part.width, height: part.height))
      copy.draw(part, in: CGRect(x: 0, y: 0, width: part.width, height: part.height))
      return Data(bytes: try XCTUnwrap(copy.data), count: copy.bytesPerRow * copy.height)
    }
    let corner = try pixels(movedBy: (0, 0))
    XCTAssertTrue(corner.contains { $0 != 0 })
    let far = try pixels(movedBy: (14, 20))
    // One step is rounding. Grain that is out of place differs by dozens.
    XCTAssertLessThanOrEqual(zip(corner, far).map { abs(Int($0) - Int($1)) }.max() ?? 255, 1)
  }

  func testGrainMatchesAndroid() {
    // Of what Pencil.grain() returns in Kotlin.
    let hash = SHA256.hash(data: Data(Pencil.grain)).map { String(format: "%02x", $0) }.joined()
    XCTAssertEqual(hash, "82d453f7474878f28845def15d7df3d0210ad2e8ce7ddcc210e9c316d93270ca")
  }
}
