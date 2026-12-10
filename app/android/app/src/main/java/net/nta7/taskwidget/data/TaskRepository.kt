package net.nta7.taskwidget.data

import android.content.Context
import kotlinx.serialization.json.Json
import net.nta7.taskwidget.util.TimeText

/**
 * High-level data access used by both the UI and the background worker.
 * Owns the network client and the widget-snapshot persistence so the widgets
 * (which render synchronously from local prefs) stay in sync with one fetch.
 */
class TaskRepository(private val context: Context) {

    private val api = ApiClient(context)
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    val isConfigured: Boolean get() = Prefs.isConfigured(context)

    suspend fun verifyToken(): Me = api.me()
    suspend fun summary(): Summary = api.summary()
    suspend fun tasksByStatus(status: String?): List<TaskRow> =
        enrich(api.listTasks(if (status.isNullOrBlank()) "limit=200" else "status=$status&limit=200"))

    /** Larger pull for the Kanban board + Calendar/Gantt (all statuses). */
    suspend fun boardTasks(): List<TaskRow> = enrich(api.listTasks("limit=400"))

    suspend fun getTask(id: Long): TaskRow = enrich(listOf(api.getTask(id))).first()
    suspend fun complete(id: Long): TaskRow = api.completeTask(id)
    suspend fun cancel(id: Long, reason: String?): TaskRow = api.cancelTask(id, reason)
    suspend fun setStatus(id: Long, status: String): TaskRow = api.setStatus(id, status)
    suspend fun create(title: String): TaskRow = api.createTask(title)

    // department color isn't in the task-view payload — fetch the small
    // departments list once and map id → palette color, then enrich each task.
    private var deptCache: Map<Long, String>? = null

    private suspend fun deptColorMap(): Map<Long, String> {
        deptCache?.let { return it }
        val map = runCatching { api.listDepartments() }.getOrDefault(emptyList())
            .mapNotNull { d -> d.color?.let { d.id to it } }
            .toMap()
        deptCache = map
        return map
    }

    private suspend fun enrich(rows: List<TaskRow>): List<TaskRow> {
        val map = deptColorMap()
        if (map.isEmpty()) return rows
        return rows.map { t ->
            val c = t.departmentId?.let { map[it] }
            if (c != null && t.departmentColor == null) t.copy(departmentColor = c) else t
        }
    }

    /** Tasks that are active, ordered with overdue first then by due date. */
    suspend fun activeSortedByDue(): List<TaskRow> {
        val rows = enrich(api.activeTasks(limit = 200))
        return rows.sortedWith(
            compareBy(
                { TimeText.parseEpochMillis(it.dueAt) ?: Long.MAX_VALUE },
                { it.id },
            ),
        )
    }

    fun cachedSnapshot(): WidgetSnapshot {
        val raw = Prefs.snapshotJson(context) ?: return WidgetSnapshot(configured = isConfigured)
        return runCatching { json.decodeFromString(WidgetSnapshot.serializer(), raw) }
            .getOrElse { WidgetSnapshot(configured = isConfigured) }
    }

    /**
     * Pull fresh data and persist a compact snapshot for the widgets.
     * Returns the snapshot (also written to prefs). On error a snapshot with the
     * error message is stored so the widget can surface it rather than going blank.
     */
    suspend fun refreshSnapshot(): WidgetSnapshot {
        if (!isConfigured) {
            val s = WidgetSnapshot(configured = false, updatedAt = System.currentTimeMillis())
            persist(s)
            return s
        }
        return try {
            val summary = api.summary()
            val active = activeSortedByDue()
            val now = System.currentTimeMillis()
            // Bi-week focus: the few most-recent overdue + everything due in the
            // next 14 days (sorted by due), so the widget isn't drowned by a huge
            // overdue backlog.
            val nowDate = java.time.LocalDate.now()
            val windowEnd = nowDate.plusDays(14)
            val overdueClose = active
                .filter { TimeText.isOverdue(it.dueAt, now) }
                .sortedByDescending { TimeText.parseEpochMillis(it.dueAt) ?: 0L }
                .take(4)
            val upcoming = active.filter {
                val d = TimeText.localDate(it.dueAt)
                d != null && !d.isBefore(nowDate) && !d.isAfter(windowEnd)
            }.sortedBy { TimeText.parseEpochMillis(it.dueAt) ?: 0L }
            val chosen = (overdueClose + upcoming).distinctBy { it.id }.take(12)
            val items = chosen.map { t ->
                WidgetItem(
                    id = t.id,
                    humanId = t.humanId,
                    title = t.title,
                    statusCategory = t.statusCategory,
                    priority = t.priority,
                    projectName = t.projectName,
                    projectColor = t.projectColor,
                    assigneeName = t.assigneeName,
                    departmentName = t.departmentName,
                    departmentColor = t.departmentColor,
                    labels = t.labels,
                    dueLabel = TimeText.dueLabel(t.dueAt, t.dueText, now),
                    overdue = TimeText.isOverdue(t.dueAt, now),
                    dueToday = TimeText.isToday(t.dueAt, now),
                )
            }
            val snap = WidgetSnapshot(
                total = summary.total,
                active = summary.active,
                overdue = summary.overdue,
                dueToday = summary.dueToday,
                inProgress = summary.byStatus["in_progress"] ?: 0,
                items = items,
                updatedAt = now,
                error = null,
                configured = true,
            )
            persist(snap)
            snap
        } catch (e: Exception) {
            val prev = cachedSnapshot()
            val snap = prev.copy(
                error = e.message ?: "Lỗi đồng bộ",
                updatedAt = System.currentTimeMillis(),
                configured = true,
            )
            persist(snap)
            snap
        }
    }

    private fun persist(snap: WidgetSnapshot) {
        Prefs.setSnapshotJson(context, json.encodeToString(WidgetSnapshot.serializer(), snap))
    }
}
