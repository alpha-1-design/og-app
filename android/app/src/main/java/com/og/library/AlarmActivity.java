package com.og.library;

import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.WindowManager;
import android.widget.TextView;

import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;

public class AlarmActivity extends AppCompatActivity {
    private PowerManager.WakeLock wakeLock;

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_alarm);
        if (PrivacyPlugin.shouldBlockScreenshots(this)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            );
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        wakeLock = power.newWakeLock(
            PowerManager.FULL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP | PowerManager.ON_AFTER_RELEASE,
            "og:alarm"
        );
        wakeLock.acquire(AlarmService.AUTO_STOP_MS);

        String title = getIntent().getStringExtra(AlarmService.EXTRA_TITLE);
        TextView titleView = findViewById(R.id.alarm_title);
        titleView.setText(title == null || title.isEmpty() ? "OG alarm" : title);

        findViewById(R.id.alarm_turn_off).setOnClickListener(view -> turnOff());
        findViewById(R.id.alarm_snooze).setOnClickListener(view -> snooze());
    }

    private void turnOff() {
        String id = getIntent().getStringExtra(AlarmService.EXTRA_ID);
        AlarmService.stop(this);
        AlarmService.cancelReminder(this, id);
        finish();
    }

    private void snooze() {
        String id = getIntent().getStringExtra(AlarmService.EXTRA_ID);
        AlarmService.stop(this);
        AlarmService.snoozeReminder(this, id);
        finish();
    }

    @Override
    protected void onDestroy() {
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        super.onDestroy();
    }
}
