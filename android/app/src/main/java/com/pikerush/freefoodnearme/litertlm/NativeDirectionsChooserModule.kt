package com.pikerush.freefoodnearme.litertlm

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class NativeDirectionsChooserModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = NAME

  @ReactMethod
  fun openDirections(latitude: Double, longitude: Double, label: String, promise: Promise) {
    try {
      val destination = "$latitude,$longitude"
      val encodedLabel = Uri.encode(label)

      val geoIntent = Intent(
        Intent.ACTION_VIEW,
        Uri.parse("geo:0,0?q=$destination($encodedLabel)")
      )

      val googleNavigationIntent = Intent(
        Intent.ACTION_VIEW,
        Uri.parse("google.navigation:q=$destination")
      )

      val wazeIntent = Intent(
        Intent.ACTION_VIEW,
        Uri.parse("waze://?ll=$destination&navigate=yes")
      )

      val chooser = Intent.createChooser(geoIntent, "Open directions").apply {
        putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(googleNavigationIntent, wazeIntent))
      }

      val activity = getCurrentActivity()
      if (activity != null) {
        activity.startActivity(chooser)
      } else {
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        reactContext.startActivity(chooser)
      }

      promise.resolve(null)
    } catch (error: ActivityNotFoundException) {
      promise.reject("NO_DIRECTIONS_APP", "No app is available to open directions.", error)
    } catch (error: Throwable) {
      promise.reject("OPEN_DIRECTIONS_FAILED", error.message, error)
    }
  }

  companion object {
    private const val NAME = "NativeDirectionsChooser"
  }
}
