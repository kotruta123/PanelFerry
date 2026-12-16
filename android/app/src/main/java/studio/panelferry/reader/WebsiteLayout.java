package studio.panelferry.reader;

import android.graphics.Bitmap;
import android.net.Uri;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONException;
import org.json.JSONObject;

/** Keeps the publisher's real DOM in a WebView without access to the reader bridge. */
final class WebsiteLayout {
    private final ReaderActivity activity;
    private FrameLayout pane;
    private ScanCover cover;
    private int loadPass;
    private boolean capturing;
    private final Runnable timeout = () -> close("The website took too long to prepare its layout.");
    private LinearLayout bar;
    private Button fullscreenButton;
    private boolean immersive;
    private final Runnable hideChrome = () -> {
        if (immersive && bar != null && !bar.hasFocus()) bar.setVisibility(View.INVISIBLE);
    };
    private WebView browser, retained;
    private TextView indicator;
    private String token = "", address = "", progress = "";
    private boolean translated = true, ready, blockAds = true, retainedAds = true;
    private int near = -1, firstRef = -1, positionPass;
    private double offset = -1, firstOffset;
    private boolean review, placing, returning;

    WebsiteLayout(ReaderActivity activity) { this.activity = activity; }

    boolean visible(WebView view) {
        return view == browser && ready && cover != null && !cover.isShown() && view.isShown();
    }

    private void beginLoad() {
        loadPass++;
        ready = capturing = false;
        cover.protect(false);
        showChrome(true);
        activity.handler.removeCallbacks(hideChrome);
        activity.handler.removeCallbacks(timeout);
        activity.handler.postDelayed(timeout, 35000);
    }

    void handle(JSONObject request) throws JSONException {
        JSONObject reply = ReaderActivity.message("id", request.getString("id"));
        String next = request.optString("token");
        switch (request.optString("op")) {
            case "open":
                reply.put("opened", open(request.optString("url"), next, request.optInt("ref", -1),
                    request.optDouble("offset", 0), request.optBoolean("blockAds", true)));
                break;
            case "close":
                if (token.equals(next)) close(null);
                break;
            case "status":
                if (browser != null && token.equals(next)) {
                    String message = request.optString("message");
                    progress = message.length() <= 64 ? message : "";
                    updateIndicator();
                }
                break;
            case "patch":
                JSONObject p = request.optJSONObject("patch");
                if (browser != null && ready && token.equals(next) && p != null &&
                        same(p.optString("page"), address) && p.toString().length() < 170000) {
                    patch(p, reply);
                    return;
                }
                break;
        }
        activity.emit("panelDeviceReply", reply);
    }

    private static boolean same(String a, String b) {
        return a != null && b != null && !a.isEmpty() && !b.isEmpty() && Uri.parse(a).buildUpon().fragment(null).build()
            .equals(Uri.parse(b).buildUpon().fragment(null).build());
    }

    void retain(WebView view, boolean filtered) {
        discardRetained();
        retained = view;
        retainedAds = filtered;
        view.setWebViewClient(new PublisherSafeClient(activity, filtered) {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                return req.isForMainFrame() || super.shouldOverrideUrlLoading(w, req);
            }
            @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) {
                if (w == retained) discardRetained();
                return true;
            }
        });
    }

    void discardRetained() {
        WebView previous = retained;
        retained = null;
        if (previous != null) previous.destroy();
    }

    private boolean open(String url, String id, int ref, double position, boolean filtered) {
        if (!ReaderActivity.https(url) || id.isEmpty() || id.length() > 80) return false;
        if (filtered && activity.publisherAd(Uri.parse(url))) return false;
        activity.ads.hide();
        close(null);
        token = id;
        address = url;
        ready = false;
        progress = "";
        translated = true;
        blockAds = filtered;
        near = -1;
        offset = -1;
        review = placing = returning = false;
        firstRef = ref;
        firstOffset = Double.isFinite(position) ? Math.max(0, Math.min(1, position)) : 0;
        pane = new FrameLayout(activity);
        pane.setBackgroundColor(activity.toolbarColor());

        android.content.Context toolbar = activity.toolbarContext();
        bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(activity.toolbarColor());
        Button back = new Button(toolbar);
        back.setText(activity.ui("Reader", "К чтению"));
        back.setContentDescription(activity.ui("Back to the reader", "Вернуться к чтению в приложении"));
        back.setAllCaps(false);
        back.setOnClickListener(v -> returnToReader());
        indicator = new TextView(toolbar);
        indicator.setGravity(Gravity.CENTER);
        indicator.setTextSize(13);
        indicator.setText(activity.ui("Loading page…", "Загружаем страницу…"));
        Button toggle = new Button(toolbar);
        toggle.setAllCaps(false);
        updateTranslationButton(toggle);
        toggle.setOnClickListener(v -> {
            translated = !translated;
            updateTranslationButton(toggle);
            refreshMode();
        });
        bar.addView(back);
        bar.addView(indicator, new LinearLayout.LayoutParams(0, -2, 1f));
        bar.addView(toggle);
        fullscreenButton = new Button(toolbar);
        fullscreenButton.setText("⛶");
        fullscreenButton.setContentDescription(activity.ui("Enter fullscreen", "На весь экран"));
        fullscreenButton.setMinimumWidth(0);
        fullscreenButton.setMinWidth(0);
        fullscreenButton.setOnClickListener(v -> setImmersive(!immersive));
        bar.addView(fullscreenButton, new LinearLayout.LayoutParams(-2, -2));

        boolean reuse = retained != null && retainedAds == blockAds && same(url, retained.getUrl());
        if (reuse) {
            browser = retained;
            retained = null;
        } else {
            discardRetained();
            browser = activity.makePublisherBrowser(blockAds);
        }
        browser.getSettings().setSupportZoom(true);
        browser.getSettings().setBuiltInZoomControls(true);
        browser.getSettings().setDisplayZoomControls(false);
        browser.setOnTouchListener(new View.OnTouchListener() {
            private final int slop = ViewConfiguration.get(activity).getScaledTouchSlop();
            private float startX, startY;
            private boolean tap;

            @Override public boolean onTouch(View v, MotionEvent e) {
                float x = e.getX(), y = e.getY();
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startX = x;
                        startY = y;
                        tap = true;
                        break;
                    case MotionEvent.ACTION_MOVE:
                        tap &= Math.abs(x-startX) < slop && Math.abs(y-startY) < slop;
                        break;
                    case MotionEvent.ACTION_CANCEL:
                    case MotionEvent.ACTION_POINTER_DOWN:
                        tap = false;
                        break;
                    case MotionEvent.ACTION_UP:
                        if (immersive && tap && e.getEventTime()-e.getDownTime() < 350 &&
                                v.getWidth() > 0 && v.getHeight() > 0) {
                            toggleChrome((WebView)v, x/v.getWidth(), y/v.getHeight());
                        }
                        break;
                }
                return false;
            }
        });
        browser.setWebViewClient(new PublisherSafeClient(activity, blockAds) {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest req) {
                String next = req.getUrl().toString();
                if (super.shouldOverrideUrlLoading(w, req)) return true;
                if (!req.isForMainFrame() || same(next, address)) return false;
                if (req.hasGesture()) {
                    w.post(() -> {
                        if (w != browser) return;
                        JSONObject event = ReaderActivity.message("url", next);
                        send(event);
                        close(null);
                    });
                }
                return true;
            }
            @Override public void onPageStarted(WebView w, String url, Bitmap icon) {
                if (w != browser) return;
                if (ready) {
                    if (near >= 0) {
                        firstRef = near;
                        firstOffset = Math.max(0, offset);
                    }
                    send(ReaderActivity.message("preparing", true));
                }
                beginLoad();
            }
            @Override public void onPageFinished(WebView w, String url) {
                if (w != browser || !same(url, address)) return;
                int pass = loadPass;
                activity.handler.postDelayed(() -> {
                    if (w != browser || ready || capturing || pass != loadPass || !same(w.getUrl(), address)) return;
                    capturing = true;
                    cover.protect(true);
                    w.evaluateJavascript((blockAds ? activity.publisherCleaner + "\n" : "") + activity.layoutScript + "\n" + activity.capture, null);
                    waitForPage(w, pass, 0);
                }, 400);
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest req, WebResourceError error) {
                if (w == browser && req.isForMainFrame()) close("The publisher page could not be opened.");
            }
            @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) {
                if (w == browser) close("The website layout closed. Reading can continue in Panel Ferry.");
                return true;
            }
        });
        pane.addView(browser, new FrameLayout.LayoutParams(-1, -1));
        cover = new ScanCover(activity, browser, null);
        pane.addView(cover, new FrameLayout.LayoutParams(-1, -1));
        pane.addView(bar, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP));
        bar.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> sizeBrowser());
        activity.reader.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        activity.root.addView(pane, new FrameLayout.LayoutParams(-1, -1));
        beginLoad();
        if (reuse) {
            WebView current = browser;
            int pass = loadPass;
            pane.post(() -> { if (current == browser && pass == loadPass) didPrepare(current); });
        }
        else browser.loadUrl(url);
        return true;
    }

    private void sizeBrowser() {
        if (browser == null || bar == null) return;
        FrameLayout.LayoutParams size = (FrameLayout.LayoutParams) browser.getLayoutParams();
        int margin = immersive ? 0 : bar.getHeight();
        if (size.topMargin != margin) {
            size.topMargin = margin;
            browser.setLayoutParams(size);
        }
    }

    private void setImmersive(boolean enabled) {
        if (immersive == enabled) return;
        immersive = enabled;
        fullscreenButton.setText(enabled ? "×" : "⛶");
        fullscreenButton.setContentDescription(enabled ? activity.ui("Exit fullscreen", "Выйти из полноэкранного режима") : activity.ui("Enter fullscreen", "На весь экран"));
        fullscreenButton.clearFocus();
        showChrome(true);
        sizeBrowser();
        activity.setReaderImmersive(enabled);
    }

    private void showChrome(boolean shown) {
        activity.handler.removeCallbacks(hideChrome);
        bar.setVisibility(shown ? View.VISIBLE : View.INVISIBLE);
        android.view.accessibility.AccessibilityManager accessibility =
            activity.getSystemService(android.view.accessibility.AccessibilityManager.class);
        if (immersive && shown && (accessibility == null || !accessibility.isTouchExplorationEnabled()))
            activity.handler.postDelayed(hideChrome, 3200);
    }

    private void toggleChrome(WebView w, float x, float y) {
        if (x < .28 || x > .72) return;
        if (!ready) {showChrome(bar.getVisibility() != View.VISIBLE);return;}
        w.evaluateJavascript("window.__panelFerryLayout?.controlsHit(" + x + "," + y + ")", hit -> {
            if (immersive && w == browser && "true".equals(hit))
                showChrome(bar.getVisibility() != View.VISIBLE);
        });
    }

    boolean leaveFullscreen() {
        if (!immersive) return false;
        setImmersive(false);
        return true;
    }

    private void didPrepare(WebView w) {
        if (ready || w != browser) return;
        ready = true;
        refreshMode();
        int pass = loadPass;
        String restore = firstRef >= 0 ? "window.__panelFerryLayout?.scrollToRef(" + firstRef + "," + firstOffset + ")" : "true";
        // JS completion alone does not mean the WebView has painted the restored position.
        w.evaluateJavascript(restore, value -> {
            if (w != browser || pass != loadPass) return;
            w.postVisualStateCallback(pass, new WebView.VisualStateCallback() {
                @Override public void onComplete(long id) {
                    if (w != browser || id != loadPass) return;
                    firstRef = -1;
                    activity.handler.removeCallbacks(timeout);
                    cover.reveal();
                    showChrome(true);
                    send(ReaderActivity.message("ready", true));
                    checkPosition(w, ++positionPass);
                }
            });
        });
    }

    private void waitForPage(WebView w, int pass, int attempt) {
        if (w != browser || pass != loadPass || !same(w.getUrl(), address)) return;
        if (attempt > 55) { close("The website took too long to prepare its layout."); return; }
        w.evaluateJavascript("window.__panelFerryScan?.ready === true ? !window.__panelFerryScan.error : null", value -> {
            if (w != browser || pass != loadPass) return;
            if ("true".equals(value)) didPrepare(w);
            else if ("false".equals(value)) close("The publisher page’s layout could not be read.");
            else activity.handler.postDelayed(() -> waitForPage(w, pass, attempt + 1), 250);
        });
    }

    private void updateTranslationButton(Button button) {
        button.setText(translated ? activity.ui("Original", "Оригинал") : activity.ui("Translation", "Перевод"));
        button.setContentDescription(translated
            ? activity.ui("Show the original page", "Показать оригинал страницы")
            : activity.ui("Show the translated page", "Показать перевод страницы"));
    }

    private void refreshMode() {
        if (browser == null || !ready) return;
        updateIndicator();
        browser.evaluateJavascript("window.__panelFerryLayout?.show(" + translated + ")", null);
    }

    private void updateIndicator() {
        if (!ready || indicator == null) return;
        String state = !translated ? activity.ui("Original page", "Оригинал страницы")
            : progress.isEmpty() ? activity.ui("Translated page", "Страница с переводом") : progress;
        indicator.setText(blockAds ? state + activity.ui("\nFiltering ads", "\nБлокируем рекламу") : state);
    }

    private void patch(JSONObject p, JSONObject reply) {
        WebView w = browser;
        if (!same(w.getUrl(), address)) {
            activity.emit("panelDeviceReply", reply);
            return;
        }
        w.evaluateJavascript("window.__panelFerryLayout?.receive(JSON.parse(" + JSONObject.quote(p.toString()) + "));", value -> {
            try { reply.put("applied", w == browser && "true".equals(value)); } catch (JSONException ignored) {}
            activity.emit("panelDeviceReply", reply);
        });
    }

    private void checkPosition(WebView w, int pass) {
        if (w != browser || !ready || pass != positionPass) return;
        w.evaluateJavascript("window.__panelFerryLayout?.near()", value -> {
            if (w != browser || !ready || pass != positionPass) return;
            receivePosition(value);
            activity.handler.postDelayed(() -> checkPosition(w, pass), 1600);
        });
    }

    private void receivePosition(String value) {
        if (value == null) return;
        try {
            JSONObject status = new JSONObject(value);
            int ref = status.getInt("ref");
            double at = status.getDouble("offset");
            boolean needsReview = status.getBoolean("review");
            boolean pending = status.getBoolean("placing");
            if (ref < -1 || ref > 4000 || !Double.isFinite(at) || at < 0 || at > 1) return;
            if (ref == near && Math.abs(at - offset) < .01 && needsReview == review && pending == placing) return;
            near = ref;
            offset = at;
            review = needsReview;
            placing = pending;
            JSONObject event = ReaderActivity.message("ref", ref);
            event.put("offset", at).put("review", review).put("placing", placing);
            send(event);
        } catch (JSONException ignored) {}
    }

    boolean returnToReader() {
        WebView w = browser;
        if (w == null) return false;
        if (returning) return true;
        if (!ready || cover.isShown()) return close(null);
        returning = true;
        w.evaluateJavascript("window.__panelFerryLayout?.near()", value -> {
            if (w != browser) return;
            receivePosition(value);
            close(null);
        });
        activity.handler.postDelayed(() -> { if (w == browser) close(null); }, 220);
        return true;
    }

    private void send(JSONObject event) {
        try { event.put("token", token); } catch (JSONException ignored) {}
        activity.emit("panelLayoutEvent", event);
    }

    boolean close(String error) {
        if (browser == null) return false;
        WebView prior = browser;
        leaveFullscreen();
        activity.handler.removeCallbacks(timeout);
        activity.handler.removeCallbacks(hideChrome);
        loadPass++;
        cover = null;
        browser = null;
        ready = false;
        activity.root.removeView(pane);
        pane.removeView(prior);
        pane = null;
        bar = null;
        fullscreenButton = null;
        indicator = null;
        prior.setOnTouchListener(null);
        prior.destroy();
        if (activity.reader != null) activity.reader.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        JSONObject event = ReaderActivity.message("closed", true);
        if (error != null) try { event.put("error", error); } catch (JSONException ignored) {}
        send(event);
        token = "";
        return true;
    }
}

