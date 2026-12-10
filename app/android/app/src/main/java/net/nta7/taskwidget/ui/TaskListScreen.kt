package net.nta7.taskwidget.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle

private val FILTERS = listOf(
    null to "Đang mở",
    "not_started" to "Chưa làm",
    "in_progress" to "Đang làm",
    "done" to "Xong",
    "cancelled" to "Đã huỷ",
)

@Composable
fun TaskListScreen(vm: AppViewModel, onOpenTask: (Long) -> Unit) {
    val tasks by vm.tasks.collectAsStateWithLifecycle()
    val filter by vm.filter.collectAsStateWithLifecycle()
    val loading by vm.loading.collectAsStateWithLifecycle()
    val configured by vm.configured.collectAsStateWithLifecycle()
    var board by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "Công việc",
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground,
                modifier = Modifier.weight(1f),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(selected = !board, onClick = { board = false }, label = { Text("Danh sách") })
                FilterChip(selected = board, onClick = { board = true }, label = { Text("Bảng") })
            }
        }

        if (!configured) {
            EmptyState("Chưa kết nối — vào tab Cài đặt để nhập token.")
            return
        }

        if (board) {
            LaunchedEffect(Unit) { vm.ensureBoard() }
            KanbanBoard(vm, onOpenTask)
            return
        }

        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            FILTERS.forEach { (status, label) ->
                FilterChip(
                    selected = filter == status,
                    onClick = { vm.setFilter(status) },
                    label = { Text(label) },
                )
            }
        }
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())

        LazyColumn(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
            if (tasks.isEmpty() && !loading) {
                item { EmptyState("Không có việc nào.") }
            }
            items(tasks, key = { it.id }) { task ->
                TaskCard(
                    task,
                    onClick = { onOpenTask(task.id) },
                    onComplete = { vm.complete(task.id) },
                )
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}
