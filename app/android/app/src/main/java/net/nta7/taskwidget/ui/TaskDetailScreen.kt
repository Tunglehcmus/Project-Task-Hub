package net.nta7.taskwidget.ui

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import net.nta7.taskwidget.data.Prefs
import net.nta7.taskwidget.data.TaskRow
import net.nta7.taskwidget.util.TimeText

@Composable
fun TaskDetailScreen(vm: AppViewModel, taskId: Long, onBack: () -> Unit) {
    val context = LocalContext.current
    val task by vm.selected.collectAsStateWithLifecycle()

    DisposableEffect(taskId) {
        vm.loadTask(taskId)
        onDispose { vm.clearSelected() }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        Row(
            Modifier.fillMaxWidth().padding(start = 4.dp, top = 8.dp, end = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Quay lại")
            }
            Text(
                task?.humanId ?: "Chi tiết",
                fontSize = 13.sp,
                color = MaterialTheme.colorScheme.outline,
                modifier = Modifier.weight(1f),
            )
            OutlinedButton(onClick = {
                runCatching {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Prefs.apiBase(context).toUri()))
                }
            }) { Text("Mở web", fontSize = 12.sp) }
        }

        val t = task
        if (t == null) {
            Box(Modifier.fillMaxWidth().padding(40.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
            return
        }

        DetailBody(t, vm)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DetailBody(t: TaskRow, vm: AppViewModel) {
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
        Text(
            t.title,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onBackground,
        )
        Spacer(Modifier.height(8.dp))
        // status + priority + project · PIC · department · tags — each agreed color
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Pill(Format.statusLabel(t.statusCategory, t.statusLabel), Format.statusColor(t.statusCategory))
            Format.priorityLabel(t.priority)?.let { Pill(it, Format.priorityColor(t.priority)) }
            t.projectName?.let { ColorChip(it, t.projectColor) }
            t.assigneeName?.let { AssigneeChip(it) }
            t.departmentName?.let { ColorChip(it, t.departmentColor ?: "gray") }
            t.labels.forEach { ColorChip(it.name, it.color) }
        }

        Spacer(Modifier.height(14.dp))
        Divider()
        Spacer(Modifier.height(10.dp))

        InfoRow("Bắt đầu", TimeText.fullDateTime(t.startAt))
        InfoRow("Hạn", TimeText.fullDateTime(t.dueAt) ?: t.dueText)
        InfoRow("Nhắc lúc", TimeText.fullDateTime(t.nextReminderAt))

        if (t.checklist.total > 0) {
            Spacer(Modifier.height(10.dp))
            Text("Checklist ${t.checklist.done}/${t.checklist.total}", fontSize = 13.sp, color = MaterialTheme.colorScheme.outline)
            LinearProgressIndicator(
                progress = { if (t.checklist.total == 0) 0f else t.checklist.done.toFloat() / t.checklist.total },
                modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
            )
        }
        if (t.subtasks.total > 0) {
            Text("Việc con ${t.subtasks.done}/${t.subtasks.total}", fontSize = 13.sp, color = MaterialTheme.colorScheme.outline)
        }

        if (!t.description.isNullOrBlank()) {
            Spacer(Modifier.height(12.dp))
            Text("Mô tả", fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
            Spacer(Modifier.height(4.dp))
            Text(t.description!!, fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface)
        }

        Spacer(Modifier.height(20.dp))
        val open = t.statusCategory == "not_started" || t.statusCategory == "in_progress"
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (open && t.statusCategory != "in_progress") {
                OutlinedButton(onClick = { vm.start(t.id) }) { Text("Bắt đầu") }
            }
            if (open) {
                Button(
                    onClick = { vm.complete(t.id) },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF2E9E5B)),
                ) { Text("Hoàn thành") }
            }
            if (!open) {
                OutlinedButton(onClick = { vm.reopen(t.id) }) { Text("Mở lại") }
            }
            if (open) {
                OutlinedButton(
                    onClick = { vm.cancel(t.id) },
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                ) { Text("Huỷ") }
            }
        }
        Spacer(Modifier.height(28.dp))
    }
}

@Composable
private fun InfoRow(label: String, value: String?) {
    if (value.isNullOrBlank()) return
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(label, fontSize = 13.sp, color = MaterialTheme.colorScheme.outline, modifier = Modifier.width(90.dp))
        Text(value, fontSize = 14.sp, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
    }
}
