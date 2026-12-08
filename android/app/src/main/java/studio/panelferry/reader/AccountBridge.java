package studio.panelferry.reader;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

final class AccountBridge {
    private final SecureValue value;
    private final ReaderActivity activity;
    private final java.util.concurrent.ExecutorService executor = java.util.concurrent.Executors.newSingleThreadExecutor();

    AccountBridge(ReaderActivity activity) {
        this.activity = activity;
        value = new SecureValue(activity, "panel-ferry-account");
    }

    void handle(final JSONObject input) throws JSONException {
        final JSONObject result = ReaderActivity.message("id", input.getString("id"));
        executor.execute(new Runnable() { public void run() {
            try {
                if ("request".equals(input.getString("op"))) request(input, result);
                else storage(input, result);
            } catch (Exception e) {
                try { result.put("unavailable", Boolean.TRUE); } catch (JSONException ignored) {}
            }
            activity.runOnUiThread(new Runnable() { public void run() { activity.emit("panelDeviceReply", result); }});
        }});
    }

    void close() { executor.shutdownNow(); }

    private void storage(JSONObject input, JSONObject output) throws Exception {
        switch (input.getString("op")) {
            case "clear":
                output.put("stored", value.clear());
                break;
            case "read":
                String token = value.read();
                if (!token.isEmpty()) output.put("token", token);
                break;
            case "write":
                String supplied = input.getString("token");
                if (!supplied.isEmpty() && supplied.length() <= 4096) output.put("stored", value.write(supplied));
                break;
        }
    }

    private static void request(JSONObject input, JSONObject output) throws Exception {
        String raw=input.getString("url"), method=input.getString("method"), token=input.getString("bearer");
        URI u = new URI(raw);
        String host=u.getHost(), path=u.getPath();
        if (!ReaderActivity.https(raw) || u.getPort()!=-1 || u.getFragment()!=null || token.length()>6000 || !token.matches("[A-Za-z0-9._-]*")) return;
        boolean auth="identitytoolkit.googleapis.com".equals(host) && path.matches("/v1/accounts:(signUp|signInWithPassword|lookup|sendOobCode|delete)");
        boolean refresh="securetoken.googleapis.com".equals(host) && "/v1/token".equals(path);
        String prefix="/v1/projects/[a-z][a-z0-9-]{4,28}[a-z0-9]/databases/\\(default\\)/documents";
        boolean read="firestore.googleapis.com".equals(host) && path.matches(prefix+"/(readerOwners|readerSync)/[^/]{1,254}") && "GET".equals(method);
        boolean write="firestore.googleapis.com".equals(host) && path.matches(prefix+":commit") && "POST".equals(method);
        if (!read && !write && !((auth||refresh)&&"POST".equals(method))) return;
        HttpURLConnection c=(HttpURLConnection)u.toURL().openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(9000);
            c.setReadTimeout(14000);
            c.setUseCaches(false);
            c.setRequestMethod(method);
            if (!token.isEmpty()) c.setRequestProperty("Authorization","Bearer "+token);
            if ("POST".equals(method)) {
                byte[] data=input.getString("body").getBytes(StandardCharsets.UTF_8);
                if (data.length>768000) return;
                c.setRequestProperty("Content-Type",refresh?"application/x-www-form-urlencoded":"application/json");
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(data.length);
                OutputStream stream=c.getOutputStream();
                try { stream.write(data); } finally { stream.close(); }
            }
            int status=c.getResponseCode();
            output.put("status",Integer.valueOf(status));
            InputStream stream=status<400?c.getInputStream():c.getErrorStream();
            if (stream!=null) output.put("body",new String(ReaderActivity.bytes(stream,768000),StandardCharsets.UTF_8));
        } finally { c.disconnect(); }
    }
}
