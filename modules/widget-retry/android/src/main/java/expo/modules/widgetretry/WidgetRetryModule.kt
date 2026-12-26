package expo.modules.widgetretry

import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequest
import androidx.work.WorkManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

class WidgetRetryModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WidgetRetry")

    // KEEP: כמה כישלונות ברצף לא דוחים שוב ושוב את הניסיון שכבר מחכה
    Function("schedule") { delaySeconds: Int ->
      val context = appContext.reactContext
      if (context != null) {
        val request = OneTimeWorkRequest.Builder(WidgetRetryWorker::class.java)
          .setInitialDelay(delaySeconds.toLong(), TimeUnit.SECONDS)
          .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
          .build()
        WorkManager.getInstance(context).enqueueUniqueWork("widget-retry", ExistingWorkPolicy.KEEP, request)
      }
      context != null
    }
  }
}
