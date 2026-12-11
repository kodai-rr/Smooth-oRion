package studio.smoothorion.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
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
import java.util.Arrays;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.NotificationCompat;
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
    private static final String BROWSER_AGENT = "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private WebView web;
    private final AtomicBoolean updateBusy = new AtomicBoolean(false);
    private int stagedSession = -1;
    private ValueCallback<Uri[]> filePath;
    private PermissionRequest captureRequest;
    private boolean threadOpen;
    private int safeTop;
    private int safeRight;
    private int safeBottom;
    private int safeLeft;
    private int keyboard;
    private int appliedTop = -1;
    private int appliedRight = -1;
    private int appliedBottom = -1;
    private int appliedLeft = -1;
    private int appliedKeyboard = -1;
    private final Handler insetsHandler = new Handler(Looper.getMainLooper());
    private final Runnable publishInsets = this::publishSafeArea;
    private boolean wideRequested;
    private View customView;
    private WebChromeClient.CustomViewCallback customCallback;
    private volatile boolean studioPage;

    private final androidx.activity.result.ActivityResultLauncher<String[]> capturePermit = registerForActivityResult(
        new androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions(),
        result -> {
            PermissionRequest request = captureRequest;
            captureRequest = null;
            if (request == null) return;
            boolean granted = true;
            for (Boolean ok : result.values()) {
                if (!Boolean.TRUE.equals(ok)) granted = false;
            }
            if (granted) grantCapture(request);
            else request.deny();
        }
    );

    private void grantCapture(PermissionRequest request) {
        java.util.ArrayList<String> allow = new java.util.ArrayList<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource) || PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                allow.add(resource);
            }
        }
        if (allow.isEmpty()) request.deny();
        else request.grant(allow.toArray(new String[0]));
    }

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
        root.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        web.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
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
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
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
                    if (local != null) {
                        local.setResponseHeaders(isolated(local.getResponseHeaders()));
                        return local;
                    }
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
                if (!request.isForMainFrame()) return true;
                Uri uri = request.getUrl();
                if ("appassets.androidplatform.net".equals(uri.getHost()) && "https".equals(uri.getScheme())) return false;
                if (!browserLink(uri)) return true;
                openBrowser(uri);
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

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) onHideCustomView();
                customView = view;
                customCallback = callback;
                wideRequested = true;
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                ((android.widget.FrameLayout) getWindow().getDecorView()).addView(view, new android.widget.FrameLayout.LayoutParams(
                    android.widget.FrameLayout.LayoutParams.MATCH_PARENT,
                    android.widget.FrameLayout.LayoutParams.MATCH_PARENT
                ));
                applyChrome();
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                ((android.widget.FrameLayout) getWindow().getDecorView()).removeView(customView);
                customView = null;
                if (customCallback != null) customCallback.onCustomViewHidden();
                customCallback = null;
                wideRequested = false;
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                applyChrome();
                if (web != null) web.evaluateJavascript("document.documentElement.dataset.wide='off'", null);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                java.util.ArrayList<String> needed = new java.util.ArrayList<>();
                boolean media = false;
                for (String resource : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                        media = true;
                        if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                            needed.add(Manifest.permission.CAMERA);
                        }
                    }
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                        media = true;
                        if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                            needed.add(Manifest.permission.RECORD_AUDIO);
                        }
                    }
                }
                if (!media) {
                    request.deny();
                    return;
                }
                if (needed.isEmpty()) {
                    grantCapture(request);
                    return;
                }
                if (captureRequest != null) captureRequest.deny();
                captureRequest = request;
                capturePermit.launch(needed.toArray(new String[0]));
            }
        });
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> { });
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
        insetsHandler.removeCallbacks(publishInsets);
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
            if (!publicHttps(target) || packageDownload(target)) {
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
                    if (!publicHttps(next) || packageDownload(next)) break;
                    target = next;
                    continue;
                }
                String type = connection.getContentType() == null ? "application/octet-stream" : connection.getContentType();
                String mime = type.split(";")[0].trim();
                if (mime.isEmpty()) mime = "application/octet-stream";
                if ("application/vnd.android.package-archive".equalsIgnoreCase(mime)) {
                    connection.disconnect();
                    connection = null;
                    return forbidden();
                }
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

    private void postChatNote(String title, String body) {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 41);
            return;
        }
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel("messages") == null) {
            NotificationChannel channel = new NotificationChannel("messages", "Messages", NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("New chat messages");
            manager.createNotificationChannel(channel);
        }
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pending = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        manager.notify(71, new NotificationCompat.Builder(this, "messages")
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pending)
            .build());
    }

    private final class ShellBridge {
        @android.webkit.JavascriptInterface
        public void notify(String title, String body) {
            if (!studioCaller()) return;
            String safeTitle = title == null || title.trim().isEmpty() ? "Chat" : title.trim();
            String safeBody = body == null ? "" : body.trim();
            runOnUiThread(() -> postChatNote(safeTitle.length() > 80 ? safeTitle.substring(0, 80) : safeTitle, safeBody.length() > 180 ? safeBody.substring(0, 180) : safeBody));
        }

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
        public String platform() {
            if (!studioCaller()) return "";
            return "android";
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
                reportUpdate(100, "That download is not a Smooth Orion release.", true, true, "failed");
                return;
            }
            if (!updateBusy.compareAndSet(false, true)) {
                reportUpdate(8, "An update is already in progress.", false, false, "download");
                return;
            }
            new Thread(() -> installApk(url), "orion-update").start();
        }

        public void finishInstall() {
            if (!studioCaller()) return;
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                runOnUiThread(() -> {
                    try {
                        Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        startActivity(settings);
                    } catch (ActivityNotFoundException ignored) {
                        // The phone has no screen for this permission.
                    }
                    reportUpdate(100, "Allow Smooth Orion to install updates, then try again. Android will not install an APK silently.", true, true, "failed");
                });
                return;
            }
            if (!updateBusy.compareAndSet(false, true)) return;
            File file = new File(getCacheDir(), "smooth-orion-update.apk");
            String problem = verifyApk(file);
            if (problem != null) {
                updateBusy.set(false);
                file.delete();
                reportUpdate(100, problem, true, true, "failed");
                return;
            }
            commitApk(file);
        }

        @android.webkit.JavascriptInterface
        public void openUrl(String url) {
            if (!studioCaller()) return;
            if (url == null || !url.startsWith("https://github.com/kodai-rr/Smooth-oRion/")) return;
            Uri uri = Uri.parse(url);
            if (!browserLink(uri)) return;
            runOnUiThread(() -> openBrowser(uri));
        }

        @android.webkit.JavascriptInterface
        public String httpPost(String url, String body, String contentType, String authorization, String apiKey) {
            byte[] bytes = body == null ? new byte[0] : body.getBytes(StandardCharsets.UTF_8);
            return postHttps(url, bytes, contentType, authorization, apiKey);
        }

        @android.webkit.JavascriptInterface
        public String httpPostB64(String url, String bodyB64, String contentType, String authorization, String apiKey) {
            try {
                byte[] bytes = bodyB64 == null || bodyB64.isEmpty() ? new byte[0] : android.util.Base64.decode(bodyB64, android.util.Base64.DEFAULT);
                return postHttps(url, bytes, contentType, authorization, apiKey);
            } catch (IllegalArgumentException error) {
                String encoded = android.util.Base64.encodeToString("The audio clip was not valid.".getBytes(StandardCharsets.UTF_8), android.util.Base64.NO_WRAP);
                return "400\ntext/plain\n" + encoded;
            }
        }
    }

    private String postHttps(String url, byte[] bytes, String contentType, String authorization, String apiKey) {
        if (!studioCaller()) return "403\ntext/plain\n";
        HttpURLConnection connection = null;
        try {
            URL target = new URL(url);
            if (!publicHttps(target) || !allowedPost(target.getHost())) {
                String encoded = android.util.Base64.encodeToString("That address is not available.".getBytes(StandardCharsets.UTF_8), android.util.Base64.NO_WRAP);
                return "400\ntext/plain\n" + encoded;
            }
            connection = (HttpURLConnection) target.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(15000);
            connection.setReadTimeout(45000);
            connection.setDoOutput(true);
            if (contentType != null && !contentType.isEmpty()) connection.setRequestProperty("Content-Type", contentType);
            if (authorization != null && !authorization.isEmpty()) connection.setRequestProperty("Authorization", authorization);
            if (apiKey != null && !apiKey.isEmpty()) connection.setRequestProperty("x-api-key", apiKey);
            OutputStream out = connection.getOutputStream();
            out.write(bytes == null ? new byte[0] : bytes);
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
        if (wideRequested) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else if (landscape()) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
        String mode = landscape() ? "landscape" : "portrait";
        web.evaluateJavascript("document.documentElement.dataset.orient='" + mode + "'", null);
    }

    private void openBrowser(Uri uri) {
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, uri);
            view.addCategory(Intent.CATEGORY_BROWSABLE);
            view.setComponent(null);
            view.setSelector(null);
            startActivity(view);
        } catch (ActivityNotFoundException ignored) {
            // The phone has no browser for this link.
        }
    }

    private static boolean browserLink(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) return false;
        if (uri.getUserInfo() != null) return false;
        String host = uri.getHost();
        if (host == null || host.isEmpty()) return false;
        String name = host.toLowerCase(Locale.US);
        if ("localhost".equals(name) || name.endsWith(".localhost") || name.endsWith(".local")) return false;
        for (int index = 0; index < name.length(); index += 1) {
            char ch = name.charAt(index);
            if (ch != '.' && ch != ':' && !Character.isDigit(ch) && ch != '[' && ch != ']') return true;
        }
        return false;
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
        insetsHandler.removeCallbacks(publishInsets);
        insetsHandler.postDelayed(publishInsets, 80);
    }

    private void publishSafeArea() {
        if (web == null || isDestroyed()) return;
        int shown = keyboard > 80 ? keyboard : 0;
        if (shown == appliedKeyboard && safeTop == appliedTop && safeRight == appliedRight && safeBottom == appliedBottom && safeLeft == appliedLeft) return;
        appliedKeyboard = shown;
        appliedTop = safeTop;
        appliedRight = safeRight;
        appliedBottom = safeBottom;
        appliedLeft = safeLeft;
        web.evaluateJavascript(
            "(function(){"
                + "var root=document.documentElement;"
                + "root.style.setProperty('--safe-top','" + safeTop + "px');"
                + "root.style.setProperty('--safe-right','" + safeRight + "px');"
                + "root.style.setProperty('--safe-bottom','" + safeBottom + "px');"
                + "root.style.setProperty('--safe-left','" + safeLeft + "px');"
                + "if(window.__orionKeyboard){window.__orionKeyboard(" + shown + ");}"
                + "})();",
            null
        );
    }

    private static boolean packageDownload(URL url) {
        String path = url.getPath();
        return path != null && path.toLowerCase(Locale.US).endsWith(".apk");
    }

    private static boolean officialApk(String url) {
        if (url == null || url.indexOf('@') >= 0 || url.indexOf('\\') >= 0 || url.contains("..")) return false;
        try {
            URL parsed = new URL(url);
            if (!"https".equalsIgnoreCase(parsed.getProtocol())) return false;
            if (parsed.getUserInfo() != null || parsed.getQuery() != null || parsed.getRef() != null) return false;
            if (!"github.com".equalsIgnoreCase(parsed.getHost())) return false;
            String path = parsed.getPath();
            return path != null && path.matches("/kodai-rr/Smooth-oRion/releases/download/v\\d+\\.\\d+\\.\\d+/Smooth-Orion-android-\\d+\\.\\d+\\.\\d+\\.apk");
        } catch (Exception error) {
            return false;
        }
    }

    private static boolean allowedPost(String host) {
        if (host == null) return false;
        String name = host.toLowerCase(Locale.US);
        return "api.x.ai".equals(name)
            || "openrouter.ai".equals(name)
            || "api.groq.com".equals(name)
            || "generativelanguage.googleapis.com".equals(name)
            || "api.openai.com".equals(name)
            || "api.anthropic.com".equals(name)
            || "api.kartaview.org".equals(name);
    }

    private void installApk(String url) {
        File file = new File(getCacheDir(), "smooth-orion-update.apk");
        HttpURLConnection connection = null;
        try {
            reportUpdate(8, "Downloading the update.", false, false, "download");
            String current = url;
            for (int hop = 0; hop < 4; hop += 1) {
                URL target = new URL(current);
                if (!"https".equalsIgnoreCase(target.getProtocol()) || !releaseHost(target.getHost())) {
                    throw new IllegalStateException("Could not reach GitHub");
                }
                connection = (HttpURLConnection) target.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(120000);
                connection.setRequestProperty("User-Agent", "SmoothOrion");
                int status = connection.getResponseCode();
                if (status >= 300 && status < 400) {
                    String location = connection.getHeaderField("Location");
                    connection.disconnect();
                    connection = null;
                    if (location == null) throw new IllegalStateException("Could not reach GitHub");
                    current = new URL(target, location).toString();
                    continue;
                }
                if (status != 200) throw new IllegalStateException("GitHub returned " + status);
                int total = connection.getContentLength();
                InputStream input = connection.getInputStream();
                FileOutputStream output = new FileOutputStream(file);
                byte[] chunk = new byte[16384];
                int read;
                int got = 0;
                while ((read = input.read(chunk)) != -1) {
                    output.write(chunk, 0, read);
                    got += read;
                    if (total > 0) reportUpdate(Math.min(88, 8 + (got * 80 / total)), "Downloading the update.", false, false, "download");
                }
                output.close();
                input.close();
                break;
            }
            if (connection == null) throw new IllegalStateException("Could not reach GitHub");
            connection.disconnect();
            connection = null;
            reportUpdate(92, "Checking the package, signature, and version.", false, false, "verify");
            String problem = verifyApk(file);
            if (problem != null) {
                file.delete();
                reportUpdate(100, problem, true, true, "failed");
                return;
            }
            reportUpdate(100, "The update is verified. Restart Smooth Orion to install it. Android will ask you to allow the install.", false, false, "ready");
        } catch (Exception error) {
            String message = error.getMessage() == null ? "The update did not apply." : error.getMessage();
            reportUpdate(100, message, true, true, "failed");
        } finally {
            updateBusy.set(false);
            if (connection != null) connection.disconnect();
        }
    }

    private void commitApk(File file) {
        try {
            reportUpdate(94, "Asking Android to install the update.", false, false, "install");
            PackageInstaller installer = getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(getPackageName());
            params.setSize(file.length());
            int sessionId = installer.createSession(params);
            stagedSession = sessionId;
            PackageInstaller.Session session = installer.openSession(sessionId);
            OutputStream out = session.openWrite("smooth-orion", 0, file.length());
            FileInputStream input = new FileInputStream(file);
            byte[] chunk = new byte[16384];
            int read;
            while ((read = input.read(chunk)) != -1) out.write(chunk, 0, read);
            session.fsync(out);
            input.close();
            out.close();
            Intent restart = new Intent(this, MainActivity.class);
            restart.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
            PendingIntent pending = PendingIntent.getActivity(this, sessionId, restart, flags);
            installer.registerSessionCallback(new PackageInstaller.SessionCallback() {
                @Override public void onCreated(int id) {}
                @Override public void onBadgingChanged(int id) {}
                @Override public void onActiveChanged(int id, boolean active) {}
                @Override public void onProgressChanged(int id, float progress) {}
                @Override public void onFinished(int id, boolean success) {
                    if (id != stagedSession) return;
                    getPackageManager().getPackageInstaller().unregisterSessionCallback(this);
                    if (!success) {
                        updateBusy.set(false);
                        reportUpdate(100, "Android did not install the update. The current app was left in place.", true, true, "failed");
                    }
                }
            }, new Handler(Looper.getMainLooper()));
            session.commit(pending.getIntentSender());
            session.close();
            reportUpdate(100, "Android needs your permission to install this update. It cannot be installed silently.", false, false, "confirm");
        } catch (Exception error) {
            updateBusy.set(false);
            String message = error.getMessage() == null ? "The update did not apply." : error.getMessage();
            reportUpdate(100, message, true, true, "failed");
        }
    }

    private String verifyApk(File file) {
        if (file == null || !file.isFile() || file.length() < 1000) return "The update package is missing.";
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo installed;
        try {
            installed = getPackageManager().getPackageInfo(getPackageName(), flags);
        } catch (Exception error) {
            return "This install could not be read.";
        }
        PackageInfo incoming = getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(), flags);
        if (incoming == null) return "The update package could not be read.";
        if (!getPackageName().equals(incoming.packageName)) return "The update is for a different app.";
        if (versionCode(incoming) <= versionCode(installed)) return "That package is not a newer version.";
        if (!sameSigners(installed, incoming)) return "The update is not signed by this Smooth Orion app.";
        return null;
    }

    private static long versionCode(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) return info.getLongVersionCode();
        return info.versionCode;
    }

    private static boolean sameSigners(PackageInfo left, PackageInfo right) {
        Signature[] first = signers(left);
        Signature[] second = signers(right);
        if (first == null || second == null || first.length == 0 || second.length == 0 || first.length != second.length) return false;
        String[] a = new String[first.length];
        String[] b = new String[second.length];
        for (int index = 0; index < first.length; index += 1) a[index] = first[index].toCharsString();
        for (int index = 0; index < second.length; index += 1) b[index] = second[index].toCharsString();
        Arrays.sort(a);
        Arrays.sort(b);
        return Arrays.equals(a, b);
    }

    private static Signature[] signers(PackageInfo info) {
        if (Build.VERSION.SDK_INT >= 28) {
            if (info.signingInfo == null) return null;
            return info.signingInfo.getApkContentsSigners();
        }
        return info.signatures;
    }

    private static Map<String, String> isolated(Map<String, String> headers) {
        Map<String, String> next = new HashMap<>();
        if (headers != null) next.putAll(headers);
        next.put("Cross-Origin-Opener-Policy", "same-origin");
        next.put("Cross-Origin-Embedder-Policy", "credentialless");
        return next;
    }

    private static boolean releaseHost(String host) {
        if (host == null) return false;
        String name = host.toLowerCase(Locale.US);
        return "github.com".equals(name)
            || "release-assets.githubusercontent.com".equals(name)
            || "objects.githubusercontent.com".equals(name)
            || "github-releases.githubusercontent.com".equals(name);
    }

    private void reportUpdate(int progress, String log, boolean error, boolean done) {
        reportUpdate(progress, log, error, done, "");
    }

    private void reportUpdate(int progress, String log, boolean error, boolean done, String phase) {
        if (isDestroyed()) return;
        try {
            JSONObject event = new JSONObject();
            event.put("progress", progress);
            event.put("log", log);
            if (phase != null && !phase.isEmpty()) event.put("phase", phase);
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
