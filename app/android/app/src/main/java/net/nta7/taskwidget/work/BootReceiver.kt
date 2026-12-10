package net.nta7.taskwidget.work

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Re-arm the periodic refresh after a reboot (ColorOS clears WorkManager jobs). */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            Scheduler.schedulePeriodic(context.applicationContext)
            Scheduler.requestRefresh(context.applicationContext)
        }
    }
}
