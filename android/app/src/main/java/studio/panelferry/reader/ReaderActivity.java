package studio.panelferry.reader;

import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.net.Uri;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.*;
import android.widget.*;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.FutureTask;
import org.json.*;

/** Trusted bundled reader and a separate, unprivileged browser for publisher pages. */
public final class ReaderActivity extends Activity {
    boolean russianUI;
    String ui(String english, String russian) { return russianUI ? russian : english; }
    final ReaderNotifications notifications = new ReaderNotifications(this);
    final TranslationWork translationWork = new TranslationWork(this);
    static final String HOST = "appassets.androidplatform.net";
    static final String READER_URL = "https://" + HOST + "/index.html";
    final ContextTranslation contextTranslation=new ContextTranslation(this);
    String browserAgent;
    final Handler handler = new Handler();
    FrameLayout root;
    private boolean readerImmersive;
    private boolean night;
    LinearLayout browserPane;
    WebView reader, browser;
    private ScanCover scanCover;
    private Button scanButton;
    private boolean manualPublisher, scanning;
    private final Runnable scanTimeout = () -> {
        if (browser != null && !manualPublisher) finishCapture(message("error",
            ui("The page took too long to open. Try again or open a direct chapter link.",
               "Страница слишком долго загружается. Повторите попытку или откройте прямую ссылку на главу.")));
    };
    String capture, layoutScript, publisherCleaner, token, initialURL;
    private PublisherBlocklist publisherAds;
    int generation;
    boolean background, sourceAds = true;

    static byte[] bytes(InputStream stream, int limit) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        try {
            int n;
            while ((n = stream.read(buf)) != -1) {
                if (n > limit - out.size()) throw new IOException("File exceeds the size limit");
                out.write(buf, 0, n);
            }
        } finally { stream.close(); }
        return out.toByteArray();
    }
    final WebsiteLayout website = new WebsiteLayout(this);
    final ComicModels comicModels = new ComicModels(this);
    final AccountBridge accounts = new AccountBridge(this);
    final PlayBilling billing = new PlayBilling(this);
    final ReaderAds ads = new ReaderAds(this);
    final ChapterExport chapterExport = new ChapterExport(this);
    final Assets assets = new Assets(this);
    private android.webkit.ValueCallback<android.net.Uri[]> files;
    private int fileRequest() { return 483; }
    @Override protected void onActivityResult(int request,int result,android.content.Intent data) {
        super.onActivityResult(request,result,data);
        if (chapterExport.result(request,result,data)) return;
        if(request!=fileRequest()||files==null)return;
        android.webkit.ValueCallback<android.net.Uri[]> callback=files;
        files=null;
        android.net.Uri[] selected=WebChromeClient.FileChooserParams.parseResult(result,data);
        if(selected!=null)for(android.net.Uri uri:selected)if(!"content".equals(uri.getScheme())){selected=null;break;}
        callback.onReceiveValue(selected);
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        chapterExport.saveState(state);
        super.onSaveInstanceState(state);
    }
    private boolean acceptedSigner() {
        // Android verifies the installed package's signing lineage, including key rotation.
        if (BuildConfig.PLAY_SIGNERS.isEmpty()) return true;
        byte[] digest = new byte[32];
        for (String fingerprint : BuildConfig.PLAY_SIGNERS.split(",")) {
            for (int i = 0; i < digest.length; i++) {
                digest[i] = (byte)Integer.parseInt(fingerprint.substring(i * 2, i * 2 + 2), 16);
            }
            if (getPackageManager().hasSigningCertificate(getPackageName(), digest, PackageManager.CERT_INPUT_SHA256))
                return true;
        }
        return false;
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (!acceptedSigner()) {
            String notice = "ru".equals(Locale.getDefault().getLanguage())
                ? "Чтобы открыть Panel Ferry, установите приложение из Google Play."
                : "To open Panel Ferry, install the app from Google Play.";
            Toast.makeText(this, notice, Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        int mode = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        if (mode == Configuration.UI_MODE_NIGHT_YES) setTheme(android.R.style.Theme_Material_NoActionBar);
        chapterExport.restoreState(state);
        requestWindowFeature(1);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::onBackPressed);
        }
        root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                if (readerImmersive) {
                    android.view.DisplayCutout cutout = insets.getDisplayCutout();
                    if (cutout == null) view.setPadding(0, 0, 0, 0);
                    else view.setPadding(cutout.getSafeInsetLeft(), cutout.getSafeInsetTop(),
                        cutout.getSafeInsetRight(), cutout.getSafeInsetBottom());
                } else {
                    view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
                }
                return insets;
            }
        });
        setContentView(root);
        root.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) ->
            ads.update());
        setReaderTheme(mode == Configuration.UI_MODE_NIGHT_YES);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        reader = makeBrowser();
        reader.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        browserAgent=reader.getSettings().getUserAgentString();
        reader.addJavascriptInterface(new Bridge(this), "PanelHost");
        reader.setWebViewClient(assets);
        reader.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView view,android.webkit.ValueCallback<android.net.Uri[]> callback,FileChooserParams params) {
                if(view!=reader)return false;
                if(files!=null)files.onReceiveValue(null);
                try{startActivityForResult(params.createIntent(),fileRequest());files=callback;return true;}
                catch(RuntimeException e){files=null;return false;}
            }
        });
        root.addView(reader);
        try {
            String publisherPolicy = new String(bytes(getAssets().open("publisher-policy.js"), 32000), StandardCharsets.UTF_8);
            capture = publisherPolicy + "\n" + new String(bytes(getAssets().open("capture.js"), 160000), StandardCharsets.UTF_8);
            publisherCleaner = publisherPolicy +
                "\n" + new String(bytes(getAssets().open("publisher-clean.js"), 25000), StandardCharsets.UTF_8);
            layoutScript = new String(bytes(getAssets().open("publisher-layout.js"), 25000), StandardCharsets.UTF_8);
            JSONArray ads = new JSONArray(new String(bytes(getAssets().open("publisher-blocklist.json"), 16000), StandardCharsets.UTF_8));
            java.util.List<String> extraHosts = new java.util.ArrayList<>();
            for (int i = 0; i < ads.length(); i++) extraHosts.add(ads.getString(i));
            publisherAds = new PublisherBlocklist(extraHosts, getAssets().open("publisher-network.txt"));
        }
        catch (IOException | JSONException e) { throw new IllegalStateException(e); }
        reader.loadUrl(READER_URL);
    }
    @Override protected void onResume() {
        super.onResume();
        translationWork.foreground();
        ads.resume();
    }
    @Override protected void onPause() {
        ads.pause();
        super.onPause();
    }
    @Override protected void onStop() {
        translationWork.background();
        super.onStop();
    }
    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_RUNNING_LOW) assets.clearArtwork();
    }
    @Override protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        notifications.openUpdates();
    }
    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        notifications.permissionResult(code);
    }
    int toolbarColor() {
        return night ? 0xff1b1e25 : 0xffffffff;
    }
    android.content.Context toolbarContext() {
        return new android.view.ContextThemeWrapper(this, night
            ? android.R.style.Theme_Material_NoActionBar : android.R.style.Theme_Material_Light_NoActionBar);
    }
    private int barFlags() {
        return night ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
    }
    void setReaderTheme(boolean dark) {
        if (isDestroyed()) return;
        night = dark;
        // Android 15+ draws both system bars over the root view's inset padding.
        root.setBackgroundColor(toolbarColor());
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(toolbarColor());
            getWindow().setNavigationBarColor(toolbarColor());
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (bars != null) bars.setSystemBarsAppearance(dark ? 0 : light, light);
        } else if (!readerImmersive) {
            getWindow().getDecorView().setSystemUiVisibility(barFlags());
        }
    }
    void setReaderImmersive(boolean enabled) {
        if (readerImmersive == enabled) return;
        if (enabled) ads.hide();
        readerImmersive = enabled;
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars != null) {
                if (enabled) {
                    bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    bars.hide(WindowInsets.Type.systemBars());
                } else bars.show(WindowInsets.Type.systemBars());
            }
        } else {
            final int hidden = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE;
            getWindow().getDecorView().setSystemUiVisibility(enabled ? hidden : barFlags());
        }
        root.requestApplyInsets();
    }
    WebView makeBrowser() {
        WebView w = new WebView(this);
        WebSettings settings = w.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSafeBrowsingEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        return w;
    }
    WebView makePublisherBrowser(boolean blockAds) {
        WebView w = makeBrowser();
        // A missing window handler lets target=_blank replace the current page on some WebViews.
        w.getSettings().setSupportMultipleWindows(true);
        w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if (blockAds && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(w, publisherCleaner, java.util.Collections.singleton("*"));
        }
        w.setWebChromeClient(new WebChromeClient() {
            // A site dialog can appear above a native cover, including during a preload.
            private boolean interactive(WebView view) {
                return !blockAds && (view == browser ? manualPublisher : website.visible(view));
            }
            @Override public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                if (interactive(view)) return false;
                result.cancel();
                return true;
            }
            @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                if (interactive(view)) return false;
                result.cancel();
                return true;
            }
            @Override public boolean onJsPrompt(WebView view, String url, String message, String fallback, JsPromptResult result) {
                if (interactive(view)) return false;
                result.cancel();
                return true;
            }
            @Override public boolean onJsBeforeUnload(WebView view, String url, String message, JsResult result) {
                result.confirm();
                return true;
            }
        });
        return w;
    }
    boolean publisherAd(Uri uri) {
        String path = uri.getEncodedPath();
        if (uri.getEncodedQuery() != null) path = (path == null ? "/" : path) + "?" + uri.getEncodedQuery();
        return publisherAds.blocks(uri.getHost(), path);
    }
    static boolean https(String raw) {
        if (raw == null || raw.length() > 8192) return false;
        try {
            URI u = new URI(raw);
            return "https".equalsIgnoreCase(u.getScheme()) && u.getHost() != null && u.getUserInfo() == null
                    && !HOST.equalsIgnoreCase(u.getHost());
        } catch (Exception e) { return false; }
    }
    /** Reject local, link-local, multicast, benchmark and documentation targets before media fetches. */
    static URL safeMediaUrl(String raw) throws IOException {
        if (!https(raw)) throw new IOException();
        final URI uri;
        try { uri = new URI(raw); } catch (URISyntaxException e) { throw new IOException(e); }
        String host = uri.getHost();
        if (host == null) throw new IOException();
        String normalized = host.toLowerCase(Locale.ROOT);
        if (normalized.endsWith(".")) normalized = normalized.substring(0, normalized.length() - 1);
        if (normalized.equals("localhost") || normalized.endsWith(".localhost")
                || normalized.endsWith(".local") || normalized.endsWith(".internal")
                || normalized.endsWith(".home.arpa") || normalized.endsWith(".lan")) throw new IOException();
        try {
            for (InetAddress address : InetAddress.getAllByName(host)) {
                if (privateOrReserved(address)) throw new IOException();
            }
        } catch (UnknownHostException e) {
            throw new IOException(e);
        }
        return new URL(uri.toString());
    }
    private static boolean privateOrReserved(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) return true;
        byte[] bytes = address.getAddress();
        if (bytes.length == 4) {
            int a = bytes[0] & 255, b = bytes[1] & 255, c = bytes[2] & 255;
            return a == 0 || a == 10 || a == 127 || (a == 100 && b >= 64 && b <= 127)
                    || (a == 169 && b == 254) || (a == 172 && b >= 16 && b <= 31)
                    || (a == 192 && (b == 0 || b == 168)) || (a == 198 && (b == 18 || b == 19))
                    || (a == 198 && b == 51 && c == 100) || (a == 203 && b == 0 && c == 113)
                    || a >= 224;
        }
        return (bytes[0] & 0xff) == 0xff || (bytes[0] & 0xfe) == 0xfc
                || (bytes[0] & 0xff) == 0x20 && (bytes[1] & 0xff) == 0x01
                        && (bytes[2] & 0xff) == 0x0d && (bytes[3] & 0xff) == 0xb8;
    }
    static JSONObject message(String key, Object value) {
        JSONObject o = new JSONObject();
        try { o.put(key, value); } catch (JSONException e) { throw new IllegalArgumentException(e); }
        return o;
    }
    void emit(String name, JSONObject payload) {
        if(reader==null||isDestroyed())return;
        String js = "window." + name + " && window." + name + "(JSON.parse(" + JSONObject.quote(payload.toString()) + "));";
        reader.evaluateJavascript(js, null);
    }
    void openPublisher(String url,String id,boolean behind,boolean blockAds) {
        if (!behind) ads.hide();
        closePublisher();
        // A preload does not replace the visible chapter. Keep its bounded,
        // page-keyed cache and let OCR and the visible reader share downloads.
        if (!behind) {
            assets.clearArtwork();
            website.discardRetained();
        }
        background=behind;
        sourceAds=blockAds;
        token = id;
        initialURL = url;
        if (!https(url)) { finishCapture(message("error", "Choose a public HTTPS website or image.")); return; }
        if (blockAds && publisherAd(Uri.parse(url))) {
            blockedPublisher();
            return;
        }
        browserPane = new LinearLayout(this);
        browserPane.setOrientation(LinearLayout.VERTICAL);
        browserPane.setBackgroundColor(toolbarColor());
        android.content.Context toolbar = toolbarContext();
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(17);
        Button cancel = new Button(toolbar);
        cancel.setAllCaps(false);
        cancel.setText(ui("Cancel", "Отмена"));
        cancel.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { finishCapture(message("cancelled", true)); }});
        TextView address = new TextView(toolbar);
        address.setText(Uri.parse(url).getHost());
        address.setGravity(17);
        address.setSingleLine(true);
        Button scan = scanButton = new Button(toolbar);
        scan.setAllCaps(false);
        scan.setText(ui("Scan page", "Сканировать"));
        scan.setContentDescription(ui("Scan this page for text and images", "Найти текст и изображения на странице"));
        scan.setOnClickListener(v -> {
            if (scan != scanButton || scanning) return;
            manualPublisher = false;
            scanCover.protect(true);
            scan.setEnabled(false);
            handler.removeCallbacks(scanTimeout);
            handler.postDelayed(scanTimeout, 35000);
            int current = ++generation;
            // Wait for the cover to be drawn first when returning from manual browsing.
            scanCover.postOnAnimation(() -> handler.post(() -> startScan(current)));
        });
        bar.addView(cancel);
        bar.addView(address, new LinearLayout.LayoutParams(0, -2, 1f));
        bar.addView(scan);
        browserPane.addView(bar);
        browser = makePublisherBrowser(blockAds);
        browser.setWebViewClient(new Publisher(this, blockAds));
        FrameLayout dock = new FrameLayout(this);
        dock.addView(browser);
        browserPane.addView(dock, new LinearLayout.LayoutParams(-1, 0, 1f));
        if (behind) {
            browser.setFocusable(false);
            browserPane.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            root.addView(browserPane, 0);
        } else {
            scanCover = new ScanCover(this, browser, () -> {
                if (scanButton != scan || scanning) return;
                ++generation;
                handler.removeCallbacks(scanTimeout);
                manualPublisher = true;
                scanCover.reveal();
            });
            dock.addView(scanCover);
            reader.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
            root.addView(browserPane);
        }
        handler.postDelayed(scanTimeout, 35000);
        browser.loadUrl(url);
    }
    void blockedPublisher() {
        finishCapture(message("error", ui("An advertising link was blocked. Open a direct chapter link.",
            "Рекламная ссылка заблокирована. Откройте прямую ссылку на главу.")));
    }
    void pageStarted(WebView w) {
        if (w != browser) return;
        generation++;
        scanning = false;
        if (scanCover != null && !manualPublisher) {
            scanButton.setEnabled(true);
            scanCover.protect(false);
        }
    }
    void scanSoon() {
        if (manualPublisher || scanning) return;
        final int current = ++generation;
        handler.postDelayed(() -> startScan(current), 400);
    }
    void startScan(int current) {
        if (current != generation || browser == null || manualPublisher || scanning) return;
        scanning = true;
        scanButton.setEnabled(false);
        if (scanCover != null) scanCover.protect(true);
        browser.evaluateJavascript((sourceAds ? publisherCleaner + "\n" : "") + layoutScript + "\n" + capture, null);
        poll(current, 0);
    }

    // The publisher owns this DOM. Only import chapter fields, never reader
    // state such as local file handles, saved edits or translation options.
    private static final String[] CHAPTER_FIELDS = {"title", "publisherTitle", "lang", "warnings", "layoutVersion"};
    private static final String[] TEXT_FIELDS = {"type", "text", "lang", "level", "secondary"};
    private static final String[] IMAGE_FIELDS = {"type", "src", "lang", "alt", "width", "height",
        "layout", "secondary", "promotion", "transcript"};
    private JSONObject chapter(JSONObject input) throws JSONException {
        String page = browser.getUrl();
        JSONArray items = input.getJSONArray("items"), kept = new JSONArray();
        if (!https(page) || items.length() > 4000) throw new JSONException("Invalid chapter");
        JSONObject doc = new JSONObject(input, CHAPTER_FIELDS);
        doc.put("url", page);
        String next = input.optString("next");
        if (https(next) && PublisherSafeClient.sameSite(Uri.parse(page), Uri.parse(next))
                && !(sourceAds && publisherAd(Uri.parse(next)))) doc.put("next", next);
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            boolean image = "image".equals(item.optString("type"));
            if (image) {
                String src = item.optString("src");
                if (!https(src)) {
                    if (src.startsWith("http://")) item.put("src", "");
                    else continue;
                } else if (sourceAds && publisherAd(Uri.parse(src))) continue;
            } else if (!"text".equals(item.optString("type")) || !(item.opt("text") instanceof String)) continue;
            // These indices refer to the unfiltered publisher DOM, not to the kept subset.
            kept.put(new JSONObject(item, image ? IMAGE_FIELDS : TEXT_FIELDS).put("ref", i));
        }
        return doc.put("items", kept);
    }

    void poll(final int current, final int count) {
        if (browser == null || current != generation) return;
        if (count > 80) { finishCapture(message("error", "This site did not finish opening. Try a chapter or a direct image link.")); return; }
        browser.evaluateJavascript("(()=>{const s=window.__panelFerryScan;if(!s?.ready)return null;" +
            "const raw=JSON.stringify(s);return raw.length<=1250000?raw:false;})()",
            new ValueCallback<String>() { public void onReceiveValue(String result) {
                if (current != generation || browser == null) return;
                try {
                    Object raw = new JSONTokener(result).nextValue();
                    if (Boolean.FALSE.equals(raw)) { finishCapture(message("error", "The page is too large. Open a single chapter.")); return; }
                    if (raw instanceof String) {
                        JSONObject out = new JSONObject((String)raw);
                        if (out.has("error")) { finishCapture(message("error", out.getString("error"))); return; }
                        finishCapture(message("snapshot", chapter(out.getJSONObject("value"))));
                        return;
                    }
                } catch (Exception e) { finishCapture(message("error", "The website could not be read.")); return; }
                handler.postDelayed(() -> poll(current, count+1), 190);
            }});
    }
    void finishCapture(JSONObject result) {
        try { result.put("token", token); } catch (JSONException ignored) { }
        if (!background && browser != null && result.has("snapshot")) {
            website.retain(detachPublisher(), sourceAds);
        } else closePublisher();
        emit("panelCaptured", result);
    }
    private WebView detachPublisher() {
        ++generation;
        handler.removeCallbacks(scanTimeout);
        WebView previous = browser;
        browser = null;
        if (previous != null) {
            root.removeView(browserPane);
            ((FrameLayout)previous.getParent()).removeView(previous);
            if (!background && reader != null) reader.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            browserPane = null;
        }
        if (scanCover != null && previous != null) scanCover.reveal();
        scanCover = null;
        scanButton = null;
        manualPublisher = scanning = background = false;
        return previous;
    }
    void closePublisher() {
        WebView previous = detachPublisher();
        if (previous != null) previous.destroy();
    }
    void rendererClosed(WebView lost) {
        if(lost==browser){
            scanCover = null;
            closePublisher();
            JSONObject reply=message("error","The website closed during import. Reopen its link to resume.");
            try{reply.put("token",token);}catch(JSONException ignored){}
            emit("panelCaptured",reply);
        }else if(lost==reader){
            reader=null;root.removeView(lost);lost.destroy();
            if(!isDestroyed())recreate();
        }
    }
    @Override public void onBackPressed() {
        if (website.leaveFullscreen()) return;
        if (website.returnToReader()) return;
        if (browser != null && !background) { finishCapture(message("cancelled", true)); return; }
        if (reader == null) return;
        reader.evaluateJavascript("window.ferryBack && window.ferryBack()", new ValueCallback<String>() {
            public void onReceiveValue(String v) { if (!"true".equals(v)) finish(); }
        });
    }
    @Override public void onDestroy() {
        billing.close();
        ads.hide();
        translationWork.close();
        assets.clearArtwork();
        website.close(null);
        website.discardRetained();
        comicModels.close();
        accounts.close();
        chapterExport.close();
        contextTranslation.close();
        closePublisher();
        handler.removeCallbacksAndMessages(null);
        if(reader!=null){reader.removeJavascriptInterface("PanelHost");reader.destroy();reader=null;}
        super.onDestroy();
    }
}

class PublisherSafeClient extends WebViewClient {
    final ReaderActivity activity;
    final boolean blockAds;
    PublisherSafeClient(ReaderActivity activity, boolean blockAds) { this.activity = activity; this.blockAds = blockAds; }
    @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) { activity.rendererClosed(w);return true; }
    @Override public void onPageCommitVisible(WebView w, String url) {
        if (blockAds && ReaderActivity.https(url)) w.evaluateJavascript(activity.publisherCleaner, null);
    }
    private static String publisherHost(Uri url) {
        String host = url.getHost();
        return host == null ? "" : host.toLowerCase(Locale.ROOT).replaceFirst("^(?:www|mobile|m)\\.", "");
    }
    static boolean sameSite(Uri a, Uri b) {
        return publisherHost(a).equals(publisherHost(b)) && a.getPort() == b.getPort();
    }
    private static boolean tappedLink(WebView w, WebResourceRequest req) {
        if (!req.hasGesture()) return false;
        // A popunder can run inside a real tap on artwork. An off-site URL must
        // match the link under that tap before it can replace the chapter.
        WebView.HitTestResult hit = w.getHitTestResult();
        return hit != null && (hit.getType() == WebView.HitTestResult.SRC_ANCHOR_TYPE ||
            hit.getType() == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE) &&
            req.getUrl().toString().equals(hit.getExtra());
    }
    @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
        Uri destination = req.getUrl();
        if (!ReaderActivity.https(destination.toString())) return true;
        if (!blockAds) return false;
        if (activity.publisherAd(destination)) return true;
        if (!req.isForMainFrame()) return false;
        String current = w == activity.browser ? activity.initialURL : w.getUrl();
        if (current == null) return false;
        Uri from = Uri.parse(current);
        if (sameSite(from, destination)) return false;
        return !tappedLink(w, req);
    }
    @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest req) {
        if (!blockAds || !activity.publisherAd(req.getUrl())) return null;
        return new WebResourceResponse("text/plain", "UTF-8", 204, "No Content",
            java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
}

final class Publisher extends PublisherSafeClient {
    private boolean committed;
    Publisher(ReaderActivity a, boolean blockAds) { super(a, blockAds); }
    @Override public void onPageCommitVisible(WebView w, String url) {
        if (w == activity.browser) {
            committed = true;
            activity.initialURL = url;
        }
        super.onPageCommitVisible(w, url);
    }
    @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
        boolean blocked = super.shouldOverrideUrlLoading(w, req);
        if (blocked && blockAds && !committed && req.isForMainFrame() && req.isRedirect()) {
            w.post(() -> { if (activity.browser == w && !committed) activity.blockedPublisher(); });
        }
        if (blockAds && committed && req.isForMainFrame() && !req.hasGesture() && !req.isRedirect()) {
            Uri current = Uri.parse(activity.initialURL).buildUpon().fragment(null).build();
            if (!current.equals(req.getUrl().buildUpon().fragment(null).build())) return true;
        }
        return blocked;
    }
    @Override public void onPageStarted(WebView w, String u, android.graphics.Bitmap icon) { activity.pageStarted(w); }
    @Override public void onPageFinished(WebView w, String u) { if (w == activity.browser) activity.scanSoon(); }
    @Override public void onReceivedError(WebView w, WebResourceRequest req, WebResourceError err) {
        if (req.isForMainFrame() && w == activity.browser)
            activity.finishCapture(ReaderActivity.message("error", "The website could not be opened. Check the link and connection."));
    }
}

final class Assets extends WebViewClient {
    final ReaderActivity activity;
    private static final class Artwork {
        final String type;
        final byte[] data;
        final long expires;

        Artwork(String type, byte[] data, long expires) {
            this.type = type;
            this.data = data;
            this.expires = expires;
        }

        WebResourceResponse response() {
            return new WebResourceResponse(type, null, new ByteArrayInputStream(data));
        }
    }
    private final HashMap<String, FutureTask<Artwork>> downloads = new HashMap<>();
    private final int budget = (int)Math.min(16 * 1024 * 1024, Runtime.getRuntime().maxMemory() / 16);
    private final android.util.LruCache<String, Artwork> recent = new android.util.LruCache<>(budget) {
        @Override protected int sizeOf(String key, Artwork image) { return image.data.length; }
    };

    synchronized void clearArtwork() {
        recent.evictAll();
        downloads.clear();
    }

    Assets(ReaderActivity a) { activity = a; }
    @Override public void onPageFinished(WebView w, String url) {
        activity.notifications.readerReady();
    }
    static String mime(String path) {
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".webp")) return "image/webp";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".ttf")) return "font/ttf";
        if (path.endsWith(".wasm")) return "application/wasm";
        if (path.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }
    @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) { activity.rendererClosed(w);return true; }
    @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; }
    @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
        Uri uri = r.getUrl();
        // Only the bundled entry point may own a frame with access to PanelHost.
        if (r.isForMainFrame() && !ReaderActivity.READER_URL.equals(uri.toString())) {
            return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
                java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
        if (!ReaderActivity.HOST.equals(uri.getAuthority()) || !"https".equals(uri.getScheme())) return null;
        String path = uri.getPath();
        try {
            if ("/media".equals(path)) return image(uri.getQueryParameter("url"), uri.getQueryParameter("page"));
            if (path == null || path.contains("..") || path.contains("\\") || !path.startsWith("/")) throw new IOException();
            // Block nested frames even when no internet connection is available.
            java.util.Map<String, String> headers = new HashMap<>();
            headers.put("X-Content-Type-Options", "nosniff");
            if (r.isForMainFrame()) headers.put("Content-Security-Policy", "frame-src 'none'; frame-ancestors 'none'");
            return new WebResourceResponse(mime(path), null, 200, "OK", headers,
                activity.getAssets().open(path.substring(1)));
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Unavailable", new java.util.HashMap<String,String>(), new ByteArrayInputStream(new byte[0]));
        }
    }
    WebResourceResponse image(String raw, String page) throws IOException {
        if (!ReaderActivity.https(raw) || !ReaderActivity.https(page)) throw new IOException();
        // A visible image and the OCR pass can request the same panel at once.
        // Share the transfer, with a separate response stream for each consumer.
        String key = page + "\n" + raw;
        FutureTask<Artwork> request;
        synchronized (this) {
            Artwork hit = recent.get(key);
            if (hit != null && hit.expires > android.os.SystemClock.elapsedRealtime()) return hit.response();
            request = downloads.computeIfAbsent(key, k -> new FutureTask<>(() -> download(raw, page)));
        }
        request.run();
        Artwork result = null;
        try {
            result = request.get();
            return result.response();
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
            throw new IOException(stopped);
        } catch (ExecutionException unavailable) {
            throw new IOException(unavailable.getCause());
        } finally {
            synchronized (this) {
                // A source switch discards the old transfer even if it finishes later.
                if (request.isDone() && downloads.remove(key, request) && result != null &&
                        result.data.length > 0 && result.data.length <= budget &&
                        result.expires > android.os.SystemClock.elapsedRealtime()) recent.put(key, result);
            }
        }
    }
    private static long reuseUntil(HttpURLConnection connection) {
        long remaining = 60000;
        String policy = connection.getHeaderField("Cache-Control");
        if (policy != null) {
            for (String part : policy.toLowerCase(Locale.ROOT).split(",")) {
                String rule = part.trim();
                if (rule.startsWith("no-store") || rule.startsWith("no-cache") || rule.startsWith("private")) return 0;
                if (rule.startsWith("max-age")) {
                    try {
                        int seconds = Integer.parseInt(rule.substring(rule.indexOf('=') + 1).trim());
                        long age = connection.getHeaderFieldInt("Age", 0);
                        remaining = Math.min(remaining, (seconds - age) * 1000);
                    } catch (NumberFormatException invalid) { return 0; }
                }
            }
        }
        long expires = connection.getExpiration();
        if (expires > 0) remaining = Math.min(remaining, expires - System.currentTimeMillis());
        return remaining > 0 ? android.os.SystemClock.elapsedRealtime() + remaining : 0;
    }

    private Artwork download(String raw, String page) throws IOException {
        URL source = new URL(page);
        URL url = new URL(raw);
        for (int hop=0; hop<5; hop++) {
            url = ReaderActivity.safeMediaUrl(url.toString());
            HttpURLConnection c = (HttpURLConnection)url.openConnection();
            try {
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(12000);
                c.setReadTimeout(22000);
                if(activity.browserAgent!=null)c.setRequestProperty("User-Agent",activity.browserAgent);
                c.setRequestProperty("Accept", "image/avif,image/webp,image/*");
                c.setRequestProperty("Referer", "https://" + source.getAuthority() + "/");
                if (source.getHost().equalsIgnoreCase(url.getHost())) {
                    String cookies = android.webkit.CookieManager.getInstance().getCookie(url.toString());
                    if (cookies != null) c.setRequestProperty("Cookie",cookies);
                }
                int status = c.getResponseCode();
                if (status >= 300 && status < 400) {
                    String location=c.getHeaderField("Location");
                    if (location==null) throw new IOException();
                    url=new URL(url, location);
                    continue;
                }
                if (status != 200 || c.getContentLength() > 20*1024*1024) throw new IOException();
                byte[] data=ReaderActivity.bytes(c.getInputStream(),20*1024*1024);
                String kind=c.getContentType();
                if(kind==null) kind="application/octet-stream";
                return new Artwork(kind.split(";")[0], data, kind.startsWith("image/") ? reuseUntil(c) : 0);
            } finally { c.disconnect(); }
        }
        throw new IOException();
    }
}
