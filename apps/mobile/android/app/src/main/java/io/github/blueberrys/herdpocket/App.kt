package io.github.blueberrys.herdpocket

import android.app.Application

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        NodeRuntime.start(this)
    }
}
