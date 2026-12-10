package net.nta7.taskwidget

import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import net.nta7.taskwidget.data.Envelope
import net.nta7.taskwidget.data.ListData
import net.nta7.taskwidget.data.Summary
import net.nta7.taskwidget.data.TaskRow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Decodes representative API payloads (the real { data, error } envelope with
 * camelCase task fields) to prove the wire models match the Worker contract.
 */
class ModelsTest {

    private val json = Json { ignoreUnknownKeys = true; isLenient = true; coerceInputValues = true }

    @Test fun decodesSummaryEnvelope() {
        val body = """
        {"data":{"total":42,"byStatus":{"not_started":10,"in_progress":7,"done":24,"cancelled":1},
        "overdue":3,"dueToday":2,"noDue":5,"active":17,
        "byProject":[{"projectId":1,"projectName":"PRJ A","count":9}]},"error":null}
        """.trimIndent()
        val env = json.decodeFromString(Envelope.serializer(Summary.serializer()), body)
        val s = env.data!!
        assertEquals(42, s.total)
        assertEquals(17, s.active)
        assertEquals(7, s.byStatus["in_progress"])
        assertEquals(1, s.byProject.size)
    }

    @Test fun decodesTaskListEnvelopeWithUnknownKeys() {
        val body = """
        {"data":{"rows":[
          {"id":7,"humanId":"TASK-2026-0007","title":"Gửi báo cáo","statusCategory":"in_progress",
           "priority":"high","projectName":"Kế toán","projectColor":"blue","assigneeName":"Anh",
           "dueAt":"2026-06-29T03:00:00.000Z","labels":[{"id":1,"name":"gấp","color":"red"}],
           "checklist":{"total":3,"done":1},"subtasks":{"total":0,"done":0},
           "someFutureField":"ignored"}
        ],"total":1,"limit":100,"offset":0},"error":null}
        """.trimIndent()
        val env = json.decodeFromString(
            Envelope.serializer(ListData.serializer(TaskRow.serializer())),
            body,
        )
        val rows = env.data!!.rows
        assertEquals(1, rows.size)
        val t = rows[0]
        assertEquals(7L, t.id)
        assertEquals("TASK-2026-0007", t.humanId)
        assertEquals("in_progress", t.statusCategory)
        assertEquals("blue", t.projectColor)
        assertEquals(1, t.labels.size)
        assertEquals(3, t.checklist.total)
    }

    @Test fun decodesErrorEnvelope() {
        val body = """{"data":null,"error":{"message":"Unauthorized"}}"""
        val env = json.decodeFromString(Envelope.serializer(String.serializer()), body)
        assertNull(env.data)
        assertTrue(env.error!!.message.contains("Unauthorized"))
    }

    @Test fun decodesDetailEndpointArrayProgressShape() {
        // GET /api/tasks/:id returns checklist + subtasks as ARRAYS (not {total,done})
        val body = """
        {"data":{"id":1,"title":"x",
          "checklist":[{"id":1,"text":"a","done":1},{"id":2,"text":"b","done":0},{"id":3,"text":"c","done":1}],
          "subtasks":[{"id":9,"statusCategory":"done"},{"id":10,"statusCategory":"not_started"}],
          "comments":[],"events":[]},"error":null}
        """.trimIndent()
        val env = json.decodeFromString(Envelope.serializer(TaskRow.serializer()), body)
        val t = env.data!!
        assertEquals(3, t.checklist.total)
        assertEquals(2, t.checklist.done)
        assertEquals(2, t.subtasks.total)
        assertEquals(1, t.subtasks.done)
    }

    @Test fun coercesNullPriorityToDefault() {
        // coerceInputValues turns an explicit null on a non-null field into the default
        val body = """{"data":{"id":1,"title":"x","priority":null},"error":null}"""
        val env = json.decodeFromString(Envelope.serializer(TaskRow.serializer()), body)
        assertEquals("none", env.data!!.priority)
    }
}
