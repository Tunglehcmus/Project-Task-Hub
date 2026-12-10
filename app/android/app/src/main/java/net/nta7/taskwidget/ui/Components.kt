package net.nta7.taskwidget.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import net.nta7.taskwidget.data.TaskRow
import net.nta7.taskwidget.util.TimeText

/** Simple solid-tint pill (status/priority). */
@Composable
fun Pill(text: String, color: Color, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .background(color.copy(alpha = 0.14f), RoundedCornerShape(8.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(text, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}

/**
 * Palette chip with a leading dot — matches the web LabelChips convention
 * (bg = dot @ ~14% alpha, text = palette text color). Used for project,
 * department and tags so each shows its agreed color.
 */
@Composable
fun ColorChip(text: String, colorName: String?, modifier: Modifier = Modifier) {
    val dark = isSystemInDarkTheme()
    val dot = Format.paletteDot(colorName, dark)
    val bg = Format.paletteChipBg(colorName, dark)
    val fg = Format.paletteText(colorName, dark)
    Row(
        modifier = modifier
            .background(bg, RoundedCornerShape(8.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(Modifier.size(7.dp).background(dot, CircleShape))
        Text(text, color = fg, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** Assignee (PIC) chip — initial avatar in the brand/primary color + name (web AssigneePill). */
@Composable
fun AssigneeChip(name: String, modifier: Modifier = Modifier) {
    val primary = MaterialTheme.colorScheme.primary
    Row(
        modifier = modifier
            .background(primary.copy(alpha = 0.12f), RoundedCornerShape(8.dp))
            .padding(end = 8.dp, top = 2.dp, bottom = 2.dp, start = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Box(
            Modifier.size(18.dp).background(primary.copy(alpha = 0.18f), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                name.trim().firstOrNull()?.uppercase() ?: "?",
                color = primary,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
            )
        }
        Text(name, color = primary, fontSize = 11.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
fun SectionTitle(text: String, count: Int? = null) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text.uppercase(),
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        if (count != null) {
            Spacer(Modifier.width(6.dp))
            Text("$count", fontSize = 12.sp, color = MaterialTheme.colorScheme.outline)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TaskCard(task: TaskRow, onClick: () -> Unit, onComplete: (() -> Unit)? = null) {
    val overdue = TimeText.isOverdue(task.dueAt) &&
        (task.statusCategory == "not_started" || task.statusCategory == "in_progress")
    val due = TimeText.dueLabel(task.dueAt, task.dueText)
    Card(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier.width(4.dp).height(46.dp)
                    .background(Format.projectColor(task.projectColor), RoundedCornerShape(2.dp)),
            )
            Spacer(Modifier.width(10.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    task.title,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Spacer(Modifier.height(5.dp))
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Pill(Format.statusLabel(task.statusCategory, task.statusLabel), Format.statusColor(task.statusCategory))
                    Format.priorityLabel(task.priority)?.let {
                        Pill(it, Format.priorityColor(task.priority))
                    }
                    if (!due.isNullOrBlank()) {
                        Text(
                            due,
                            fontSize = 11.sp,
                            color = if (overdue) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.outline,
                            fontWeight = if (overdue) FontWeight.SemiBold else FontWeight.Normal,
                        )
                    }
                }
                // chips: project · PIC · department · tags — each with its agreed color
                val hasChips = task.projectName != null || task.assigneeName != null ||
                    task.departmentName != null || task.labels.isNotEmpty()
                if (hasChips) {
                    Spacer(Modifier.height(6.dp))
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        task.projectName?.let { ColorChip(it, task.projectColor) }
                        task.assigneeName?.let { AssigneeChip(it) }
                        task.departmentName?.let { ColorChip(it, task.departmentColor ?: "gray") }
                        task.labels.forEach { ColorChip(it.name, it.color) }
                    }
                }
                if (task.checklist.total > 0 || task.subtasks.total > 0) {
                    Spacer(Modifier.height(4.dp))
                    val meta = listOfNotNull(
                        if (task.checklist.total > 0) "☑ ${task.checklist.done}/${task.checklist.total}" else null,
                        if (task.subtasks.total > 0) "⊞ ${task.subtasks.done}/${task.subtasks.total}" else null,
                    ).joinToString("   ")
                    Text(meta, fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
                }
            }
            if (onComplete != null && task.statusCategory != "done" && task.statusCategory != "cancelled") {
                Spacer(Modifier.width(8.dp))
                Box(
                    modifier = Modifier.size(34.dp)
                        .background(Format.statusColor("done").copy(alpha = 0.15f), CircleShape)
                        .clickable { onComplete() },
                    contentAlignment = Alignment.Center,
                ) {
                    Text("✓", color = Format.statusColor("done"), fontSize = 16.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
}

@Composable
fun EmptyState(text: String) {
    Box(
        modifier = Modifier.fillMaxWidth().padding(32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, color = MaterialTheme.colorScheme.outline, fontSize = 14.sp)
    }
}
