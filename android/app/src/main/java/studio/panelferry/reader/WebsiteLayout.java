package studio.panelferry.reader;

import android.graphics.Bitmap;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.util.ArrayDeque;
import org.json.JSONException;
import org.json.JSONObject;

/** Keeps the publisher's real DOM in a WebView without access to the reader bridge. */
final class WebsiteLayout {
    private final ReaderActivity activity;
    private final ArrayDeque<JSONObject> waiting = new ArrayDeque<>();
    private LinearLayout pane;
    private WebView browser, retained;
    private TextView indicator;
    private String token = "", address = "", progress = "";
    private boolean translated = true, ready, blockAds = true, retainedAds = true;
    private int near = -1, firstRef = -1;

    WebsiteLayout(ReaderActivity activity) { this.activity = activity; }

    void handle(JSONObject request) throws JSONException {
        JSONObject reply = ReaderActivity.message("id", request.getString("id"));
        String next = request.optString("token");
        switch (request.optString("op")) {
            case "open":
                reply.put("opened", open(request.optString("url"), next, request.optInt("ref", -1), request.optBoolean("blockAds", true)));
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
                if (browser != null && token.equals(next) && p != null &&
                        same(p.optString("page"), address) && p.toString().length() < 170000) {
                    if (ready) patch(p);
                    else if (waiting.size() < 420) waiting.add(p);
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
        if (previous != null) {
            previous.setWebViewClient(new WebViewClient());
            previous.stopLoading();
            previous.destroy();
        }
    }

    private boolean open(String url, String id, int ref, boolean filtered) {
        if (!ReaderActivity.https(url) || id.isEmpty() || id.length() > 80) return false;
        close(null);
        token = id;
        address = url;
        ready = false;
        progress = "";
        translated = true;
        blockAds = filtered;
        near = -1;
        firstRef = ref;
        pane = new LinearLayout(activity);
        pane.setOrientation(LinearLayout.VERTICAL);
        pane.setBackgroundColor(0xfff7f5ed);

        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        Button back = new Button(activity);
        back.setText("Reader");
        back.setAllCaps(false);
        back.setOnClickListener(v -> close(null));
        indicator = new TextView(activity);
        indicator.setGravity(Gravity.CENTER);
        indicator.setTextSize(13);
        indicator.setText("Opening website…");
        Button toggle = new Button(activity);
        toggle.setAllCaps(false);
        toggle.setText("Show original");
        toggle.setOnClickListener(v -> {
            translated = !translated;
            toggle.setText(translated ? "Show original" : "Show translation");
            refreshMode();
        });
        bar.addView(back);
        bar.addView(indicator, new LinearLayout.LayoutParams(0, -2, 1f));
        bar.addView(toggle);
        pane.addView(bar);

        boolean reuse = retained != null && retainedAds == blockAds && same(url, retained.getUrl());
        if (reuse) {
            browser = retained;
            retained = null;
        } else {
            discardRetained();
            browser = activity.makePublisherBrowser();
        }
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
            @Override public void onPageStarted(WebView w, String url, Bitmap icon) { if (w == browser) ready = false; }
            @Override public void onPageFinished(WebView w, String url) {
                if (w != browser || !same(url, address)) return;
                activity.handler.postDelayed(() -> {
                    if (w != browser || ready || !same(w.getUrl(), address)) return;
                    w.evaluateJavascript((blockAds ? activity.publisherCleaner + "\n" : "") + activity.layoutScript + "\n" + activity.capture, null);
                    waitForPage(w, 0);
                }, 650);
            }
            @Override public void onReceivedError(WebView w, WebResourceRequest req, WebResourceError error) {
                if (w == browser && req.isForMainFrame()) close("The publisher page could not be opened.");
            }
            @Override public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) {
                if (w == browser) close("The website layout closed. Reading can continue in Panel Ferry.");
                return true;
            }
        });
        pane.addView(browser, new LinearLayout.LayoutParams(-1, 0, 1f));
        activity.reader.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        activity.root.addView(pane);
        if (reuse) didPrepare(browser);
        else browser.loadUrl(url);
        return true;
    }

    private void didPrepare(WebView w) {
        ready = true;
        refreshMode();
        if (firstRef >= 0) {
            w.evaluateJavascript("window.__panelFerryLayout?.scrollToRef(" + firstRef + ")", null);
            firstRef = -1;
        }
        while (!waiting.isEmpty()) patch(waiting.remove());
        checkPosition(w);
    }

    private void waitForPage(WebView w, int attempt) {
        if (w != browser || !same(w.getUrl(), address)) return;
        if (attempt > 55) { close("The website took too long to prepare its layout."); return; }
        w.evaluateJavascript("window.__panelFerryScan?.ready === true ? !window.__panelFerryScan.error : null", value -> {
            if (w != browser) return;
            if ("true".equals(value)) didPrepare(w);
            else if ("false".equals(value)) close("The publisher page’s layout could not be read.");
            else activity.handler.postDelayed(() -> waitForPage(w, attempt + 1), 250);
        });
    }

    private void refreshMode() {
        if (browser == null || !ready) return;
        updateIndicator();
        browser.evaluateJavascript("window.__panelFerryLayout?.show(" + translated + ")", null);
    }

    private void updateIndicator() {
        if (!ready || indicator == null) return;
        String state = !translated ? "Original page" : progress.isEmpty() ? "Website layout" : progress;
        indicator.setText(blockAds ? state + "\nAd blocker on" : state);
    }

    private void patch(JSONObject p) {
        if (browser == null || !same(browser.getUrl(), address)) return;
        browser.evaluateJavascript("window.__panelFerryLayout?.receive(JSON.parse(" + JSONObject.quote(p.toString()) + "));", null);
    }

    private void checkPosition(WebView w) {
        if (w != browser || !ready) return;
        w.evaluateJavascript("window.__panelFerryLayout?.near()", value -> {
            if (w != browser) return;
            try {
                int ref = Integer.parseInt(value);
                if (ref >= 0 && ref != near) {
                    near = ref;
                    send(ReaderActivity.message("ref", ref));
                }
            } catch (NumberFormatException ignored) {}
            activity.handler.postDelayed(() -> checkPosition(w), 1600);
        });
    }

    private void send(JSONObject event) {
        try { event.put("token", token); } catch (JSONException ignored) {}
        activity.emit("panelLayoutEvent", event);
    }

    boolean close(String error) {
        if (browser == null) return false;
        WebView prior = browser;
        browser = null;
        waiting.clear();
        ready = false;
        activity.root.removeView(pane);
        pane.removeView(prior);
        prior.setWebViewClient(new WebViewClient());
        prior.stopLoading();
        prior.destroy();
        if (activity.reader != null) activity.reader.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        JSONObject event = ReaderActivity.message("closed", true);
        if (error != null) try { event.put("error", error); } catch (JSONException ignored) {}
        send(event);
        token = "";
        return true;
    }
}

