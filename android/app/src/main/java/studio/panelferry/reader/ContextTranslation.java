package studio.panelferry.reader;

import android.app.AlertDialog;
import android.text.InputType;
import android.view.WindowManager;
import android.widget.EditText;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Uses the reader's account-issued key, held in native encrypted storage. */
final class ContextTranslation {
    private static final String FREE = "https://api-free.deepl.com/v2/";
    private static final String STANDARD = "https://api.deepl.com/v2/";
    private final ReaderActivity activity;
    private final SecureValue stored;
    private final ExecutorService requests = Executors.newSingleThreadExecutor();

    ContextTranslation(ReaderActivity activity) {
        this.activity = activity;
        stored = new SecureValue(activity, "panel-ferry-deepl");
    }

    void close() { requests.shutdownNow(); }

    void handle(JSONObject input) throws JSONException {
        String id = input.getString("id"), op = input.getString("op");
        if ("configure".equals(op)) {
            EditText field = new EditText(activity);
            field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            field.setSingleLine(true);
            field.setHint(activity.ui("Paste your API key", "Вставьте ключ API"));
            AlertDialog dialog = new AlertDialog.Builder(activity).setTitle(activity.ui("Connect DeepL", "Подключить DeepL"))
                .setMessage(activity.ui("Copy the API key from your DeepL account and paste it here. Panel Ferry checks the key before saving it on this device.",
                    "Скопируйте ключ API из аккаунта DeepL и вставьте его сюда. Panel Ferry проверит ключ и сохранит его на этом устройстве."))
                .setView(field).setNegativeButton(activity.ui("Cancel", "Отмена"), (d, which) -> submit(id, "status", null, null, true))
                .setPositiveButton(activity.ui("Check and save", "Проверить и сохранить"), (d, which) -> {
                    String supplied = field.getText().toString().trim();
                    field.setText("");
                    submit(id, "save", null, supplied, false);
                }).create();
            dialog.setOnCancelListener(d -> submit(id, "status", null, null, true));
            dialog.show();
            if (dialog.getWindow() != null) dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            return;
        }
        submit(id,op,input,null,false);
    }

    private void submit(String id, String op, JSONObject input, String supplied, boolean cancelled) {
        requests.execute(() -> {
            JSONObject reply = ReaderActivity.message("id", id);
            Credential existing = null;
            try {
                String value = stored.read();
                if (!value.isEmpty()) existing = new Credential(new JSONObject(value));
                reply.put("connected", existing != null);
                if (cancelled) reply.put("cancelled", true);
                if ("save".equals(op)) {
                    if (!supplied.matches("[A-Za-z0-9._:-]{12,250}"))
                        throw new ServiceError(0, "Paste a key from your DeepL API account.");
                    Credential candidate = new Credential(supplied, supplied.endsWith(":fx"));
                    JSONObject usage;
                    try {
                        usage = request(candidate, "usage", null);
                    } catch (ServiceError failure) {
                        if (failure.status != 401 && failure.status != 403) throw failure;
                        candidate = new Credential(supplied, !candidate.free);
                        usage = request(candidate, "usage", null);
                    }
                    if (!stored.write(candidate.json().toString())) throw new ServiceError(0,"Could not save the key on this device.");
                    reply.put("connected", true).put("verified", true).put("changed", true);
                    usage(reply, usage);
                } else if ("forget".equals(op)) {
                    if (!stored.clear()) throw new ServiceError(0, "Could not remove the stored key.");
                    reply.put("connected", false).put("changed", true);
                } else if ("check".equals(op) || "translate".equals(op)) {
                    if (existing == null) throw new ServiceError(0, "Connect a DeepL API key in Settings.");
                    if ("check".equals(op)) {
                        usage(reply, request(existing, "usage", null));
                        reply.put("verified", true);
                    } else reply.put("texts", translate(existing, input));
                }
            } catch (Exception failure) {
                try {
                    reply.put("error", failure instanceof ServiceError ? failure.getMessage() :
                        "DeepL could not be reached. Check your connection or use Automatic.");
                    if (failure instanceof ServiceError) reply.put("status", ((ServiceError)failure).status);
                } catch (JSONException ignored) {}
            }
            activity.runOnUiThread(() -> { if (!activity.isDestroyed()) activity.emit("panelDeviceReply", reply); });
        });
    }

    private static void usage(JSONObject reply, JSONObject usage) throws JSONException {
        if (usage.has("character_count")) reply.put("used", usage.optLong("character_count"));
        if (usage.has("character_limit")) reply.put("limit", usage.optLong("character_limit"));
    }

    private static JSONArray translate(Credential credential, JSONObject input) throws Exception {
        JSONArray texts = input.getJSONArray("texts");
        int characters = 0;
        if (texts.length() == 0 || texts.length() > 12) throw new ServiceError(422,"The translation batch is invalid.");
        for (int i = 0; i < texts.length(); i++) {
            Object entry = texts.opt(i);
            if (!(entry instanceof String) || ((String) entry).trim().isEmpty() || ((String) entry).length() > 700)
                throw new ServiceError(422,"The translation batch is invalid.");
            String line = (String) entry;
            characters += line.codePointCount(0, line.length());
        }
        String context = input.optString("context");
        if (characters > 6000 || context.length() > 3500) throw new ServiceError(422,"The translation batch is too large.");
        String from = input.optString("from").toUpperCase(Locale.ROOT).replaceFirst("^ZH-(HANS|HANT)$", "ZH");
        String to = input.getString("to").toUpperCase(Locale.ROOT);
        if ("EN".equals(to)) to="EN-US";
        if ("PT".equals(to)) to="PT-PT";
        JSONObject body = new JSONObject().put("text",texts).put("target_lang",to);
        if (!context.isEmpty()) body.put("context",context);
        if (from.matches("[A-Z]{2,3}")) body.put("source_lang",from);
        if (!credential.free) body.put("model_type","prefer_quality_optimized");
        JSONObject answer;
        try {
            answer = request(credential, "translate", body);
        } catch (ServiceError failure) {
            if (failure.status != 400 || !body.has("model_type")) throw failure;
            body.remove("model_type");
            answer = request(credential, "translate", body);
        }
        JSONArray list = answer.optJSONArray("translations"), output = new JSONArray();
        if (list == null || list.length() != texts.length()) throw new ServiceError(502, "DeepL returned an incomplete batch.");
        for (int i = 0; i < list.length(); i++) {
            JSONObject translation = list.optJSONObject(i);
            Object value = translation == null ? null : translation.opt("text");
            if (!(value instanceof String) || ((String) value).trim().isEmpty() || ((String) value).length() > 9000)
                throw new ServiceError(502, "DeepL returned an incomplete batch.");
            output.put(value);
        }
        return output;
    }

    private static JSONObject request(Credential credential, String route, JSONObject body) throws Exception {
        URL endpoint = new URL((credential.free ? FREE : STANDARD) + route);
        HttpURLConnection connection = (HttpURLConnection)endpoint.openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(9500);
            connection.setReadTimeout(body == null ? 12000 : 18000);
            connection.setRequestProperty("Authorization", "DeepL-Auth-Key " + credential.key);
            if (body != null) {
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                if (bytes.length>118000) throw new ServiceError(0, "The DeepL translation batch is too large.");
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream stream = connection.getOutputStream()) { stream.write(bytes); }
            }
            int status=connection.getResponseCode();
            if (status==401 || status==403) throw new ServiceError(status,"DeepL rejected this key. Check or replace it in Settings.");
            if (status==456) throw new ServiceError(status,"Your DeepL account’s translation limit has been reached.");
            if (status==429) throw new ServiceError(status,"DeepL is rate-limiting requests. Try again later.");
            if (status!=200) throw new ServiceError(status,"DeepL could not complete this request (HTTP "+status+").");
            return new JSONObject(new String(ReaderActivity.bytes(connection.getInputStream(),1000000), StandardCharsets.UTF_8));
        } finally { connection.disconnect(); }
    }

    private static final class Credential {
        final String key;
        final boolean free;
        Credential(String key, boolean free) { this.key=key; this.free=free; }
        Credential(JSONObject saved) throws JSONException { this(saved.getString("key"), saved.getBoolean("free")); }
        JSONObject json() throws JSONException { return new JSONObject().put("key",key).put("free",free); }
    }

    private static final class ServiceError extends Exception {
        final int status;
        ServiceError(int status, String message) { super(message); this.status=status; }
    }
}
