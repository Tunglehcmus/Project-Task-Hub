package net.nta7.taskwidget.ui

import androidx.compose.ui.graphics.Color

/**
 * Vietnamese labels + colors for status / priority / palette chips. Hex values
 * mirror the web dashboard's color contract exactly (app/web/src/lib/colors.ts
 * + the --label-* tokens in index.css) so the app uses the agreed conventions.
 */
object Format {
    fun statusLabel(category: String, fallback: String? = null): String = when (category) {
        "not_started" -> "Chưa làm"
        "in_progress" -> "Đang làm"
        "done" -> "Xong"
        "cancelled" -> "Đã huỷ"
        else -> fallback ?: category
    }

    // STATUS_META (web)
    fun statusColor(category: String): Color = when (category) {
        "not_started" -> Color(0xFF3B82F6)
        "in_progress" -> Color(0xFFF59E0B)
        "done" -> Color(0xFF10B981)
        "cancelled" -> Color(0xFF9CA3AF)
        else -> Color(0xFF7A828E)
    }

    fun priorityLabel(p: String): String? = when (p) {
        "urgent" -> "Khẩn"
        "high" -> "Cao"
        "medium" -> "Trung bình"
        "low" -> "Thấp"
        else -> null
    }

    // PRIORITY_META (web)
    fun priorityColor(p: String): Color = when (p) {
        "urgent" -> Color(0xFFEF4444)
        "high" -> Color(0xFFF97316)
        "medium" -> Color(0xFFEAB308)
        "low" -> Color(0xFF94A3B8)
        else -> Color(0xFF9CA3AF)
    }

    /** Notion 10-color palette → (lightDot, lightText, darkDot, darkText). */
    private data class Pal(val ld: Long, val lt: Long, val dd: Long, val dt: Long)

    private val PALETTE: Map<String, Pal> = mapOf(
        "gray" to Pal(0xFF9CA3AF, 0xFF6B7280, 0xFF9AA1AB, 0xFFB0B6BF),
        "grey" to Pal(0xFF9CA3AF, 0xFF6B7280, 0xFF9AA1AB, 0xFFB0B6BF),
        "brown" to Pal(0xFFA3795B, 0xFF8A6244, 0xFFC79A78, 0xFFCFA987),
        "orange" to Pal(0xFFF97316, 0xFFC2570C, 0xFFFB923C, 0xFFFDBA74),
        "yellow" to Pal(0xFFEAB308, 0xFFA16207, 0xFFFACC15, 0xFFFDE047),
        "green" to Pal(0xFF10B981, 0xFF047857, 0xFF34D399, 0xFF6EE7B7),
        "blue" to Pal(0xFF3B82F6, 0xFF1D4ED8, 0xFF60A5FA, 0xFF93C5FD),
        "purple" to Pal(0xFF8B5CF6, 0xFF6D28D9, 0xFFA78BFA, 0xFFC4B5FD),
        "pink" to Pal(0xFFEC4899, 0xFFBE185D, 0xFFF472B6, 0xFFF9A8D4),
        "red" to Pal(0xFFEF4444, 0xFFB91C1C, 0xFFF87171, 0xFFFCA5A5),
        "indigo" to Pal(0xFF5E6AD2, 0xFF4751B8, 0xFF7C84E8, 0xFFA5ACF2),
    )

    private fun pal(name: String?): Pal = PALETTE[(name ?: "gray").lowercase()] ?: PALETTE["gray"]!!

    /** Vivid dot color for a palette name (theme-aware). */
    fun paletteDot(name: String?, dark: Boolean): Color = Color(if (dark) pal(name).dd else pal(name).ld)

    /** Readable text color for a chip (theme-aware, darker on light / lighter on dark). */
    fun paletteText(name: String?, dark: Boolean): Color = Color(if (dark) pal(name).dt else pal(name).lt)

    /** Tinted chip background = dot @ ~13% alpha (matches web color-mix). */
    fun paletteChipBg(name: String?, dark: Boolean): Color = paletteDot(name, dark).copy(alpha = 0.14f)

    /** Solid accent (project bar etc.) — light dot is fine on both themes. */
    fun projectColor(name: String?): Color = Color(pal(name).ld)
}
