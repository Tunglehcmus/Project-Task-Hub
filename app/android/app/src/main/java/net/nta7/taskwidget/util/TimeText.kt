package net.nta7.taskwidget.util

import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit

/**
 * Parsing + humanising for the API's ISO date strings (which may be a full
 * offset datetime, a SQLite "yyyy-MM-dd HH:mm:ss", or a bare date). All output
 * is Vietnamese and timezone-local.
 */
object TimeText {

    private val zone: ZoneId get() = ZoneId.systemDefault()

    /** Best-effort parse of the many shapes the API can emit. null if unparseable. */
    fun parseEpochMillis(raw: String?): Long? {
        val s = raw?.trim().orEmpty()
        if (s.isEmpty()) return null
        // 1) Offset / Zulu datetime
        runCatching { return OffsetDateTime.parse(s).toInstant().toEpochMilli() }
        // 2) ISO local datetime (with 'T')
        runCatching { return LocalDateTime.parse(s).atZone(zone).toInstant().toEpochMilli() }
        // 3) SQLite "yyyy-MM-dd HH:mm:ss"
        runCatching {
            val f = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")
            return LocalDateTime.parse(s, f).atZone(zone).toInstant().toEpochMilli()
        }
        // 4) Bare date
        runCatching {
            return LocalDate.parse(s.substring(0, 10)).atStartOfDay(zone).toInstant().toEpochMilli()
        }
        return null
    }

    fun isOverdue(dueRaw: String?, nowMillis: Long = System.currentTimeMillis()): Boolean {
        val due = parseEpochMillis(dueRaw) ?: return false
        return due < nowMillis
    }

    fun isToday(dueRaw: String?, nowMillis: Long = System.currentTimeMillis()): Boolean {
        val due = parseEpochMillis(dueRaw) ?: return false
        val dueDate = java.time.Instant.ofEpochMilli(due).atZone(zone).toLocalDate()
        val today = java.time.Instant.ofEpochMilli(nowMillis).atZone(zone).toLocalDate()
        return dueDate == today
    }

    /** Short chip text like "Quá hạn", "Hôm nay 15:00", "Mai", "T5 03/07". */
    fun dueLabel(dueRaw: String?, dueText: String?, nowMillis: Long = System.currentTimeMillis()): String? {
        val due = parseEpochMillis(dueRaw)
        if (due == null) return dueText?.ifBlank { null }
        val dueDt = java.time.Instant.ofEpochMilli(due).atZone(zone)
        val today = java.time.Instant.ofEpochMilli(nowMillis).atZone(zone).toLocalDate()
        val dueDate = dueDt.toLocalDate()
        val hasTime = dueDt.hour != 0 || dueDt.minute != 0
        val timePart = if (hasTime) " " + dueDt.format(DateTimeFormatter.ofPattern("HH:mm")) else ""
        val days = ChronoUnit.DAYS.between(today, dueDate)
        return when {
            due < nowMillis && days < 0 -> "Quá hạn ${dueDate.format(DateTimeFormatter.ofPattern("dd/MM"))}"
            due < nowMillis -> "Quá hạn$timePart"
            days == 0L -> "Hôm nay$timePart"
            days == 1L -> "Mai$timePart"
            days in 2..6 -> weekday(dueDate) + " " + dueDate.format(DateTimeFormatter.ofPattern("dd/MM")) + timePart
            else -> dueDate.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))
        }
    }

    /** LocalDate of a due string (system zone), or null if unparseable. */
    fun localDate(raw: String?): LocalDate? {
        val ms = parseEpochMillis(raw) ?: return null
        return java.time.Instant.ofEpochMilli(ms).atZone(zone).toLocalDate()
    }

    /** Calendar section header: "Hôm nay · 29/06", "Mai · 30/06", "T5 · 03/07/2026". */
    fun dateHeader(d: LocalDate, nowMillis: Long = System.currentTimeMillis()): String {
        val today = java.time.Instant.ofEpochMilli(nowMillis).atZone(zone).toLocalDate()
        val days = ChronoUnit.DAYS.between(today, d)
        val date = d.format(DateTimeFormatter.ofPattern("dd/MM"))
        return when (days) {
            0L -> "Hôm nay · $date"
            1L -> "Mai · $date"
            in 2..6 -> weekday(d) + " · " + d.format(DateTimeFormatter.ofPattern("dd/MM"))
            else -> weekday(d) + " · " + d.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))
        }
    }

    private fun weekday(d: LocalDate): String = when (d.dayOfWeek.value) {
        1 -> "T2"; 2 -> "T3"; 3 -> "T4"; 4 -> "T5"; 5 -> "T6"; 6 -> "T7"; else -> "CN"
    }

    /** "Thứ Hai, 29/06/2026" for the current day. */
    fun todayLabel(): String {
        val d = LocalDate.now()
        val wd = when (d.dayOfWeek.value) {
            1 -> "Thứ Hai"; 2 -> "Thứ Ba"; 3 -> "Thứ Tư"; 4 -> "Thứ Năm"
            5 -> "Thứ Sáu"; 6 -> "Thứ Bảy"; else -> "Chủ Nhật"
        }
        return "$wd, " + d.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"))
    }

    fun fullDateTime(raw: String?): String? {
        val ms = parseEpochMillis(raw) ?: return raw
        return java.time.Instant.ofEpochMilli(ms).atZone(zone)
            .format(DateTimeFormatter.ofPattern("EEEE dd/MM/yyyy HH:mm"))
    }
}
