import UIKit

/// Adds "Translate" and "Ask Kapka" to the menu iOS shows over selected text in the note.
/// WHY the runtime: React Native owns the text view's delegate and offers no way to change this menu.
enum EditMenu {
  static let fieldId = "note-body"
  static var titles: [(id: String, title: String, symbol: String)] = []
  static var onPick: ((_ action: String, _ range: NSRange) -> Void)?

  /// Must run before the first text view appears: UIKit asks the delegate once what it can do.
  static func install() {
    let selector = #selector(UITextViewDelegate.textView(_:editMenuForTextIn:suggestedActions:))
    guard let adapter = NSClassFromString("RCTBackedTextViewDelegateAdapter"),
      class_getInstanceMethod(adapter, selector) == nil
    else { return }
    let block: @convention(block) (AnyObject, UITextView, NSRange, [UIMenuElement]) -> UIMenu? = { _, view, range, suggested in
      menu(view, range, suggested)
    }
    class_addMethod(adapter, selector, imp_implementationWithBlock(block), "@@:@{_NSRange=QQ}@")
  }

  private static func menu(_ view: UITextView, _ range: NSRange, _ suggested: [UIMenuElement]) -> UIMenu? {
    guard range.length > 0, isNote(view) else { return nil }
    let own = titles.map { item in
      UIAction(title: item.title, image: UIImage(systemName: item.symbol)) { _ in onPick?(item.id, range) }
    }
    let rest = suggested.map(withoutSystemTranslate)
    return UIMenu(children: rest.prefix(1) + [UIMenu(options: .displayInline, children: own)] + rest.dropFirst())
  }

  private static func isNote(_ view: UIView) -> Bool {
    var current: UIView? = view
    // The identifier sits on the React view, one or two levels above the text view.
    for _ in 0..<4 {
      if current?.accessibilityIdentifier == fieldId { return true }
      current = current?.superview
    }
    return false
  }

  /// Two items called "Translate" would only confuse.
  private static func withoutSystemTranslate(_ element: UIMenuElement) -> UIMenuElement {
    guard let menu = element as? UIMenu else { return element }
    return menu.replacingChildren(menu.children.compactMap { child in
      if let command = child as? UICommand, NSStringFromSelector(command.action).hasPrefix("_translate") { return nil }
      return withoutSystemTranslate(child)
    })
  }
}
