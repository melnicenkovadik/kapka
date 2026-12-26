import ExpoModulesCore
import UIKit
import os

/// Keeps the quick action that opened the app until JavaScript is there to ask for it.
/// WHY: with scenes iOS hands a cold-start action over before the bundle runs, and expo-quick-actions drops it.
public final class QuickActionKeeper: ExpoAppDelegateSubscriber {
  static let pending = OSAllocatedUnfairLock<String?>(initialState: nil)

  public func application(_ application: UIApplication, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
    let id = shortcutItem.type
    Self.pending.withLock { $0 = id }
    completionHandler(true)
  }
}
