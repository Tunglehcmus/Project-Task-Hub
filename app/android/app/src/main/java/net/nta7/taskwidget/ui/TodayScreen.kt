package net.nta7.taskwidget.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import net.nta7.taskwidget.data.TaskRow
import net.nta7.taskwidget.util.TimeText

@Composable
fun TodayScreen(vm: AppViewModel, onOpenTask: (Long) -> Unit) {
    val configured by vm.configured.collectAsStateWithLifecycle()
    val summary by vm.summary.collectAsStateWithLifecycle()
    val today by vm.today.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val error by vm.error.collectAsStateWithLifecycle()
    var quick by remember { mutableStateOf("") }

    Column(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text("Hôm nay", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
                Text(TimeText.todayLabel(), fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
            }
            if (loading) CircularProgressIndicator(Modifier.height(22.dp).padding(end = 6.dp), strokeWidth = 2.dp)
            IconButton(onClick = { vm.refreshAll() }) {
                Icon(Icons.Filled.Refresh, contentDescription = "Làm mới")
            }
        }

        if (!configured) {
            ConfigPrompt()
            return
        }

        LazyColumn(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
            item {
                summary?.let { s ->
                    Row(
                        Modifier.fillMaxWidth().padding(vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Stat("Quá hạn", s.overdue, MaterialTheme.colorScheme.error, Modifier.weight(1f))
                        Stat("Hôm nay", s.dueToday, Color(0xFFD98A0B), Modifier.weight(1f))
                        Stat("Đang làm", s.byStatus["in_progress"] ?: 0, MaterialTheme.colorScheme.primary, Modifier.weight(1f))
                        Stat("Tổng mở", s.active, MaterialTheme.colorScheme.outline, Modifier.weight(1f))
                    }
                }
            }
            item {
                OutlinedTextField(
                    value = quick,
                    onValueChange = { quick = it },
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    placeholder = { Text("Thêm việc nhanh…") },
                    singleLine = true,
                    trailingIcon = {
                        IconButton(onClick = { vm.create(quick); quick = "" }, enabled = quick.isNotBlank()) {
                            Icon(Icons.Filled.Add, contentDescription = "Thêm")
                        }
                    },
                )
            }
            error?.let { item { ErrorLine(it) } }

            val now = System.currentTimeMillis()
            val overdue = today.filter { it.isOpen() && TimeText.isOverdue(it.dueAt, now) }
            val dueToday = today.filter { it.isOpen() && !TimeText.isOverdue(it.dueAt, now) && TimeText.isToday(it.dueAt, now) }
            val upcoming = today.filter { it.isOpen() && it.dueAt != null && !TimeText.isOverdue(it.dueAt, now) && !TimeText.isToday(it.dueAt, now) }
            val noDue = today.filter { it.isOpen() && it.dueAt == null }

            section("Quá hạn", overdue, onOpenTask, vm)
            section("Hôm nay", dueToday, onOpenTask, vm)
            section("Sắp tới", upcoming, onOpenTask, vm)
            section("Không có hạn", noDue, onOpenTask, vm)

            if (today.none { it.isOpen() }) {
                item { EmptyState("Tất cả việc đã xong 🎉") }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

private fun TaskRow.isOpen() = statusCategory == "not_started" || statusCategory == "in_progress"

private fun androidx.compose.foundation.lazy.LazyListScope.section(
    title: String,
    rows: List<TaskRow>,
    onOpenTask: (Long) -> Unit,
    vm: AppViewModel,
) {
    if (rows.isEmpty()) return
    item { SectionTitle(title, rows.size) }
    items(rows, key = { it.id }) { task ->
        TaskCard(task, onClick = { onOpenTask(task.id) }, onComplete = { vm.complete(task.id) })
    }
}

@Composable
private fun Stat(label: String, value: Int, color: Color, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(
            Modifier.fillMaxWidth().padding(vertical = 10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("$value", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = color)
            Text(label, fontSize = 10.sp, color = MaterialTheme.colorScheme.outline)
        }
    }
}

@Composable
private fun ConfigPrompt() {
    Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Chưa kết nối", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Spacer(Modifier.height(6.dp))
                Text(
                    "Vào tab Cài đặt để nhập địa chỉ máy chủ và token đồng bộ.",
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.outline,
                )
            }
        }
    }
}

@Composable
private fun ErrorLine(msg: String) {
    Card(
        Modifier.fillMaxWidth().padding(vertical = 4.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
        shape = RoundedCornerShape(12.dp),
    ) {
        Text(
            "⚠ $msg",
            modifier = Modifier.padding(12.dp),
            color = MaterialTheme.colorScheme.onErrorContainer,
            fontSize = 13.sp,
        )
    }
}
