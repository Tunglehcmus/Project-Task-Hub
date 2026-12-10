package net.nta7.taskwidget.data

import android.content.Context

/**
 * Small SharedPreferences wrapper shared by the app, the widgets and the
 * background worker. Holds the API base + bearer token and the last widget
 * snapshot. Single source so a settings change is visible everywhere.
 */
object Prefs {
    private const val FILE = "nta_task_prefs"
    private const val KEY_BASE = "api_base"
    private const val KEY_TOKEN = "token"
    private const val KEY_SNAPSHOT = "widget_snapshot"
    private const val KEY_NOTIFIED = "notified_ids"

    const val DEFAULT_BASE = "https://project-task-hub.pages.dev"

    private fun sp(context: Context) =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun apiBase(context: Context): String {
        val raw = sp(context).getString(KEY_BASE, DEFAULT_BASE)?.trim().orEmpty()
        val base = raw.ifBlank { DEFAULT_BASE }
        return base.trimEnd('/')
    }

    fun setApiBase(context: Context, value: String) {
        sp(context).edit().putString(KEY_BASE, value.trim()).apply()
    }

    fun token(context: Context): String =
        sp(context).getString(KEY_TOKEN, "")?.trim().orEmpty()

    fun setToken(context: Context, value: String) {
        sp(context).edit().putString(KEY_TOKEN, value.trim()).apply()
    }

    fun isConfigured(context: Context): Boolean = token(context).isNotBlank()

    fun snapshotJson(context: Context): String? =
        sp(context).getString(KEY_SNAPSHOT, null)

    fun setSnapshotJson(context: Context, json: String) {
        sp(context).edit().putString(KEY_SNAPSHOT, json).apply()
    }

    /** Ids we already raised a reminder notification for (avoid re-notifying). */
    fun notifiedIds(context: Context): Set<String> =
        sp(context).getStringSet(KEY_NOTIFIED, emptySet()) ?: emptySet()

    fun setNotifiedIds(context: Context, ids: Set<String>) {
        sp(context).edit().putStringSet(KEY_NOTIFIED, ids).apply()
    }
}
