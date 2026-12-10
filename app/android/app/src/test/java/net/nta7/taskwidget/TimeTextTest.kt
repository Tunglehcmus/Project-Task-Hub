package net.nta7.taskwidget

import net.nta7.taskwidget.util.TimeText
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TimeTextTest {

    private val now = TimeText.parseEpochMillis("2026-06-29T12:00:00")!!

    @Test fun parsesOffsetDateTime() {
        assertNotNull(TimeText.parseEpochMillis("2026-06-29T10:00:00Z"))
    }

    @Test fun parsesSqliteDateTime() {
        assertNotNull(TimeText.parseEpochMillis("2026-06-29 10:00:00"))
    }

    @Test fun parsesBareDate() {
        assertNotNull(TimeText.parseEpochMillis("2026-06-29"))
    }

    @Test fun nullAndGarbageReturnNull() {
        assertNull(TimeText.parseEpochMillis(null))
        assertNull(TimeText.parseEpochMillis(""))
        assertNull(TimeText.parseEpochMillis("không-phải-ngày"))
    }

    @Test fun overdueDetection() {
        assertTrue(TimeText.isOverdue("2026-06-28T09:00:00", now))
        assertFalse(TimeText.isOverdue("2026-07-10T09:00:00", now))
        assertFalse(TimeText.isOverdue(null, now))
    }

    @Test fun todayDetection() {
        assertTrue(TimeText.isToday("2026-06-29T08:00:00", now))
        assertFalse(TimeText.isToday("2026-06-30T08:00:00", now))
    }

    @Test fun dueLabelFallsBackToDueText() {
        assertEquals("T3/Q3-2026", TimeText.dueLabel(null, "T3/Q3-2026", now))
        assertNull(TimeText.dueLabel(null, null, now))
    }

    @Test fun dueLabelTomorrow() {
        val label = TimeText.dueLabel("2026-06-30T09:00:00", null, now)
        assertTrue(label!!.startsWith("Mai"))
    }
}
