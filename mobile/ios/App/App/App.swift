import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            CapacitorView()
                .ignoresSafeArea()
                .onOpenURL { url in
                    SceneDelegateProxy.shared.handle(openURL: url.isFileURL ? copied(url) : url)
                }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                    SceneDelegateProxy.shared.handle(userActivity: activity)
                }
        }
    }
}

// A file opened with CADRUN belongs to another program, which lends it only for a moment: the page reads a copy.
private func copied(_ url: URL) -> URL {
    let lent = url.startAccessingSecurityScopedResource()
    defer { if lent { url.stopAccessingSecurityScopedResource() } }
    let files = FileManager.default
    let folder = files.temporaryDirectory.appendingPathComponent("opened").appendingPathComponent(UUID().uuidString)
    let to = folder.appendingPathComponent(url.lastPathComponent)
    do {
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        try files.copyItem(at: url, to: to)
        return to
    } catch {
        return url
    }
}
