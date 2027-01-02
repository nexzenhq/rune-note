import ExpoModulesCore
import UIKit

/// An icon from `icons.ts` in one view. As SVG each one took about five views, which was the slowest part of opening a note.
final class IconView: ExpoView {
  /// Only used on the main thread. Never more than the app has icons.
  private static var ready: [String: [IconShape]] = [:]

  /// In the format of `scripts/icons.ts`.
  var shapes = "" { didSet { if shapes != oldValue { setNeedsDisplay() } } }
  var color = UIColor.black { didSet { if color != oldValue { setNeedsDisplay() } } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isOpaque = false
    contentMode = .redraw
  }

  override func draw(_ rect: CGRect) {
    guard let context = UIGraphicsGetCurrentContext() else { return }
    let drawn = IconView.ready[shapes] ?? IconShape.all(shapes)
    IconView.ready[shapes] = drawn
    let scale = min(bounds.width, bounds.height) / 24
    context.scaleBy(x: scale, y: scale)
    context.setLineWidth(1.5)
    context.setLineCap(.round)
    context.setLineJoin(.round)
    for shape in drawn {
      let paint = shape.half ? color.withAlphaComponent(color.cgColor.alpha * 0.5) : color
      context.addPath(shape.path)
      if shape.stroke {
        context.setStrokeColor(paint.cgColor)
        context.strokePath()
      } else {
        context.setFillColor(paint.cgColor)
        context.fillPath(using: shape.evenOdd ? .evenOdd : .winding)
      }
    }
  }
}
