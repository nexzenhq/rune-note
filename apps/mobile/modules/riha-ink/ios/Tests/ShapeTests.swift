import Foundation
import XCTest

@testable import RihaInkCore

/// The same drawings as in InkMathTest.kt, down to the shake of the hand, so both platforms see the same shapes.
final class ShapeTests: XCTestCase {
  private var random = KotlinRandom(seed: 3)
  private func wobble() -> Float { (random.nextFloat() - 0.5) * 2.4 }

  /// Walks along corners the way a hand would, with a little shake.
  private func sketch(_ xy: Float...) -> [Point] { sketch(xy) }
  private func sketch(_ xy: [Float]) -> [Point] {
    (1..<xy.count / 2).flatMap { i in
      (0..<40).map { k in
        let t = Float(k) / 40
        let x = xy[i * 2 - 2] + (xy[i * 2] - xy[i * 2 - 2]) * t + wobble()
        return Point(x, xy[i * 2 - 1] + (xy[i * 2 + 1] - xy[i * 2 - 1]) * t + wobble())
      }
    }
  }

  private func round(_ rx: Double, _ ry: Double) -> [Point] {
    (0..<100).map { i in
      let t = 2 * Double.pi * Double(i) / 97, x = Float(200 + rx * cos(t)) + wobble()
      return Point(x, Float(200 + ry * sin(t)) + wobble())
    }
  }

  /// A closed outline given by angle, sketched from `start` all the way round.
  private func outline(_ start: Double, _ at: (Double) -> (Double, Double)) -> [Point] {
    (0..<140).map { i in
      let (u, v) = at(start + 2 * .pi * Double(i) / 138), x = Float(u * 90 + 200) + wobble()
      return Point(x, Float(v * 90 + 200) + wobble())
    }
  }

  private func kind(_ p: [Point]) -> Shape.Kind? { ShapeRecognizer.recognize(p)?.kind }

  func testReadsIcons() {
    let shapes = IconShape.all("e2M2 3L10 3V9H2Z|sM1 1C2 2 3 3 4.5 -6")
    XCTAssertEqual(shapes.count, 2)
    XCTAssertEqual(shapes[0].path.boundingBoxOfPath, CGRect(x: 2, y: 3, width: 8, height: 6))
    XCTAssertTrue(shapes[0].evenOdd && shapes[0].half && !shapes[0].stroke)
    XCTAssertEqual(shapes[1].path.currentPoint, CGPoint(x: 4.5, y: -6))
    XCTAssertTrue(shapes[1].stroke && !shapes[1].half)
  }

  func testRecognizesHandDrawnShapes() {
    XCTAssertEqual(kind(sketch(0, 0, 200, 90)), .line)
    XCTAssertEqual(kind(sketch(0, 0, 180, 4, 178, 100, 2, 98, 1, 3)), .rectangle)
    XCTAssertEqual(kind(sketch(100, 0, 200, 160, 0, 158, 98, 4)), .triangle)
    XCTAssertEqual(kind(round(80, 80)), .ellipse)
    XCTAssertEqual(kind(round(130, 60)), .ellipse)
    XCTAssertEqual(kind(sketch(0, 0, 100, 100, 200, 0)), .polyline)
  }

  func testHeartsAreHeartsWhereverTheyStart() {
    for dip in [0.7, 1, 1.2] {
      for start in [0, 1, Double.pi, 4.5] {
        XCTAssertEqual(kind(outline(start) { t in
          (pow(sin(t), 3), -(13 * cos(t) - 5 * dip * cos(2 * t) - 2 * dip * cos(3 * t) - dip * cos(4 * t)) / 16)
        }), .heart, "dip \(dip), start \(start)")
      }
    }
  }

  func testRecognizesCurvyAndPointyShapes() {
    XCTAssertEqual(kind(outline(0) { t in (sin(t) * pow(sin(t / 2), 2) * 0.7, -cos(t)) }), .drop)
    XCTAssertEqual(kind(outline(1) { t in (cos(t), 0.9 * sin(t) * cos(t)) }), .infinity)
    XCTAssertEqual(kind(sketch((0..<11).flatMap { i -> [Float] in
      let a = -Double.pi / 2 + Double(i) * .pi / 5, r: Double = i % 2 == 0 ? 100 : 44
      return [Float(200 + r * cos(a)), Float(200 + r * sin(a))]
    })), .star)
    XCTAssertEqual(kind(sketch(70, 0, 130, 0, 130, 70, 200, 70, 200, 130, 130, 130, 130, 200, 70, 200, 70, 130, 0, 130, 0, 70, 70, 70, 70, 0)), .cross)
    XCTAssertEqual(kind(sketch(0, 100, 200, 100, 160, 70, 200, 100, 160, 130)), .arrow)
  }

  func testUnknownOutlinesKeepTheirForm() throws {
    XCTAssertEqual(kind(outline(0) { t in
      let r = 1 + 0.2 * abs(sin(3.5 * t))
      return (r * cos(t), 0.7 * r * sin(t))
    }), .freeform)
    // A house is five corners, but not an even pentagon.
    let house = try XCTUnwrap(ShapeRecognizer.recognize(sketch(100, 0, 180, 70, 180, 200, 20, 200, 20, 70, 98, 2)))
    XCTAssertEqual(house.kind, .polygon)
    let xs = house.points.map(\.x)
    XCTAssertEqual(xs.max()! - xs.min()!, 160, accuracy: 6)
  }

  func testSmoothBendsBecomeArcsButScribblesDoNot() {
    func wave(_ turns: Float) -> [Point] {
      (0..<120).map { i in
        let phase = Double(Float(i * 2 + 1) / 240 * turns) * .pi
        return Point(Float(i * 2), 60 * Float(sin(phase)) + wobble())
      }
    }
    XCTAssertEqual(kind(wave(1)), .arc)
    XCTAssertEqual(kind(wave(7)), .curve)
  }

  func testLinesSnapLevelUnlessTheyWereJoined() throws {
    let joined = try XCTUnwrap(ShapeRecognizer.line(Point(0, 0), Point(198, 4), target: Point(200, 5)).points.last)
    XCTAssertEqual(joined, Point(200, 5))
    let level = try XCTUnwrap(ShapeRecognizer.recognize(sketch(0, 0, 200, 6))).points
    XCTAssertEqual(level[0].y, level[level.count - 1].y)
  }
}
