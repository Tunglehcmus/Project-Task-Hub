package net.nta7.taskwidget.work

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import net.nta7.taskwidget.data.TaskRepository
import net.nta7.taskwidget.widget.updateAllWidgets

/** Completes a task from a reminder notification's "Hoàn thành" action. */
class CompleteActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val taskId = intent.getLongExtra(Notifications.EXTRA_TASK_ID, -1L)
        val notifId = intent.getIntExtra(Notifications.EXTRA_NOTIF_ID, -1)
        if (taskId <= 0) return
        val appContext = context.applicationContext
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                val repo = TaskRepository(appContext)
                runCatching { repo.complete(taskId) }
                if (notifId >= 0) NotificationManagerCompat.from(appContext).cancel(notifId)
                repo.refreshSnapshot()
                updateAllWidgets(appContext)
            } finally {
                pending.finish()
            }
        }
    }
}
