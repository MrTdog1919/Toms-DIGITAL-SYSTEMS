import Foundation

/// Gemeinsamer Speicher (App Group) zwischen App und Widget.
/// Sideloadly/AltStore benennen die Gruppe beim Signieren mit kostenloser Apple-ID oft um
/// (z. B. „group.de.centpilot.dev.TEAMID“). Darum lesen wir die tatsächlich erteilte Gruppe
/// aus dem eingebetteten Profil und nehmen sonst den festen Namen. Ohne Gruppe: nil.
enum CPGroup {
    static let fixed = "group.de.centpilot.dev"

    static let container: URL? = {
        for id in candidates() {
            if let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id) { return url }
        }
        return nil
    }()

    static func candidates() -> [String] {
        var out: [String] = []
        if let groups = profileGroups() { out.append(contentsOf: groups.filter { $0.contains("centpilot") }) ; out.append(contentsOf: groups) }
        out.append(fixed)
        var seen = Set<String>()
        return out.filter { seen.insert($0).inserted }
    }

    static func profileGroups() -> [String]? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let text = String(data: data, encoding: .isoLatin1),
              let start = text.range(of: "<?xml"),
              let end = text.range(of: "</plist>"),
              let xml = String(text[start.lowerBound..<end.upperBound]).data(using: .isoLatin1),
              let plist = try? PropertyListSerialization.propertyList(from: xml, options: [], format: nil) as? [String: Any],
              let ent = plist["Entitlements"] as? [String: Any],
              let groups = ent["com.apple.security.application-groups"] as? [String]
        else { return nil }
        return groups
    }
}
