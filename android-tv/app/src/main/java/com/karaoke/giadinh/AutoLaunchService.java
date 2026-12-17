package com.karaoke.giadinh;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

public class AutoLaunchService extends Service {

    public static final String EXTRA_LAUNCH_NOW = "launch_now";
    private static final String CHANNEL_ID = "karaoke_autolaunch";
    private static final int NOTIF_ID = 1001;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private BroadcastReceiver screenOnReceiver;

    @Override
    public void onCreate() {
        super.onCreate();
        startForegroundSafe();

        screenOnReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent != null && Intent.ACTION_SCREEN_ON.equals(intent.getAction())) {
                    handler.postDelayed(() -> launchKaraoke(), 1500);
                }
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(screenOnReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(screenOnReceiver, filter);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && intent.getBooleanExtra(EXTRA_LAUNCH_NOW, false)) {
            // Launch immediately AND re-assert after 6s + 12s in case Android TV Home steals focus after boot
            launchKaraoke();
            handler.postDelayed(this::launchKaraoke, 6000);
            handler.postDelayed(this::launchKaraoke, 12000);
        }
        return START_STICKY;
    }

    private void launchKaraoke() {
        if (MainActivity.isForeground) return;
        Intent launch = new Intent(this, MainActivity.class);
        launch.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_SINGLE_TOP
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                        | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
        );
        try {
            startActivity(launch);
        } catch (Exception ignored) {
        }
    }

    private void startForegroundSafe() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Karaoke Tự Khởi Động",
                    NotificationManager.IMPORTANCE_MIN
            );
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);

            Notification notif = new Notification.Builder(this, CHANNEL_ID)
                    .setContentTitle("Karaoke Gia Đình")
                    .setContentText("Sẵn sàng tự mở khi bật TV")
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .build();
            startForeground(NOTIF_ID, notif);
        } else {
            Notification notif = new Notification.Builder(this)
                    .setContentTitle("Karaoke Gia Đình")
                    .setContentText("Sẵn sàng tự mở khi bật TV")
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .build();
            startForeground(NOTIF_ID, notif);
        }
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (screenOnReceiver != null) {
            try {
                unregisterReceiver(screenOnReceiver);
            } catch (Exception ignored) {
            }
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
