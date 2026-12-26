import AVFoundation
import os
import TinyASR
import zlib

// Everything here is free of Expo, so scripts/check-mac.sh can run the same code on a Mac.

struct AsrError: Error {
  enum Code: String {
    case modelMissing = "ERR_ASR_MODEL_MISSING"
    case modelCorrupt = "ERR_ASR_MODEL_CORRUPT"
    case audioUnreadable = "ERR_ASR_AUDIO_UNREADABLE"
    case languageRequired = "ERR_ASR_LANGUAGE_REQUIRED"
    case languageUnsupported = "ERR_ASR_LANGUAGE_UNSUPPORTED"
    case noSpeech = "ERR_ASR_NO_SPEECH"
    case outOfMemory = "ERR_ASR_OUT_OF_MEMORY"
    case storage = "ERR_ASR_STORAGE"
    case cancelled = "ERR_ASR_CANCELLED"
    case streamState = "ERR_ASR_STREAM_STATE"
  }

  let code: Code
  let detail: String

  init(_ code: Code, _ detail: String) {
    self.code = code
    self.detail = detail
  }
}

struct AsrSegment {
  let text: String
  let start: Double
  let end: Double
}

struct AsrResult {
  let language: String
  let segments: [AsrSegment]
  var text: String { segments.map(\.text).joined(separator: " ") }
}

private struct Word: Decodable {
  let text: String
  let start: Double
  let end: Double
  let join: Bool?
  let unsure: Bool?

  /// "6:15," that was not heard for sure is written "6:15 (?),": the app asks about such an hour, and the person sees which one.
  var written: String {
    guard unsure == true, let last = text.lastIndex(where: { $0.isLetter || $0.isNumber }) else { return text }
    let end = text.index(after: last)
    return "\(text[..<end]) (?)\(text[end...])"
  }
}

private struct StreamEvent: Decodable {
  let type: String
  let words: [Word]?
  let open: [Word]?
  let tail: [Word]?
}

private func sentence(_ words: [Word]) -> String {
  words.enumerated().map { ($0.offset == 0 || $0.element.join == true ? "" : " ") + $0.element.written }.joined()
}

/// Silence put before and after every recording.
/// WHY: the recognizer needs a moment of quiet around speech. Of 12 one-word Ukrainian notes cut tight to the word it
/// heard 4 without it and 9 with it, and it no longer ends finished phrases with "...".
private let quiet = [Float](repeating: 0, count: Int(AsrAudioReader.rate / 2))
private let quietSeconds = Double(quiet.count) / AsrAudioReader.rate

/// Times are given back without the silence in front.
private func segment(_ words: [Word]) -> AsrSegment? {
  guard let first = words.first, let last = words.last else { return nil }
  return AsrSegment(text: sentence(words), start: max(0, first.start - quietSeconds), end: max(0, last.end - quietSeconds))
}

private func decoded<T: Decodable>(_ json: UnsafePointer<CChar>) throws -> T {
  do {
    return try JSONDecoder().decode(T.self, from: Data(bytes: json, count: strlen(json)))
  } catch {
    throw AsrError(.modelCorrupt, "The engine returned something unreadable: \(error)")
  }
}

/// Runs a C call that writes the reason of its failure into a buffer.
private func reasoned<T>(_ code: AsrError.Code, _ call: (UnsafeMutablePointer<CChar>, Int) -> T?) throws -> T {
  var reason = [CChar](repeating: 0, count: 512)
  let result = reason.withUnsafeMutableBufferPointer { buffer in
    buffer.baseAddress.flatMap { call($0, buffer.count) }
  }
  guard let result else { throw AsrError(code, String(cString: reason)) }
  return result
}

enum AsrFiles {
  /// The engine reads only raw files, the downloads are gzip. Unpacks `x.gz` to `x` beside it, once.
  static func unpacked(_ url: URL) throws -> URL {
    let files = FileManager.default
    guard url.pathExtension == "gz" else {
      guard files.isReadableFile(atPath: url.path) else { throw AsrError(.modelMissing, url.lastPathComponent) }
      return url
    }
    let raw = url.deletingPathExtension()
    let packedDate = modified(url)
    if let rawDate = modified(raw), rawDate >= packedDate ?? .distantPast { return raw }
    guard packedDate != nil else { throw AsrError(.modelMissing, url.lastPathComponent) }

    // WHY: a kill in the middle must not leave half a model under the final name.
    var part = raw.appendingPathExtension("part-\(UUID().uuidString)")
    defer { try? files.removeItem(at: part) }
    try gunzip(url, to: part)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? part.setResourceValues(values)
    guard rename(part.path, raw.path) == 0 else {
      throw AsrError(.storage, "\(raw.lastPathComponent) could not be written: \(String(cString: strerror(errno)))")
    }
    return raw
  }

  /// The file given, else one with the usual name in the folder of the model.
  static func companion(_ given: URL?, _ name: String, of model: URL) -> URL? {
    if let given { return given }
    let folder = model.deletingLastPathComponent()
    return [name, "\(name).gz"].map(folder.appendingPathComponent).first { FileManager.default.isReadableFile(atPath: $0.path) }
  }

  private static func modified(_ url: URL) -> Date? {
    (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date
  }

  private static func gunzip(_ source: URL, to target: URL) throws {
    let name = source.lastPathComponent
    guard let input = gzopen(source.path, "rb") else { throw AsrError(.modelMissing, name) }
    var open = true
    defer { if open { gzclose(input) } }
    guard FileManager.default.createFile(atPath: target.path, contents: nil),
      let output = try? FileHandle(forWritingTo: target)
    else { throw AsrError(.storage, "\(target.lastPathComponent) could not be created") }
    defer { try? output.close() }

    var buffer = [UInt8](repeating: 0, count: 1 << 20)
    while true {
      let count = gzread(input, &buffer, UInt32(buffer.count))
      // WHY: gzread passes a file that is not gzip through as it is (an error page saved as a model).
      guard count >= 0, gzdirect(input) == 0 else { throw AsrError(.modelCorrupt, "\(name) is not a valid gzip file") }
      if count == 0 { break }
      do {
        try output.write(contentsOf: buffer[..<Int(count)])
      } catch {
        throw AsrError(.storage, "\(name) could not be unpacked: \(error.localizedDescription)")
      }
    }
    open = false
    // A download cut short shows up only here.
    guard gzclose(input) == Z_OK else { throw AsrError(.modelCorrupt, "\(name) is cut short") }
  }
}

/// Any sound file iOS can open, as 16 kHz mono, a piece at a time: an hour of sound never sits in memory whole.
final class AsrAudioReader {
  static let rate = 16_000.0
  private static let frames: AVAudioFrameCount = 16_000
  private let name: String
  private let file: AVAudioFile
  private let converter: AVAudioConverter
  private let input: AVAudioPCMBuffer
  private let output: AVAudioPCMBuffer

  init(_ url: URL) throws {
    name = url.lastPathComponent
    do {
      file = try AVAudioFile(forReading: url)
    } catch {
      throw AsrError(.audioUnreadable, "\(name): \(error.localizedDescription)")
    }
    guard file.length > 0,
      let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: Self.rate, channels: 1, interleaved: false),
      let converter = AVAudioConverter(from: file.processingFormat, to: mono),
      let input = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: Self.frames),
      let output = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: Self.frames)
    else { throw AsrError(.audioUnreadable, "\(name) has no sound in it") }
    converter.downmix = true
    self.converter = converter
    self.input = input
    self.output = output
  }

  /// Nil at the end. The buffer is valid until the next call.
  func next() throws -> UnsafeBufferPointer<Float>? {
    var readError: Error?
    var convertError: NSError?
    let status = converter.convert(to: output, error: &convertError) { [file, input] _, status in
      guard readError == nil, file.framePosition < file.length else {
        status.pointee = .endOfStream
        return nil
      }
      do {
        try file.read(into: input)
      } catch {
        readError = error
      }
      guard readError == nil, input.frameLength > 0 else {
        status.pointee = .endOfStream
        return nil
      }
      status.pointee = .haveData
      return input
    }
    if let error = readError ?? convertError { throw AsrError(.audioUnreadable, "\(name): \(error.localizedDescription)") }
    guard status != .error else { throw AsrError(.audioUnreadable, name) }
    guard output.frameLength > 0, let samples = output.floatChannelData?[0] else { return nil }
    return UnsafeBufferPointer(start: samples, count: Int(output.frameLength))
  }
}

final class AsrModels {
  fileprivate let handle: OpaquePointer
  let languages: [String]

  init(model: URL, vad: URL?) throws {
    guard let vad = AsrFiles.companion(vad, "silero_vad.onnx", of: model) else {
      throw AsrError(.modelMissing, "silero_vad.onnx: the engine does not start without it")
    }
    let rawModel = try AsrFiles.unpacked(model)
    let rawVad = try AsrFiles.unpacked(vad)
    try Self.checkMemory()
    handle = try reasoned(.modelCorrupt) { tinyasr_load_file(rawModel.path, rawVad.path, $0, $1) }
    languages = (0..<tinyasr_lang_count(handle)).compactMap { [handle] in tinyasr_lang(handle, $0).map { String(cString: $0) } }
    tinyasr_set_threads(handle, Self.fastCores())
  }

  deinit { tinyasr_free(handle) }

  /// The code the model knows for "uk", "uk-UA" or "uk_UA".
  func code(for language: String) throws -> String {
    let plain = language.split(whereSeparator: { "-_".contains($0) }).first.map(String.init) ?? ""
    for wanted in [language, plain] {
      if let code = languages.first(where: { $0.caseInsensitiveCompare(wanted) == .orderedSame }) { return code }
    }
    throw AsrError(.languageUnsupported, "\(language): this model knows \(languages.joined(separator: ", "))")
  }

  // WHY: the engine aborts the whole app when an allocation fails, so the only place for a typed error is before it.
  private static func checkMemory() throws {
    #if os(iOS) && !targetEnvironment(simulator)
    // 130 for the engine as it was, and up to 48 more were measured for the second look at the hours.
    let needed = 180 << 20
    let free = os_proc_available_memory()
    guard free >= needed else { throw AsrError(.outOfMemory, "\(free >> 20) MB free, \(needed >> 20) MB needed") }
    #endif
  }

  /// Slow cores hold the fast ones back: every step waits for its slowest part.
  private static func fastCores() -> UInt32 {
    var cores: Int32 = 0
    var size = MemoryLayout<Int32>.size
    guard sysctlbyname("hw.perflevel0.physicalcpu", &cores, &size, nil, 0) == 0 else { return 1 }
    return UInt32(min(max(cores, 1), 4))
  }
}

enum AsrEngine {
  /// How sure the detector has to be to overrule a language that was given: below it a Ukrainian sentence with Russian words was taken for Russian.
  private static let sure: Float = 0.5

  /// Reads the recording to the end, a sentence at a time. `isCancelled` is asked between the pieces.
  /// `mayDiffer`: nobody chose `language`, so another one is taken when it is heard for sure.
  static func transcribe(
    model: URL, audio: URL, language: String?, mayDiffer: Bool = false, vad: URL?, lid: URL?, isCancelled: () -> Bool
  ) throws -> AsrResult {
    func checkCancelled() throws {
      if isCancelled() { throw AsrError(.cancelled, audio.lastPathComponent) }
    }
    try checkCancelled()
    let reader = try AsrAudioReader(audio)
    let models = try AsrModels(model: model, vad: vad)
    func heard() throws -> (code: String, chance: Float) { try detect(audio, among: models.languages, model: model, vad: vad, lid: lid) }
    var code = try language.map(models.code) ?? heard().code
    // WHY `try?`: a pack from before the detector has no file for it, and the given language is a good answer without it.
    if language != nil, mayDiffer, let other = try? heard(), other.chance >= sure { code = other.code }
    try checkCancelled()

    let file = try reasoned(.languageUnsupported) { tinyasr_file_new(models.handle, code, 0, $0, $1) }
    defer { tinyasr_file_free(file) }
    var segments: [AsrSegment] = []
    func drain() throws {
      while let json = tinyasr_file_next(file) {
        if let segment = segment(try decoded(json)) { segments.append(segment) }
        try checkCancelled()
      }
    }
    tinyasr_file_push(file, quiet, quiet.count)
    while let samples = try reader.next() {
      try checkCancelled()
      tinyasr_file_push(file, samples.baseAddress, samples.count)
      try drain()
    }
    tinyasr_file_push(file, quiet, quiet.count)
    tinyasr_file_finish(file)
    try drain()
    guard !segments.isEmpty else { throw AsrError(.noSpeech, audio.lastPathComponent) }
    return AsrResult(language: code, segments: segments)
  }

  /// The recognizer takes exactly one language and never guesses, a second small model does the guessing.
  private static func detect(_ audio: URL, among languages: [String], model: URL, vad: URL?, lid: URL?) throws -> (code: String, chance: Float) {
    guard let lid = AsrFiles.companion(lid, "tinylid.bin", of: model),
      let vad = AsrFiles.companion(vad, "silero_vad.onnx", of: model)
    else { throw AsrError(.languageRequired, "Give a language or tinylid.bin: the engine cannot guess without it") }
    let lidBytes = try Data(contentsOf: AsrFiles.unpacked(lid), options: .alwaysMapped)
    let vadBytes = try Data(contentsOf: AsrFiles.unpacked(vad), options: .alwaysMapped)
    func bytes<T>(_ data: Data, _ body: (UnsafePointer<UInt8>?, Int) -> T) -> T {
      data.withUnsafeBytes { body($0.bindMemory(to: UInt8.self).baseAddress, $0.count) }
    }
    guard let detector = bytes(lidBytes, { tinylid_load($0, $1) }) else {
      throw AsrError(.modelCorrupt, lid.lastPathComponent)
    }
    defer { tinylid_free(detector) }
    guard bytes(vadBytes, { tinylid_set_vad(detector, $0, $1) }) == 0 else {
      throw AsrError(.modelCorrupt, vad.lastPathComponent)
    }

    // The detector hears the first 30 s of speech, a minute of sound is enough to find them.
    let reader = try AsrAudioReader(audio)
    var minute: [Float] = []
    while minute.count < 60 * Int(AsrAudioReader.rate), let samples = try reader.next() { minute.append(contentsOf: samples) }
    var code = [CChar](repeating: 0, count: 32)
    var chance: Float = 0
    guard tinylid_detect(detector, minute, minute.count, languages.joined(separator: ","), &code, code.count, &chance) == 1 else {
      throw AsrError(.noSpeech, audio.lastPathComponent)
    }
    return (String(cString: code), chance)
  }
}

/// Live recognition: `settled` text only grows, `live` is replaced each time.
final class AsrStream {
  private let models: AsrModels
  private let session: OpaquePointer
  private let language: String
  private var segments: [AsrSegment] = []

  init(models: AsrModels, language: String) throws {
    self.models = models
    let code = try models.code(for: language)
    self.language = code
    let clock: @convention(c) () -> Double = { ProcessInfo.processInfo.systemUptime }
    session = try reasoned(.languageUnsupported) { tinyasr_session_new(models.handle, code, clock, 0, 0, $0, $1) }
    _ = try feed(quiet)
  }

  deinit { tinyasr_session_free(session) }

  /// Nil when the text has not changed.
  func feed(_ samples: [Float]) throws -> (settled: String, live: String)? {
    guard let live = try take(tinyasr_session_push(session, samples, samples.count)) else { return nil }
    return (segments.map(\.text).joined(separator: " "), live)
  }

  func finish() throws -> AsrResult {
    _ = try feed(quiet)
    _ = try take(tinyasr_session_finish(session))
    guard !segments.isEmpty else { throw AsrError(.noSpeech, "live recording") }
    return AsrResult(language: language, segments: segments)
  }

  private func take(_ json: UnsafePointer<CChar>?) throws -> String? {
    guard let json else { return nil }
    let events: [StreamEvent] = try decoded(json)
    var live: String?
    for event in events {
      switch event.type {
      case "commit":
        if let segment = segment(event.words ?? []) { segments.append(segment) }
        live = live ?? ""
      case "partial":
        live = sentence((event.open ?? []) + (event.tail ?? []))
      default: break
      }
    }
    return live
  }
}
