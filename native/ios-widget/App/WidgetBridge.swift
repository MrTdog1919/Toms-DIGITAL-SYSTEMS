import Foundation
import Capacitor
import WidgetKit

/// Nimmt die Widget-Zusammenfassung aus der App entgegen (nur Anzeige-Texte, keine Umsätze, kein Passwort),
/// legt sie im gemeinsamen Speicher ab und lädt die Widgets neu.
/// Öffnet außerdem Links aus dem Widget (centpilot-dev://heute, centpilot-dev://add) in der App.
@objc(CentPilotWidgetPlugin)
public class CentPilotWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "CentPilotWidgetPlugin"
    public let jsName = "CentPilotWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        NotificationCenter.default.addObserver(forName: Notification.Name.capacitorOpenURL, object: nil, queue: .main) { [weak self] note in
            guard let obj = note.object as? [String: Any], let url = obj["url"] as? URL, url.scheme == "centpilot-dev" else { return }
            self?.open(url.host ?? "heute", tries: 6)
        }
    }

    private func open(_ what: String, tries: Int) {
        let js: String
        switch what {
        case "add": js = "(function(){var b=document.getElementById('addBtn');if(!b||!window.MP)return false;if(location.hash!=='#heute')location.hash='#heute';b.click();return true})()"
        case "planen": js = "(function(){if(!window.MP)return false;location.hash='#planen';return true})()"
        default: js = "(function(){if(!window.MP)return false;location.hash='#heute';return true})()"
        }
        bridge?.webView?.evaluateJavaScript(js) { [weak self] result, _ in
            if (result as? Bool) != true && tries > 0 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self?.open(what, tries: tries - 1) }
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let data = call.getString("data") ?? ""
        if data.count > 2000 { call.reject("zu groß"); return }
        guard let dir = CPGroup.container else { call.resolve(["shared": false]); return }
        do {
            let file = dir.appendingPathComponent("widget.json")
            if data == "null" {
                if FileManager.default.fileExists(atPath: file.path) { try FileManager.default.removeItem(at: file) }
            } else {
                guard let raw = data.data(using: .utf8), let object = try JSONSerialization.jsonObject(with: raw) as? [String: Any], object["at"] is NSNumber else { call.reject("invalid snapshot"); return }
                let allowed = Set(["title", "value", "light", "status", "sub", "plan"])
                for (key, value) in object where key != "at" {
                    guard allowed.contains(key), let text = value as? String, text.count <= 120 else { call.reject("invalid snapshot"); return }
                }
                try data.write(to: file, atomically: true, encoding: .utf8)
            }
            if #available(iOS 14.0, *) { WidgetCenter.shared.reloadAllTimelines() }
            call.resolve(["shared": true])
        } catch {
            call.resolve(["shared": false])
        }
    }
}
