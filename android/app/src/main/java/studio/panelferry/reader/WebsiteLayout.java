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
import org.json.JSONException;
import org.json.JSONObject;

/** Keeps the publisher's real DOM in a WebView without access to the reader bridge. */
final class WebsiteLayout {
    private final ReaderActivity activity;
    private LinearLayout pane;
    private WebView browser, retained;
    private TextView indicator;
    private String token = "", address = "", progress = "";
    private boolean translated = true, ready, blockAds = true, retainedAds = true;
    private int near = -1, firstRef = -1, positionPass;
    private double offset = -1, firstOffset;
    private boolean review, placing, returning;

    WebsiteLayout(ReaderActivity activity) { this.activity = activity; }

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
        if (previous != null) {
            previous.setWebViewClient(new WebViewClient());
            previous.stopLoading();
            previous.destroy();
        }
    }

    private boolean open(String url, String id, int ref, double position, boolean filtered) {
        if (!ReaderActivity.https(url) || id.isEmpty() || id.length() > 80) return false;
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
        pane = new LinearLayout(activity);
        pane.setOrientation(LinearLayout.VERTICAL);
        pane.setBackgroundColor(0xfff7f5ed);

        LinearLayout bar = new LinearLayout(activity);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        Button back = new Button(activity);
        back.setText("Reader");
        back.setAllCaps(false);
        back.setOnClickListener(v -> returnToReader());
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
        browser.getSettings().setSupportZoom(true);
        browser.getSettings().setBuiltInZoomControls(true);
        browser.getSettings().setDisplayZoomControls(false);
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
                if (w != browser || !ready) return;
                ready = false;
                firstRef = near;
                firstOffset = Math.max(0, offset);
                send(ReaderActivity.message("preparing", true));
            }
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
        if (ready) return;
        ready = true;
        refreshMode();
        if (firstRef >= 0) {
            w.evaluateJavascript("window.__panelFerryLayout?.scrollToRef(" + firstRef + "," + firstOffset + ")", null);
            firstRef = -1;
        }
        send(ReaderActivity.message("ready", true));
        checkPosition(w, ++positionPass);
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
        if (!ready) return close(null);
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
        browser = null;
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

