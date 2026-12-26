// Runs ios/AsrEngine.swift, the same file the app compiles. See check-mac.sh.
import AVFoundation

let arguments = CommandLine.arguments
let models = URL(fileURLWithPath: arguments[1], isDirectory: true)
let sounds = URL(fileURLWithPath: arguments[2], isDirectory: true)
let packed = models.appendingPathComponent("en-ru-uk.tzf.gz")
let vad = models.appendingPathComponent("silero_vad.onnx.gz")
var failures = 0

func sound(_ name: String) -> URL { sounds.appendingPathComponent(name) }

func transcribe(_ name: String, _ language: String?, mayDiffer: Bool = false, model: URL = packed, isCancelled: () -> Bool = { false }) throws -> AsrResult {
  try AsrEngine.transcribe(model: model, audio: sound(name), language: language, mayDiffer: mayDiffer, vad: vad, lid: nil, isCancelled: isCancelled)
}

func hears(_ name: String, _ language: String?, mayDiffer: Bool = false, _ words: [String]) {
  let start = Date()
  do {
    let result = try transcribe(name, language, mayDiffer: mayDiffer)
    let time = String(format: "%.2f", Date().timeIntervalSince(start))
    let missing = words.filter { !result.text.lowercased().contains($0) }
    if !missing.isEmpty { failures += 1 }
    print("\(missing.isEmpty ? "ok  " : "FAIL") \(name) [\(language ?? "auto") -> \(result.language)] \(time)s: \(result.text)")
    for part in result.segments { print("       \(part.start)-\(part.end) \(part.text)") }
    if !missing.isEmpty { print("       missing: \(missing)") }
  } catch {
    failures += 1
    print("FAIL \(name): \(error)")
  }
}

func fails(_ what: String, _ code: AsrError.Code, _ job: () throws -> Void) {
  do {
    try job()
    failures += 1
    print("FAIL \(what): no error")
  } catch let error as AsrError where error.code == code {
    print("ok   \(what): \(error.code.rawValue) (\(error.detail))")
  } catch {
    failures += 1
    print("FAIL \(what): \(error)")
  }
}

func checkAll() {
  hears("en.wav", "en-US", ["milk and bread", "friday"])
  hears("uk.wav", "uk-UA", ["молоко", "хліб", "п'ятницю", "мамі"])
  hears("en.m4a", "en", ["milk and bread", "friday"])
  hears("uk.m4a", "uk", ["молоко", "хліб", "п'ятницю", "мамі"])
  hears("uk-stereo.m4a", "uk", ["молоко", "хліб", "п'ятницю", "мамі"])
  hears("uk-word.wav", "uk", ["молоко"])
  hears("uk-half.m4a", "uk", ["6:30"])
  hears("ru-half.m4a", "ru", ["6:30"])
  hears("en-half.m4a", "en", ["6:30"])
  hears("ru-unsure.wav", "ru", ["5:45 (?) "])
  hears("uk.wav", nil, ["молоко", "хліб", "п'ятницю", "мамі"])
  hears("en.wav", nil, ["milk and bread", "friday"])
  // Nobody chose the language, and another one is spoken.
  hears("ru-half.m4a", "uk", mayDiffer: true, ["встреча"])
  hears("uk.m4a", "en-US", mayDiffer: true, ["молоко", "п'ятницю"])
  hears("uk.m4a", "uk", mayDiffer: true, ["молоко", "п'ятницю"])
  hears("ru-half.m4a", "uk", ["братом"])

  let gzip = (try? Data(contentsOf: packed)) ?? Data()
  func broken(_ name: String, _ data: Data) -> URL {
    let url = sound(name)
    try? data.write(to: url)
    return url
  }
  fails("no model", .modelMissing) { _ = try transcribe("en.wav", "en", model: sound("nothing.tzf.gz")) }
  fails("model cut short", .modelCorrupt) { _ = try transcribe("en.wav", "en", model: broken("cut.tzf.gz", gzip.prefix(gzip.count / 2))) }
  fails("web page saved as a model", .modelCorrupt) { _ = try transcribe("en.wav", "en", model: broken("page.tzf.gz", Data("<html>404</html>".utf8))) }
  fails("raw model cut short", .modelCorrupt) {
    let raw = try Data(contentsOf: AsrFiles.unpacked(packed))
    _ = try transcribe("en.wav", "en", model: broken("cut-raw.tzf", raw.prefix(raw.count / 2)))
  }
  fails("no sound file", .audioUnreadable) { _ = try transcribe("nothing.wav", "en") }
  fails("not a sound file", .audioUnreadable) {
    _ = broken("text.wav", Data("hello".utf8))
    _ = try transcribe("text.wav", "en")
  }
  fails("silence", .noSpeech) { _ = try transcribe("silence.wav", "uk") }
  fails("silence, no language", .noSpeech) { _ = try transcribe("silence.wav", nil) }
  fails("a language the model lacks", .languageUnsupported) { _ = try transcribe("en.wav", "de") }
  var asked = 0
  fails("cancelled half way", .cancelled) {
    _ = try transcribe("uk.wav", "uk") {
      asked += 1
      return asked > 4
    }
  }

  do {
    let loaded = try AsrModels(model: packed, vad: vad)
    let stream = try AsrStream(models: loaded, language: "uk-UA")
    let reader = try AsrAudioReader(sound("uk.wav"))
    var updates = 0
    while let samples = try reader.next() {
      if let text = try stream.feed(Array(samples)) {
        updates += 1
        print("live \(text.settled) | \(text.live)")
      }
    }
    let result = try stream.finish()
    let good = updates > 1 && result.text.lowercased().contains("молоко")
    if !good { failures += 1 }
    print("\(good ? "ok  " : "FAIL") live: \(result.text)")
  } catch {
    failures += 1
    print("FAIL live: \(error)")
  }
}

// WHY: on a queue, as in the app. Its threads have a stack 16 times smaller than the main one.
let done = DispatchSemaphore(value: 0)
DispatchQueue(label: "check", qos: .userInitiated).async {
  checkAll()
  done.signal()
}
done.wait()

var usage = rusage()
getrusage(RUSAGE_SELF, &usage)
print("peak memory \(usage.ru_maxrss >> 20) MB, failures \(failures)")
exit(failures == 0 ? 0 : 1)
