package studio.panelferry.reader;

import android.icu.util.ULocale;
import android.view.translation.*;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.json.*;

/** API 31+ system translation when the device manufacturer supplies the requested pair. */
@androidx.annotation.RequiresApi(31)
final class DeviceTranslator {
    static void perform(final ReaderActivity activity, final JSONObject input) throws JSONException {
        final String id = input.getString("id");
        final JSONObject reply = ReaderActivity.message("id", id);
        try {
            TranslationManager manager = activity.getSystemService(TranslationManager.class);
            if (manager == null) { activity.emit("panelDeviceReply", reply); return; }
            TranslationSpec from = new TranslationSpec(ULocale.forLanguageTag(input.getString("from")), TranslationSpec.DATA_FORMAT_TEXT);
            TranslationSpec to = new TranslationSpec(ULocale.forLanguageTag(input.getString("to")), TranslationSpec.DATA_FORMAT_TEXT);
            TranslationContext context = new TranslationContext.Builder(from,to).build();
            final JSONArray texts = input.getJSONArray("texts");
            final List<TranslationRequestValue> values = new ArrayList<>();
            for (int i=0; i<texts.length(); i++) values.add(TranslationRequestValue.forText(texts.getString(i)));
            manager.createOnDeviceTranslator(context, activity.getMainExecutor(), new Consumer<Translator>() {
                public void accept(final Translator translator) {
                    if (translator == null) { activity.emit("panelDeviceReply", reply); return; }
                    try {
                        TranslationRequest request = new TranslationRequest.Builder().setTranslationRequestValues(values).build();
                        translator.translate(request, null, activity.getMainExecutor(), new Consumer<TranslationResponse>() {
                            public void accept(TranslationResponse result) {
                                try {
                                    JSONArray translated = new JSONArray();
                                    if (result.getTranslationStatus() == TranslationResponse.TRANSLATION_STATUS_SUCCESS) {
                                        for (int i=0; i<texts.length(); i++) {
                                            TranslationResponseValue v=result.getTranslationResponseValues().get(i);
                                            if (v==null || v.getStatusCode()!=TranslationResponseValue.STATUS_SUCCESS || v.getText()==null) break;
                                            translated.put(v.getText().toString());
                                        }
                                        if (translated.length()==texts.length()) reply.put("texts",translated);
                                    }
                                } catch (Exception ignored) { }
                                translator.destroy();
                                activity.emit("panelDeviceReply",reply);
                            }});
                    } catch (Exception ignored) {
                        translator.destroy();
                        activity.emit("panelDeviceReply",reply);
                    }
                }});
        } catch (Exception e) { activity.emit("panelDeviceReply",reply); }
    }
}
