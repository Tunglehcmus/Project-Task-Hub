package net.nta7.taskwidget.widget

import android.content.Context
import androidx.compose.ui.graphics.Color
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.updateAll
import net.nta7.taskwidget.data.WidgetSnapshot

/** Shared widget constants, palette mapping and a one-call updater. */
object WidgetKeys {
    val TASK_ID = ActionParameters.Key<Long>("task_id")
}

object WidgetPalette {
    val bg = Color(0xFFFFFFFF)
    val bgDark = Color(0xFF1C1C1E)
    val surface = Color(0xFFF2F3F7)
    val ink = Color(0xFF15181F)
    val sub = Color(0xFF6B7280)
    val accent = Color(0xFF3B5BDB)
    val danger = Color(0xFFD64545)
    val warn = Color(0xFFD98A0B)
    val ok = Color(0xFF2E9E5B)

    /** Notion-style palette names used by the API → hex. */
    fun project(name: String?): Color = when (name?.lowercase()) {
        "red" -> Color(0xFFD64545)
        "orange" -> Color(0xFFE8810C)
        "yellow" -> Color(0xFFCDA000)
        "green" -> Color(0xFF2E9E5B)
        "blue" -> Color(0xFF3B5BDB)
        "purple" -> Color(0xFF7C4DD1)
        "pink" -> Color(0xFFD6488B)
        "brown" -> Color(0xFF8B5E3C)
        "gray", "grey" -> Color(0xFF6B7280)
        else -> Color(0xFF3B5BDB)
    }

    fun priority(p: String): Color = when (p) {
        "urgent" -> danger
        "high" -> warn
        "medium" -> accent
        "low" -> ok
        else -> sub
    }
}

suspend fun updateAllWidgets(context: Context) {
    OverviewWidget().updateAll(context)
    AgendaWidget().updateAll(context)
}

/** True when the snapshot is empty/never-synced and a refresh is worth kicking off. */
fun WidgetSnapshot.isEmptyish(): Boolean = updatedAt == 0L && items.isEmpty() && total == 0
