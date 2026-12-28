import WidgetKit
import SwiftUI

// CentPilot-Widget für den iPhone-Startbildschirm.
// Zeigt den Stand vom letzten Öffnen der App (Tagesbudget + Ampel). Kein Netzabruf, kein Sync-Passwort.
// Ohne gemeinsamen Speicher (z. B. kostenlose Apple-ID) zeigt es Schnellstart-Tasten.

struct CPData: Codable {
    var title: String?
    var value: String?
    var light: String?
    var status: String?
    var sub: String?
    var plan: String?
    var at: Double?
}

struct CPEntry: TimelineEntry {
    let date: Date
    let data: CPData?
    let shared: Bool
}

enum CPStore {
    static func load() -> CPEntry {
        guard let dir = CPGroup.container else { return CPEntry(date: Date(), data: nil, shared: false) }
        guard let raw = try? Data(contentsOf: dir.appendingPathComponent("widget.json")),
              let d = try? JSONDecoder().decode(CPData.self, from: raw)
        else { return CPEntry(date: Date(), data: nil, shared: true) }
        return CPEntry(date: Date(), data: d, shared: true)
    }
}

struct CPProvider: TimelineProvider {
    static let sample = CPData(title: "Pro Tag bis Monatsende", value: "40 €", light: "green", status: "Alles gut", sub: "Rest 1.165 € · 29 Tage", plan: "2 Termine · 1 Aufgabe fällig", at: Date().timeIntervalSince1970 * 1000)
    func placeholder(in context: Context) -> CPEntry { CPEntry(date: Date(), data: CPProvider.sample, shared: true) }
    func getSnapshot(in context: Context, completion: @escaping (CPEntry) -> Void) {
        let e = CPStore.load()
        completion(context.isPreview && e.data == nil ? placeholder(in: context) : e)
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<CPEntry>) -> Void) {
        // Neu zeichnen, damit „Stand: heute/gestern“ stimmt. Neue Zahlen kommen nur von der App.
        completion(Timeline(entries: [CPStore.load()], policy: .after(Date().addingTimeInterval(3600))))
    }
}

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: alpha)
    }
}

let cpBG = Color(hex: 0x151A22)
let cpInk = Color(hex: 0xF1F4F7)
let cpMut = Color(hex: 0x9AA8B8)
let cpAcc = Color(hex: 0x00A6E8)

func cpLight(_ l: String?) -> Color {
    switch l {
    case "red": return Color(hex: 0xD93025)
    case "yellow": return Color(hex: 0xE0A400)
    case "green": return Color(hex: 0x1FA855)
    default: return Color(hex: 0x5D6B7C)
    }
}

func cpStale(_ ms: Double?, now: Date) -> Bool {
    guard let ms = ms, ms > 0 else { return true }
    let d = Date(timeIntervalSince1970: ms / 1000)
    return d > now.addingTimeInterval(300) || !Calendar.current.isDate(d, inSameDayAs: now)
}

func cpWhen(_ ms: Double?) -> String {
    guard let ms = ms, ms > 0 else { return "" }
    let d = Date(timeIntervalSince1970: ms / 1000)
    let t = DateFormatter(); t.locale = Locale(identifier: "de_DE"); t.dateFormat = "HH:mm"
    if Calendar.current.isDateInToday(d) { return "Stand: heute " + t.string(from: d) }
    if Calendar.current.isDateInYesterday(d) { return "Stand: gestern " + t.string(from: d) }
    let f = DateFormatter(); f.locale = Locale(identifier: "de_DE"); f.dateFormat = "dd.MM. HH:mm"
    return "Stand: " + f.string(from: d)
}

struct CPButton: View {
    let label: String
    let url: String
    var body: some View {
        Link(destination: URL(string: url)!) {
            Text(label).font(.system(size: 14, weight: .semibold)).foregroundColor(cpInk).lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity, minHeight: 30)
                .background(RoundedRectangle(cornerRadius: 10).fill(Color(hex: 0x263445)))
        }
    }
}

struct CPWidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: CPEntry

    var body: some View {
        content
            .padding(family == .systemSmall ? 2 : 4)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .widgetURL(URL(string: "centpilot-dev://heute"))
            .cpBackground()
    }

    @ViewBuilder var content: some View {
        if let d = entry.data {
            let stale = cpStale(d.at, now: entry.date)
            VStack(alignment: .leading, spacing: 3) {
                Text(stale ? "Stand veraltet" : (d.title ?? "Pro Tag bis Monatsende")).font(.system(size: 12)).foregroundColor(cpMut).lineLimit(1)
                Text(stale ? "–" : (d.value ?? "–")).font(.system(size: family == .systemSmall ? 28 : 30, weight: .bold)).foregroundColor(cpInk).lineLimit(1).minimumScaleFactor(0.6)
                HStack(spacing: 6) {
                    Circle().fill(cpLight(stale ? nil : d.light)).frame(width: 11, height: 11)
                    Text(stale ? "App öffnen" : (d.status ?? "")).font(.system(size: 14, weight: .semibold)).foregroundColor(cpInk).lineLimit(1)
                }
                Text(stale ? "Daten aktualisieren" : (family == .systemSmall ? (d.plan ?? d.sub ?? "") : (d.sub ?? ""))).font(.system(size: 11)).foregroundColor(cpMut).lineLimit(2)
                if !stale && family != .systemSmall, let plan = d.plan, !plan.isEmpty {
                    Text(plan).font(.system(size: 11, weight: .medium)).foregroundColor(cpInk).lineLimit(1).minimumScaleFactor(0.75)
                }
                Spacer(minLength: 0)
                if family != .systemSmall {
                    HStack(spacing: 6) { CPButton(label: "Heute", url: "centpilot-dev://heute"); CPButton(label: "Planen", url: "centpilot-dev://planen"); CPButton(label: "+ Ausgabe", url: "centpilot-dev://add") }
                }
                Text(cpWhen(d.at)).font(.system(size: 10)).foregroundColor(cpMut).lineLimit(1)
            }
        } else {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Circle().fill(cpAcc).frame(width: 11, height: 11)
                    Text("CentPilot").font(.system(size: 16, weight: .bold)).foregroundColor(cpInk)
                }
                Text(entry.shared ? "App einmal öffnen, dann erscheinen Budget und Planung." : "Antippen und Geld im Griff behalten.")
                    .font(.system(size: 12)).foregroundColor(cpMut).lineLimit(3)
                Spacer(minLength: 0)
                if family == .systemSmall {
                    CPButton(label: "Öffnen", url: "centpilot-dev://heute")
                } else {
                    HStack(spacing: 8) { CPButton(label: "Heute", url: "centpilot-dev://heute"); CPButton(label: "+ Ausgabe", url: "centpilot-dev://add") }
                }
            }
        }
    }
}

extension View {
    @ViewBuilder func cpBackground() -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            self.containerBackground(cpBG, for: .widget)
        } else {
            self.padding().background(cpBG)
        }
    }
}

@main
struct CentPilotWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "CentPilotTagesbudget", provider: CPProvider()) { entry in
            CPWidgetView(entry: entry)
        }
        .configurationDisplayName("CentPilot Heute")
        .description("Budget, Termine und fällige Aufgaben vom letzten Öffnen der App.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
