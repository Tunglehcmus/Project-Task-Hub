package net.nta7.taskwidget.widget

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.action.ActionCallback
import net.nta7.taskwidget.data.TaskRepository

/** Pull fresh data from the API, persist the snapshot, then redraw all widgets. */
class RefreshAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters,
    ) {
        TaskRepository(context).refreshSnapshot()
        updateAllWidgets(context)
    }
}

/** Mark a task done straight from the widget, then refresh + redraw. */
class CompleteTaskAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters,
    ) {
        val id = parameters[WidgetKeys.TASK_ID] ?: return
        val repo = TaskRepository(context)
        runCatching { repo.complete(id) }
        repo.refreshSnapshot()
        updateAllWidgets(context)
    }
}
