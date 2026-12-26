import Network

/// Big downloads wait for Wi-Fi, so the app has to know what it is connected to.
final class NetworkKind {
  static let shared = NetworkKind()
  private let monitor = NWPathMonitor()

  private init() { monitor.start(queue: .global(qos: .utility)) }

  var value: String {
    let path = monitor.currentPath
    guard path.status == .satisfied else { return "none" }
    return path.isExpensive || path.usesInterfaceType(.cellular) ? "cellular" : "wifi"
  }
}
