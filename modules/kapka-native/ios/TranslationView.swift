import ExpoModulesCore
import SwiftUI
import Translation

/// Apple's translator works only inside a mounted SwiftUI view, so the app places this one, one point high, on the screen that translates.
@available(iOS 18.0, *)
private struct TranslationHost: View {
  let request: [String: String]
  let emit: ([String: String]) -> Void
  @State private var configuration: TranslationSession.Configuration?

  private func report(_ status: String, _ text: String = "") {
    guard !Task.isCancelled else { return }
    emit(["id": request["id"] ?? "", "status": status, "text": text])
  }

  var body: some View {
    Color.clear
      .task(id: request["id"]) {
        #if targetEnvironment(simulator)
        // The framework needs a real phone.
        report("unavailable")
        #else
        let source = Locale.Language(identifier: request["source"] ?? "")
        let target = Locale.Language(identifier: request["target"] ?? "")
        switch await LanguageAvailability().status(from: source, to: target) {
        case .installed:
          configuration = .init(source: source, target: target)
        case .supported:
          if NetworkKind.shared.value == "none" { return report("wifi_required") }
          report("downloading")
          configuration = .init(source: source, target: target)
        default:
          report("unavailable")
        }
        #endif
      }
      .translationTask(configuration) { session in
        do {
          // Shows Apple's own question about the language pack when it is missing.
          try await session.prepareTranslation()
        } catch {
          return report("model_needed")
        }
        do {
          report("ready", try await session.translate(request["text"] ?? "").targetText)
        } catch {
          report("error")
        }
      }
  }
}

final class KapkaTranslationView: ExpoView {
  let onResult = EventDispatcher()
  private var host: UIViewController?
  private var request: [String: String] = [:]

  func setRequest(_ value: [String: String]) {
    guard value != request else { return }
    request = value
    if window != nil { mountHost() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { removeHost() } else { mountHost() }
  }

  private func removeHost() {
    host?.willMove(toParent: nil)
    host?.view.removeFromSuperview()
    host?.removeFromParent()
    host = nil
  }

  private func mountHost() {
    removeHost()
    guard let id = request["id"], !id.isEmpty else { return }
    guard #available(iOS 18.0, *) else {
      onResult(["id": id, "status": "unavailable", "text": ""])
      return
    }
    var responder: UIResponder? = self
    while responder != nil && !(responder is UIViewController) { responder = responder?.next }
    guard let parent = responder as? UIViewController else {
      onResult(["id": id, "status": "error", "text": ""])
      return
    }
    let controller = UIHostingController(rootView: TranslationHost(request: request) { [weak self] result in
      guard self?.request["id"] == result["id"] else { return }
      self?.onResult(result)
    })
    controller.view.backgroundColor = .clear
    parent.addChild(controller)
    addSubview(controller.view)
    controller.view.frame = bounds
    controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    controller.didMove(toParent: parent)
    host = controller
  }
}
