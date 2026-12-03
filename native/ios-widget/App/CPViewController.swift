import UIKit
import Capacitor

/// Eigener Start-Controller, damit das Widget-Plugin (liegt in der App, nicht in einem Paket) registriert wird.
class CPViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(CentPilotWidgetPlugin())
    }
}
