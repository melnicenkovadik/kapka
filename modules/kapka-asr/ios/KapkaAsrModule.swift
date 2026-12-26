import ExpoModulesCore
import os

struct AsrOptions: Record {
  @Field var language: String?
  @Field var mayDiffer = false
  @Field var vadPath: URL?
  @Field var lidPath: URL?
}

public class KapkaAsrModule: Module {
  /// One job at a time: two recognitions at once would only share the same cores and double the memory.
  private let queue = DispatchQueue(label: "app.kapka.asr", qos: .userInitiated)
  /// WHY: Expo runs an async function later, on a queue. With one serial queue for every call `cancel` stays behind the
  /// jobs it has to stop, and does not wait for them.
  private let calls = DispatchQueue(label: "app.kapka.asr.calls", qos: .userInitiated)
  /// Goes up with every cancel; a job that started under an older number stops.
  private let round = OSAllocatedUnfairLock(initialState: 0)
  /// Touched only on `queue`.
  private var stream: AsrStream?

  public func definition() -> ModuleDefinition {
    Name("KapkaAsr")
    Events("onPartial", "onStreamError")

    OnDestroy { self.cancel() }

    AsyncFunction("cancel") { self.cancel() }.runOnQueue(calls)

    AsyncFunction("unpackModel") { (path: URL, promise: Promise) in
      self.run(promise) { _ in try AsrFiles.unpacked(path).absoluteString }
    }.runOnQueue(calls)

    AsyncFunction("transcribeFile") { (modelPath: URL, audioPath: URL, options: AsrOptions, promise: Promise) in
      self.run(promise) { isCancelled in
        Self.value(try AsrEngine.transcribe(
          model: modelPath, audio: audioPath, language: options.language, mayDiffer: options.mayDiffer,
          vad: options.vadPath, lid: options.lidPath, isCancelled: isCancelled))
      }
    }.runOnQueue(calls)

    AsyncFunction("startStream") { (modelPath: URL, options: AsrOptions, promise: Promise) in
      self.run(promise) { _ in
        guard let language = options.language else {
          throw AsrError(.languageRequired, "Live recognition starts before there is sound to guess the language from")
        }
        self.stream = nil
        self.stream = try AsrStream(models: AsrModels(model: modelPath, vad: options.vadPath), language: language)
        return nil
      }
    }.runOnQueue(calls)

    // WHY: not async. The samples live in JavaScript memory, so they are copied before the call returns.
    Function("feed") { (samples: Float32Array) in
      let copy = (0..<samples.length).map { samples[$0] }
      self.queue.async {
        do {
          guard let text = try self.stream?.feed(copy) else { return }
          self.sendEvent("onPartial", ["settled": text.settled, "live": text.live])
        } catch {
          self.stream = nil
          self.sendEvent("onStreamError", ["code": Self.exception(error).code])
        }
      }
    }

    AsyncFunction("finishStream") { (promise: Promise) in
      self.run(promise) { _ in
        guard let stream = self.stream else { throw AsrError(.streamState, "No live recognition is running") }
        self.stream = nil
        return Self.value(try stream.finish())
      }
    }.runOnQueue(calls)
  }

  private func cancel() {
    round.withLock { $0 += 1 }
    queue.async { self.stream = nil }
  }

  private func run(_ promise: Promise, _ job: @escaping (_ isCancelled: () -> Bool) throws -> Any?) {
    let mine = round.withLock { $0 }
    let isCancelled = { [round] in round.withLock { $0 } != mine }
    queue.async {
      do {
        if isCancelled() { throw AsrError(.cancelled, "Cancelled before it started") }
        promise.resolve(try job(isCancelled))
      } catch {
        promise.reject(Self.exception(error))
      }
    }
  }

  private static func exception(_ error: Error) -> Exception {
    guard let error = error as? AsrError else {
      return Exception(name: "AsrError", description: error.localizedDescription, code: "ERR_ASR_UNKNOWN")
    }
    return Exception(name: "AsrError", description: error.detail, code: error.code.rawValue)
  }

  private static func value(_ result: AsrResult) -> [String: Any] {
    [
      "text": result.text,
      "language": result.language,
      "segments": result.segments.map { ["text": $0.text, "start": $0.start, "end": $0.end] as [String: Any] },
    ]
  }
}
