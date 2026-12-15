package studio.panelferry.reader;

import android.content.Intent;
import android.net.Uri;
import com.android.billingclient.api.AccountIdentifiers;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import java.util.Collections;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/** Play returns a receipt. Only the membership service verifies and acknowledges it. */
final class PlayBilling {
    private static final String PRODUCT = "panel_ferry_plus_monthly";
    private static final String PLAN = "monthly";
    private static final String SUBS = BillingClient.ProductType.SUBS;
    private final ReaderActivity activity;
    private BillingClient client;
    private JSONObject active;
    private boolean checkout;
    private final Runnable timeout = () -> {
        if (active != null) finish(active, "unavailable");
    };

    PlayBilling(ReaderActivity activity) {
        this.activity = activity;
    }

    void handle(JSONObject request) {
        if (activity.isDestroyed()) return;
        String op = request.optString("op");
        if (active != null) {
            reply(request, "busy", new JSONObject());
            return;
        }
        active = request;
        if (!PRODUCT.equals(request.optString("product", PRODUCT))) {
            finish(request, "unavailable");
            return;
        }
        if ("manage".equals(op)) {
            manage(request);
            return;
        }
        if (!"products".equals(op) && !"purchase".equals(op) && !"restore".equals(op)) {
            finish(request, "unavailable");
            return;
        }
        if (!"products".equals(op) && !request.optString("accountId").matches("[0-9a-f]{64}")) {
            finish(request, "account");
            return;
        }
        activity.handler.postDelayed(timeout, 18_000);
        try {
            if (client == null) {
                client = BillingClient.newBuilder(activity)
                    .setListener((result, purchases) ->
                        activity.runOnUiThread(() -> purchaseUpdated(result, purchases)))
                    .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                    .enableAutoServiceReconnection()
                    .build();
            }
            if (client.isReady()) {
                query(request);
                return;
            }
            client.startConnection(new BillingClientStateListener() {
                @Override public void onBillingSetupFinished(BillingResult result) {
                    if (active != request) return;
                    if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) query(request);
                    else finish(request, "unavailable");
                }

                @Override public void onBillingServiceDisconnected() {
                    // BillingClient reconnects on the next API call.
                }
            });
        } catch (RuntimeException unavailable) {
            finish(request, "unavailable");
        }
    }

    private void manage(JSONObject request) {
        Uri url = Uri.parse("https://play.google.com/store/account/subscriptions")
            .buildUpon().appendQueryParameter("sku", PRODUCT)
            .appendQueryParameter("package", activity.getPackageName()).build();
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, url).setPackage("com.android.vending"));
            finish(request, null);
        } catch (RuntimeException unavailable) {
            finish(request, "unavailable");
        }
    }

    private void query(JSONObject request) {
        if ("restore".equals(request.optString("op"))) {
            restore(request);
            return;
        }
        // Fetch fresh details even if an earlier price lookup succeeded.
        QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(PRODUCT).setProductType(SUBS).build();
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(Collections.singletonList(product)).build();
        client.queryProductDetailsAsync(params, (result, details) -> activity.runOnUiThread(() -> {
            if (active != request) return;
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                for (ProductDetails item : details.getProductDetailsList()) {
                    if (!PRODUCT.equals(item.getProductId()) || item.getSubscriptionOfferDetails() == null) continue;
                    for (ProductDetails.SubscriptionOfferDetails offer : item.getSubscriptionOfferDetails()) {
                        if (!PLAN.equals(offer.getBasePlanId()) || offer.getOfferId() != null) continue;
                        List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
                        if (phases.size() != 1) continue;
                        ProductDetails.PricingPhase phase = phases.get(0);
                        if (!"P1M".equals(phase.getBillingPeriod()) || phase.getRecurrenceMode()
                                != ProductDetails.RecurrenceMode.INFINITE_RECURRING) continue;
                        if ("purchase".equals(request.optString("op"))) launch(request, item, offer);
                        else price(request, phase);
                        return;
                    }
                }
            }
            finish(request, "unavailable");
        }));
    }

    private void price(JSONObject request, ProductDetails.PricingPhase phase) {
        JSONObject data = ReaderActivity.message("price", phase.getFormattedPrice());
        try {
            data.put("currency", phase.getPriceCurrencyCode());
            data.put("period", phase.getBillingPeriod());
        } catch (JSONException impossible) { throw new IllegalStateException(impossible); }
        reply(request, null, data);
    }

    private void launch(JSONObject request, ProductDetails item, ProductDetails.SubscriptionOfferDetails offer) {
        if (activity.isFinishing() || !activity.hasWindowFocus()) {
            finish(request, "unavailable");
            return;
        }
        BillingFlowParams.ProductDetailsParams selected = BillingFlowParams.ProductDetailsParams.newBuilder()
            .setProductDetails(item).setOfferToken(offer.getOfferToken()).build();
        BillingFlowParams params = BillingFlowParams.newBuilder()
            .setProductDetailsParamsList(Collections.singletonList(selected))
            .setObfuscatedAccountId(request.optString("accountId")).build();
        activity.handler.removeCallbacks(timeout);
        activity.handler.postDelayed(timeout, 170_000);
        checkout = true;
        try {
            BillingResult result = client.launchBillingFlow(activity, params);
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) purchaseUpdated(result, null);
        } catch (RuntimeException unavailable) {
            finish(request, "unavailable");
        }
    }

    private void purchaseUpdated(BillingResult result, List<Purchase> purchases) {
        if (activity.isDestroyed()) return;
        int code = result.getResponseCode();
        if (!checkout) {
            // A pending purchase may finish long after the checkout dialog closes.
            if (code == BillingClient.BillingResponseCode.OK) activity.emit("panelPlayChanged", new JSONObject());
            return;
        }
        checkout = false;
        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) restore(active);
        else accept(active, code, purchases);
    }

    private void restore(JSONObject request) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder().setProductType(SUBS).build();
        client.queryPurchasesAsync(params, (result, purchases) -> activity.runOnUiThread(() ->
            accept(request, result.getResponseCode(), purchases)));
    }

    private void accept(JSONObject request, int code, List<Purchase> purchases) {
        if (active != request) return;
        if (code != BillingClient.BillingResponseCode.OK || purchases == null) {
            finish(request, code == BillingClient.BillingResponseCode.USER_CANCELED ? "cancelled" : "unavailable");
            return;
        }
        String reason = "none";
        for (Purchase purchase : purchases) {
            if (!purchase.getProducts().contains(PRODUCT) || purchase.isSuspended()) continue;
            AccountIdentifiers ids = purchase.getAccountIdentifiers();
            if (ids == null || !request.optString("accountId").equals(ids.getObfuscatedAccountId())) {
                if ("none".equals(reason)) reason = "account";
                continue;
            }
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PENDING) reason = "pending";
            if (purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED &&
                    !purchase.getPurchaseToken().isEmpty()) {
                reply(request, null, ReaderActivity.message("purchaseToken", purchase.getPurchaseToken()));
                return;
            }
        }
        finish(request, reason);
    }

    private void finish(JSONObject request, String code) {
        if (active == request) reply(request, code, new JSONObject());
    }

    private void reply(JSONObject request, String code, JSONObject data) {
        if (request == active) {
            activity.handler.removeCallbacks(timeout);
            active = null;
            checkout = false;
        }
        try {
            data.put("id", request.getString("id"));
            data.put("ok", code == null);
            if (code != null) data.put("code", code);
            activity.emit("panelDeviceReply", data);
        } catch (JSONException ignored) {}
    }

    void close() {
        activity.handler.removeCallbacks(timeout);
        active = null;
        checkout = false;
        if (client != null) client.endConnection();
    }
}
