package net.nta7.taskwidget

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import net.nta7.taskwidget.ui.App
import net.nta7.taskwidget.ui.theme.NtaTaskTheme
import net.nta7.taskwidget.work.Notifications
import net.nta7.taskwidget.work.Scheduler

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        Notifications.ensureChannel(this)
        Scheduler.schedulePeriodic(this)

        val openTaskId = readOpenTaskId(intent)
        setContent {
            NtaTaskTheme {
                App(openTaskId = openTaskId)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    private fun readOpenTaskId(intent: Intent?): Long? {
        val byLong = intent?.getLongExtra("task_id", -1L) ?: -1L
        if (byLong > 0) return byLong
        val byString = intent?.getStringExtra("task_id")?.toLongOrNull()
        return byString?.takeIf { it > 0 }
    }
}
