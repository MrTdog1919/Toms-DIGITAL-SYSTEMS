package de.centpilot.dev;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(WidgetBridge.class); // CentPilot-Widget (Startbildschirm)
        super.onCreate(savedInstanceState);
    }
}
