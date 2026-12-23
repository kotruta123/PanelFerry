package studio.panelferry.reader;

import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import com.google.android.libraries.ads.mobile.sdk.MobileAds;
import com.google.android.libraries.ads.mobile.sdk.banner.AdSize;
import com.google.android.libraries.ads.mobile.sdk.banner.AdView;
import com.google.android.libraries.ads.mobile.sdk.banner.BannerAd;
import com.google.android.libraries.ads.mobile.sdk.banner.BannerAdRequest;
import com.google.android.libraries.ads.mobile.sdk.common.AdLoadCallback;
import com.google.android.libraries.ads.mobile.sdk.common.LoadAdError;
import com.google.android.libraries.ads.mobile.sdk.common.RequestConfiguration;
import com.google.android.libraries.ads.mobile.sdk.initialization.InitializationConfig;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;
import org.json.JSONException;
import org.json.JSONObject;

/** One non-personalized banner for eligible free accounts, outside the WebView. */
final class ReaderAds {
    private static final long REQUEST_INTERVAL = 5 * 60_000L;
    private final ReaderActivity activity;
    private ConsentInformation consent;
    private boolean eligible, resumed, checking, consentChecked, initializing;
    private long nextRequest;
    private AdView banner;

    ReaderAds(ReaderActivity activity) {
        this.activity = activity;
    }

    private boolean configured() {
        return !BuildConfig.ADS_APP_ID.isEmpty() && !BuildConfig.ADS_BANNER_ID.isEmpty();
    }

    private boolean privacyRequired() {
        return consent != null && consent.getPrivacyOptionsRequirementStatus()
            == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
    }

    void handle(JSONObject request) throws JSONException {
        if (activity.isDestroyed()) return;
        String id = request.getString("id");
        String op = request.getString("op");
        if (configured() && consent == null && ("status".equals(op) || "privacy".equals(op)))
            consent = UserMessagingPlatform.getConsentInformation(activity);
        if ("privacy".equals(op)) {
            if (!privacyRequired() || checking || !resumed) {
                reply(id, false);
                return;
            }
            hide();
            checking = true;
            UserMessagingPlatform.showPrivacyOptionsForm(activity, error -> {
                checking = false;
                reply(id, error == null);
            });
            return;
        }
        if ("show".equals(op)) {
            String screen = request.optString("screen");
            if (configured() && request.optBoolean("eligible") &&
                    ("home".equals(screen) || "library".equals(screen) || "shelf".equals(screen))) {
                eligible = true;
                update();
            } else hide();
        } else if ("hide".equals(op)) hide();
        reply(id, true);
    }

    private void reply(String id, boolean ok) {
        JSONObject data = ReaderActivity.message("id", id);
        try {
            data.put("ok", ok).put("configured", configured()).put("privacyRequired", privacyRequired());
        } catch (JSONException ignored) { return; }
        activity.emit("panelDeviceReply", data);
    }

    void resume() {
        resumed = true;
        update();
    }

    void pause() {
        resumed = false;
        removeBanner();
    }

    void hide() {
        eligible = false;
        removeBanner();
    }

    private boolean visible() {
        return eligible && resumed && !activity.isFinishing() && !activity.isDestroyed()
            && activity.reader != null && (activity.browser == null || activity.background);
    }

    private boolean fits() {
        View root = activity.root;
        return root.getWidth() - root.getPaddingLeft() - root.getPaddingRight() >= dp(320)
            && root.getHeight() - root.getPaddingTop() - root.getPaddingBottom() >= dp(580);
    }

    private int dp(int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }

    void update() {
        if (!visible()) return;
        if (!fits()) {
            removeBanner();
            return;
        }
        if (checking || initializing || banner != null || SystemClock.elapsedRealtime() < nextRequest) return;
        if (!consentChecked) {
            checking = true;
            consent = UserMessagingPlatform.getConsentInformation(activity);
            ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
            consent.requestConsentInfoUpdate(activity, params, () -> {
                if (!visible()) { checking = false; return; }
                UserMessagingPlatform.loadAndShowConsentFormIfRequired(activity, error -> {
                    checking = false;
                    consentChecked = error == null;
                    if (consentChecked) update();
                    else nextRequest = SystemClock.elapsedRealtime() + REQUEST_INTERVAL;
                });
            }, error -> {
                checking = false;
                nextRequest = SystemClock.elapsedRealtime() + REQUEST_INTERVAL;
            });
            return;
        }
        if (!consent.canRequestAds()) return;
        if (!MobileAds.isInitialized()) {
            initialize();
            return;
        }
        loadBanner();
    }

    private void initialize() {
        initializing = true;
        new Thread(() -> {
            try {
                RequestConfiguration config = new RequestConfiguration.Builder()
                    .setPublisherPrivacyPersonalizationState(RequestConfiguration.PublisherPrivacyPersonalizationState.DISABLED)
                    .setMaxAdContentRating(RequestConfiguration.MaxAdContentRating.MAX_AD_CONTENT_RATING_G)
                    .setCoarseLocationCollectionEnabled(false).build();
                MobileAds.initialize(activity.getApplicationContext(), new InitializationConfig.Builder(BuildConfig.ADS_APP_ID)
                    .setRequestConfiguration(config).build(), status -> activity.runOnUiThread(() -> {
                        initializing = false;
                        if (MobileAds.isInitialized()) update();
                    }));
            } catch (RuntimeException error) {
                activity.runOnUiThread(() -> {
                    initializing = false;
                    nextRequest = SystemClock.elapsedRealtime() + REQUEST_INTERVAL;
                });
            }
        }, "PanelFerry-ads").start();
    }

    private void loadBanner() {
        nextRequest = SystemClock.elapsedRealtime() + REQUEST_INTERVAL;
        AdView view = new AdView(activity);
        banner = view;
        // Reserve the entire slot and a gap from navigation before requesting any ad.
        // The reader and its fixed controls never sit under the ad.
        margin(dp(74));
        view.setVisibility(View.INVISIBLE);
        activity.root.addView(view, new FrameLayout.LayoutParams(dp(320), dp(50),
            Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL));
        BannerAdRequest ad = new BannerAdRequest.Builder(BuildConfig.ADS_BANNER_ID, AdSize.BANNER).build();
        view.loadAd(ad, new AdLoadCallback<BannerAd>() {
            @Override public void onAdLoaded(BannerAd loaded) {
                activity.runOnUiThread(() -> {
                    if (banner != view) return;
                    if (visible() && fits() && consent.canRequestAds()) view.setVisibility(View.VISIBLE);
                    else removeBanner();
                });
            }

            @Override public void onAdFailedToLoad(LoadAdError error) {
                activity.runOnUiThread(() -> {
                    if (banner == view) removeBanner();
                });
            }
        });
    }

    private void margin(int pixels) {
        if (activity.reader == null) return;
        FrameLayout.LayoutParams params = (FrameLayout.LayoutParams)activity.reader.getLayoutParams();
        params.bottomMargin = pixels;
        activity.reader.setLayoutParams(params);
    }

    private void removeBanner() {
        if (banner == null) return;
        AdView prior = banner;
        banner = null;
        activity.root.removeView(prior);
        prior.destroy();
        margin(0);
    }
}
