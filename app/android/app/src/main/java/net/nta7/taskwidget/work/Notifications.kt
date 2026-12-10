package net.nta7.taskwidget.work

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import net.nta7.taskwidget.MainActivity
import net.nta7.taskwidget.data.Prefs
import net.nta7.taskwidget.data.WidgetSnapshot

/** Reminder channel + de-duplicated "due / overdue" notifications. */
object Notifications {
    const val CHANNEL_ID = "nta_task_reminders"
    const val EXTRA_TASK_ID = "task_id"
    const val EXTRA_NOTIF_ID = "notif_id"

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = context.getSystemService(NotificationManager::class.java)
            if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "Nhắc việc",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply { description = "Nhắc nhở công việc đến hạn và cần theo dõi" }
                mgr.createNotificationChannel(ch)
            }
        }
    }

    fun notifyDue(context: Context, snap: WidgetSnapshot) {
        ensureChannel(context)
        val nm = NotificationManagerCompat.from(context)
        if (!nm.areNotificationsEnabled()) return

        // Candidates: overdue or due today.
        val due = snap.items.filter { it.overdue || it.dueToday }
        val candidateIds = due.map { it.id.toString() }.toSet()
        val alreadyNotified = Prefs.notifiedIds(context)

        val toNotify = due.filter { it.id.toString() !in alreadyNotified }
        for (item in toNotify) {
            val notifId = (item.id % Int.MAX_VALUE).toInt()
            val openIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_TASK_ID, item.id)
            }
            val openPi = PendingIntent.getActivity(
                context, notifId, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val completeIntent = Intent(context, CompleteActionReceiver::class.java).apply {
                putExtra(EXTRA_TASK_ID, item.id)
                putExtra(EXTRA_NOTIF_ID, notifId)
            }
            val completePi = PendingIntent.getBroadcast(
                context, notifId, completeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val prefix = if (item.overdue) "⏰ Quá hạn" else "📌 Hôm nay"
            val sub = listOfNotNull(item.projectName, item.dueLabel).joinToString(" · ")
            val n = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_popup_reminder)
                .setContentTitle("$prefix · ${item.title}")
                .setContentText(sub.ifBlank { "Công việc cần xử lý" })
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(openPi)
                .addAction(android.R.drawable.checkbox_on_background, "Hoàn thành", completePi)
                .build()
            try {
                nm.notify(notifId, n)
            } catch (_: SecurityException) {
                // POST_NOTIFICATIONS not granted — skip silently.
            }
        }
        // Keep the notified-set bounded to ids still relevant.
        Prefs.setNotifiedIds(context, (alreadyNotified + toNotify.map { it.id.toString() }).intersect(candidateIds))
    }
}
