package io.github.blueberrys.pokebuddy

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log

/** Keeps the process and the processor running while a turn runs. */
class TurnService : Service() {
    private var lock: PowerManager.WakeLock? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, getString(R.string.working_channel), NotificationManager.IMPORTANCE_LOW))
        val notification = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(getString(R.string.working))
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(1, notification)
        }
        starting = false
        if (!wanted) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (lock == null) {
            lock = getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pokebuddy:turn")
                .apply { acquire(60 * 60_000L) }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        lock?.let { if (it.isHeld) it.release() }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val CHANNEL = "turn"

        // Both only on the main thread.
        private var wanted = false
        private var starting = false

        fun set(context: Context, on: Boolean) {
            Handler(Looper.getMainLooper()).post {
                wanted = on
                // Android ends the app when a service is stopped before it has started, so onStartCommand looks at `wanted`.
                if (starting) return@post
                val intent = Intent(context, TurnService::class.java)
                if (!on) {
                    context.stopService(intent)
                    return@post
                }
                try {
                    context.startForegroundService(intent)
                    starting = true
                } catch (error: IllegalStateException) {
                    // Android allows it only while the app is on screen, or after an exact alarm. The turn runs, but may be cut off.
                    Log.w("PokeBuddy", "No foreground service", error)
                }
            }
        }
    }
}
