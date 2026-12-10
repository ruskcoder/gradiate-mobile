package com.ruskcoder.gradexis.gradeswidget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * Home-screen widget listing the current class averages.
 *
 * It never fetches anything itself: JS formats the rows (so they follow the
 * app's number display and HAC-rounding settings) and hands them over through
 * [GradesWidgetModule.setData], which stores the JSON in SharedPreferences and
 * asks every placed widget to redraw from it.
 */
class GradesWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = buildViews(context)
    for (id in ids) manager.updateAppWidget(id, views)
  }

  companion object {
    const val PREFS = "gradexis_grades_widget"
    const val KEY = "payload"
    private const val MAX_ROWS = 8

    private val ROWS = intArrayOf(R.id.row0, R.id.row1, R.id.row2, R.id.row3, R.id.row4, R.id.row5, R.id.row6, R.id.row7)
    private val NAMES = intArrayOf(R.id.name0, R.id.name1, R.id.name2, R.id.name3, R.id.name4, R.id.name5, R.id.name6, R.id.name7)
    private val GRADES = intArrayOf(R.id.grade0, R.id.grade1, R.id.grade2, R.id.grade3, R.id.grade4, R.id.grade5, R.id.grade6, R.id.grade7)

    /** Redraw every placed instance. */
    fun refreshAll(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, GradesWidgetProvider::class.java))
      if (ids.isEmpty()) return
      val views = buildViews(context)
      for (id in ids) manager.updateAppWidget(id, views)
    }

    private fun buildViews(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.grades_widget)

      // Tapping anywhere opens the app.
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { launch ->
        val pending = PendingIntent.getActivity(
          context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.root, pending)
      }

      val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)
      val payload = try { raw?.let { JSONObject(it) } } catch (_: Exception) { null }
      val classes = payload?.optJSONArray("classes")

      if (payload == null || classes == null || classes.length() == 0) {
        views.setViewVisibility(R.id.empty, View.VISIBLE)
        views.setViewVisibility(R.id.updated, View.GONE)
        views.setTextViewText(R.id.gpa, "")
        for (row in ROWS) views.setViewVisibility(row, View.GONE)
        return views
      }

      views.setViewVisibility(R.id.empty, View.GONE)
      views.setTextViewText(R.id.title, payload.optString("title", "Grades").ifBlank { "Grades" })
      views.setTextViewText(R.id.gpa, payload.optString("gpa", ""))

      for (i in 0 until MAX_ROWS) {
        if (i < classes.length()) {
          val c = classes.getJSONObject(i)
          views.setViewVisibility(ROWS[i], View.VISIBLE)
          views.setTextViewText(NAMES[i], c.optString("name"))
          views.setTextViewText(GRADES[i], c.optString("grade"))
          val color = c.optString("color", "")
          if (color.isNotBlank()) {
            try { views.setTextColor(GRADES[i], Color.parseColor(color)) } catch (_: IllegalArgumentException) {}
          }
        } else {
          views.setViewVisibility(ROWS[i], View.GONE)
        }
      }

      val updated = payload.optString("updated", "")
      views.setViewVisibility(R.id.updated, if (updated.isBlank()) View.GONE else View.VISIBLE)
      views.setTextViewText(R.id.updated, updated)
      return views
    }
  }
}
