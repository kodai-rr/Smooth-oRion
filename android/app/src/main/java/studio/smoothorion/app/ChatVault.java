package studio.smoothorion.app;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.webkit.WebMessage;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** Hidden page that holds chat secrets. The visible chat page never receives them. */
final class ChatVault {
    private static final String HOME = "https://appassets.androidplatform.net/assets/www/vault.html";
    private static final Uri ORIGIN = Uri.parse("https://appassets.androidplatform.net");

    interface Ui {
        void onUi(Runnable work);
        void showRecovery(String value);
        String post(String url, byte[] body, String contentType, String authorization, String apiKey);
    }

    private final Context context;
    private final WebViewAssetLoader assets;
    private final Ui ui;
    private final ExecutorService work = Executors.newSingleThreadExecutor();
    private final Map<String, CompletableFuture<String>> pending = new ConcurrentHashMap<>();
    private final CompletableFuture<Void> ready = new CompletableFuture<>();
    private volatile WebView view;
    private int sequence;

    ChatVault(Context context, WebViewAssetLoader assets, Ui ui) {
        this.context = context;
        this.assets = assets;
        this.ui = ui;
    }

    @SuppressLint("SetJavaScriptEnabled")
    void start(Runnable onReady) {
        ui.onUi(() -> {
            view = new WebView(context);
            WebSettings settings = view.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setGeolocationEnabled(false);
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setSupportMultipleWindows(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
            WebView.setWebContentsDebuggingEnabled(false);
            view.setBackgroundColor(Color.TRANSPARENT);
            java.util.Set<String> origin = Collections.singleton(ORIGIN.toString());
            WebViewCompat.addWebMessageListener(view, "VaultHost", origin, (web, message, source, isMainFrame, reply) -> {
                if (!isMainFrame || !"https".equals(source.getScheme()) || !"appassets.androidplatform.net".equals(source.getHost())) return;
                String data = message.getData();
                if (data == null || data.length() > 3_000_000) return;
                work.execute(() -> onVault(data));
            });
            view.setWebViewClient(new WebViewClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView web, WebResourceRequest request) {
                    Uri uri = request.getUrl();
                    if ("appassets.androidplatform.net".equals(uri.getHost())) {
                        WebResourceResponse local = assets.shouldInterceptRequest(uri);
                        if (local != null) {
                            Map<String, String> headers = new HashMap<>();
                            if (local.getResponseHeaders() != null) headers.putAll(local.getResponseHeaders());
                            headers.put("Cross-Origin-Opener-Policy", "same-origin");
                            headers.put("Cross-Origin-Embedder-Policy", "credentialless");
                            local.setResponseHeaders(headers);
                            return local;
                        }
                        return text("text/plain", 404, "Not Found");
                    }
                    if (!"https".equals(uri.getScheme())) return text("text/plain", 403, "Forbidden");
                    return null;
                }
            });
            view.loadUrl(HOME);
        });
        work.execute(() -> {
            try {
                ready.get(20, TimeUnit.SECONDS);
            } catch (Exception ignored) {
                // The chat still opens. Calls that need the vault fail closed.
            }
            ui.onUi(onReady);
        });
    }

    void destroy() {
        work.shutdownNow();
        ui.onUi(() -> {
            if (view == null) return;
            view.destroy();
            view = null;
        });
    }

    String ask(String op, JSONObject fields) {
        if (!ready.isDone() || view == null) return "";
        String id = "n" + (++sequence);
        CompletableFuture<String> future = new CompletableFuture<>();
        pending.put(id, future);
        try {
            JSONObject body = fields == null ? new JSONObject() : new JSONObject(fields.toString());
            body.put("id", id);
            body.put("op", op);
            String script = "window.__orionVault&&window.__orionVault(" + body + ")";
            ui.onUi(() -> {
                if (view != null) view.evaluateJavascript(script, null);
            });
            return future.get(25, TimeUnit.SECONDS);
        } catch (Exception error) {
            return "";
        } finally {
            pending.remove(id);
        }
    }

    private void onVault(String raw) {
        try {
            JSONObject msg = new JSONObject(raw);
            if (msg.has("op")) {
                String id = msg.optString("id");
                String result = serve(msg);
                reply(new JSONObject().put("id", id).put("result", result).toString());
                return;
            }
            String event = msg.optString("event");
            if ("ready".equals(event)) {
                ready.complete(null);
                return;
            }
            if ("recovery".equals(event)) {
                String value = msg.optString("value");
                if (!value.isEmpty()) ui.onUi(() -> ui.showRecovery(value));
                return;
            }
            String id = msg.optString("id");
            CompletableFuture<String> future = pending.get(id);
            if (future != null) future.complete(msg.optString("result"));
        } catch (Exception ignored) {
            // A malformed vault message is dropped.
        }
    }

    private String serve(JSONObject msg) {
        String op = msg.optString("op");
        if ("secretRead".equals(op)) {
            String name = msg.optString("name");
            int max = "session".equals(name) ? 200_000 : 16_000;
            String saved = SecretBox.read(context, name);
            if (saved == null || saved.length() > max) return "{\"ok\":false}";
            try {
                return new JSONObject().put("ok", true).put("value", saved).toString();
            } catch (Exception error) {
                return "{\"ok\":false}";
            }
        }
        if ("secretWrite".equals(op)) {
            String name = msg.optString("name");
            int max = "session".equals(name) ? 200_000 : 16_000;
            return SecretBox.write(context, name, msg.optString("body"), max) ? "1" : "0";
        }
        if ("httpPost".equals(op)) {
            byte[] bytes = msg.optString("body").getBytes(java.nio.charset.StandardCharsets.UTF_8);
            return ui.post(msg.optString("url"), bytes, msg.optString("contentType"), msg.optString("authorization"), msg.optString("apiKey"));
        }
        if ("httpPostB64".equals(op)) {
            try {
                String body = msg.optString("body");
                byte[] bytes = body.isEmpty() ? new byte[0] : android.util.Base64.decode(body, android.util.Base64.DEFAULT);
                return ui.post(msg.optString("url"), bytes, msg.optString("contentType"), msg.optString("authorization"), msg.optString("apiKey"));
            } catch (IllegalArgumentException error) {
                return "400\ntext/plain\n";
            }
        }
        return "";
    }

    private void reply(String json) {
        ui.onUi(() -> {
            if (view != null) view.postWebMessage(new WebMessage(json), ORIGIN);
        });
    }

    private static WebResourceResponse text(String type, int status, String reason) {
        return new WebResourceResponse(type, "utf-8", status, reason, Collections.emptyMap(), new java.io.ByteArrayInputStream(new byte[0]));
    }
}
