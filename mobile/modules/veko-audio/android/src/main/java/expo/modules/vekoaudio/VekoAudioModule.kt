package expo.modules.vekoaudio

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.sqrt

class VekoAudioModule : Module() {
  private val running = AtomicBoolean(false)
  private val muted = AtomicBoolean(false)
  private val speakerEnabled = AtomicBoolean(true)

  private var audioRecord: AudioRecord? = null
  private var audioTrack: AudioTrack? = null
  private var aec: AcousticEchoCanceler? = null
  private var ns: NoiseSuppressor? = null

  private var recordThread: Thread? = null
  private var playThread: Thread? = null
  private val playQueue = LinkedBlockingQueue<ByteArray>()

  // Playback-only sample player (NO capture session, NO microphone permission)
  private var sampleTrack: AudioTrack? = null
  private var sampleThread: Thread? = null
  private val sampleGen = AtomicInteger(0)

  override fun definition() = ModuleDefinition {
    Name("VekoAudio")

    Events("onAudioChunk", "onSamplePlaybackEnd")

    AsyncFunction("start") { inputRate: Int, outputRate: Int ->
      stopSampleInternal()
      stopInternal()
      startInternal(inputRate, outputRate)
    }

    AsyncFunction("stop") {
      stopInternal()
    }

    AsyncFunction("playSamplePcmBase64") { base64: String, sampleRate: Int ->
      playSampleInternal(base64, if (sampleRate > 0) sampleRate else 16000)
    }

    AsyncFunction("stopSample") {
      stopSampleInternal()
    }

    Function("setMuted") { isMuted: Boolean ->
      muted.set(isMuted)
    }

    Function("setSpeakerphone") { enabled: Boolean ->
      speakerEnabled.set(enabled)
      applySpeakerRouting(enabled)
    }

    Function("playPcmBase64") { base64: String ->
      if (!running.get()) return@Function
      try {
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        if (bytes.isNotEmpty()) {
          playQueue.offer(bytes)
        }
      } catch (_: Exception) {
      }
    }

    Function("flushPlayback") {
      playQueue.clear()
      try {
        audioTrack?.let { track ->
          if (track.playState == AudioTrack.PLAYSTATE_PLAYING) {
            track.pause()
            track.flush()
            track.play()
          }
        }
      } catch (_: Exception) {
      }
    }

    OnDestroy {
      stopSampleInternal()
      stopInternal()
    }
  }

  private fun applySpeakerRouting(enabled: Boolean) {
    val ctx = appContext.reactContext ?: return
    val audioManager = ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val targetType = if (enabled) {
          AudioDeviceInfo.TYPE_BUILTIN_SPEAKER
        } else {
          AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
        }
        val device = audioManager.availableCommunicationDevices.firstOrNull { it.type == targetType }
        if (device != null) {
          audioManager.setCommunicationDevice(device)
        } else if (!enabled) {
          audioManager.clearCommunicationDevice()
        }
      }
      @Suppress("DEPRECATION")
      audioManager.isSpeakerphoneOn = enabled
    } catch (_: Exception) {
    }
  }

  @SuppressLint("MissingPermission")
  private fun startInternal(inputRate: Int, outputRate: Int) {
    val ctx = appContext.reactContext
    val audioManager = ctx?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    audioManager?.mode = AudioManager.MODE_IN_COMMUNICATION
    applySpeakerRouting(speakerEnabled.get())

    val minRecBuf = AudioRecord.getMinBufferSize(
      inputRate,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT
    ).coerceAtLeast(3200)

    val record = AudioRecord(
      MediaRecorder.AudioSource.VOICE_COMMUNICATION,
      inputRate,
      AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT,
      minRecBuf * 2
    )

    if (record.state != AudioRecord.STATE_INITIALIZED) {
      record.release()
      throw IllegalStateException("Microphone failed to initialize. Please grant RECORD_AUDIO permission.")
    }

    val sessionId = record.audioSessionId
    if (AcousticEchoCanceler.isAvailable()) {
      aec = AcousticEchoCanceler.create(sessionId)?.apply { enabled = true }
    }
    if (NoiseSuppressor.isAvailable()) {
      ns = NoiseSuppressor.create(sessionId)?.apply { enabled = true }
    }

    val minPlayBuf = AudioTrack.getMinBufferSize(
      outputRate,
      AudioFormat.CHANNEL_OUT_MONO,
      AudioFormat.ENCODING_PCM_16BIT
    ).coerceAtLeast(4800)

    val track = AudioTrack.Builder()
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      .setAudioFormat(
        AudioFormat.Builder()
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .setSampleRate(outputRate)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .build()
      )
      .setBufferSizeInBytes(minPlayBuf * 3)
      .setTransferMode(AudioTrack.MODE_STREAM)
      .setSessionId(sessionId)
      .build()

    audioRecord = record
    audioTrack = track
    playQueue.clear()
    running.set(true)

    track.play()
    record.startRecording()

    // 100ms chunks at 16kHz 16-bit mono = 3200 bytes
    val chunkBytes = (inputRate / 10) * 2
    recordThread = Thread {
      val buf = ByteArray(chunkBytes)
      while (running.get()) {
        val read = record.read(buf, 0, buf.size)
        if (read > 0 && !muted.get()) {
          val slice = if (read == buf.size) buf else buf.copyOf(read)
          val rms = computeRms(slice, read)
          val b64 = Base64.encodeToString(slice, Base64.NO_WRAP)
          sendEvent("onAudioChunk", mapOf("base64" to b64, "rms" to rms))
        }
      }
    }.apply { start() }

    playThread = Thread {
      while (running.get()) {
        try {
          val chunk = playQueue.take()
          if (!running.get()) break
          track.write(chunk, 0, chunk.size)
        } catch (_: InterruptedException) {
          break
        } catch (_: Exception) {
        }
      }
    }.apply { start() }
  }

  private fun stopSampleInternal() {
    sampleGen.incrementAndGet()
    sampleThread?.interrupt()
    sampleThread = null
    val track = sampleTrack
    sampleTrack = null
    if (track != null) {
      try {
        track.pause()
        track.flush()
        track.stop()
      } catch (_: Exception) {
      }
      try {
        track.release()
      } catch (_: Exception) {
      }
    }
  }

  private fun playSampleInternal(base64: String, sampleRate: Int) {
    stopSampleInternal()
    val bytes = try {
      Base64.decode(base64, Base64.DEFAULT)
    } catch (_: Exception) {
      return
    }
    if (bytes.size < 2) return

    val myGen = sampleGen.incrementAndGet()
    val minBuf = AudioTrack.getMinBufferSize(
      sampleRate,
      AudioFormat.CHANNEL_OUT_MONO,
      AudioFormat.ENCODING_PCM_16BIT
    ).coerceAtLeast(3200)

    val track = AudioTrack.Builder()
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      .setAudioFormat(
        AudioFormat.Builder()
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .setSampleRate(sampleRate)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .build()
      )
      .setBufferSizeInBytes(minBuf * 2)
      .setTransferMode(AudioTrack.MODE_STREAM)
      .build()

    sampleTrack = track
    track.play()

    sampleThread = Thread {
      var completed = false
      try {
        val chunk = 3200
        var offset = 0
        while (offset < bytes.size && sampleGen.get() == myGen && !Thread.currentThread().isInterrupted) {
          val len = minOf(chunk, bytes.size - offset)
          val written = track.write(bytes, offset, len)
          if (written <= 0) break
          offset += written
        }
        if (sampleGen.get() == myGen && offset >= bytes.size) {
          // Wait briefly for final audio buffer to drain before releasing
          Thread.sleep(120)
          completed = sampleGen.get() == myGen
        }
      } catch (_: InterruptedException) {
      } catch (_: Exception) {
      } finally {
        try {
          track.stop()
        } catch (_: Exception) {
        }
        try {
          track.release()
        } catch (_: Exception) {
        }
        if (sampleGen.get() == myGen) {
          sampleTrack = null
          sampleThread = null
          if (completed) {
            sendEvent("onSamplePlaybackEnd", mapOf("finished" to true))
          }
        }
      }
    }.apply { start() }
  }

  private fun computeRms(bytes: ByteArray, length: Int): Double {
    var sum = 0.0
    var count = 0
    var i = 0
    while (i + 1 < length) {
      val lo = bytes[i].toInt() and 0xFF
      val hi = bytes[i + 1].toInt()
      val sample = ((hi shl 8) or lo).toShort().toDouble() / 32768.0
      sum += sample * sample
      count++
      i += 2
    }
    return if (count > 0) sqrt(sum / count) else 0.0
  }

  private fun stopInternal() {
    running.set(false)
    playQueue.clear()
    playThread?.interrupt()
    recordThread?.interrupt()
    playThread = null
    recordThread = null

    try {
      audioRecord?.stop()
    } catch (_: Exception) {
    }
    try {
      audioRecord?.release()
    } catch (_: Exception) {
    }
    audioRecord = null

    try {
      aec?.release()
    } catch (_: Exception) {
    }
    aec = null
    try {
      ns?.release()
    } catch (_: Exception) {
    }
    ns = null

    try {
      audioTrack?.stop()
    } catch (_: Exception) {
    }
    try {
      audioTrack?.release()
    } catch (_: Exception) {
    }
    audioTrack = null

    val ctx = appContext.reactContext
    val audioManager = ctx?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    if (audioManager != null) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          audioManager.clearCommunicationDevice()
        }
        @Suppress("DEPRECATION")
        audioManager.isSpeakerphoneOn = false
        audioManager.mode = AudioManager.MODE_NORMAL
      } catch (_: Exception) {
      }
    }
  }
}
