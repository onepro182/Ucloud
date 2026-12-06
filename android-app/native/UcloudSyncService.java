package app.ucloud.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

// Keeps the app process alive with a persistent notification so photo sync
// continues while the app is in the background / screen off.
public class UcloudSyncService extends Service {
  static final String CHANNEL = "ucloud_sync";

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    Notification.Builder b;
    if (Build.VERSION.SDK_INT >= 26) {
      nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Ucloud synchronisation", NotificationManager.IMPORTANCE_LOW));
      b = new Notification.Builder(this, CHANNEL);
    } else {
      b = new Notification.Builder(this);
    }
    PendingIntent pi = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
    Notification n = b.setContentTitle("Ucloud")
      .setContentText("Synchronisation des photos active")
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setContentIntent(pi)
      .setOngoing(true)
      .build();
    if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
    else startForeground(1, n);
    return START_STICKY;
  }

  @Override
  public IBinder onBind(Intent intent) { return null; }
}
