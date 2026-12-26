package expo.modules.widgetretry

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import androidx.work.Worker
import androidx.work.WorkerParameters

/** שולח לווידג'טים של האפליקציה את אירוע העדכון הרגיל של אנדרואיד, שמריץ את משימת הציור. */
class WidgetRetryWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
  override fun doWork(): Result {
    val manager = AppWidgetManager.getInstance(applicationContext)
    manager.installedProviders
      .map { it.provider }
      .filter { it.packageName == applicationContext.packageName }
      .forEach { provider ->
        val ids = manager.getAppWidgetIds(provider)
        if (ids.isNotEmpty()) {
          applicationContext.sendBroadcast(
            Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
              .setComponent(provider)
              .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
          )
        }
      }
    return Result.success()
  }
}
