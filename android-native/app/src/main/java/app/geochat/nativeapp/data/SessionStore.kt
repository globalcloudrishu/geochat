package app.geochat.nativeapp.data

import android.content.Context
import app.geochat.nativeapp.BuildConfig

class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("geochat_native_prefs", Context.MODE_PRIVATE)

    var accessToken: String?
        get() = prefs.getString(KEY_ACCESS_TOKEN, null)
        set(value) = prefs.edit().putString(KEY_ACCESS_TOKEN, value).apply()

    var apiBaseUrl: String
        get() = prefs.getString(KEY_API_URL, BuildConfig.DEFAULT_API_URL)!!.trimEnd('/')
        set(value) = prefs.edit().putString(KEY_API_URL, value.trim().trimEnd('/')).apply()

    var signalingBaseUrl: String
        get() = prefs.getString(KEY_SIGNALING_URL, BuildConfig.DEFAULT_SIGNALING_URL)!!.trimEnd('/')
        set(value) = prefs.edit().putString(KEY_SIGNALING_URL, value.trim().trimEnd('/')).apply()

    var messageNotificationsEnabled: Boolean
        get() = prefs.getBoolean(KEY_NOTIF_MSG, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIF_MSG, value).apply()

    var callNotificationsEnabled: Boolean
        get() = prefs.getBoolean(KEY_NOTIF_CALL, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIF_CALL, value).apply()

    var showNotificationPreview: Boolean
        get() = prefs.getBoolean(KEY_NOTIF_PREVIEW, true)
        set(value) = prefs.edit().putBoolean(KEY_NOTIF_PREVIEW, value).apply()

    fun saveE2EEKeypairJson(userId: String, json: String) {
        prefs.edit().putString("e2ee_$userId", json).apply()
    }

    fun getE2EEKeypairJson(userId: String): String? =
        prefs.getString("e2ee_$userId", null)

    fun clearSession() {
        prefs.edit().remove(KEY_ACCESS_TOKEN).apply()
    }

    companion object {
        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_API_URL = "api_url"
        private const val KEY_SIGNALING_URL = "signaling_url"
        private const val KEY_NOTIF_MSG = "notif_msg"
        private const val KEY_NOTIF_CALL = "notif_call"
        private const val KEY_NOTIF_PREVIEW = "notif_preview"
    }
}
