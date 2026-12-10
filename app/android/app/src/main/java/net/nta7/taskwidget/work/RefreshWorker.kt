package net.nta7.taskwidget.work

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import net.nta7.taskwidget.data.TaskRepository
import net.nta7.taskwidget.widget.updateAllWidgets

/**
 * Periodic + on-demand job: pull the latest tasks, persist the widget snapshot,
 * redraw the home-screen widgets and raise reminder notifications for anything
 * overdue / due today. Never throws out — always returns success so WorkManager
 * keeps the periodic chain alive on ColorOS.
 */
class RefreshWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        return try {
            val repo = TaskRepository(applicationContext)
            val snap = repo.refreshSnapshot()
            updateAllWidgets(applicationContext)
            if (snap.configured && snap.error == null) {
                Notifications.notifyDue(applicationContext, snap)
            }
            Result.success()
        } catch (_: Exception) {
            Result.success()
        }
    }
}
