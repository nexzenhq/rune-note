import UIKit

/// Measures where iPadOS draws the close, minimise and resize buttons over a resized window: how much of a header's
/// left side they take, and how far down their middle is. JS lines its headers up with them, see `WindowControlsSpace.tsx`.
@available(iOS 26.0, *)
final class WindowControls: UIView {
  /// Both 0 when there are no buttons.
  struct Place: Equatable {
    var width: CGFloat = 0
    /// From the top of the window.
    var middle: CGFloat = 0
  }

  private var changed: (Place) -> Void = { _ in }
  private var place = Place()

  static func watch(_ changed: @escaping (Place) -> Void) {
    let windows = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first { $0.rootViewController != nil } }
    for window in windows {
      window.subviews.forEach { ($0 as? WindowControls)?.removeFromSuperview() }
      WindowControls().attach(to: window, changed)
    }
  }

  /// Covers the window except for the buttons' side and the strip they are in, so it is laid out again whenever either of them changes.
  private func attach(to window: UIWindow, _ changed: @escaping (Place) -> Void) {
    self.changed = changed
    isHidden = true
    isUserInteractionEnabled = false
    translatesAutoresizingMaskIntoConstraints = false
    window.insertSubview(self, at: 0)
    NSLayoutConstraint.activate([
      leftAnchor.constraint(equalTo: window.layoutGuide(for: .safeArea(cornerAdaptation: .horizontal)).leftAnchor),
      rightAnchor.constraint(equalTo: window.rightAnchor),
      topAnchor.constraint(equalTo: window.layoutGuide(for: .safeArea(cornerAdaptation: .vertical)).topAnchor),
      bottomAnchor.constraint(equalTo: window.bottomAnchor),
    ])
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard let window else { return }
    // A window that fills the screen hides the buttons, but UIKit still reports room for them.
    let full = window.bounds.size == window.screen.bounds.size
    let width = frame.minX - window.safeAreaInsets.left
    let next = full || width <= 0 ? Place() : Place(width: width, middle: (window.safeAreaInsets.top + frame.minY) / 2)
    if next == place { return }
    place = next
    changed(next)
  }
}
