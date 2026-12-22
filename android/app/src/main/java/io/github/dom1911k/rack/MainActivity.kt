package io.github.dom1911k.rack

import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Bundle
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(RackPlugin::class.java)
        registerPlugin(UpdaterPlugin::class.java)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        // Android rebuilt the screen, or Rack was reopened from the recent apps: the link it was once
        // opened with is still attached. Without this, "Usual breakfast" tapped on Monday could be
        // logged again on Tuesday, just by opening Rack.
        val again = savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (again) intent = Intent(intent).setData(null)
        super.onCreate(savedInstanceState)
        // The scanner and text recognition come from Play services: fetch them now, not at the first scan.
        ScannerModules.fetchIfMissing(this)
        if (!again) scanIfAsked(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        scanIfAsked(intent)
    }

    /** The app icon's "Scan" opens the camera before anything else (§6.2). */
    private fun scanIfAsked(i: Intent?) {
        if (i?.data?.toString() == SCAN_LINK) ShortcutScan.start(this)
    }

    override fun onStart() {
        super.onStart()
        visible = true
    }

    override fun onStop() {
        visible = false
        super.onStop()
    }

    companion object {
        const val SCAN_LINK = "rack://scan"

        /** Rack is on screen (for the rest timer's report). */
        @Volatile var visible = false
    }
}
