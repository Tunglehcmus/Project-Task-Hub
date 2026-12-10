package net.nta7.taskwidget.data

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Thrown on any non-2xx / transport / parse failure with a Vietnamese message. */
class ApiException(message: String, val status: Int = -1) : Exception(message)

/**
 * Thin OkHttp + kotlinx.serialization client over the Task Management API.
 * Auth is a bearer token (TASK_API_TOKEN) read from [Prefs] per call, so a
 * settings change takes effect immediately without rebuilding the client.
 */
class ApiClient(private val context: Context) {

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    private val http: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)
        .build()

    private fun base() = Prefs.apiBase(context)
    private fun token() = Prefs.token(context)

    private fun newRequest(path: String): Request.Builder {
        val b = Request.Builder().url(base() + path)
        val t = token()
        if (t.isNotBlank()) b.header("Authorization", "Bearer $t")
        b.header("Accept", "application/json")
        return b
    }

    private suspend fun exec(request: Request): String = withContext(Dispatchers.IO) {
        try {
            http.newCall(request).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    val msg = runCatching {
                        json.decodeFromString(
                            Envelope.serializer(String.serializer()),
                            body,
                        ).error?.message
                    }.getOrNull()
                    throw ApiException(
                        when (resp.code) {
                            401 -> "Token không hợp lệ hoặc đã hết hạn (401)"
                            403 -> "Không có quyền (403)"
                            404 -> "Không tìm thấy (404)"
                            else -> msg ?: "Máy chủ trả về lỗi ${resp.code}"
                        },
                        resp.code,
                    )
                }
                body
            }
        } catch (e: ApiException) {
            throw e
        } catch (e: IOException) {
            throw ApiException("Không kết nối được máy chủ: ${e.message ?: "mạng lỗi"}")
        }
    }

    /* ----------------------------- reads ----------------------------- */

    suspend fun me(): Me {
        val body = exec(newRequest("/api/auth/me").get().build())
        return decode(Me.serializer(), body)
    }

    suspend fun summary(): Summary {
        val body = exec(newRequest("/api/summary").get().build())
        return decode(Summary.serializer(), body)
    }

    /** Active tasks (not_started + in_progress) ordered by due date, ascending. */
    suspend fun activeTasks(limit: Int = 100): List<TaskRow> {
        val notStarted = listTasks("status=not_started&limit=$limit")
        val inProgress = listTasks("status=in_progress&limit=$limit")
        return (inProgress + notStarted)
    }

    suspend fun listTasks(queryString: String): List<TaskRow> {
        val sep = if (queryString.isBlank()) "" else "?$queryString"
        val body = exec(newRequest("/api/tasks$sep").get().build())
        val env = json.decodeFromString(
            Envelope.serializer(ListData.serializer(TaskRow.serializer())),
            body,
        )
        return env.data?.rows ?: emptyList()
    }

    suspend fun getTask(id: Long): TaskRow {
        val body = exec(newRequest("/api/tasks/$id").get().build())
        return decode(TaskRow.serializer(), body)
    }

    suspend fun listDepartments(): List<Department> {
        val body = exec(newRequest("/api/departments").get().build())
        val env = json.decodeFromString(
            Envelope.serializer(ListData.serializer(Department.serializer())),
            body,
        )
        return env.data?.rows ?: emptyList()
    }

    /* ---------------------------- mutations -------------------------- */

    private val emptyJsonBody = "{}".toRequestBody("application/json".toMediaType())

    suspend fun completeTask(id: Long): TaskRow {
        val body = exec(newRequest("/api/tasks/$id/complete").post(emptyJsonBody).build())
        return decode(TaskRow.serializer(), body)
    }

    suspend fun cancelTask(id: Long, reason: String? = null): TaskRow {
        val payload = json.encodeToString(
            kotlinx.serialization.json.JsonObject.serializer(),
            kotlinx.serialization.json.buildJsonObject {
                if (reason != null) put("reason", kotlinx.serialization.json.JsonPrimitive(reason))
            },
        )
        val req = newRequest("/api/tasks/$id/cancel")
            .post(payload.toRequestBody("application/json".toMediaType()))
            .build()
        return decode(TaskRow.serializer(), exec(req))
    }

    suspend fun setStatus(id: Long, statusCategory: String): TaskRow {
        val payload = json.encodeToString(
            kotlinx.serialization.json.JsonObject.serializer(),
            kotlinx.serialization.json.buildJsonObject {
                put("status_category", kotlinx.serialization.json.JsonPrimitive(statusCategory))
            },
        )
        val req = newRequest("/api/tasks/$id")
            .patch(payload.toRequestBody("application/json".toMediaType()))
            .build()
        return decode(TaskRow.serializer(), exec(req))
    }

    suspend fun createTask(title: String, dueAt: String? = null): TaskRow {
        val payload = json.encodeToString(
            kotlinx.serialization.json.JsonObject.serializer(),
            kotlinx.serialization.json.buildJsonObject {
                put("title", kotlinx.serialization.json.JsonPrimitive(title))
                if (dueAt != null) put("due_at", kotlinx.serialization.json.JsonPrimitive(dueAt))
            },
        )
        val req = newRequest("/api/tasks")
            .post(payload.toRequestBody("application/json".toMediaType()))
            .build()
        return decode(TaskRow.serializer(), exec(req))
    }

    private fun <T> decode(
        serializer: kotlinx.serialization.KSerializer<T>,
        body: String,
    ): T {
        val env = json.decodeFromString(Envelope.serializer(serializer), body)
        return env.data ?: throw ApiException(env.error?.message ?: "Phản hồi rỗng từ máy chủ")
    }
}
