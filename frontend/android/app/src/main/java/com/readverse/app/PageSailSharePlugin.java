package com.readverse.app;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PageSailShare")
public class PageSailSharePlugin extends Plugin {
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())
                || !"text/plain".equals(intent.getType())) return;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null || text.length() == 0) return;
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        JSObject data = new JSObject();
        data.put("text", text.toString());
        if (title != null) data.put("title", title);
        // BridgeActivity forwards both the launch intent and later shares.
        notifyListeners("share", data, true);
        intent.removeExtra(Intent.EXTRA_TEXT);
        intent.removeExtra(Intent.EXTRA_SUBJECT);
    }
}
