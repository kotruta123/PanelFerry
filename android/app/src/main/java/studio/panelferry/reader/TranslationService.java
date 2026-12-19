package studio.panelferry.reader;

import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.os.IBinder;
import android.os.Bundle;
import android.os.ResultReceiver;

/** Keeps the process running while the reader scans the chapter and translates its text. */
public final class TranslationService extends Service {
    static final int NOTIFICATION_ID = 200;
    static final String PAUSE = "pause";
    static final int STARTED = 1;
    static final int PAUSED = 2;
    static final int DEFERRED = 3;
    private ResultReceiver reader;
    private String run;

    @Override public IBinder onBind(Intent intent) {
        return null;
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (PAUSE.equals(intent.getAction())) {
            if (run == null || run.equals(intent.getStringExtra("run"))) pause(true);
        } else {
            run = intent.getStringExtra("run");
            reader = intent.getParcelableExtra("reader");
            Notification notification = intent.getParcelableExtra("progress");
            try {
                startForeground(NOTIFICATION_ID, notification);
            } catch (IllegalStateException | SecurityException deferred) {
                reader.send(DEFERRED, null);
                stopSelfResult(startId);
                return START_NOT_STICKY;
            }
            reader.send(STARTED, null);
        }
        return START_NOT_STICKY;
    }

    @Override public void onTimeout(int startId, int foregroundServiceType) {
        pause(false);
    }

    private void pause(boolean manual) {
        if (reader != null) {
            Bundle data = new Bundle();
            data.putBoolean("manual", manual);
            reader.send(PAUSED, data);
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }
}
