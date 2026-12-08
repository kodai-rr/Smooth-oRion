package studio.smoothorion.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInstaller;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.OnBackPressedCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import org.json.JSONObject;
import androidx.webkit.WebViewAssetLoader;

public class MainActivity extends AppCompatActivity {
    private static final String HOME = "https://appassets.androidplatform.net/assets/www/index.html";
    private static final String INSTALL_STATUS = "studio.smoothorion.app.INSTALL_STATUS";
    private static final String BROWSER_AGENT = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private WebView web;
    private ValueCallback<Uri[]> filePath;
    private boolean threadOpen;
    private int safeTop;
    private int safeRight;
    private int safeBottom;
    private int safeLeft;
    private int keyboard;
    private File pendingInstall;
    private boolean wideRequested;
    private volatile boolean studioPage;

    private final BroadcastReceiver installResult = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = Build.VERSION.SDK_INT >= 33
                    ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                    : intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm == null) {
                    reportUpdate(100, "The install confirmation did not open.", true, true);
                    return;
                }
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    startActivity(confirm);
                    reportUpdate(96, "Confirm the install to finish the update.", false, false);
                } catch (ActivityNotFoundException error) {
                    reportUpdate(100, "The installer did not open.", true, true);
                }
                return;
            }
            if (status == PackageInstaller.STATUS_SUCCESS) {
                reportUpdate(100, "Update installed. Open Smooth Orion again if it does not restart.", false, true);
                return;
            }
            String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            reportUpdate(100, installFailure(status, message), true, true);
        }
    };

    private final androidx.activity.result.ActivityResultLauncher<Intent> pick = registerForActivityResult(
        new androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult(),
        result -> {
            if (filePath == null) return;
            Uri[] chosen = null;
            if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
                Intent data = result.getData();
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    chosen = new Uri[count];
                    for (int index = 0; index < count; index += 1) {
                        chosen[index] = data.getClipData().getItemAt(index).getUri();
                    }
                } else if (data.getData() != null) {
                    chosen = new Uri[] { data.getData() };
                }
            }
            filePath.onReceiveValue(chosen);
            filePath = null;
        }
    );

    private final androidx.activity.result.ActivityResultLauncher<Intent> allowInstall = registerForActivityResult(
        new androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult(),
        result -> {
            if (pendingInstall == null) return;
            if (Build.VERSION.SDK_INT < 26 || getPackageManager().canRequestPackageInstalls()) launchInstaller(pendingInstall);
            else reportUpdate(100, "Install permission was not granted.", true, true);
        }
    );

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
        }
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        setContentView(R.layout.activity_main);

        web = findViewById(R.id.web);
        View root = findViewById(R.id.root);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets tap = insets.getInsets(WindowInsetsCompat.Type.tappableElement());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            safeTop = Math.max(bars.top, tap.top);
            safeLeft = Math.max(bars.left, tap.left);
            safeRight = Math.max(bars.right, tap.right);
            int bottom = Math.max(bars.bottom, tap.bottom);
            safeBottom = bottom;
            keyboard = ime.bottom;
            applySafeArea();
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(root);
        ContextCompat.registerReceiver(this, installResult, new IntentFilter(INSTALL_STATUS), ContextCompat.RECEIVER_NOT_EXPORTED);

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .setDomain("appassets.androidplatform.net")
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .build();

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setTextZoom(Math.round(100 * textScale()));
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        settings.setUserAgentString(BROWSER_AGENT);
        WebView.setWebContentsDebuggingEnabled(false);
        web.setBackgroundColor(Color.parseColor("#07131c"));
        web.addJavascriptInterface(new ShellBridge(), "SmoothOrion");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("appassets.androidplatform.net".equals(uri.getHost())) {
                    WebResourceResponse local = assets.shouldInterceptRequest(uri);
                    if (local != null) return local;
                    if (uri.getPath() != null && uri.getPath().startsWith("/api/")) return apiPage();
                    return local;
                }
                String scheme = uri.getScheme();
                if (!"https".equals(scheme)) {
                    if ("http".equals(scheme)) return forbidden();
                    return null;
                }
                try {
                    if (!publicHttps(new URL(uri.toString()))) return forbidden();
                } catch (Exception error) {
                    return forbidden();
                }
                if ("OPTIONS".equals(request.getMethod())) return emptyCors();
                if (!"GET".equals(request.getMethod())) return null;
                String dest = header(request, "Sec-Fetch-Dest");
                if (dest != null) {
                    String kind = dest.toLowerCase(Locale.US);
                    if ("audio".equals(kind) || "video".equals(kind) || "image".equals(kind)) return null;
                }
                return proxyGet(request);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                notePage(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                String host = request.getUrl().getHost();
                if ("appassets.androidplatform.net".equals(host) && "https".equals(request.getUrl().getScheme())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                } catch (ActivityNotFoundException error) {
                    return false;
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                notePage(url);
                applySafeArea();
                applyChrome();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePath != null) filePath.onReceiveValue(null);
                filePath = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try {
                    pick.launch(intent);
                } catch (ActivityNotFoundException error) {
                    filePath = null;
                    callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }
        });
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        studioPage = true;
        web.loadUrl(HOME);
        applyChrome();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (wideRequested) {
                    wideRequested = false;
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    if (web != null) web.evaluateJavascript("window.smoothOrionWide&&window.smoothOrionWide(false)", null);
                    applyChrome();
                    return;
                }
                if (threadOpen) {
                    web.evaluateJavascript("window.smoothOrionBack && window.smoothOrionBack()", null);
                    return;
                }
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
            }
        });
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyChrome();
        applySafeArea();
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyChrome();
    }

    @Override
    protected void onDestroy() {
        try {
            unregisterReceiver(installResult);
        } catch (IllegalArgumentException ignored) {
            // The receiver was already removed.
        }
        super.onDestroy();
    }

    private float textScale() {
        Configuration configuration = getResources().getConfiguration();
        float scale = configuration.fontScale;
        if (scale < 0.85f) return 0.85f;
        if (scale > 1.6f) return 1.6f;
        return scale;
    }

    private WebResourceResponse apiPage() {
        String html = "<!DOCTYPE html><html><body style=\"background:#07131c;color:#e7f4fb;font-family:sans-serif;padding:24px\"><p>X and Spotify sign-in call back to a registered studio address. Save the keys in Account. Rooms, stations, sky, news, and the model work on this phone.</p></body></html>";
        return new WebResourceResponse(
            "text/html",
            "utf-8",
            200,
            "OK",
            Collections.singletonMap("Cache-Control", "no-store"),
            new java.io.ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8))
        );
    }

    private static String header(WebResourceRequest request, String name) {
        String value = request.getRequestHeaders().get(name);
        if (value != null) return value;
        return request.getRequestHeaders().get(name.toLowerCase());
    }

    private WebResourceResponse forbidden() {
        return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", Collections.singletonMap("Access-Control-Allow-Origin", "*"), new java.io.ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse emptyCors() {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        headers.put("Access-Control-Allow-Headers", "*");
        headers.put("Access-Control-Max-Age", "86400");
        return new WebResourceResponse("text/plain", "utf-8", 204, "No Content", headers, new java.io.ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse proxyGet(WebResourceRequest request) {
        HttpURLConnection connection = null;
        try {
            URL target = new URL(request.getUrl().toString());
            if (!publicHttps(target)) {
                return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", Collections.singletonMap("Access-Control-Allow-Origin", "*"), new java.io.ByteArrayInputStream(new byte[0]));
            }
            String range = header(request, "Range");
            String accept = header(request, "Accept");
            for (int hop = 0; hop < 6; hop += 1) {
                connection = (HttpURLConnection) target.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(45000);
                connection.setRequestProperty("Accept", accept == null || accept.isEmpty() ? "*/*" : accept);
                connection.setRequestProperty("User-Agent", BROWSER_AGENT);
                if (range != null && !range.isEmpty()) connection.setRequestProperty("Range", range);
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400 && connection.getHeaderField("Location") != null) {
                    URL next = new URL(target, connection.getHeaderField("Location"));
                    connection.disconnect();
                    connection = null;
                    if (!publicHttps(next)) break;
                    target = next;
                    continue;
                }
                String type = connection.getContentType() == null ? "application/octet-stream" : connection.getContentType();
                String mime = type.split(";")[0].trim();
                if (mime.isEmpty()) mime = "application/octet-stream";
                InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                if (stream == null) stream = new java.io.ByteArrayInputStream(new byte[0]);
                Map<String, String> headers = new HashMap<>();
                headers.put("Access-Control-Allow-Origin", "*");
                headers.put("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
                headers.put("Access-Control-Allow-Headers", "*");
                headers.put("Access-Control-Expose-Headers", "*");
                String contentRange = connection.getHeaderField("Content-Range");
                if (contentRange != null) headers.put("Content-Range", contentRange);
                String ranges = connection.getHeaderField("Accept-Ranges");
                if (ranges != null) headers.put("Accept-Ranges", ranges);
                return new WebResourceResponse(mime, null, status, reason(status), headers, stream);
            }
        } catch (Exception error) {
            if (connection != null) connection.disconnect();
        }
        return new WebResourceResponse("text/plain", "utf-8", 502, "Bad Gateway", Collections.singletonMap("Access-Control-Allow-Origin", "*"), new java.io.ByteArrayInputStream(new byte[0]));
    }

    private static String reason(int status) {
        if (status == 200) return "OK";
        if (status == 206) return "Partial Content";
        if (status == 204) return "No Content";
        if (status == 404) return "Not Found";
        if (status >= 200 && status < 300) return "OK";
        if (status >= 400 && status < 500) return "Error";
        return "Bad Gateway";
    }

    private final class ShellBridge {
        @android.webkit.JavascriptInterface
        public void setThreadOpen(boolean open) {
            if (!studioCaller()) return;
            runOnUiThread(() -> threadOpen = open);
        }

        @android.webkit.JavascriptInterface
        public void setWide(boolean on) {
            if (!studioCaller()) return;
            runOnUiThread(() -> {
                wideRequested = on;
                setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                applyChrome();
            });
        }

        @android.webkit.JavascriptInterface
        public String version() {
            if (!studioCaller()) return "";
            try {
                String name = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
                return name == null ? "" : name;
            } catch (Exception error) {
                return "";
            }
        }

        @android.webkit.JavascriptInterface
        public void beginInstall(String url) {
            if (!studioCaller()) return;
            if (!officialApk(url)) {
                reportUpdate(100, "That download is not a Smooth Orion release.", true, true);
                return;
            }
            new Thread(() -> downloadUpdate(url), "smooth-orion-update").start();
        }

        @android.webkit.JavascriptInterface
        public void openUrl(String url) {
            if (!studioCaller()) return;
            if (url == null || !url.startsWith("https://github.com/kodai-rr/Smooth-oRion/")) return;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (ActivityNotFoundException ignored) {
                    // The phone has no browser for this link.
                }
            });
        }

        @android.webkit.JavascriptInterface
        public String httpPost(String url, String body, String contentType, String authorization, String apiKey) {
            if (!studioCaller()) return "403\ntext/plain\n";
            HttpURLConnection connection = null;
            try {
                URL target = new URL(url);
                if (!publicHttps(target)) {
                    String encoded = android.util.Base64.encodeToString("That address is not available.".getBytes(StandardCharsets.UTF_8), android.util.Base64.NO_WRAP);
                    return "400\ntext/plain\n" + encoded;
                }
                connection = (HttpURLConnection) target.openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(45000);
                connection.setDoOutput(true);
                if (contentType != null && !contentType.isEmpty()) connection.setRequestProperty("Content-Type", contentType);
                if (authorization != null && !authorization.isEmpty()) connection.setRequestProperty("Authorization", authorization);
                if (apiKey != null && !apiKey.isEmpty()) connection.setRequestProperty("x-api-key", apiKey);
                byte[] bytes = body == null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
                OutputStream out = connection.getOutputStream();
                out.write(bytes);
                out.close();
                int status = connection.getResponseCode();
                String type = connection.getContentType() == null ? "application/octet-stream" : connection.getContentType();
                InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                byte[] payload = readLimited(stream, 2_000_000);
                String encoded = android.util.Base64.encodeToString(payload, android.util.Base64.NO_WRAP);
                return status + "\n" + type + "\n" + encoded;
            } catch (Exception error) {
                String message = error.getMessage() == null ? "request failed" : error.getMessage();
                String encoded = android.util.Base64.encodeToString(message.getBytes(StandardCharsets.UTF_8), android.util.Base64.NO_WRAP);
                return "502\ntext/plain\n" + encoded;
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
    }

    private static byte[] readLimited(InputStream stream, int cap) throws java.io.IOException {
        if (stream == null) return new byte[0];
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        int total = 0;
        int read;
        while ((read = stream.read(chunk)) != -1 && total < cap) {
            int take = Math.min(read, cap - total);
            buffer.write(chunk, 0, take);
            total += take;
        }
        stream.close();
        return buffer.toByteArray();
    }

    private void notePage(String url) {
        studioPage = url != null && url.startsWith("https://appassets.androidplatform.net/");
    }

    private boolean studioCaller() {
        return studioPage;
    }

    private boolean landscape() {
        return getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
    }

    private void applyChrome() {
        if (web == null) return;
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), web);
        if (landscape()) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
        String mode = landscape() ? "landscape" : "portrait";
        web.evaluateJavascript("document.documentElement.dataset.orient='" + mode + "'", null);
    }

    private static boolean publicHttps(URL url) {
        if (url == null || !"https".equalsIgnoreCase(url.getProtocol())) return false;
        String host = url.getHost();
        if (host == null || host.isEmpty()) return false;
        String name = host.toLowerCase(Locale.US);
        if ("localhost".equals(name) || name.endsWith(".localhost") || name.endsWith(".local")) return false;
        try {
            InetAddress[] found = InetAddress.getAllByName(name);
            if (found.length == 0) return false;
            for (InetAddress address : found) {
                if (reserved(address)) return false;
            }
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    private static boolean reserved(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress() || address.isSiteLocalAddress() || address.isMulticastAddress()) return true;
        byte[] raw = address.getAddress();
        if (raw.length == 16) {
            boolean mapped = raw[10] == (byte) 0xff && raw[11] == (byte) 0xff;
            for (int index = 0; mapped && index < 10; index += 1) if (raw[index] != 0) mapped = false;
            if (mapped) return reservedV4(raw[12] & 0xff, raw[13] & 0xff);
            int first = raw[0] & 0xff;
            return (first & 0xfe) == 0xfc;
        }
        if (raw.length != 4) return true;
        return reservedV4(raw[0] & 0xff, raw[1] & 0xff);
    }

    private static boolean reservedV4(int a, int b) {
        if (a == 0 || a == 10 || a == 127 || a >= 224) return true;
        if (a == 100 && b >= 64 && b <= 127) return true;
        if (a == 169 && b == 254) return true;
        if (a == 172 && b >= 16 && b <= 31) return true;
        if (a == 192 && b == 168) return true;
        if (a == 192 && b == 0) return true;
        return a == 198 && (b == 18 || b == 19);
    }

    private void applySafeArea() {
        if (web == null) return;
        String typing = keyboard > 0 ? "open" : "closed";
        web.evaluateJavascript(
            "document.documentElement.style.setProperty('--safe-top','" + safeTop + "px');"
                + "document.documentElement.style.setProperty('--safe-right','" + safeRight + "px');"
                + "document.documentElement.style.setProperty('--safe-bottom','" + safeBottom + "px');"
                + "document.documentElement.style.setProperty('--safe-left','" + safeLeft + "px');"
                + "document.documentElement.style.setProperty('--ime','" + keyboard + "px');"
                + "document.documentElement.dataset.kb='" + typing + "';",
            null
        );
    }

    private static boolean officialApk(String url) {
        return url != null
            && url.startsWith("https://github.com/kodai-rr/Smooth-oRion/releases/download/")
            && url.endsWith(".apk")
            && !url.contains("..");
    }

    private void downloadUpdate(String url) {
        HttpURLConnection connection = null;
        try {
            URL target = new URL(url);
            for (int hop = 0; hop < 5; hop += 1) {
                connection = (HttpURLConnection) target.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(120000);
                connection.setRequestProperty("Accept", "*/*");
                connection.setRequestProperty("User-Agent", BROWSER_AGENT);
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400 && connection.getHeaderField("Location") != null) {
                    URL next = new URL(target, connection.getHeaderField("Location"));
                    connection.disconnect();
                    connection = null;
                    if (!publicHttps(next)) {
                        reportUpdate(100, "The download left a secure address.", true, true);
                        return;
                    }
                    target = next;
                    continue;
                }
                if (status < 200 || status >= 300) {
                    reportUpdate(100, "The update download returned " + status + ".", true, true);
                    return;
                }
                File dir = new File(getCacheDir(), "updates");
                if (!dir.isDirectory() && !dir.mkdirs()) {
                    reportUpdate(100, "The phone could not store the update.", true, true);
                    return;
                }
                File file = new File(dir, "smooth-orion-update.apk");
                int length = connection.getContentLength();
                try (InputStream input = connection.getInputStream(); OutputStream output = new FileOutputStream(file)) {
                    byte[] chunk = new byte[16384];
                    int total = 0;
                    int last = 8;
                    int read;
                    while ((read = input.read(chunk)) != -1) {
                        output.write(chunk, 0, read);
                        total += read;
                        if (total > 80_000_000) {
                            reportUpdate(100, "The update package is too large.", true, true);
                            return;
                        }
                        int progress = length > 0 ? Math.min(90, 8 + (int) (80L * total / length)) : 40;
                        if (progress >= last + 8) {
                            last = progress;
                            reportUpdate(progress, "Downloading the update", false, false);
                        }
                    }
                }
                connection.disconnect();
                connection = null;
                if (!apkFile(file)) {
                    reportUpdate(100, "The download was not an installable package.", true, true);
                    return;
                }
                pendingInstall = file;
                if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                    reportUpdate(92, "Allow Smooth Orion to install updates, then return here.", false, false);
                    runOnUiThread(() -> allowInstall.launch(new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                    )));
                    return;
                }
                runOnUiThread(() -> launchInstaller(file));
                return;
            }
            reportUpdate(100, "The download did not finish.", true, true);
        } catch (Exception error) {
            String message = error.getMessage() == null ? "The update could not be downloaded." : error.getMessage();
            reportUpdate(100, message, true, true);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static boolean apkFile(File file) {
        try (InputStream input = new FileInputStream(file)) {
            return input.read() == 'P' && input.read() == 'K' && file.length() > 10_000;
        } catch (Exception error) {
            return false;
        }
    }

    private static String installFailure(int status, String message) {
        if (message != null && !message.trim().isEmpty()) return message;
        if (status == PackageInstaller.STATUS_FAILURE_ABORTED) return "The install was cancelled.";
        if (status == PackageInstaller.STATUS_FAILURE_BLOCKED) return "The phone blocked the install.";
        if (status == PackageInstaller.STATUS_FAILURE_CONFLICT) return "This package conflicts with the installed app.";
        if (status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE) return "This package is not compatible with the phone.";
        if (status == PackageInstaller.STATUS_FAILURE_INVALID) return "The update package is not valid.";
        if (status == PackageInstaller.STATUS_FAILURE_STORAGE) return "The phone does not have room for the update.";
        return "The update did not install.";
    }

    private void launchInstaller(File file) {
        try {
            PackageInstaller installer = getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            if (Build.VERSION.SDK_INT >= 26) params.setAppPackageName(getPackageName());
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
            int sessionId = installer.createSession(params);
            PackageInstaller.Session session = installer.openSession(sessionId);
            try {
                try (OutputStream out = session.openWrite("base.apk", 0, file.length()); InputStream in = new FileInputStream(file)) {
                    byte[] chunk = new byte[16384];
                    int read;
                    while ((read = in.read(chunk)) != -1) out.write(chunk, 0, read);
                    session.fsync(out);
                }
                Intent callback = new Intent(INSTALL_STATUS);
                callback.setPackage(getPackageName());
                int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
                PendingIntent pending = PendingIntent.getBroadcast(this, sessionId, callback, flags);
                session.commit(pending.getIntentSender());
                reportUpdate(94, "Opening the installer.", false, false);
            } catch (Exception error) {
                session.abandon();
                throw error;
            } finally {
                session.close();
            }
        } catch (Exception error) {
            String message = error.getMessage() == null ? "The installer did not open." : error.getMessage();
            reportUpdate(100, message, true, true);
        }
    }

    private void reportUpdate(int progress, String log, boolean error, boolean done) {
        if (isDestroyed()) return;
        try {
            JSONObject event = new JSONObject();
            event.put("progress", progress);
            event.put("log", log);
            if (error) event.put("error", true);
            if (done) event.put("done", true);
            String payload = event.toString();
            runOnUiThread(() -> {
                if (web != null) web.evaluateJavascript("window.smoothOrionUpdate&&window.smoothOrionUpdate(" + payload + ")", null);
            });
        } catch (Exception ignored) {
            // The page can ask again from Updates.
        }
    }
}
