package net.nta7.taskwidget.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import net.nta7.taskwidget.data.TaskRow
import net.nta7.taskwidget.util.TimeText
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter

private fun vnWeekday(d: LocalDate): String = when (d.dayOfWeek.value) {
    1 -> "T2"; 2 -> "T3"; 3 -> "T4"; 4 -> "T5"; 5 -> "T6"; 6 -> "T7"; else -> "CN"
}

private fun TaskRow.isOpen() = statusCategory == "not_started" || statusCategory == "in_progress"

@Composable
fun CalendarScreen(vm: AppViewModel, onOpenTask: (Long) -> Unit) {
    val board by vm.board.collectAsStateWithLifecycle()
    val configured by vm.configured.collectAsStateWithLifecycle()
    var mode by remember { mutableStateOf("month") }

    LaunchedEffect(Unit) { vm.ensureBoard() }

    Column(Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "Lịch",
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(selected = mode == "month", onClick = { mode = "month" }, label = { Text("Tháng") })
                FilterChip(selected = mode == "biweek", onClick = { mode = "biweek" }, label = { Text("2 tuần") })
            }
        }

        if (!configured) {
            EmptyState("Chưa kết nối — vào tab Cài đặt để nhập token.")
            return
        }

        if (mode == "month") MonthView(board, vm, onOpenTask) else BiweekView(board, vm, onOpenTask)
    }
}

/* ------------------------------- Month grid ------------------------------- */

@Composable
private fun MonthView(board: List<TaskRow>, vm: AppViewModel, onOpenTask: (Long) -> Unit) {
    val today = LocalDate.now()
    var ym by remember { mutableStateOf(YearMonth.now()) }
    var selected by remember { mutableStateOf(today) }
    val byDay = remember(board) {
        board.mapNotNull { t -> TimeText.localDate(t.dueAt)?.let { it to t } }
            .groupBy({ it.first }, { it.second })
    }

    val first = ym.atDay(1)
    val lead = first.dayOfWeek.value - 1
    val len = ym.lengthOfMonth()
    val cells = buildList<LocalDate?> {
        repeat(lead) { add(null) }
        for (d in 1..len) add(ym.atDay(d))
        while (size % 7 != 0) add(null)
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 12.dp)) {
        // month nav
        Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            NavBtn("‹") { ym = ym.minusMonths(1) }
            Text(
                "Tháng ${ym.monthValue}/${ym.year}",
                modifier = Modifier.weight(1f),
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onBackground,
            )
            NavBtn("Hôm nay") { ym = YearMonth.now(); selected = today }
            Spacer(Modifier.width(6.dp))
            NavBtn("›") { ym = ym.plusMonths(1) }
        }
        // weekday header
        Row(Modifier.fillMaxWidth()) {
            listOf("T2", "T3", "T4", "T5", "T6", "T7", "CN").forEach {
                Text(
                    it,
                    modifier = Modifier.weight(1f),
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.outline,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        Spacer(Modifier.height(2.dp))
        // grid
        cells.chunked(7).forEach { week ->
            Row(Modifier.fillMaxWidth()) {
                week.forEach { date ->
                    DayCell(
                        date = date,
                        tasks = if (date != null) byDay[date].orEmpty() else emptyList(),
                        selected = date == selected,
                        today = date == today,
                        onClick = { if (date != null) selected = date },
                    )
                }
            }
        }

        Spacer(Modifier.height(8.dp))
        val dayTasks = byDay[selected].orEmpty().sortedBy { TimeText.parseEpochMillis(it.dueAt) ?: 0 }
        SectionTitle(
            "${vnWeekday(selected)} ${selected.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))}",
            dayTasks.size,
        )
        if (dayTasks.isEmpty()) {
            EmptyState("Không có việc đến hạn ngày này.")
        } else {
            dayTasks.forEach { t -> TaskCard(t, onClick = { onOpenTask(t.id) }, onComplete = { vm.complete(t.id) }) }
        }
        Spacer(Modifier.height(28.dp))
    }
}

@Composable
private fun RowScope.DayCell(
    date: LocalDate?,
    tasks: List<TaskRow>,
    selected: Boolean,
    today: Boolean,
    onClick: () -> Unit,
) {
    val primary = MaterialTheme.colorScheme.primary
    Box(
        modifier = Modifier
            .weight(1f)
            .height(58.dp)
            .padding(2.dp)
            .then(
                when {
                    selected -> Modifier.background(primary.copy(alpha = 0.16f), RoundedCornerShape(10.dp))
                    today -> Modifier.border(1.dp, primary.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                    else -> Modifier
                },
            )
            .clickable(enabled = date != null) { onClick() },
        contentAlignment = Alignment.TopCenter,
    ) {
        if (date != null) {
            Column(
                modifier = Modifier.padding(top = 5.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    "${date.dayOfMonth}",
                    fontSize = 13.sp,
                    fontWeight = if (today || selected) FontWeight.Bold else FontWeight.Normal,
                    color = if (today) primary else MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(3.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                    tasks.take(3).forEach {
                        Box(Modifier.size(5.dp).background(Format.projectColor(it.projectColor), CircleShape))
                    }
                }
                if (tasks.size > 3) {
                    Text("+${tasks.size - 3}", fontSize = 8.sp, color = MaterialTheme.colorScheme.outline)
                }
            }
        }
    }
}

@Composable
private fun NavBtn(text: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(8.dp))
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Text(text, fontSize = 14.sp, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Medium)
    }
}

/* ------------------------------ Bi-week board ----------------------------- */

@Composable
private fun BiweekView(board: List<TaskRow>, vm: AppViewModel, onOpenTask: (Long) -> Unit) {
    val today = LocalDate.now()
    val days = (0L..13L).map { today.plusDays(it) }
    val byDay = remember(board) {
        board.mapNotNull { t -> TimeText.localDate(t.dueAt)?.let { it to t } }
            .groupBy({ it.first }, { it.second })
    }
    val overdue = remember(board) {
        board.filter { it.isOpen() && (TimeText.localDate(it.dueAt)?.isBefore(today) == true) }
            .sortedBy { TimeText.parseEpochMillis(it.dueAt) ?: 0 }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Text(
            "Dòng thời gian 2 tuần · theo hạn",
            fontSize = 12.sp,
            color = MaterialTheme.colorScheme.outline,
            modifier = Modifier.padding(start = 16.dp, bottom = 4.dp),
        )
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (overdue.isNotEmpty()) {
                DayColumn("Quá hạn", "${overdue.size}", MaterialTheme.colorScheme.error, false, overdue, vm, onOpenTask)
            }
            days.forEach { d ->
                DayColumn(
                    "${vnWeekday(d)} ${d.format(DateTimeFormatter.ofPattern("dd/MM"))}",
                    "",
                    MaterialTheme.colorScheme.primary,
                    d == today,
                    byDay[d].orEmpty().sortedBy { TimeText.parseEpochMillis(it.dueAt) ?: 0 },
                    vm,
                    onOpenTask,
                )
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun DayColumn(
    title: String,
    count: String,
    accent: Color,
    today: Boolean,
    tasks: List<TaskRow>,
    vm: AppViewModel,
    onOpenTask: (Long) -> Unit,
) {
    Column(Modifier.width(168.dp).padding(vertical = 8.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth()
                .background(
                    if (today) accent.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                    RoundedCornerShape(8.dp),
                )
                .padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                title,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = if (today) accent else MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f),
            )
            if (count.isNotBlank()) Text(count, fontSize = 11.sp, color = accent, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(4.dp))
        if (tasks.isEmpty()) {
            Text("—", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(6.dp))
        } else {
            tasks.forEach { t -> MiniTaskCard(t, onClick = { onOpenTask(t.id) }, onComplete = { vm.complete(t.id) }) }
        }
    }
}

@Composable
private fun MiniTaskCard(task: TaskRow, onClick: () -> Unit, onComplete: () -> Unit) {
    val open = task.isOpen()
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(Modifier.fillMaxWidth().padding(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(7.dp).background(Format.statusColor(task.statusCategory), CircleShape))
                Spacer(Modifier.width(6.dp))
                Text(
                    task.title,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f),
                )
                if (open) {
                    Spacer(Modifier.width(4.dp))
                    Box(
                        Modifier.size(24.dp)
                            .background(Format.statusColor("done").copy(alpha = 0.15f), CircleShape)
                            .clickable { onComplete() },
                        contentAlignment = Alignment.Center,
                    ) { Text("✓", color = Format.statusColor("done"), fontSize = 12.sp, fontWeight = FontWeight.Bold) }
                }
            }
            if (task.projectName != null || task.labels.isNotEmpty()) {
                Spacer(Modifier.height(5.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                    task.projectName?.let { ColorChip(it, task.projectColor) }
                    task.labels.firstOrNull()?.let { ColorChip(it.name, it.color) }
                }
            }
        }
    }
}
