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

class OverviewWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val repo = TaskRepository(context)
        val snap = repo.cachedSnapshot()
        // First add / never-synced → kick a non-blocking background fetch.
        if (snap.configured && snap.isEmptyish()) Scheduler.requestRefresh(context)
        provideContent { OverviewContent(snap) }
    }
}

class OverviewWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = OverviewWidget()
}

@Composable
private fun OverviewContent(snap: WidgetSnapshot) {
    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .background(ColorProvider(WidgetPalette.bg))
            .cornerRadius(20.dp)
            .padding(14.dp),
    ) {
        // Header
        Row(
            modifier = GlanceModifier.fillMaxWidth()
                .clickable(actionStartActivity<MainActivity>()),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "NTA Task",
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
        Spacer(GlanceModifier.height(8.dp))

        when {
            !snap.configured -> Hint("Mở app để nhập token đồng bộ")
            snap.error != null && snap.items.isEmpty() -> Hint("⚠ ${snap.error}")
            else -> {
                Row(modifier = GlanceModifier.fillMaxWidth()) {
                    Stat("Quá hạn", snap.overdue, WidgetPalette.danger, GlanceModifier.defaultWeight())
                    Spacer(GlanceModifier.width(8.dp))
                    Stat("Hôm nay", snap.dueToday, WidgetPalette.warn, GlanceModifier.defaultWeight())
                    Spacer(GlanceModifier.width(8.dp))
                    Stat("Đang làm", snap.inProgress, WidgetPalette.accent, GlanceModifier.defaultWeight())
                }
                Spacer(GlanceModifier.height(10.dp))
                if (snap.items.isEmpty()) {
                    Hint("Không có việc nào đang mở 🎉")
                } else {
                    LazyColumn(modifier = GlanceModifier.fillMaxSize()) {
                        items(snap.items.take(6)) { item -> TaskLine(item) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Stat(label: String, value: Int, color: androidx.compose.ui.graphics.Color, modifier: GlanceModifier) {
    Column(
        modifier = modifier
            .background(ColorProvider(WidgetPalette.surface))
            .cornerRadius(14.dp)
            .padding(vertical = 8.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            value.toString(),
            style = TextStyle(color = ColorProvider(color), fontSize = 20.sp, fontWeight = FontWeight.Bold),
        )
        Text(
            label,
            style = TextStyle(color = ColorProvider(WidgetPalette.sub), fontSize = 11.sp),
        )
    }
}

@Composable
private fun TaskLine(item: WidgetItem) {
    Row(
        modifier = GlanceModifier
            .fillMaxWidth()
            .padding(vertical = 5.dp)
            .clickable(
                actionStartActivity<MainActivity>(
                    actionParametersOf(WidgetKeys.TASK_ID to item.id),
                ),
            ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = GlanceModifier.width(4.dp).height(46.dp)
                .background(ColorProvider(WidgetPalette.project(item.projectColor)))
                .cornerRadius(2.dp),
        ) {}
        Spacer(GlanceModifier.width(8.dp))
        Column(modifier = GlanceModifier.defaultWeight()) {
            Text(
                item.title,
                maxLines = 1,
                style = TextStyle(
                    color = ColorProvider(WidgetPalette.ink),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
            if (item.hasChips()) {
                Spacer(GlanceModifier.height(3.dp))
                WChipsRow(item, showAssignee = false)
            }
            val due = item.dueLabel
            if (!due.isNullOrBlank()) {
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
            style = TextStyle(color = ColorProvider(WidgetPalette.ok), fontSize = 18.sp, fontWeight = FontWeight.Bold),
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
private fun Hint(text: String) {
    Box(
        modifier = GlanceModifier.fillMaxWidth().padding(vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text,
            style = TextStyle(color = ColorProvider(WidgetPalette.sub), fontSize = 12.sp),
        )
    }
}
