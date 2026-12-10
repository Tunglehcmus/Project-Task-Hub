package net.nta7.taskwidget.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.actionParametersOf
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.lazy.LazyColumn
import androidx.glance.appwidget.lazy.items
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import net.nta7.taskwidget.MainActivity
import net.nta7.taskwidget.data.TaskRepository
import net.nta7.taskwidget.data.WidgetItem
import net.nta7.taskwidget.data.WidgetSnapshot
import net.nta7.taskwidget.work.Scheduler

class AgendaWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = TaskRepository(context)
        val snap = repo.cachedSnapshot()
        if (snap.configured && snap.isEmptyish()) Scheduler.requestRefresh(context)
        provideContent { AgendaContent(snap) }
    }
}

class AgendaWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = AgendaWidget()
}

private sealed interface Row2 {
    data class Header(val label: String, val color: androidx.compose.ui.graphics.Color) : Row2
    data class Item(val task: WidgetItem) : Row2
}

private fun buildRows(snap: WidgetSnapshot): List<Row2> {
    val overdue = snap.items.filter { it.overdue }
    val today = snap.items.filter { !it.overdue && it.dueToday }
    val upcoming = snap.items.filter { !it.overdue && !it.dueToday }
    val out = mutableListOf<Row2>()
    if (overdue.isNotEmpty()) {
        out += Row2.Header("QUÁ HẠN", WidgetPalette.danger)
        out += overdue.map { Row2.Item(it) }
    }
    if (today.isNotEmpty()) {
        out += Row2.Header("HÔM NAY", WidgetPalette.warn)
        out += today.map { Row2.Item(it) }
    }
    if (upcoming.isNotEmpty()) {
        out += Row2.Header("SẮP TỚI", WidgetPalette.accent)
        out += upcoming.map { Row2.Item(it) }
    }
    return out
}

@Composable
private fun AgendaContent(snap: WidgetSnapshot) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(ColorProvider(WidgetPalette.bg))
            .cornerRadius(20.dp)
            .padding(14.dp),
    ) {
        Row(
            modifier = GlanceModifier.fillMaxWidth()
                .clickable(actionStartActivity<MainActivity>()),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "Lịch việc · 2 tuần",
                style = TextStyle(
                    color = ColorProvider(WidgetPalette.ink),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                ),
                modifier = GlanceModifier.defaultWeight(),
            )
            Text(
                "↻",
                style = TextStyle(color = ColorProvider(WidgetPalette.accent), fontSize = 18.sp),
                modifier = GlanceModifier
                    .clickable(actionRunCallback<RefreshAction>())
                    .padding(horizontal = 6.dp),
            )
        }
        Spacer(GlanceModifier.height(6.dp))

        when {
            !snap.configured -> Center("Mở app để nhập token")
            snap.error != null && snap.items.isEmpty() -> Center("⚠ ${snap.error}")
            snap.items.isEmpty() -> Center("Không có việc nào đang mở 🎉")
            else -> {
                val rows = buildRows(snap)
                LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                    items(rows.size) { idx ->
                        when (val r = rows[idx]) {
                            is Row2.Header -> SectionHeader(r.label, r.color)
                            is Row2.Item -> AgendaLine(r.task)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionHeader(label: String, color: androidx.compose.ui.graphics.Color) {
    Text(
        label,
        style = TextStyle(color = ColorProvider(color), fontSize = 11.sp, fontWeight = FontWeight.Bold),
        modifier = GlanceModifier.padding(top = 8.dp, bottom = 3.dp),
    )
}

@Composable
private fun AgendaLine(item: WidgetItem) {
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .clickable(
                actionStartActivity<MainActivity>(
                    actionParametersOf(WidgetKeys.TASK_ID to item.id),
                ),
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = GlanceModifier.width(4.dp).height(48.dp)
                .background(ColorProvider(WidgetPalette.project(item.projectColor)))
                .cornerRadius(2.dp),
        ) {}
        Spacer(GlanceModifier.width(8.dp))
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                item.title,
                maxLines = 2,
                style = TextStyle(
                    color = ColorProvider(WidgetPalette.ink),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
            if (item.hasChips()) {
                Spacer(GlanceModifier.height(3.dp))
                WChipsRow(item, showAssignee = true)
            }
            val due = item.dueLabel
            if (!due.isNullOrBlank()) {
                Spacer(GlanceModifier.height(2.dp))
                Text(
                    due,
                    maxLines = 1,
                    style = TextStyle(
                        color = ColorProvider(if (item.overdue) WidgetPalette.danger else WidgetPalette.sub),
                        fontSize = 11.sp,
                    ),
                )
            }
        }
        Spacer(GlanceModifier.width(6.dp))
        Text(
            "✓",
            style = TextStyle(color = ColorProvider(WidgetPalette.ok), fontSize = 17.sp, fontWeight = FontWeight.Bold),
            modifier = GlanceModifier
                .background(ColorProvider(WidgetPalette.surface))
                .cornerRadius(10.dp)
                .padding(horizontal = 9.dp, vertical = 3.dp)
                .clickable(
                    actionRunCallback<CompleteTaskAction>(
                        actionParametersOf(WidgetKeys.TASK_ID to item.id),
                    ),
                ),
        )
    }
}

@Composable
private fun Center(text: String) {
    Box(
        modifier = GlanceModifier.fillMaxSize().padding(vertical = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = TextStyle(color = ColorProvider(WidgetPalette.sub), fontSize = 12.sp))
    }
}
