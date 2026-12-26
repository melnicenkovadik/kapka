import UIKit

/// The same gesture that undoes typing, so it also comes from the menu of the Simulator.
enum ShakeWatch {
  static var onShake: (() -> Void)?
}

extension UIWindow {
  open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
    super.motionEnded(motion, with: event)
    if motion == .motionShake { ShakeWatch.onShake?() }
  }
}
