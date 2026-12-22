package io.github.blueberrys.herdpocket

import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(RuntimePlugin::class.java)
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
    }

    override fun onResume() {
        super.onResume()
        visible = this
    }

    override fun onPause() {
        visible = null
        super.onPause()
    }

    companion object {
        /** Set while the owner can see the app. Main thread only. */
        var visible: MainActivity? = null
            private set
    }
}
