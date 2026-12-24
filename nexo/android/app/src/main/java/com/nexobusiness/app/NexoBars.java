package com.nexobusiness.app;

import android.graphics.Color;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** With an older WebView the page ends below the status bar. This gives the strip around it the colour of the app's theme. */
@CapacitorPlugin(name = "NexoBars")
public class NexoBars extends Plugin {

    @PluginMethod
    public void color(PluginCall call) {
        int color = Color.parseColor(call.getString("color", "#05080d"));
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(color);
            ((View) getBridge().getWebView().getParent()).setBackgroundColor(color);
            call.resolve();
        });
    }
}
