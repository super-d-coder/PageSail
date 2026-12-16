package com.readverse.app;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Process;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

@CapacitorPlugin(name = "PageSailShare")
public class PageSailSharePlugin extends Plugin {
    private static final int LIMIT = 25 * 1024 * 1024;
    private static final class Pending {
        final Uri uri;
        InputStream stream;
        int bytes;
        Pending(Uri uri) { this.uri = uri; }
        void close() {
            if (stream != null) {
                try { stream.close(); } catch (IOException ignored) {}
                stream = null;
            }
            bytes = 0;
        }
    }
    private final Map<String, Pending> shares = new HashMap<>();

    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        JSObject data = new JSObject();
        String mime = intent.getType();
        if ("text/plain".equals(mime) && intent.hasExtra(Intent.EXTRA_TEXT)) {
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if (text == null || text.length() == 0) return;
            data.put("text", text.toString());
            String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (title != null) data.put("title", title);
        } else {
            Object extra = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            Uri uri = extra instanceof Uri ? (Uri) extra : null;
            if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0)
                uri = intent.getClipData().getItemAt(0).getUri();
            if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null
                    || uri.getAuthority().startsWith(getContext().getPackageName())
                    || getContext().checkUriPermission(uri, Process.myPid(), Process.myUid(),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED) {
                data.put("error", "permission");
            } else {
                synchronized (shares) {
                    if (shares.size() >= 8) data.put("error", "full");
                    else {
                        String token = UUID.randomUUID().toString();
                        shares.put(token, new Pending(uri));
                        data.put("token", token);
                        data.put("mime", mime);
                    }
                }
            }
        }
        notifyListeners("share", data, true);
        intent.setAction(null);
    }

    // Only the opaque token is accepted from the WebView. Read after confirmation.
    @PluginMethod
    public void readChunk(PluginCall call) {
        Pending file;
        synchronized (shares) { file = shares.get(call.getString("token")); }
        if (file == null) { call.reject("expired"); return; }
        synchronized (file) {
            try {
                if (file.stream == null) file.stream = getContext().getContentResolver().openInputStream(file.uri);
                if (file.stream == null) throw new IOException();
                byte[] buffer = new byte[192 * 1024];
                int n = file.stream.read(buffer);
                if (n > LIMIT - file.bytes) {
                    file.close();
                    call.reject("oversize");
                    return;
                }
                JSObject result = new JSObject();
                if (n <= 0) file.close();
                else {
                    file.bytes += n;
                    result.put("chunk", Base64.encodeToString(buffer, 0, n, Base64.NO_WRAP));
                }
                result.put("done", n <= 0);
                call.resolve(result);
            } catch (IOException | RuntimeException e) {
                file.close();
                call.reject("unreadable");
            }
        }
    }

    @PluginMethod
    public void release(PluginCall call) {
        Pending file;
        synchronized (shares) { file = shares.remove(call.getString("token")); }
        if (file != null) synchronized (file) { file.close(); }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (shares) {
            for (Pending file : shares.values()) file.close();
            shares.clear();
        }
    }
}
