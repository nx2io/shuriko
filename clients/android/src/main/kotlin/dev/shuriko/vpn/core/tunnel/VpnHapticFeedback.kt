package dev.shuriko.vpn.core.tunnel

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import android.view.View

/**
 * High-level tactile states corresponding to VPN connection transitions:
 * - [CONNECTING]: Connection flow initiated (requesting permission, preparing token, starting tunnel).
 * - [CONNECTED]: WireGuard tunnel established and active.
 * - [DISCONNECTED]: Tunnel stopped, disconnected, or aborted due to error/permission denial.
 */
enum class VpnHapticEvent {
    CONNECTING,
    CONNECTED,
    DISCONNECTED,
}

/**
 * Maps a low-level [ConnectionPhase] to its corresponding [VpnHapticEvent], or `null` for
 * transient teardown (`STOPPING`) so that the `DISCONNECTED` haptic fires cleanly once the
 * tunnel reaches `IDLE` or `ERROR`.
 */
fun ConnectionPhase.toHapticEvent(): VpnHapticEvent? = when (this) {
    ConnectionPhase.PERMISSION,
    ConnectionPhase.PREPARING,
    ConnectionPhase.STARTING,
    -> VpnHapticEvent.CONNECTING

    ConnectionPhase.ACTIVE -> VpnHapticEvent.CONNECTED

    ConnectionPhase.IDLE,
    ConnectionPhase.ERROR,
    -> VpnHapticEvent.DISCONNECTED

    ConnectionPhase.STOPPING -> null
}

/**
 * Stateful tracker that deduplicates [ConnectionPhase] updates so each tactile transition
 * (`CONNECTING`, `CONNECTED`, `DISCONNECTED`) triggers exactly once per state change and
 * never fires spuriously on initial `IDLE` startup.
 */
class VpnHapticStateTracker(
    initialPhase: ConnectionPhase = ConnectionPhase.IDLE,
    private val onHapticEvent: (VpnHapticEvent) -> Unit = {},
) {
    var lastEvent: VpnHapticEvent = initialPhase.toHapticEvent() ?: VpnHapticEvent.DISCONNECTED
        private set

    fun onPhaseChanged(phase: ConnectionPhase): VpnHapticEvent? {
        val nextEvent = phase.toHapticEvent() ?: return null
        if (nextEvent == lastEvent) return null
        lastEvent = nextEvent
        onHapticEvent(nextEvent)
        return nextEvent
    }
}

/**
 * Executes tactile vibration waveforms via the system [Vibrator] service and View haptic constants.
 */
class AndroidVpnHapticEngine(private val context: Context) {
    private val prefs = context.getSharedPreferences("vpn", Context.MODE_PRIVATE)

    fun isEnabled(): Boolean = prefs.getBoolean("hapticFeedback", true)

    fun trigger(event: VpnHapticEvent) {
        if (!isEnabled()) return
        val vibrator = resolveVibrator(context) ?: return
        if (!runCatching { vibrator.hasVibrator() }.getOrDefault(false)) return

        runCatching {
            val hasAmplitude = vibrator.hasAmplitudeControl()
            val effect = when (event) {
                VpnHapticEvent.CONNECTING -> {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                    } else {
                        VibrationEffect.createOneShot(
                            25L,
                            if (hasAmplitude) 120 else VibrationEffect.DEFAULT_AMPLITUDE,
                        )
                    }
                }

                VpnHapticEvent.CONNECTED -> {
                    // Crisp ascending double-pulse confirming tunnel activation
                    val timings = longArrayOf(0L, 30L, 60L, 55L)
                    if (hasAmplitude) {
                        VibrationEffect.createWaveform(timings, intArrayOf(0, 150, 0, 255), -1)
                    } else {
                        VibrationEffect.createWaveform(timings, -1)
                    }
                }

                VpnHapticEvent.DISCONNECTED -> {
                    // Soft descending two-step release confirming tunnel teardown
                    val timings = longArrayOf(0L, 45L, 50L, 25L)
                    if (hasAmplitude) {
                        VibrationEffect.createWaveform(timings, intArrayOf(0, 180, 0, 95), -1)
                    } else {
                        VibrationEffect.createWaveform(timings, -1)
                    }
                }
            }
            vibrator.vibrate(effect)
        }
    }

    companion object {
        fun performViewHaptic(view: View, event: VpnHapticEvent) {
            runCatching {
                val feedbackConstant = when (event) {
                    VpnHapticEvent.CONNECTING -> HapticFeedbackConstants.CLOCK_TICK
                    VpnHapticEvent.CONNECTED -> {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            HapticFeedbackConstants.CONFIRM
                        } else {
                            HapticFeedbackConstants.LONG_PRESS
                        }
                    }

                    VpnHapticEvent.DISCONNECTED -> {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                            HapticFeedbackConstants.REJECT
                        } else {
                            HapticFeedbackConstants.CONTEXT_CLICK
                        }
                    }
                }
                view.performHapticFeedback(feedbackConstant)
            }
        }

        private fun resolveVibrator(context: Context): Vibrator? {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val manager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                manager?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            }
        }
    }
}
