package studio.smoothorion.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    private static final String PREF = "studio-url";

    private WebView web;
    private EditText address;
    private TextView hint;
    private ValueCallback<Uri[]> filePath;

    private final ActivityResultLauncher<Intent> pick = registerForActivityResult(
        new ActivityResultContracts.StartActivityForResult(),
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
        setContentView(R.layout.activity_main);
        web = findViewById(R.id.web);
        address = findViewById(R.id.address);
        hint = findViewById(R.id.hint);
        Button open = findViewById(R.id.open);

        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String scheme = request.getUrl().getScheme();
                return scheme == null || !(scheme.equals("http") || scheme.equals("https"));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                hint.setVisibility(TextView.GONE);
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
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);

        String saved = getPreferences(MODE_PRIVATE).getString(PREF, "");
        if (!saved.isEmpty()) {
            address.setText(saved);
            web.loadUrl(saved);
        }
        open.setOnClickListener(view -> connect());
        address.setOnEditorActionListener((view, actionId, event) -> {
            boolean go = actionId == EditorInfo.IME_ACTION_GO
                || (event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER && event.getAction() == KeyEvent.ACTION_DOWN);
            if (!go) return false;
            connect();
            return true;
        });
    }

    private void connect() {
        String url = studioUrl(address.getText().toString());
        if (url.isEmpty()) {
            Toast.makeText(this, R.string.bad_address, Toast.LENGTH_SHORT).show();
            return;
        }
        address.setText(url);
        getPreferences(MODE_PRIVATE).edit().putString(PREF, url).apply();
        web.loadUrl(url);
    }

    private String studioUrl(String raw) {
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) return "";
        if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) trimmed = "http://" + trimmed;
        Uri uri = Uri.parse(trimmed);
        String scheme = uri.getScheme();
        if (uri.getHost() == null || scheme == null || !(scheme.equals("http") || scheme.equals("https"))) return "";
        return trimmed;
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
            return;
        }
        super.onBackPressed();
    }
}
