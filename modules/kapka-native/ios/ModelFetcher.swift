import ExpoModulesCore
import UIKit

/// Downloads a model while the app sleeps or is gone from memory: iOS runs the session itself and finds it again by name.
/// The model comes in pieces that are added to one ".part" file in order, so the size of that file says how much is here.
final class ModelFetcher: NSObject, URLSessionDownloadDelegate {
  static let shared = ModelFetcher()
  static let sessionId = "com.kapka.app.models"
  private static let pieceBytes: Int64 = 32 << 20
  private static let attempts = 4

  private struct Piece: Codable {
    let id: String
    let from: Int64
    let to: Int64
    let total: Int64
    var url: URL
    let mobile: Bool
    /// Other addresses of the same file. Optional: a piece asked for by an earlier build does not have it.
    var spare: [URL]?
    var attempt = 0
    var bytes: Int64 { to - from + 1 }
  }

  var onEvent: (([String: Any]) -> Void)?
  /// iOS waits for this call after it woke the app. Main thread only.
  var wake: (() -> Void)?

  /// Everything below happens on this queue, one thing at a time.
  private let queue: OperationQueue = {
    let queue = OperationQueue()
    queue.maxConcurrentOperationCount = 1
    return queue
  }()
  private var session: URLSession!
  private var flying: [Int: (id: String, bytes: Int64)] = [:]
  private var toldAt = Date.distantPast
  /// Cancelled or deleted models. Their last pieces still come back from iOS afterwards and must not be kept.
  private var gone = Set<String>()
  /// Addresses that gave no file. The pieces that are still to come do not ask them.
  private var silent = Set<URL>()

  private let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("models", isDirectory: true)
  private func part(_ id: String) -> URL { folder.appendingPathComponent("\(id).part") }
  private func pieceFile(_ id: String, _ from: Int64) -> URL { folder.appendingPathComponent("\(id).\(from).piece") }
  private func size(_ url: URL) -> Int64 {
    ((try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? NSNumber)?.int64Value ?? 0
  }

  /// What iOS gives back for a piece that stopped half way. The name says how much of it is there and whether it may use mobile data.
  private func halves(_ id: String) -> [(url: URL, from: Int64, bytes: Int64, mobile: Bool)] {
    let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
    return files.compactMap { file in
      guard file.pathExtension == "half", file.lastPathComponent.hasPrefix("\(id).") else { return nil }
      let words = file.lastPathComponent.dropFirst(id.count + 1).split(separator: ".")
      guard words.count == 4, let from = Int64(words[0]), let bytes = Int64(words[1]) else { return nil }
      return (file, from, bytes, words[2] == "mobile")
    }
  }
  private func dropHalves(_ id: String, _ from: Int64? = nil) {
    halves(id).filter { from == nil || $0.from == from }.forEach { try? FileManager.default.removeItem(at: $0.url) }
  }

  private func addressKey(_ id: String) -> String { "kapka.model.url.\(id)" }
  private func firstAddress(_ id: String) -> URL? { UserDefaults.standard.url(forKey: addressKey(id)) }

  /// Everything of this model that is already on the phone, also after the app was closed.
  func have(_ id: String) -> Int64 {
    size(part(id)) + waiting(id).reduce(0) { $0 + size(pieceFile(id, $1)) } + halves(id).reduce(0) { $0 + $1.bytes }
  }

  /// Making the session also connects to the downloads that went on without the app.
  private override init() {
    super.init()
    let config = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
    config.sessionSendsLaunchEvents = true
    config.isDiscretionary = false
    config.httpMaximumConnectionsPerHost = 2
    session = URLSession(configuration: config, delegate: self, delegateQueue: queue)
  }

  /// Asks for everything that is still missing. Pieces that are already on their way are left alone.
  func start(id: String, urls: [URL], total: Int64, mayUseMobile: Bool) {
    guard let url = urls.first else { return }
    session.getAllTasks { tasks in
      self.queue.addOperation {
        self.gone.remove(id)
        self.silent.subtract(urls)
        let going = tasks.filter { $0.state != .canceling && $0.state != .completed && self.piece($0)?.id == id }
        guard going.isEmpty else { return }
        // What is half way goes on only from the address it came from.
        if self.firstAddress(id) != url { self.dropHalves(id) }
        UserDefaults.standard.set(url, forKey: self.addressKey(id))
        do { try self.join(id) } catch { return self.fail(id, error) }
        let have = self.size(self.part(id))
        if have >= total { return self.tell(id, "done", total) }
        var wanted = Set<Int64>()
        for from in stride(from: have, to: total, by: Int(Self.pieceBytes)) {
          wanted.insert(from)
          let next = Piece(id: id, from: from, to: min(from + Self.pieceBytes, total) - 1, total: total, url: url, mobile: mayUseMobile, spare: Array(urls.dropFirst()))
          if self.size(self.pieceFile(id, from)) != next.bytes { self.ask(next) }
        }
        self.waiting(id).filter { !wanted.contains($0) }.forEach { try? FileManager.default.removeItem(at: self.pieceFile(id, $0)) }
      }
    }
  }

  func stop(id: String, forget: Bool) {
    if forget {
      // Waits, so that whoever asks next already sees that nothing is left.
      let clean = BlockOperation {
        self.gone.insert(id)
        self.dropHalves(id)
        self.waiting(id).forEach { try? FileManager.default.removeItem(at: self.pieceFile(id, $0)) }
        try? FileManager.default.removeItem(at: self.part(id))
      }
      queue.addOperations([clean], waitUntilFinished: true)
    }
    session.getAllTasks { tasks in
      for task in tasks where self.piece(task)?.id == id {
        // What is half way comes back in `didCompleteWithError`.
        if !forget, let download = task as? URLSessionDownloadTask { download.cancel { _ in } } else { task.cancel() }
      }
    }
  }

  private func ask(_ wanted: Piece) {
    var piece = wanted
    while silent.contains(piece.url), let next = piece.spare?.first {
      piece.url = next
      piece.spare?.removeFirst()
      piece.attempt = 0
      dropHalves(piece.id, piece.from)
    }
    var request = URLRequest(url: piece.url)
    request.setValue("bytes=\(piece.from)-\(piece.to)", forHTTPHeaderField: "Range")
    request.allowsCellularAccess = piece.mobile
    let half = halves(piece.id).first { $0.from == piece.from && $0.mobile == piece.mobile }.flatMap { try? Data(contentsOf: $0.url) }
    dropHalves(piece.id, piece.from)
    let task = half.map { session.downloadTask(withResumeData: $0) } ?? session.downloadTask(with: request)
    task.taskDescription = (try? JSONEncoder().encode(piece)).map { String(decoding: $0, as: UTF8.self) }
    if piece.attempt > 0 { task.earliestBeginDate = Date(timeIntervalSinceNow: Double(piece.attempt) * 5) }
    task.resume()
  }

  private func piece(_ task: URLSessionTask) -> Piece? {
    task.taskDescription.flatMap { try? JSONDecoder().decode(Piece.self, from: Data($0.utf8)) }
  }

  private func waiting(_ id: String) -> [Int64] {
    let names = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
    return names.filter { $0.hasPrefix("\(id).") && $0.hasSuffix(".piece") }
      .compactMap { Int64($0.dropFirst(id.count + 1).dropLast(6)) }.sorted()
  }

  /// Adds the pieces that touch the end of the file. One that was cut off half way is written again from its start.
  private func join(_ id: String) throws {
    let target = part(id)
    for from in waiting(id) {
      let source = pieceFile(id, from)
      let have = size(target)
      if from > have { return }
      if from + size(source) > have {
        if !FileManager.default.fileExists(atPath: target.path) { FileManager.default.createFile(atPath: target.path, contents: nil) }
        let output = try FileHandle(forWritingTo: target)
        defer { try? output.close() }
        let input = try FileHandle(forReadingFrom: source)
        defer { try? input.close() }
        try output.truncate(atOffset: UInt64(from))
        try output.seekToEnd()
        while try autoreleasepool(invoking: {
          guard let data = try input.read(upToCount: 4 << 20), !data.isEmpty else { return false }
          try output.write(contentsOf: data)
          return true
        }) {}
      }
      try FileManager.default.removeItem(at: source)
    }
  }

  private func tell(_ id: String, _ state: String, _ have: Int64) { onEvent?(["id": id, "state": state, "have": Double(have)]) }

  private func fail(_ id: String, _ error: Error) {
    NSLog("Kapka model %@: %@", id, String(describing: error))
    stop(id: id, forget: false)
    tell(id, "failed", size(part(id)))
  }

  /// A weak connection or a busy server is not a reason to give the whole model up.
  /// `isFinal`: the file is not at this address, so asking there again is of no use.
  private func again(_ piece: Piece, _ error: Error, isFinal: Bool = false) {
    guard !isFinal, piece.attempt + 1 < Self.attempts else {
      guard piece.spare?.isEmpty == false else { return fail(piece.id, error) }
      NSLog("Kapka model %@: no file at %@", piece.id, piece.url.host ?? "")
      silent.insert(piece.url)
      return ask(piece)
    }
    var next = piece
    next.attempt += 1
    ask(next)
  }

  // MARK: - URLSessionDownloadDelegate

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData bytesWritten: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
    guard let piece = piece(downloadTask) else { return }
    flying[downloadTask.taskIdentifier] = (piece.id, totalBytesWritten)
    guard Date().timeIntervalSince(toldAt) > 0.3 else { return }
    toldAt = Date()
    let coming = flying.values.reduce(0) { $1.id == piece.id ? $0 + $1.bytes : $0 }
    tell(piece.id, "progress", min(piece.total, have(piece.id) + coming))
  }

  func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
    flying[downloadTask.taskIdentifier] = nil
    guard let piece = piece(downloadTask), !gone.contains(piece.id) else { return }
    let response = downloadTask.response as? HTTPURLResponse
    let status = response?.statusCode ?? 0
    // Another size of the whole means that another file lies there now.
    let isOther = status == 206 && response?.value(forHTTPHeaderField: "Content-Range")?.hasSuffix("/\(piece.total)") != true
    let isMissing = (400..<500).contains(status) && status != 408 && status != 429
    // A server that ignores the range answers 200 with the whole file.
    guard status == 206, !isOther, size(location) == piece.bytes else {
      return again(piece, URLError(.badServerResponse, userInfo: ["status": status, "bytes": size(location)]), isFinal: isOther || isMissing)
    }
    do {
      let target = pieceFile(piece.id, piece.from)
      if FileManager.default.fileExists(atPath: target.path) { try FileManager.default.removeItem(at: target) }
      try FileManager.default.moveItem(at: location, to: target)
      dropHalves(piece.id, piece.from)
      try join(piece.id)
      if size(part(piece.id)) >= piece.total { tell(piece.id, "done", piece.total) }
    } catch {
      fail(piece.id, error)
    }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    let bytes = flying.removeValue(forKey: task.taskIdentifier)?.bytes ?? task.countOfBytesReceived
    guard let error, let piece = piece(task), !gone.contains(piece.id) else { return }
    if piece.url == firstAddress(piece.id), let half = (error as NSError).userInfo[NSURLSessionDownloadTaskResumeData] as? Data {
      try? half.write(to: folder.appendingPathComponent("\(piece.id).\(piece.from).\(bytes).\(piece.mobile ? "mobile" : "wifi").half"))
    }
    // Paused here, or the person closed the app in the switcher: the app asks again when it is time.
    guard (error as? URLError)?.code != .cancelled else { return tell(piece.id, "paused", have(piece.id)) }
    again(piece, error)
  }

  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    // JavaScript needs a moment to check the file and say that it is ready. iOS allows about 30 seconds.
    DispatchQueue.main.asyncAfter(deadline: .now() + 25) {
      self.wake?()
      self.wake = nil
    }
  }
}

public final class ModelFetcherWaker: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, handleEventsForBackgroundURLSession identifier: String, completionHandler: @escaping () -> Void) {
    guard identifier == ModelFetcher.sessionId else { return completionHandler() }
    ModelFetcher.shared.wake = completionHandler
  }
}
