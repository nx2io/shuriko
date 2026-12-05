package dev.shuriko.vpn.core.network

import com.google.android.gms.tasks.Tasks
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import java.util.concurrent.TimeUnit

object AppCheckTokenProvider {
    private const val APP_CHECK_TIMEOUT_SECONDS = 5L

    fun refresh(api: ControlApi, forceRefresh: Boolean = false) {
        val fetched = fetchToken(forceRefresh)
        if (!fetched.isNullOrBlank()) {
            api.appCheck = fetched
            return
        }
        if (!forceRefresh) {
            val retried = fetchToken(forceRefresh = true)
            if (!retried.isNullOrBlank()) {
                api.appCheck = retried
            }
        }
    }

    private fun fetchToken(forceRefresh: Boolean): String? = runCatching {
        val app = FirebaseApp.getInstance()
        if (FirebaseApp.getApps(app.applicationContext).isNotEmpty()) {
            Tasks.await(
                FirebaseAppCheck.getInstance().getAppCheckToken(forceRefresh),
                APP_CHECK_TIMEOUT_SECONDS,
                TimeUnit.SECONDS,
            ).token
        } else {
            null
        }
    }.getOrNull()
}
