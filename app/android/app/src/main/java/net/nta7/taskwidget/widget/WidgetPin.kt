package net.nta7.taskwidget.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context

/**
 * One-tap "add widget to home screen" via the launcher pin API (API 26+).
 * More reliable than asking the user to drag from the widget drawer; ColorOS
 * shows its standard "Add to Home screen" confirmation.
 */
object WidgetPin {
    /** Returns false if the launcher doesn't support pinning (user must drag manually). */
    fun request(context: Context, receiver: Class<*>): Boolean {
        val mgr = context.getSystemService(AppWidgetManager::class.java) ?: return false
        if (!mgr.isRequestPinAppWidgetSupported) return false
        return mgr.requestPinAppWidget(ComponentName(context, receiver), null, null)
    }

    fun requestOverview(context: Context) = request(context, OverviewWidgetReceiver::class.java)
    fun requestAgenda(context: Context) = request(context, AgendaWidgetReceiver::class.java)
}
