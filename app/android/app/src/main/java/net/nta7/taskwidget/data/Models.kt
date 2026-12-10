package net.nta7.taskwidget.data

import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.descriptors.element
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonEncoder
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/**
 * Wire models mirroring the Task Management Worker API (Hono + D1).
 * Response envelope (PRD §7): { data, error }. List endpoints wrap
 * { rows, total, limit, offset } in `data`. JSON keys are camelCase.
 *
 * Every field is nullable / defaulted so a partial payload never throws
 * (the Json parser also uses ignoreUnknownKeys).
 */

@Serializable
data class Envelope<T>(
    val data: T? = null,
    val error: ApiErrorBody? = null,
)

@Serializable
data class ApiErrorBody(
    val message: String = "Lỗi không xác định",
)

@Serializable
data class ListData<T>(
    val rows: List<T> = emptyList(),
    val total: Int = 0,
    val limit: Int = 0,
    val offset: Int = 0,
)

@Serializable
data class Label(
    val id: Long = 0,
    val name: String = "",
    val color: String = "gray",
)

@Serializable(with = ProgressSerializer::class)
data class Progress(
    val total: Int = 0,
    val done: Int = 0,
)

/**
 * The API returns checklist/subtasks progress in TWO shapes:
 *  - list endpoint  → {"total":3,"done":1}
 *  - detail endpoint → [ {..,"done":1}, .. ]  (checklist) / [ {..,"statusCategory":"done"} ] (subtasks)
 * This serializer decodes either into {total, done} so one model works for both.
 */
object ProgressSerializer : KSerializer<Progress> {
    override val descriptor: SerialDescriptor =
        buildClassSerialDescriptor("Progress") {
            element<Int>("total")
            element<Int>("done")
        }

    override fun deserialize(decoder: Decoder): Progress {
        val input = decoder as? JsonDecoder ?: return Progress()
        return when (val el = input.decodeJsonElement()) {
            is JsonObject -> Progress(
                total = el["total"]?.jsonPrimitive?.intOrNull ?: 0,
                done = el["done"]?.jsonPrimitive?.intOrNull ?: 0,
            )
            is JsonArray -> {
                val done = el.count { item ->
                    val obj = item as? JsonObject ?: return@count false
                    val d = obj["done"]?.jsonPrimitive
                    val isDone = d?.intOrNull == 1 || d?.booleanOrNull == true
                    val status = obj["statusCategory"]?.jsonPrimitive?.contentOrNull
                    isDone || status == "done"
                }
                Progress(total = el.size, done = done)
            }
            else -> Progress()
        }
    }

    override fun serialize(encoder: Encoder, value: Progress) {
        val out = encoder as? JsonEncoder ?: return
        out.encodeJsonElement(
            buildJsonObject {
                put("total", JsonPrimitive(value.total))
                put("done", JsonPrimitive(value.done))
            },
        )
    }
}

@Serializable
data class TaskRow(
    val id: Long = 0,
    val humanId: String? = null,
    val title: String = "",
    val description: String? = null,
    val statusCategory: String = "not_started",
    val statusLabel: String? = null,
    val priority: String = "none",
    val projectId: Long? = null,
    val projectName: String? = null,
    val projectColor: String? = null,
    val departmentId: Long? = null,
    val departmentName: String? = null,
    // client-enriched from GET /api/departments (the API task-view omits it)
    val departmentColor: String? = null,
    val assigneeId: Long? = null,
    val assigneeName: String? = null,
    val startAt: String? = null,
    val dueAt: String? = null,
    val dueText: String? = null,
    val nextReminderAt: String? = null,
    val createdAt: String? = null,
    val updatedAt: String? = null,
    val completedAt: String? = null,
    val labels: List<Label> = emptyList(),
    val checklist: Progress = Progress(),
    val subtasks: Progress = Progress(),
)

@Serializable
data class Department(
    val id: Long = 0,
    val name: String = "",
    val color: String? = null,
)

@Serializable
data class ByProject(
    val projectId: Long? = null,
    val projectName: String = "(Inbox)",
    val count: Int = 0,
)

@Serializable
data class Summary(
    val total: Int = 0,
    val byStatus: Map<String, Int> = emptyMap(),
    val overdue: Int = 0,
    val dueToday: Int = 0,
    val noDue: Int = 0,
    val active: Int = 0,
    val byProject: List<ByProject> = emptyList(),
)

@Serializable
data class MeUser(
    val username: String? = null,
    val name: String? = null,
    val email: String? = null,
)

@Serializable
data class Me(
    val user: MeUser = MeUser(),
    val source: String? = null,
)

/* ------- Compact snapshot persisted for the home-screen widgets ------- */

@Serializable
data class WidgetItem(
    val id: Long,
    val humanId: String? = null,
    val title: String,
    val statusCategory: String,
    val priority: String = "none",
    val projectName: String? = null,
    val projectColor: String? = null,
    val assigneeName: String? = null,
    val departmentName: String? = null,
    val departmentColor: String? = null,
    val labels: List<Label> = emptyList(),
    val dueLabel: String? = null,
    val overdue: Boolean = false,
    val dueToday: Boolean = false,
)

@Serializable
data class WidgetSnapshot(
    val total: Int = 0,
    val active: Int = 0,
    val overdue: Int = 0,
    val dueToday: Int = 0,
    val inProgress: Int = 0,
    val items: List<WidgetItem> = emptyList(),
    val updatedAt: Long = 0L,
    val error: String? = null,
    val configured: Boolean = false,
)
