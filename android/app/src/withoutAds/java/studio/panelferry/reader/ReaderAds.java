package studio.panelferry.reader;

import org.json.JSONException;
import org.json.JSONObject;

/** Test builds implement the same bridge without linking any advertising SDK. */
final class ReaderAds {
    private final ReaderActivity activity;

    ReaderAds(ReaderActivity activity) {
        this.activity = activity;
    }

    void handle(JSONObject request) throws JSONException {
        JSONObject data = ReaderActivity.message("id", request.getString("id"));
        data.put("configured", false).put("privacyRequired", false).put("ok", true);
        activity.emit("panelDeviceReply", data);
    }

    void resume() {}
    void pause() {}
    void update() {}
    void hide() {}
}
