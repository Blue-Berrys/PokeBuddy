package io.github.blueberrys.pokebuddy

import android.app.Application

class App : Application() {
    override fun onCreate() {
        super.onCreate()
        NodeRuntime.start(this)
    }
}
