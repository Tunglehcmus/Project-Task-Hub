package net.nta7.taskwidget.widget

import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import net.nta7.taskwidget.data.WidgetItem
import net.nta7.taskwidget.ui.Format

/**
 * Palette chips for the widgets (Glance has no FlowRow, so a single Row that
 * clips overflow). Colors match the agreed convention (ui.Format, light mode —
 * the widget background is white). Project · PIC · Department · first tag.
 */
@Composable
fun WChip(name: String, colorName: String?) {
    val dot = Format.paletteDot(colorName, false)
    val text = Format.paletteText(colorName, false)
    Row(
        modifier = GlanceModifier
            .background(ColorProvider(dot.copy(alpha = 0.16f)))
            .cornerRadius(6.dp)
            .padding(horizontal = 5.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = GlanceModifier.size(5.dp).background(ColorProvider(dot)).cornerRadius(3.dp),
        ) {}
        Spacer(GlanceModifier.width(3.dp))
        Text(
            name,
            maxLines = 1,
            style = TextStyle(color = ColorProvider(text), fontSize = 10.sp, fontWeight = FontWeight.Medium),
        )
    }
}

@Composable
fun WAssigneeChip(name: String) {
    val c = WidgetPalette.accent
    Row(
        modifier = GlanceModifier
            .background(ColorProvider(c.copy(alpha = 0.14f)))
            .cornerRadius(6.dp)
            .padding(end = 5.dp, top = 1.dp, bottom = 1.dp, start = 1.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = GlanceModifier.size(15.dp).background(ColorProvider(c.copy(alpha = 0.22f))).cornerRadius(8.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                name.trim().take(1).uppercase(),
                style = TextStyle(color = ColorProvider(c), fontSize = 9.sp, fontWeight = FontWeight.Bold),
            )
        }
        Spacer(GlanceModifier.width(3.dp))
        Text(
            name,
            maxLines = 1,
            style = TextStyle(color = ColorProvider(c), fontSize = 10.sp, fontWeight = FontWeight.Medium),
        )
    }
}

/** One clipped row of chips: project · PIC · department · first tag. */
@Composable
fun WChipsRow(item: WidgetItem, showAssignee: Boolean = true) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        item.projectName?.let {
            WChip(it, item.projectColor)
            Spacer(GlanceModifier.width(4.dp))
        }
        if (showAssignee) item.assigneeName?.let {
            WAssigneeChip(it)
            Spacer(GlanceModifier.width(4.dp))
        }
        item.departmentName?.let {
            WChip(it, item.departmentColor ?: "gray")
            Spacer(GlanceModifier.width(4.dp))
        }
        item.labels.firstOrNull()?.let { WChip(it.name, it.color) }
    }
}

/** True when there's any chip worth a row. */
fun WidgetItem.hasChips(): Boolean =
    projectName != null || assigneeName != null || departmentName != null || labels.isNotEmpty()
