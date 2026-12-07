package app.geochat.nativeapp

import android.app.Application
import app.geochat.nativeapp.notifications.NotificationHelper

class GeoChatApp : Application() {
    override fun onCreate() {
        super.onCreate()
        NotificationHelper.ensureChannels(this)
    }
}
