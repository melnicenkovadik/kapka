import CryptoKit
import ExpoModulesCore
import NaturalLanguage
import Speech
import StoreKit
import Translation
import UIKit
import Vision
#if canImport(FoundationModels)
import FoundationModels
#endif

final class ImageUnreadableException: GenericException<String> {
  override var reason: String { "The image could not be read: \(param)" }
}

final class ModelUnavailableException: GenericException<String> {
  override var reason: String { "The on-device model is unavailable: \(param)" }
}

public class KapkaNativeModule: Module {
  /// Only the main queue touches it.
  private static var held = UIBackgroundTaskIdentifier.invalid
  private static func holdOn() {
    guard held == .invalid else { return }
    // Not ending it in time closes the app.
    held = UIApplication.shared.beginBackgroundTask { letGo() }
  }
  private static func letGo() {
    guard held != .invalid else { return }
    UIApplication.shared.endBackgroundTask(held)
    held = .invalid
  }

  public func definition() -> ModuleDefinition {
    Name("KapkaNative")
    Events("onEditMenu", "onModelFetch", "onShake")

    OnCreate {
      _ = NetworkKind.shared
      EditMenu.onPick = { [weak self] action, range in
        self?.sendEvent("onEditMenu", ["action": action, "from": range.location, "to": range.location + range.length])
      }
      ShakeWatch.onShake = { [weak self] in self?.sendEvent("onShake") }
      ModelFetcher.shared.onEvent = { [weak self] event in self?.sendEvent("onModelFetch", event) }
      DispatchQueue.main.async { EditMenu.install() }
    }

    Function("startModelFetch") { (id: String, urls: [URL], total: Double, mayUseMobile: Bool) in
      ModelFetcher.shared.start(id: id, urls: urls, total: Int64(total), mayUseMobile: mayUseMobile)
    }

    Function("modelFetched") { (id: String) -> Double in Double(ModelFetcher.shared.have(id)) }

    Function("stopModelFetch") { (id: String, forget: Bool) in
      ModelFetcher.shared.stop(id: id, forget: forget)
    }

    // React Native measures inside a sheet from the sheet's own corner, and iOS also shrinks the sheet a little.
    AsyncFunction("frameOnScreen") { (tag: Int) -> [String: Double]? in
      guard let view = self.appContext?.findView(withTag: tag, ofType: UIView.self), view.window != nil else { return nil }
      let frame = view.convert(view.bounds, to: nil)
      return ["x": frame.minX, "y": frame.minY, "w": frame.width, "h": frame.height]
    }.runOnQueue(.main)

    Function("setEditMenu") { (translate: String, ask: String) in
      DispatchQueue.main.async {
        EditMenu.titles = [("translate", translate, "translate"), ("ask", ask, "drop")]
      }
    }

    Constant("memoryBytes") { Double(ProcessInfo.processInfo.physicalMemory) }

    Function("takeQuickAction") { () -> String? in
      QuickActionKeeper.pending.withLock { id in
        defer { id = nil }
        return id
      }
    }

    Function("holdOn") { DispatchQueue.main.async { Self.holdOn() } }
    Function("letGo") { DispatchQueue.main.async { Self.letGo() } }

    // Signed by the App Store, so the server needs no word of the app. What was bought goes before the free days.
    AsyncFunction("purchaseProof") { () async -> String? in
      var proof: String?
      for await result in StoreKit.Transaction.currentEntitlements {
        guard case .verified(let purchase) = result, purchase.productID.hasPrefix("kapka_pro_") else { continue }
        if proof == nil || purchase.productID != "kapka_pro_trial" { proof = result.jwsRepresentation }
      }
      return proof
    }

    Function("networkKind") { () -> String in NetworkKind.shared.value }

    // The speech library answers "installed" for every language Apple knows, and then the sound goes to Apple's servers.
    Function("hearsOnDevice") { (locale: String) -> Bool in
      SFSpeechRecognizer(locale: Locale(identifier: locale))?.supportsOnDeviceRecognition ?? false
    }

    Function("detectLanguage") { (text: String) -> String? in
      NLLanguageRecognizer.dominantLanguage(for: text)?.rawValue
    }

    Function("languageName") { (code: String, locale: String) -> String? in
      Locale(identifier: locale).localizedString(forIdentifier: code)
    }

    /// Read in pieces: a model is far bigger than the memory of the app.
    AsyncFunction("sha256") { (uri: URL) -> String in
      let file = try FileHandle(forReadingFrom: uri)
      defer { try? file.close() }
      var hash = SHA256()
      while try autoreleasepool(invoking: {
        guard let data = try file.read(upToCount: 4 << 20), !data.isEmpty else { return false }
        hash.update(data: data)
        return true
      }) {}
      return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }

    /// Apple rejects apps that put files they can download again into the person's backup.
    Function("excludeFromBackup") { (uri: URL) in
      var url = uri
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try url.setResourceValues(values)
    }

    AsyncFunction("translationLanguages") { () async -> [String] in
      guard #available(iOS 18.0, *) else { return [] }
      return await LanguageAvailability().supportedLanguages.map(\.minimalIdentifier)
    }

    View(KapkaTranslationView.self) {
      Events("onResult")
      Prop("request") { (view: KapkaTranslationView, value: [String: String]) in view.setRequest(value) }
    }

    AsyncFunction("recognizeText") { (uri: URL, languages: [String]) -> String in
      guard let image = UIImage(contentsOfFile: uri.path), let cgImage = image.cgImage else {
        throw ImageUnreadableException(uri.lastPathComponent)
      }
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.usesLanguageCorrection = true
      // WHY: an unsupported code makes the whole request fail, so only supported ones are passed.
      let supported = try request.supportedRecognitionLanguages()
      let wanted = languages.filter { supported.contains($0) }
      if !wanted.isEmpty { request.recognitionLanguages = wanted }
      let handler = VNImageRequestHandler(
        cgImage: cgImage, orientation: Self.orientation(image.imageOrientation))
      try handler.perform([request])
      return (request.results ?? [])
        .compactMap { $0.topCandidates(1).first?.string }
        .joined(separator: "\n")
    }

    // TODO[APPLE-FM]: Apple's own model, not offered (new iPhones only, no Ukrainian). Nothing calls these two.
    Function("languageModelStatus") { () -> String in
      Self.modelStatus()
    }

    AsyncFunction("generate") { (instructions: String, prompt: String) async throws -> String in
      let status = Self.modelStatus()
      guard status == "available" else { throw ModelUnavailableException(status) }
      #if canImport(FoundationModels)
      if #available(iOS 26.0, *) {
        let session = LanguageModelSession(instructions: instructions)
        return try await session.respond(to: prompt).content
      }
      #endif
      throw ModelUnavailableException("unsupported")
    }
  }

  private static func modelStatus() -> String {
    #if canImport(FoundationModels)
    if #available(iOS 26.0, *) {
      switch SystemLanguageModel.default.availability {
      case .available: return "available"
      case .unavailable(.deviceNotEligible): return "deviceNotEligible"
      case .unavailable(.appleIntelligenceNotEnabled): return "notEnabled"
      case .unavailable(.modelNotReady): return "notReady"
      case .unavailable: return "unsupported"
      }
    }
    #endif
    return "unsupported"
  }

  private static func orientation(_ value: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch value {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}
