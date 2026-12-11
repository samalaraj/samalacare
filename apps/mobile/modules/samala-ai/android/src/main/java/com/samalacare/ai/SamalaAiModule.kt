package com.samalacare.ai

import android.app.Activity
import android.app.ActivityManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import androidx.core.content.ContextCompat
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.Executors

/**
 * Runs the small AI model (Gemma 3 1B, .litertlm) on the phone with Google LiteRT-LM.
 * Everything stays on the phone. One request at a time, on a background thread.
 */
class SamalaAiModule : Module() {
  private val worker = Executors.newSingleThreadExecutor()
  private var engine: Engine? = null
  private var loadedPath: String? = null

  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("No context")

  // ---- SMS User Consent (sign-in code) ----
  private val smsRequest = 4711
  private var smsReceiver: BroadcastReceiver? = null

  private fun stopSms() {
    smsReceiver?.let { r -> try { context.unregisterReceiver(r) } catch (_: Throwable) {} }
    smsReceiver = null
  }

  private fun startSms() {
    stopSms()
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(ctx: Context?, intent: Intent?) {
        if (intent?.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
        val extras = intent.extras ?: return
        @Suppress("DEPRECATION")
        val status = extras.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return
        if (status.statusCode != CommonStatusCodes.SUCCESS) return
        @Suppress("DEPRECATION")
        val consent = extras.getParcelable<Intent>(SmsRetriever.EXTRA_CONSENT_INTENT) ?: return
        val activity = appContext.currentActivity ?: return
        try { activity.startActivityForResult(consent, smsRequest) } catch (_: Throwable) {}
      }
    }
    ContextCompat.registerReceiver(
      context, receiver, IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION),
      SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED
    )
    smsReceiver = receiver
    // Listens for one SMS in the next 5 minutes, from any sender.
    SmsRetriever.getClient(context).startSmsUserConsent(null)
  }

  private fun ramGb(): Double {
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
    val info = ActivityManager.MemoryInfo()
    am.getMemoryInfo(info)
    return info.totalMem / (1024.0 * 1024.0 * 1024.0)
  }

  private fun engineFor(path: String): Engine {
    val current = engine
    if (current != null && loadedPath == path) return current
    current?.close()
    val e = Engine(EngineConfig(modelPath = path, backend = Backend.CPU(), cacheDir = context.cacheDir.path))
    e.initialize() // can take several seconds; we are on the worker thread
    engine = e
    loadedPath = path
    return e
  }

  override fun definition() = ModuleDefinition {
    Name("SamalaAi")

    Events("onSms")

    Function("startSmsConsent") {
      try { startSms(); true } catch (_: Throwable) { false }
    }

    Function("stopSmsConsent") { stopSms() }

    OnActivityResult { _: Activity, payload ->
      if (payload.requestCode == smsRequest) {
        val message = if (payload.resultCode == Activity.RESULT_OK) payload.data?.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE) else null
        if (message != null) sendEvent("onSms", mapOf("message" to message))
        stopSms()
      }
    }

    Function("deviceInfo") {
      val ram = ramGb()
      val abi64 = Build.SUPPORTED_64_BIT_ABIS.isNotEmpty()
      // Build plan: Full tier is Android 11+, 64-bit, about 6 GB RAM (reported total is a little under).
      mapOf(
        "ramGb" to ram,
        "abi64" to abi64,
        "sdk" to Build.VERSION.SDK_INT,
        "supported" to (abi64 && Build.VERSION.SDK_INT >= 30 && ram >= 5.3)
      )
    }

    AsyncFunction("generate") { modelPath: String, prompt: String, promise: Promise ->
      worker.execute {
        try {
          val e = engineFor(modelPath)
          val reply = e.createConversation().use { conversation ->
            conversation.sendMessage(prompt).toString()
          }
          promise.resolve(reply)
        } catch (t: Throwable) {
          promise.reject("ERR_AI", t.message ?: "The small AI could not answer", t)
        }
      }
    }

    AsyncFunction("unload") { promise: Promise ->
      worker.execute {
        engine?.close()
        engine = null
        loadedPath = null
        promise.resolve(null)
      }
    }

    OnDestroy {
      stopSms()
      worker.execute { engine?.close(); engine = null }
    }
  }
}
