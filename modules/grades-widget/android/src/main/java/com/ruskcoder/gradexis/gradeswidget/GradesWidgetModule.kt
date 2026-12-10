package com.ruskcoder.gradexis.gradeswidget

import android.content.Context
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS → home-screen widget bridge. See [GradesWidgetProvider]. */
class GradesWidgetModule : Module() {
  private fun context(): Context =
    (appContext.reactContext ?: throw Exceptions.ReactContextLost()).applicationContext

  override fun definition() = ModuleDefinition {
    Name("GradesWidget")

    /** Store the preformatted widget JSON (or "" to clear) and redraw. */
    Function("setData") { json: String ->
      val ctx = context()
      ctx.getSharedPreferences(GradesWidgetProvider.PREFS, Context.MODE_PRIVATE)
        .edit()
        .putString(GradesWidgetProvider.KEY, json)
        .apply()
      GradesWidgetProvider.refreshAll(ctx)
    }
  }
}
