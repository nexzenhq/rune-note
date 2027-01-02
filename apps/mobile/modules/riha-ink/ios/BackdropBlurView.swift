import ExpoModulesCore
import UIKit

/// Shows the app behind a menu or a header, out of focus.
final class BackdropBlurView: ExpoView {
  private let blur = UIVisualEffectView(effect: nil)
  private var animator: UIViewPropertyAnimator?
  private let fadeMask = FadeView()

  /// How much of the bottom goes from blurred to sharp, in points. Of the top when `upwards`.
  var fade = 0.0 { didSet { blur.mask = fade > 0 ? fadeMask : nil; setNeedsLayout() } }

  var upwards = false { didSet { fadeMask.upwards = upwards } }

  /// In points, the same number as a blur in CSS and Figma.
  var strength = 7.7 { didSet { if strength != oldValue { restart() } } }

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    // The light and dark blurs differ in strength. Always the same one, as the menu brings its own colour.
    blur.overrideUserInterfaceStyle = .light
    addSubview(blur)
    // iOS finishes paused animations while the app is away, which would leave the blur at full strength.
    NotificationCenter.default.addObserver(self, selector: #selector(restart), name: UIApplication.willEnterForegroundNotification, object: nil)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    blur.frame = bounds
    fadeMask.frame = bounds
    fadeMask.start = bounds.height > 0 ? 1 - fade / bounds.height : 0
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    restart()
  }

  @objc private func restart() {
    animator?.stopAnimation(true)
    animator = nil
    blur.effect = nil
    // While the menu is being opened iOS skips animations, and the blur would jump to full strength.
    DispatchQueue.main.async { [weak self] in self?.start() }
  }

  /// The system's blur is 30 points strong. Stopping on the way there gives a softer one.
  private func start() {
    guard window != nil, animator == nil else { return }
    let animator = UIViewPropertyAnimator(duration: 1, curve: .linear) { [blur] in blur.effect = UIBlurEffect(style: .regular) }
    animator.pausesOnCompletion = true
    animator.fractionComplete = strength / 30
    self.animator = animator
    // The first view blurs, the others tint what is behind the menu.
    blur.subviews.dropFirst().forEach { $0.isHidden = true }
  }

  deinit { animator?.stopAnimation(true) }
}

private final class FadeView: UIView {
  override static var layerClass: AnyClass { CAGradientLayer.self }

  var upwards = false {
    didSet {
      (layer as? CAGradientLayer)?.startPoint = CGPoint(x: 0.5, y: upwards ? 1 : 0)
      (layer as? CAGradientLayer)?.endPoint = CGPoint(x: 0.5, y: upwards ? 0 : 1)
    }
  }
  /// Where it starts to fade, from 0 at the top to 1 at the bottom. The other way around when `upwards`.
  var start = 0.0 {
    didSet {
      let steps = Self.ease.indices.map { start + (1 - start) * Double($0) / Double(Self.ease.count - 1) }
      (layer as? CAGradientLayer)?.locations = steps.map { NSNumber(value: $0) }
    }
  }
  /// Starts and ends slowly, as an even fade shows an edge at both ends. The same curve as the tint in EdgeFade.tsx.
  private static let ease = (0...10).map { step in
    let at = Double(step) / 10
    return 1 - at * at * (3 - 2 * at)
  }

  override init(frame: CGRect) {
    super.init(frame: frame)
    (layer as? CAGradientLayer)?.colors = Self.ease.map { UIColor.black.withAlphaComponent($0).cgColor }
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}
