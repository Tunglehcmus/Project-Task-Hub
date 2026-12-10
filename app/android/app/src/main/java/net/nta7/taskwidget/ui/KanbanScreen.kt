package net.nta7.taskwidget.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.clickable
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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

private val KANBAN_COLUMNS = listOf(
    "not_started" to "Chưa làm",
    "in_progress" to "Đang làm",
    "done" to "Xong",
    "cancelled" to "Đã huỷ",
)

/** Kanban board: 4 status columns, horizontally scrollable. */
@Composable
fun KanbanBoard(vm: AppViewModel, onOpenTask: (Long) -> Unit) {
    val board by vm.board.collectAsStateWithLifecycle()
    val grouped = board.groupBy { it.statusCategory }

    Row(
        modifier = Modifier.fillMaxSize().horizontalScroll(rememberScrollState()).padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        KANBAN_COLUMNS.forEach { (status, label) ->
            KanbanColumn(
                status = status,
                label = label,
                tasks = grouped[status].orEmpty(),
                onOpenTask = onOpenTask,
                onComplete = { vm.complete(it) },
            )
        }
        Spacer(Modifier.width(4.dp))
    }
}

@Composable
private fun KanbanColumn(
    status: String,
    label: String,
    tasks: List<TaskRow>,
    onOpenTask: (Long) -> Unit,
    onComplete: (Long) -> Unit,
) {
    val color = Format.statusColor(status)
    Column(
        modifier = Modifier.width(280.dp).fillMaxHeight().padding(vertical = 8.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(Modifier.size(9.dp).background(color, CircleShape))
            Text(label, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = MaterialTheme.colorScheme.onBackground)
            Text("${tasks.size}", fontSize = 13.sp, color = MaterialTheme.colorScheme.outline)
        }
        LazyColumn(modifier = Modifier.fillMaxWidth().weight(1f)) {
            if (tasks.isEmpty()) {
                item { Text("—", color = MaterialTheme.colorScheme.outline, modifier = Modifier.padding(8.dp)) }
            }
            items(tasks, key = { it.id }) { t ->
                KanbanCard(t, onClick = { onOpenTask(t.id) }, onComplete = { onComplete(t.id) })
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun KanbanCard(task: TaskRow, onClick: () -> Unit, onComplete: () -> Unit) {
    val open = task.statusCategory == "not_started" || task.statusCategory == "in_progress"
    val overdue = open && TimeText.isOverdue(task.dueAt)
    val due = TimeText.dueLabel(task.dueAt, task.dueText)
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(Modifier.fillMaxWidth().padding(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.width(4.dp).height(28.dp)
                        .background(Format.projectColor(task.projectColor), RoundedCornerShape(2.dp)),
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    task.title,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f),
                )
                if (open) {
                    Spacer(Modifier.width(6.dp))
                    Box(
                        Modifier.size(28.dp)
                            .background(Format.statusColor("done").copy(alpha = 0.15f), CircleShape)
                            .clickable { onComplete() },
                        contentAlignment = Alignment.Center,
                    ) { Text("✓", color = Format.statusColor("done"), fontSize = 14.sp, fontWeight = FontWeight.Bold) }
                }
            }
            val chips = task.projectName != null || task.assigneeName != null ||
                task.departmentName != null || task.labels.isNotEmpty()
            if (chips || !due.isNullOrBlank()) {
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    if (!due.isNullOrBlank()) {
                        Text(
                            due,
                            fontSize = 10.sp,
                            fontWeight = if (overdue) FontWeight.SemiBold else FontWeight.Normal,
                            color = if (overdue) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.outline,
                        )
                    }
                    task.projectName?.let { ColorChip(it, task.projectColor) }
                    task.labels.firstOrNull()?.let { ColorChip(it.name, it.color) }
                }
            }
        }
    }
}
