package studio.panelferry.reader;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.ResultReceiver;
import android.os.SystemClock;
import org.json.JSONException;
import org.json.JSONObject;

/** All state transitions except the read-only interrupted() bridge run on the main thread. */
final class TranslationWork {
    private static final String INTERRUPTED = "running-chapter";
    private static String latestRequest = "";
    private final ReaderActivity activity;
    private JSONObject work;
    private String run = "";
    private boolean requested, started;
    private long lastProgress;
    private boolean hidden;
    private PowerManager.WakeLock processing;
    private long acquired;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final android.util.SparseArray<Runnable> deadlines = new android.util.SparseArray<>();

    // WebView throttles JavaScript timers after the activity is hidden.
    // Only the active chapter may schedule bounded, one-shot callbacks.
    // The callbacks never acquire or extend a wake lock.
    void deadline(int key, int delay) {
        Runnable old = deadlines.get(key);
        if (old != null) {
            handler.removeCallbacks(old);
            deadlines.remove(key);
        }
        if (delay == 0 || work == null || deadlines.size() >= 32 || activity.isDestroyed()) return;
        String owner = run;
        Runnable task = () -> {
            deadlines.remove(key);
            if (work != null && owner.equals(run) && !activity.isDestroyed())
                activity.emit("panelChapterDeadline", ReaderActivity.message("id", Integer.toString(key)));
        };
        deadlines.put(key, task);
        handler.postDelayed(task, delay);
    }

    private void clearDeadlines() {
        handler.removeCallbacksAndMessages(null);
        deadlines.clear();
    }

    TranslationWork(ReaderActivity activity) {
        this.activity = activity;
    }

    private SharedPreferences preferences() {
        return activity.getPreferences(Context.MODE_PRIVATE);
    }

    String interrupted() {
        return preferences().getString(INTERRUPTED, "");
    }

    // Cover CPU work after switching apps or locking the screen. A timer
    // cannot prolong the lock. Only new panel progress can renew it.
    private void protectWork() {
        if (!hidden || !started || work == null || activity.isFinishing()) return;
        long now = SystemClock.elapsedRealtime();
        if (processing == null) {
            PowerManager manager = activity.getSystemService(PowerManager.class);
            if (manager == null) return;
            processing = manager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "PanelFerry:Chapter");
            processing.setReferenceCounted(false);
        }
        if (processing.isHeld() && now - acquired < 45000L) return;
        processing.acquire(90000L);
        acquired = now;
    }

    private void releaseWork() {
        if (processing != null && processing.isHeld()) processing.release();
    }

    void background() {
        hidden = true;
        protectWork();
    }

    void foreground() {
        hidden = false;
        releaseWork();
        resume();
    }

    void update(JSONObject status) throws JSONException {
        if (activity.isDestroyed()) return;
        String id = status.getString("run");
        if (!status.getBoolean("running")) {
            // A foreground service timeout already called stop(false) from its
            // ResultReceiver. The web view then reports running=false while it
            // saves the interrupted chapter. Keep that marker so the next
            // activity can restore and resume the draft. A normal completion
            // still has work attached and is cleared as before.
            if (id.equals(run) && work != null) stop(true);
            return;
        }
        if (id.equals(run)) {
            if (work == null) return; // A late update after the notification's Pause action.
            boolean changedPhase = work.optBoolean("scanning") != status.optBoolean("scanning");
            work = status;
            protectWork();
            if (started && (changedPhase || SystemClock.elapsedRealtime() - lastProgress >= 1000)) showProgress();
            return;
        }
        releaseWork();
        clearDeadlines();
        run = id;
        work = status;
        preferences().edit().putString(INTERRUPTED, status.getString("token")).apply();
        requested = started = false;
        resume();
    }

    private void resume() {
        if (work == null || requested || activity.isFinishing()) return;
        String id = run;
        // This acknowledgement also has to run if the activity was closed
        // while Android was still starting the foreground service.
        ResultReceiver reader = new ResultReceiver(new Handler(Looper.getMainLooper())) {
            @Override protected void onReceiveResult(int code, Bundle data) {
                if (!id.equals(latestRequest)) return;
                if (code == TranslationService.STARTED) {
                    if (work == null || !id.equals(run)) {
                        activity.stopService(new Intent(activity, TranslationService.class));
                        return;
                    }
                    started = true;
                    protectWork();
                    showProgress();
                } else if (code == TranslationService.PAUSED && work != null && id.equals(run)) {
                    boolean manual = data != null && data.getBoolean("manual", false);
                    stop(manual);
                    JSONObject pause = ReaderActivity.message("run", id);
                    try { pause.put("manual", manual); } catch (JSONException ignored) { }
                    activity.emit("panelPauseTranslation", pause);
                } else if (code == TranslationService.DEFERRED) {
                    requested = started = false;
                }
            }
        };
        Intent service = new Intent(activity, TranslationService.class)
            .putExtra("run", run).putExtra("reader", reader)
            .putExtra("progress", activity.notifications.progress(work));
        try {
            activity.startForegroundService(service);
            latestRequest = run;
            requested = true;
        } catch (IllegalStateException | SecurityException deferred) {
            // Android can restrict starts if the user switched apps during initial setup.
            // Keep the draft and retry when this activity is visible again.
        }
    }

    private void showProgress() {
        lastProgress = SystemClock.elapsedRealtime();
        NotificationManager manager = activity.getSystemService(NotificationManager.class);
        try {
            if (manager.areNotificationsEnabled()) {
                manager.notify(TranslationService.NOTIFICATION_ID, activity.notifications.progress(work));
            }
        } catch (SecurityException ignored) {
            // A notification permission change during a scan must not lose the chapter.
        }
    }

    private void stop(boolean forget) {
        releaseWork();
        clearDeadlines();
        if (work == null) return;
        if (forget) preferences().edit().remove(INTERRUPTED).apply();
        work = null;
        // A fast cached chapter can finish before startForeground. In that case
        // the STARTED callback stops the service after Android promotes it.
        if (started && run.equals(latestRequest)) activity.stopService(new Intent(activity, TranslationService.class));
        requested = started = false;
    }

    void close() {
        stop(activity.isFinishing());
    }
}
