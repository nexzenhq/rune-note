import CoreGraphics
import Foundation

/// One shape of an icon from `icons.ts`, in the format of `scripts/icons.ts`, on a grid of 24 by 24.
struct IconShape {
  let path: CGPath
  let stroke: Bool
  let evenOdd: Bool
  /// The fainter part of a duotone icon.
  let half: Bool

  /// Shapes are separated by `|`.
  static func all(_ text: String) -> [IconShape] { text.split(separator: "|").map { IconShape($0) } }

  private init(_ text: Substring) {
    stroke = text.first == "s"
    evenOdd = text.first == "e"
    let rest = text.dropFirst()
    half = rest.first == "2"
    path = IconShape.path(half ? rest.dropFirst() : rest)
  }

  /// The script only lets these commands through, all with absolute positions.
  private static func path(_ text: Substring) -> CGPath {
    let path = CGMutablePath()
    var command: Character = "M"
    var numbers: [CGFloat] = []
    var number = ""

    func endNumber() {
      guard let value = Double(number) else { return }
      numbers.append(value)
      number = ""
      let at = path.isEmpty ? .zero : path.currentPoint
      switch (command, numbers.count) {
      case ("M", 2): path.move(to: CGPoint(x: numbers[0], y: numbers[1]))
      case ("L", 2): path.addLine(to: CGPoint(x: numbers[0], y: numbers[1]))
      case ("H", 1): path.addLine(to: CGPoint(x: numbers[0], y: at.y))
      case ("V", 1): path.addLine(to: CGPoint(x: at.x, y: numbers[0]))
      case ("C", 6):
        path.addCurve(
          to: CGPoint(x: numbers[4], y: numbers[5]),
          control1: CGPoint(x: numbers[0], y: numbers[1]), control2: CGPoint(x: numbers[2], y: numbers[3]))
      default: return
      }
      numbers = []
    }

    for character in text {
      switch character {
      case "0"..."9", ".": number.append(character)
      case "-": endNumber(); number = "-"
      case " ": endNumber()
      default:
        endNumber()
        command = character
        if character == "Z" { path.closeSubpath() }
      }
    }
    endNumber()
    return path
  }
}
