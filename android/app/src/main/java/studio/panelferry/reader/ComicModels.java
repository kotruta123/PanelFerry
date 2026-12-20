package studio.panelferry.reader;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.common.model.RemoteModelManager;
import com.google.mlkit.nl.languageid.LanguageIdentification;
import com.google.mlkit.nl.languageid.LanguageIdentifier;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.TranslateRemoteModel;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import com.google.mlkit.vision.text.devanagari.DevanagariTextRecognizerOptions;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.Closeable;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The OCR models are packaged in the app. Only the chosen text translation models are installed on demand. */
final class ComicModels implements Closeable {
    private final ReaderActivity activity;
    private final ExecutorService decoder = Executors.newSingleThreadExecutor();
    private final Map<String, TextRecognizer> readers = new LinkedHashMap<>();
    private final Map<String, Translator> translators = new LinkedHashMap<>(8, .75f, true);
    // Shared only for the lifetime of a warm translator on the UI thread.
    private final Map<String, Task<Void>> ready = new LinkedHashMap<>();
    private LanguageIdentifier identifier;

    ComicModels(ReaderActivity activity) {
        this.activity = activity;
    }

    void recognize(JSONObject request) throws JSONException {
        String id = request.getString("id");
        String encoded = request.getString("image");
        String script = request.optString("script", "latin");
        if (encoded.length() > 4300000) {
            reply(id, "error", "IMAGE_TOO_LARGE");
            return;
        }
        decoder.execute(() -> {
            Bitmap image;
            try {
                byte[] bytes = Base64.getDecoder().decode(encoded);
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                if (bounds.outWidth < 12 || bounds.outHeight < 12 ||
                    bounds.outWidth > 1800 || bounds.outHeight > 3100 ||
                    (long) bounds.outWidth * bounds.outHeight > 4200000) {
                    reply(id, "error", "IMAGE_TOO_LARGE");
                    return;
                }
                image = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (image == null) throw new IllegalArgumentException("Unable to decode image");
            } catch (Exception e) {
                reply(id, "error", "IMAGE_UNAVAILABLE");
                return;
            }
            activity.runOnUiThread(() -> {
                if (activity.isDestroyed()) {
                    image.recycle();
                    return;
                }
                try {
                    reader(script).process(InputImage.fromBitmap(image, 0)).addOnCompleteListener(task -> {
                        try {
                            if (task.isSuccessful()) reply(id, "lines", lines(task.getResult(), image));
                            else reply(id, "error", "RECOGNITION_UNAVAILABLE");
                        } catch (Exception e) {
                            reply(id, "error", "RECOGNITION_UNAVAILABLE");
                        } finally {
                            image.recycle();
                        }
                    });
                } catch (RuntimeException e) {
                    image.recycle();
                    reply(id, "error", "RECOGNITION_UNAVAILABLE");
                }
            });
        });
    }

    private TextRecognizer reader(String script) {
        return readers.computeIfAbsent(script, mode -> {
            switch (mode) {
                case "ja": return TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build());
                case "ko": return TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());
                case "zh": return TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
                case "hi": return TextRecognition.getClient(new DevanagariTextRecognizerOptions.Builder().build());
                default: return TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            }
        });
    }

    private JSONArray lines(Text result, Bitmap image) throws JSONException {
        final JSONArray rows = new JSONArray();
        int group = 0;
        for (Text.TextBlock block : result.getTextBlocks()) {
            group++;
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                String text = line.getText();
                if (box == null || box.isEmpty() || text.trim().isEmpty() || text.length() > 800) continue;
                JSONArray words = new JSONArray();
                for (Text.Element word : line.getElements()) {
                    Rect part = word.getBoundingBox();
                    if (part == null || part.isEmpty()) continue;
                    words.put(new JSONObject().put("text", word.getText()).put("box", bounds(part, image))
                        .put("confidence", Math.max(0, Math.min(1, word.getConfidence()))));
                }
                JSONObject row = new JSONObject().put("text",text).put("box",bounds(box, image)).put("words", words)
                    .put("confidence",Math.max(0,Math.min(1,line.getConfidence()))).put("lang",line.getRecognizedLanguage()).put("group",group);
                rows.put(row);
                if (rows.length() >= 320) return rows;
            }
        }
        return rows;
    }

    private JSONArray bounds(Rect box, Bitmap image) throws JSONException {
        return new JSONArray().put((double) box.left / image.getWidth())
            .put((double) box.top / image.getHeight()).put((double) box.width() / image.getWidth())
            .put((double) box.height() / image.getHeight());
    }

    void identify(JSONObject request) throws JSONException {
        String id=request.getString("id"), text=request.getString("text");
        if (text.length() < 8 || text.length() > 7500) { reply(id,"lang","und"); return; }
        if (identifier == null) identifier=LanguageIdentification.getClient();
        identifier.identifyLanguage(text).addOnCompleteListener(task -> 
            reply(id,"lang",task.isSuccessful()?task.getResult():"und"));
    }

    void translate(JSONObject request) throws JSONException {
        String id = request.getString("id");
        String originalFrom = request.getString("from"), originalTo = request.getString("to");
        String from = TranslateLanguage.fromLanguageTag(originalFrom.startsWith("zh-")?"zh":originalFrom);
        String to = TranslateLanguage.fromLanguageTag(originalTo.startsWith("zh-")?"zh":originalTo);
        JSONArray json = request.getJSONArray("texts");
        if (from == null || to == null || "zh-Hant".equals(originalTo) || json.length() > 26 || json.length() == 0) {
            reply(id, "unsupported", true);
            return;
        }

        List<String> inputs = new ArrayList<>();
        for (int i = 0; i < json.length(); ++i) {
            String s = json.getString(i);
            if (s.length() > 3500) { reply(id, "error", "TEXT_TOO_LONG"); return; }
            inputs.add(s);
        }
        if (from.equals(to)) { reply(id,"texts",new JSONArray(inputs)); return; }
        String pair = from + ":" + to;
        if (request.optBoolean("preview") && !ready.containsKey(pair)) {
            // A speculative first draft must never trigger a download.
            RemoteModelManager.getInstance().getDownloadedModels(TranslateRemoteModel.class).addOnCompleteListener(result -> {
                if (activity.isDestroyed()) return;
                boolean source = "en".equals(from), target = "en".equals(to);
                if (result.isSuccessful()) for (TranslateRemoteModel model : result.getResult()) {
                    if (model.getLanguage().equals(from)) source = true;
                    if (model.getLanguage().equals(to)) target = true;
                }
                if (source && target) translateBatch(id, from, to, pair, inputs, true);
                else reply(id, "unavailable", true);
            });
        } else translateBatch(id, from, to, pair, inputs, false);
    }

    private void translateBatch(String id, String from, String to, String pair, List<String> inputs, boolean installed) {
        Translator translator = translators.computeIfAbsent(pair, key -> Translation.getClient(
            new TranslatorOptions.Builder().setSourceLanguage(from).setTargetLanguage(to).build()));
        ready.computeIfAbsent(pair, key -> installed ? Tasks.forResult(null) : translator.downloadModelIfNeeded()).addOnCompleteListener(model -> {
            if (activity.isDestroyed()) return;
            if (ready.get(pair) != model) {
                reply(id, "error", "MODEL_UNAVAILABLE");
                return;
            }
            if (!model.isSuccessful()) {
                ready.remove(pair);
                reply(id, "error", "MODEL_UNAVAILABLE");
                return;
            }
            List<Task<String>> jobs = new ArrayList<>();
            for (String line : inputs) jobs.add(translator.translate(line));
            Tasks.<String>whenAllSuccess(jobs).addOnCompleteListener(done -> {
                if (done.isSuccessful()) reply(id, "texts", new JSONArray(done.getResult()));
                else {
                    ready.remove(pair, model);
                    reply(id, "error", "TRANSLATION_UNAVAILABLE");
                }
                if (translators.size() > 3) {
                    String oldest = translators.keySet().iterator().next();
                    if (!oldest.equals(pair)) {
                        ready.remove(oldest);
                        translators.remove(oldest).close();
                    }
                }
            });
        });
    }

    private void reply(String id, String field, Object value) {
        JSONObject message = ReaderActivity.message("id", id);
        try { message.put(field, value); } catch (JSONException ignored) {}
        activity.runOnUiThread(() -> activity.emit("panelDeviceReply",message));
    }

    @Override public void close() {
        decoder.shutdownNow();
        ready.clear();
        for (TextRecognizer reader : readers.values()) reader.close();
        for (Translator translator : translators.values()) translator.close();
        if (identifier != null) identifier.close();
    }
}
