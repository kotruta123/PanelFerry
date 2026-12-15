package studio.panelferry.reader;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

/** Stage a complete chapter in private storage before opening the system picker. */
final class ChapterExport {
    private static final int SAVE_DOCUMENT = 485;
    private final ReaderActivity activity;
    private File writing, saving;
    private FileOutputStream stream;
    private long size, written;

    ChapterExport(ReaderActivity activity) { this.activity = activity; }

    // Android may reclaim the activity while the system file picker is open.
    void saveState(Bundle state) {
        if (saving != null) state.putString("saveChapter", saving.getParentFile().getName());
    }

    void restoreState(Bundle state) {
        String key = state == null ? null : state.getString("saveChapter");
        if (key == null || !key.matches("[a-f0-9-]{36}")) return;
        File directory = new File(new File(activity.getCacheDir(), "chapters"), key);
        File[] staged = directory.listFiles();
        if (staged != null && staged.length == 1 && staged[0].isFile()) saving = staged[0];
    }

    private static void remove(File file) {
        if (file != null) {
            file.delete();
            file.getParentFile().delete();
        }
    }

    private void discard() {
        if (stream != null) {
            try { stream.close(); } catch (IOException ignored) {}
            stream = null;
        }
        remove(writing);
        writing = null;
    }

    // Keep previously shared files readable until the receiving app has copied them.
    private void prune(File root) {
        File[] directories = root.listFiles();
        if (directories == null) return;
        long cutoff = System.currentTimeMillis() - 86400000L;
        for (File directory : directories) {
            if (directory.lastModified() >= cutoff) continue;
            File[] files = directory.listFiles();
            if (files != null) for (File file : files) file.delete();
            directory.delete();
        }
    }

    private void reply(String id, boolean ok, String key) {
        JSONObject data = ReaderActivity.message("id", id);
        try { data.put("ok", ok).put("key", key); } catch (JSONException ignored) {}
        activity.runOnUiThread(() -> activity.emit("panelDeviceReply", data));
    }

    // Called on the WebView bridge thread. A retry or late message cannot append
    // a duplicate chunk, skip bytes, or finish a different session.
    synchronized void handle(String raw) {
        if (raw == null || raw.length() > 351000) return;
        String id = "";
        try {
            JSONObject message = new JSONObject(raw);
            id = message.getString("id");
            String op = message.getString("op");
            if ("begin".equals(op)) {
                discard();
                String name = message.getString("name");
                size = message.getLong("size");
                if (size < 1 || size > Integer.MAX_VALUE || name.getBytes(StandardCharsets.UTF_8).length > 240
                        || !name.matches("[^/\\\\\\p{Cntrl}]+\\.(pdf|txt)")) throw new IOException();
                File root = new File(activity.getCacheDir(), "chapters");
                prune(root);
                String key = UUID.randomUUID().toString();
                File directory = new File(root, key);
                if (!directory.mkdirs()) throw new IOException();
                writing = new File(directory, name);
                stream = new FileOutputStream(writing);
                written = 0;
                reply(id, true, key);
                return;
            }
            if (writing == null || !writing.getParentFile().getName().equals(message.optString("key"))) {
                reply(id, false, null);
                return;
            }
            if ("write".equals(op)) {
                if (message.getLong("offset") != written) throw new IOException();
                byte[] bytes = Base64.decode(message.getString("data"), Base64.NO_WRAP);
                if (bytes.length == 0 || bytes.length > 262144 || written + bytes.length > size) throw new IOException();
                stream.write(bytes);
                written += bytes.length;
            } else if ("cancel".equals(op)) {
                discard();
            } else {
                boolean share = "share".equals(op);
                if ((!share && !"save".equals(op)) || written != size) throw new IOException();
                stream.close();
                stream = null;
                File file = writing;
                writing = null;
                String request = id;
                activity.runOnUiThread(() -> present(file, request, share));
                return;
            }
            reply(id, true, null);
        } catch (JSONException | IOException | RuntimeException error) {
            discard();
            reply(id, false, null);
        }
    }

    private void present(File file, String id, boolean share) {
        try {
            if (activity.isDestroyed() || activity.isFinishing() || saving != null) throw new IllegalStateException();
            String mime = file.getName().endsWith(".pdf") ? "application/pdf" : "text/plain";
            if (share) {
                Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".chapters", file);
                Intent intent = new Intent(Intent.ACTION_SEND).setType(mime)
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.setClipData(ClipData.newRawUri(file.getName(), uri));
                activity.startActivity(Intent.createChooser(intent, null));
            } else {
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime)
                    .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, file.getName());
                activity.startActivityForResult(intent, SAVE_DOCUMENT);
                saving = file;
            }
            reply(id, true, null);
        } catch (RuntimeException error) {
            remove(file);
            reply(id, false, null);
        }
    }

    boolean result(int request, int result, Intent data) {
        if (request != SAVE_DOCUMENT) return false;
        File file = saving;
        saving = null;
        if (file == null) return true;
        Uri uri = data == null ? null : data.getData();
        if (result != Activity.RESULT_OK || uri == null || !"content".equals(uri.getScheme())) {
            remove(file);
            return true;
        }
        new Thread(() -> {
            boolean success = false;
            try (FileInputStream input = new FileInputStream(file);
                 OutputStream output = activity.getContentResolver().openOutputStream(uri)) {
                if (output == null) throw new IOException();
                byte[] buffer = new byte[65536];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                success = true;
            } catch (IOException | RuntimeException error) {
                success = false;
            } finally { remove(file); }
            boolean saved = success;
            activity.runOnUiThread(() -> Toast.makeText(activity,
                saved ? activity.ui("Chapter saved.", "Глава сохранена.") :
                    activity.ui("Couldn’t save the chapter.", "Не удалось сохранить главу."), Toast.LENGTH_SHORT).show());
        }, "chapter-save").start();
        return true;
    }

    synchronized void close() {
        discard();
        if (activity.isFinishing()) remove(saving);
        saving = null;
    }
}
