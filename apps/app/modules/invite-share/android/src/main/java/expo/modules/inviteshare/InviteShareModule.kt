package expo.modules.inviteshare

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.coroutines.resume
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.suspendCancellableCoroutine

private const val CHOSEN_ACTION = "expo.modules.inviteshare.CHOSEN"
private const val DISMISS_GRACE_MS = 750L
private const val SAFETY_TIMEOUT_MS = 180_000L

/**
 * Android Share.share reports sharedAction immediately, including a dismissal.
 * This module opens the chooser with a callback that receives EXTRA_CHOSEN_COMPONENT
 * only when a target is chosen. Returning to the foreground with no chosen target
 * resolves "dismissed" so the caller can revoke the invite. The callback intent
 * never carries the shared text.
 */
class InviteShareModule : Module() {
  private val mainHandler = Handler(Looper.getMainLooper())
  private var continuation: CancellableContinuation<String>? = null
  private var sawBackground = false
  private var dismissRunnable: Runnable? = null
  private var safetyRunnable: Runnable? = null

  override fun definition() = ModuleDefinition {
    Name("InviteShare")

    OnCreate {
      active = this@InviteShareModule
    }

    OnDestroy {
      if (active === this@InviteShareModule) active = null
      finish("dismissed")
    }

    OnActivityEntersBackground {
      if (continuation != null) sawBackground = true
    }

    OnActivityEntersForeground {
      if (continuation == null || !sawBackground) return@OnActivityEntersForeground
      scheduleDismiss()
    }

    OnActivityDestroys {
      finish("dismissed")
    }

    AsyncFunction("share") Coroutine { message: String ->
      shareMessage(message)
    }
  }

  private suspend fun shareMessage(message: String): String {
    finish("dismissed")
    val activity = appContext.currentActivity ?: return "dismissed"
    val context = appContext.reactContext ?: return "dismissed"
    return suspendCancellableCoroutine { cont ->
      continuation = cont
      sawBackground = false
      cont.invokeOnCancellation {
        synchronized(this) {
          if (continuation === cont) {
            continuation = null
            clearTimers()
          }
        }
      }
      safetyRunnable = Runnable { finish("dismissed") }
      mainHandler.postDelayed(safetyRunnable!!, SAFETY_TIMEOUT_MS)
      mainHandler.post {
        try {
          activity.startActivity(chooserIntent(context, message))
        } catch (_: Exception) {
          finish("dismissed")
        }
      }
    }
  }

  private fun clearTimers() {
    dismissRunnable?.let { mainHandler.removeCallbacks(it) }
    dismissRunnable = null
    safetyRunnable?.let { mainHandler.removeCallbacks(it) }
    safetyRunnable = null
    sawBackground = false
  }

  private fun scheduleDismiss() {
    dismissRunnable?.let { mainHandler.removeCallbacks(it) }
    val runnable = Runnable { finish("dismissed") }
    dismissRunnable = runnable
    mainHandler.postDelayed(runnable, DISMISS_GRACE_MS)
  }

  private fun finish(outcome: String) {
    val cont = synchronized(this) {
      val current = continuation ?: return
      continuation = null
      clearTimers()
      current
    }
    if (cont.isActive) cont.resume(outcome)
  }

  companion object {
    @Volatile
    private var active: InviteShareModule? = null

    internal fun onChosen() {
      active?.finish("shared")
    }
  }
}

class InviteShareChosenReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != CHOSEN_ACTION) return
    if (chosenComponent(intent) != null) InviteShareModule.onChosen()
  }
}

private fun chooserIntent(context: Context, message: String): Intent {
  val send = Intent(Intent.ACTION_SEND).apply {
    type = "text/plain"
    putExtra(Intent.EXTRA_TEXT, message)
  }
  val callback = Intent(context, InviteShareChosenReceiver::class.java).apply {
    action = CHOSEN_ACTION
    setPackage(context.packageName)
  }
  val mutable = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
  val pending = PendingIntent.getBroadcast(
    context,
    0x4653,
    callback,
    PendingIntent.FLAG_UPDATE_CURRENT or mutable,
  )
  return Intent.createChooser(send, "Share invite", pending.intentSender)
}

private fun chosenComponent(intent: Intent): ComponentName? {
  return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
    intent.getParcelableExtra(Intent.EXTRA_CHOSEN_COMPONENT, ComponentName::class.java)
  } else {
    @Suppress("DEPRECATION")
    intent.getParcelableExtra(Intent.EXTRA_CHOSEN_COMPONENT) as? ComponentName
  }
}
