package studio.panelferry.reader;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONException;
import org.json.JSONObject;

final class ReaderNotifications {
    private static final int REQUEST_NOTIFICATIONS = 484;
    private static final String ALERTS = "chapter-alerts";
    private static final String PROGRESS = "chapter-progress";
    private static final String SHOW_UPDATES = "studio.panelferry.reader.SHOW_UPDATES";
    private final ReaderActivity activity;
    private String pendingRequest;
    private boolean ready;

    ReaderNotifications(ReaderActivity activity) {
        this.activity = activity;
    }

    private NotificationManager manager() {
        return activity.getSystemService(NotificationManager.class);
    }

    private boolean needsPermission() {
        return Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(
            Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED;
    }

    private boolean granted() {
        NotificationChannel alerts = manager().getNotificationChannel(ALERTS);
        return !needsPermission() && manager().areNotificationsEnabled()
            && (alerts == null || alerts.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    void handle(JSONObject request) throws JSONException {
        if (activity.isDestroyed()) return;
        String id = request.getString("id");
        String op = request.getString("op");
        if ("request".equals(op) && needsPermission() && pendingRequest == null) {
            pendingRequest = id;
            activity.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
            return;
        }
        boolean sent = false;
        if ("notify".equals(op) && granted()) {
            boolean updates = "updates".equals(request.optString("action"));
            String body = request.optString("body");
            manager().createNotificationChannel(new NotificationChannel(ALERTS,
                activity.ui("New chapters and finished translations", "Новые главы и готовые переводы"),
                NotificationManager.IMPORTANCE_DEFAULT));
            Notification notification = builder(ALERTS, updates)
                .setContentTitle(request.optString("title", "Panel Ferry"))
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .build();
            try {
                manager().notify(updates ? 202 : 201, notification);
                sent = true;
            } catch (SecurityException ignored) {
                // Permission can be revoked while the chapter is being saved.
            }
        }
        reply(id, sent);
    }

    void permissionResult(int code) {
        if (code != REQUEST_NOTIFICATIONS || pendingRequest == null) return;
        reply(pendingRequest, false);
        pendingRequest = null;
    }

    private void reply(String id, boolean sent) {
        JSONObject data = ReaderActivity.message("id", id);
        try {
            data.put("granted", granted());
            data.put("sent", sent);
        } catch (JSONException ignored) {}
        activity.emit("panelDeviceReply", data);
    }

    private Notification.Builder builder(String channel, boolean updates) {
        Intent intent = new Intent(activity, ReaderActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (updates) intent.setAction(SHOW_UPDATES);
        PendingIntent open = PendingIntent.getActivity(activity, 0, intent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(activity, channel)
            .setSmallIcon(R.drawable.chapter_notification)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(open);
    }

    void readerReady() {
        ready = true;
        openUpdates();
    }

    void openUpdates() {
        Intent intent = activity.getIntent();
        if (!ready || activity.reader == null || !SHOW_UPDATES.equals(intent.getAction())) return;
        intent.setAction(null);
        activity.reader.evaluateJavascript("window.panelFerryShowUpdates?.()", null);
    }

    Notification progress(JSONObject work) {
        if (manager().getNotificationChannel(PROGRESS) == null) {
            manager().createNotificationChannel(new NotificationChannel(PROGRESS,
                activity.ui("Translation progress", "Ход перевода"), NotificationManager.IMPORTANCE_LOW));
        }
        int total = work.optInt("total");
        int processed = work.optInt("processed");
        int panels = work.optInt("panels");
        String line = total > 0
            ? activity.ui("Sections processed ", "Обработано фрагментов ") + processed + "/" + total
            : activity.ui("Preparing the chapter…", "Готовим главу…");
        if (panels > 0) {
            line += activity.ui(" · Images checked ", " · Проверено кадров ") + work.optInt("scanned") + "/" + panels;
        }
        boolean scanning = work.optBoolean("scanning");
        if (scanning) {
            total = panels;
            processed = work.optInt("scanned");
            line = activity.ui("Images checked ", "Проверено кадров ") + processed + "/" + total;
        }
        String run = work.optString("run");
        Intent pause = new Intent(activity, TranslationService.class)
            .setAction(TranslationService.PAUSE).putExtra("run", run);
        PendingIntent action = PendingIntent.getService(activity, run.hashCode(), pause, PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = builder(PROGRESS, false)
            .setContentTitle(scanning ? activity.ui("Scanning your chapter", "Сканируем главу")
                : activity.ui("Translating your chapter", "Переводим главу"))
            .setContentText(line)
            .setProgress(total, processed, total == 0)
            .setCategory(Notification.CATEGORY_PROGRESS)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(true)
            .addAction(new Notification.Action.Builder(null, activity.ui("Pause", "Пауза"), action).build());
        if (Build.VERSION.SDK_INT >= 31) {
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        return builder.build();
    }
}
