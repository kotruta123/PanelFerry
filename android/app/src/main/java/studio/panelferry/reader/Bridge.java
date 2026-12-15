package studio.panelferry.reader;
import android.os.Build;
import android.webkit.JavascriptInterface;
import org.json.*;
public final class Bridge {
    final ReaderActivity activity;
    Bridge(ReaderActivity a) { activity = a; }
    @JavascriptInterface public void billing(final String raw) {
        if (raw == null || raw.length() > 1024) return;
        activity.runOnUiThread(() -> {
            try { activity.billing.handle(new JSONObject(raw)); }
            catch (JSONException ignored) {}
        });
    }
    @JavascriptInterface public void ads(final String raw) {
        if (raw == null || raw.length() > 1024) return;
        activity.runOnUiThread(() -> {
            try { activity.ads.handle(new JSONObject(raw)); }
            catch (JSONException ignored) {}
        });
    }
    @JavascriptInterface public void exportChapter(final String raw) { activity.chapterExport.handle(raw); }
    @JavascriptInterface public void notifications(final String raw) {
        if (raw.length() > 8192) return;
        activity.runOnUiThread(() -> {
            try { activity.notifications.handle(new JSONObject(raw)); }
            catch (JSONException ignored) {}
        });
    }
    @JavascriptInterface public void translationWork(final String raw) {
        if (raw.length() > 1024) return;
        activity.runOnUiThread(() -> {
            try { activity.translationWork.update(new JSONObject(raw)); }
            catch (JSONException ignored) {}
        });
    }
    @JavascriptInterface public String interruptedTranslation() {
        return activity.translationWork.interrupted();
    }
    @JavascriptInterface public void language(String locale) {
        activity.runOnUiThread(() -> activity.russianUI = "ru".equals(locale));
    }
    @JavascriptInterface public void theme(String theme) {
        activity.runOnUiThread(() -> activity.setReaderTheme("night".equals(theme)));
    }
    @JavascriptInterface public void open(final String url, final String id, final boolean blockAds) {
        activity.runOnUiThread(() -> activity.openPublisher(url, id, false, blockAds));
    }
    @JavascriptInterface public void preload(final String url,final String id, final boolean blockAds){
        activity.runOnUiThread(() -> activity.openPublisher(url, id, true, blockAds));
    }
    @JavascriptInterface public void stopPreload(final String id){
        activity.runOnUiThread(new Runnable(){public void run(){if(activity.background&&id.equals(activity.token))activity.closePublisher();}});
    }
    @JavascriptInterface public void immersive(final String raw) {
        if (raw.length() > 256) return;
        activity.runOnUiThread(() -> {
            try {
                final JSONObject request = new JSONObject(raw);
                final String id = request.getString("id");
                activity.setReaderImmersive(request.getBoolean("enabled"));
                activity.emit("panelDeviceReply", ReaderActivity.message("id", id));
            } catch (JSONException ignored) {}
        });
    }
    @JavascriptInterface public void layout(final String raw) {
        if (raw.length() > 171000) return;
        activity.runOnUiThread(() -> {
            try { activity.website.handle(new JSONObject(raw)); } catch (JSONException ignored) {}
        });
    }
    @JavascriptInterface public void catalog(final String raw){
        activity.runOnUiThread(new Runnable(){public void run(){try{Catalog.handle(activity,new JSONObject(raw));}catch(JSONException ignored){}}});
    }
    @JavascriptInterface public void account(final String raw) {
        try { activity.accounts.handle(new JSONObject(raw)); } catch (JSONException ignored) {}
    }
    @JavascriptInterface public void cloud(final String raw) {
        activity.runOnUiThread(new Runnable(){public void run(){try{activity.contextTranslation.handle(new JSONObject(raw));}catch(JSONException ignored){}}});
    }
    @JavascriptInterface public void vision(final String raw) {
        try { activity.comicModels.recognize(new JSONObject(raw)); } catch (RuntimeException | JSONException ignored) {}
    }
    @JavascriptInterface public void identify(final String raw) {
        activity.runOnUiThread(() -> {
            try { activity.comicModels.identify(new JSONObject(raw)); } catch (RuntimeException | JSONException ignored) {}
        });
    }
    @JavascriptInterface public void compact(final String raw) {
        activity.runOnUiThread(() -> {
            try { activity.comicModels.translate(new JSONObject(raw)); } catch (RuntimeException | JSONException ignored) {}
        });
    }
    @JavascriptInterface public void translate(final String data) {
        activity.runOnUiThread(new Runnable() { public void run() {
            try {
                JSONObject input = new JSONObject(data);
                if (Build.VERSION.SDK_INT >= 31) DeviceTranslator.perform(activity, input);
                else activity.emit("panelDeviceReply", ReaderActivity.message("id", input.getString("id")));
            } catch (Exception ignored) { }
        }});
    }
}

