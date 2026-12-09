package com.cybergamepire.scriptor;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Collections;
import java.util.UUID;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/";
    private static final int OPEN_FILE = 1;
    private static final int SAVE_FILE = 2;
    private static final String CONTENT_POLICY = "default-src 'none'; script-src 'self'; worker-src 'self'; "
            + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; "
            + "object-src 'none'; frame-src 'none'; base-uri 'none'";

    private final AndroidBridge bridge = new AndroidBridge();
    private WebView webView;
    private ValueCallback<Uri[]> fileSelection;
    private boolean printing;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        webView = new WebView(this);
        webView.setBackgroundColor(0xffeef0e8);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setUseWideViewPort(true);

        webView.addJavascriptInterface(bridge, "ScriptorAndroid");
        webView.setWebViewClient(new LocalContent());
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams chooser) {
                if (fileSelection != null) fileSelection.onReceiveValue(null);
                fileSelection = callback;
                try {
                    startActivityForResult(chooser.createIntent(), OPEN_FILE);
                } catch (ActivityNotFoundException error) {
                    fileSelection = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xffeef0e8);
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        if (state == null || webView.restoreState(state) == null) webView.loadUrl(HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        if (webView != null) webView.saveState(state);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == OPEN_FILE && fileSelection != null) {
            ValueCallback<Uri[]> callback = fileSelection;
            fileSelection = null;
            Uri[] selected = result == RESULT_OK ? selectedFiles(data) : null;
            if (selected != null) {
                for (Uri uri : selected) {
                    if (uri == null || !"content".equals(uri.getScheme())) {
                        callback.onReceiveValue(null);
                        return;
                    }
                }
            }
            callback.onReceiveValue(selected);
        } else if (request == SAVE_FILE) {
            bridge.saveTo(result == RESULT_OK && data != null ? data.getData() : null);
        }
    }

    private static Uri[] selectedFiles(Intent data) {
        if (data == null) return null;
        ClipData items = data.getClipData();
        if (items != null && items.getItemCount() > 0) {
            Uri[] files = new Uri[items.getItemCount()];
            for (int i = 0; i < files.length; i++) files[i] = items.getItemAt(i).getUri();
            return files;
        }
        Uri file = data.getData();
        return file == null ? null : new Uri[]{file};
    }

    @Override
    protected void onDestroy() {
        if (fileSelection != null) {
            fileSelection.onReceiveValue(null);
            fileSelection = null;
        }
        bridge.close();
        if (webView != null) {
            webView.removeJavascriptInterface("ScriptorAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getEncodedAuthority());
    }

    private final class LocalContent extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (isLocal(url)) return !"/".equals(url.getPath());
            if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())
                    && "boosty.to".equals(url.getEncodedAuthority())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException error) {
                    Toast.makeText(MainActivity.this, R.string.browser_unavailable, Toast.LENGTH_SHORT).show();
                }
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isLocal(uri) && "GET".equals(request.getMethod())) {
                String path = uri.getPath();
                String asset = "/".equals(path) ? "index.html" : path == null ? "" : path.substring(1);
                String mime = assetType(asset);
                if (mime != null) {
                    try {
                        return new WebResourceResponse(mime, "UTF-8", 200, "OK",
                                Collections.singletonMap("Content-Security-Policy", CONTENT_POLICY),
                                getAssets().open(asset));
                    } catch (IOException ignored) {
                        // Missing assets use the same response as unrecognized paths.
                    }
                }
            }
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }

    private static String assetType(String name) {
        switch (name) {
            case "index.html": return "text/html";
            case "style.css":
            case "android.css": return "text/css";
            case "android.js":
            case "app.js":
            case "i18n.js":
            case "locale-packs.js":
            case "notebook.js":
            case "photo-worker.js":
            case "photo.js":
            case "printing.js":
            case "profiles.js":
            case "vendor/bidi-js/bidi.min.js": return "text/javascript";
            case "hyphenation/hyph-ru.tex": return "text/plain";
            case "favicon.ico": return "image/x-icon";
            default: return null;
        }
    }

    private void afterPrint() {
        printing = false;
        if (webView != null) webView.evaluateJavascript("window.dispatchEvent(new Event('afterprint'))", null);
    }

    private void printPage(String paper, boolean landscape, boolean duplex) {
        if (webView == null || printing) return;
        PrintManager manager = getSystemService(PrintManager.class);
        if (manager == null) {
            afterPrint();
            return;
        }
        PrintAttributes.MediaSize size = "A5".equals(paper)
                ? PrintAttributes.MediaSize.ISO_A5 : PrintAttributes.MediaSize.ISO_A4;
        PrintAttributes attributes = new PrintAttributes.Builder()
                .setMediaSize(landscape ? size.asLandscape() : size.asPortrait())
                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                .setDuplexMode(!duplex ? PrintAttributes.DUPLEX_MODE_NONE
                        : landscape ? PrintAttributes.DUPLEX_MODE_SHORT_EDGE : PrintAttributes.DUPLEX_MODE_LONG_EDGE)
                .build();
        PrintDocumentAdapter document = webView.createPrintDocumentAdapter("Scriptor");
        printing = true;
        try {
            manager.print("Scriptor", new PrintDocumentAdapter() {
                @Override public void onStart() { document.onStart(); }
                @Override public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes,
                        CancellationSignal cancellation, LayoutResultCallback callback, Bundle extras) {
                    document.onLayout(oldAttributes, newAttributes, cancellation, callback, extras);
                }
                @Override public void onWrite(PageRange[] pages, ParcelFileDescriptor output,
                        CancellationSignal cancellation, WriteResultCallback callback) {
                    document.onWrite(pages, output, cancellation, callback);
                }
                @Override public void onFinish() {
                    document.onFinish();
                    afterPrint();
                }
            }, attributes);
        } catch (IllegalStateException | IllegalArgumentException error) {
            afterPrint();
            Toast.makeText(this, R.string.print_unavailable, Toast.LENGTH_SHORT).show();
        }
    }

    private static final class ExportFile {
        final String id = UUID.randomUUID().toString();
        final String filename;
        final String mime;
        final File file;
        FileOutputStream stream;

        ExportFile(String filename, String mime, File file, FileOutputStream stream) {
            this.filename = filename;
            this.mime = mime;
            this.file = file;
            this.stream = stream;
        }

        void discard() {
            if (stream != null) {
                try { stream.close(); } catch (IOException ignored) {}
            }
            file.delete();
        }
    }

    private final class AndroidBridge {
        private ExportFile pending;

        @JavascriptInterface
        public synchronized String beginExport(String filename, String mime) {
            if (pending != null) return "";
            File file = null;
            try {
                file = File.createTempFile("scriptor-", ".export", getCacheDir());
                pending = new ExportFile(new File(filename).getName(), mime, file, new FileOutputStream(file));
                return pending.id;
            } catch (IOException error) {
                if (file != null) file.delete();
                return "";
            }
        }

        @JavascriptInterface
        public synchronized boolean appendExport(String id, String data) {
            if (pending == null || !pending.id.equals(id) || pending.stream == null) return false;
            try {
                pending.stream.write(Base64.decode(data, Base64.DEFAULT));
                return true;
            } catch (IOException | IllegalArgumentException error) {
                return false;
            }
        }

        @JavascriptInterface
        public synchronized boolean finishExport(String id) {
            if (pending == null || !pending.id.equals(id) || pending.stream == null) return false;
            try {
                pending.stream.close();
                pending.stream = null;
            } catch (IOException error) {
                return false;
            }
            ExportFile file = pending;
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) {
                    cancelExport(file.id);
                    return;
                }
                Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(file.mime)
                        .putExtra(Intent.EXTRA_TITLE, file.filename);
                try {
                    startActivityForResult(picker, SAVE_FILE);
                } catch (ActivityNotFoundException error) {
                    cancelExport(file.id);
                    report(file.id, "error");
                }
            });
            return true;
        }

        @JavascriptInterface
        public synchronized void cancelExport(String id) {
            if (pending != null && pending.id.equals(id)) close();
        }

        @JavascriptInterface
        public void printDocument(String paper, boolean landscape, boolean duplex) {
            runOnUiThread(() -> printPage(paper, landscape, duplex));
        }

        synchronized void close() {
            if (pending != null) pending.discard();
            pending = null;
        }

        synchronized void saveTo(Uri uri) {
            ExportFile file = pending;
            pending = null;
            if (file == null) return;
            if (uri == null) {
                file.discard();
                report(file.id, "cancelled");
                return;
            }
            new Thread(() -> {
                String result = "saved";
                try (InputStream source = new FileInputStream(file.file);
                        OutputStream destination = getContentResolver().openOutputStream(uri)) {
                    if (destination == null) throw new IOException("Destination unavailable");
                    byte[] buffer = new byte[65536];
                    for (int count; (count = source.read(buffer)) != -1;) destination.write(buffer, 0, count);
                } catch (IOException | SecurityException error) {
                    result = "error";
                } finally {
                    file.discard();
                }
                report(file.id, result);
            }, "Scriptor export").start();
        }

        private void report(String id, String result) {
            runOnUiThread(() -> {
                if (webView == null) return;
                String event = "new CustomEvent('scriptor-android-saved',{detail:{id:"
                        + JSONObject.quote(id) + ",result:" + JSONObject.quote(result) + "}})";
                webView.evaluateJavascript("window.dispatchEvent(" + event + ")", null);
            });
        }
    }
}
