import AVFoundation
import ExpoModulesCore

public class VekoAudioModule: Module {
  private let audioQueue = DispatchQueue(label: "com.veko.audio.playback", qos: .userInteractive)
  private var engine: AVAudioEngine?
  private var playerNode: AVAudioPlayerNode?
  private var outFormat: AVAudioFormat?
  private var muted = false
  private var speakerEnabled = true

  public func definition() -> ModuleDefinition {
    Name("VekoAudio")
    Events("onAudioChunk")

    AsyncFunction("start") { (inputRate: Double, outputRate: Double) in
      try self.startEngine(inputRate: inputRate, outputRate: outputRate)
    }

    AsyncFunction("stop") {
      self.stopEngine()
    }

    Function("setMuted") { (isMuted: Bool) in
      self.muted = isMuted
    }

    Function("setSpeakerphone") { (enabled: Bool) in
      self.speakerEnabled = enabled
      self.applySpeakerRouting(enabled)
    }

    Function("playPcmBase64") { (base64: String) in
      guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
            data.count >= 2 else { return }

      self.audioQueue.async { [weak self] in
        guard let self = self,
              let eng = self.engine,
              let fmt = self.outFormat,
              let player = self.playerNode else { return }

        if !eng.isRunning {
          try? eng.start()
        }

        let frameCount = AVAudioFrameCount(data.count / 2)
        guard frameCount > 0,
              let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: frameCount),
              let dst = buf.floatChannelData?[0] else { return }
        buf.frameLength = frameCount

        // Convert little-endian 16-bit PCM into native Float32 for AVAudioEngine.mainMixerNode
        data.withUnsafeBytes { raw in
          let samples = raw.bindMemory(to: Int16.self)
          let count = min(Int(frameCount), samples.count)
          let scale: Float = 1.0 / 32768.0
          for i in 0..<count {
            dst[i] = Float(Int16(littleEndian: samples[i])) * scale
          }
        }

        player.scheduleBuffer(buf, completionHandler: nil)
        if !player.isPlaying {
          player.play()
        }
      }
    }

    Function("flushPlayback") {
      self.audioQueue.async { [weak self] in
        guard let self = self,
              let eng = self.engine,
              eng.isRunning,
              let player = self.playerNode else { return }
        player.stop()
        player.reset()
        player.play()
      }
    }

    OnDestroy {
      self.stopEngine()
    }
  }

  private func hasExternalAudioOutput(_ session: AVAudioSession) -> Bool {
    let externalPorts: Set<AVAudioSession.Port> = [
      .bluetoothHFP,
      .bluetoothA2DP,
      .bluetoothLE,
      .headphones,
      .usbAudio,
    ]
    return session.currentRoute.outputs.contains { externalPorts.contains($0.portType) }
  }

  private func applySpeakerRouting(_ enabled: Bool) {
    let session = AVAudioSession.sharedInstance()
    do {
      if enabled && !hasExternalAudioOutput(session) {
        try session.overrideOutputAudioPort(.speaker)
      } else {
        try session.overrideOutputAudioPort(.none)
      }
    } catch {
      // Ignore if Bluetooth or external route takes precedence
    }
  }

  private func ensureMicPermission(_ session: AVAudioSession) throws {
    switch session.recordPermission {
    case .granted:
      return
    case .denied:
      throw NSError(
        domain: "VekoAudio",
        code: 1,
        userInfo: [NSLocalizedDescriptionKey: "Microphone permission was denied. Enable it in Settings to talk to Veko."]
      )
    case .undetermined:
      let sem = DispatchSemaphore(value: 0)
      var granted = false
      session.requestRecordPermission { ok in
        granted = ok
        sem.signal()
      }
      sem.wait()
      if !granted {
        throw NSError(
          domain: "VekoAudio",
          code: 1,
          userInfo: [NSLocalizedDescriptionKey: "Microphone permission was denied. Enable it in Settings to talk to Veko."]
        )
      }
    @unknown default:
      return
    }
  }

  private func startEngine(inputRate: Double, outputRate: Double) throws {
    stopEngine()

    let session = AVAudioSession.sharedInstance()
    try ensureMicPermission(session)

    try session.setCategory(
      .playAndRecord,
      mode: .voiceChat,
      options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP]
    )
    try? session.setPreferredIOBufferDuration(0.02)
    try session.setActive(true)

    let eng = AVAudioEngine()
    let input = eng.inputNode
    let _ = eng.outputNode
    try? input.setVoiceProcessingEnabled(true)

    // Use native non-interleaved Float32 so AVAudioEngine.mainMixerNode plays reliably on iOS
    guard let outFmt = AVAudioFormat(
      commonFormat: .pcmFormatFloat32,
      sampleRate: outputRate,
      channels: 1,
      interleaved: false
    ) else {
      throw NSError(
        domain: "VekoAudio",
        code: 2,
        userInfo: [NSLocalizedDescriptionKey: "Could not create iOS output audio format."]
      )
    }

    let player = AVAudioPlayerNode()
    eng.attach(player)
    eng.connect(player, to: eng.mainMixerNode, format: outFmt)
    eng.mainMixerNode.outputVolume = 1.0
    player.volume = 1.0

    let inFmt = input.outputFormat(forBus: 0)
    guard inFmt.sampleRate > 0, inFmt.channelCount > 0 else {
      throw NSError(
        domain: "VekoAudio",
        code: 3,
        userInfo: [NSLocalizedDescriptionKey: "iOS microphone returned an invalid audio format. Please retry."]
      )
    }

    guard let targetFmt = AVAudioFormat(
      commonFormat: .pcmFormatInt16,
      sampleRate: inputRate,
      channels: 1,
      interleaved: true
    ),
    let converter = AVAudioConverter(from: inFmt, to: targetFmt) else {
      throw NSError(
        domain: "VekoAudio",
        code: 4,
        userInfo: [NSLocalizedDescriptionKey: "Could not create iOS audio converter."]
      )
    }

    input.installTap(onBus: 0, bufferSize: 2048, format: inFmt) { [weak self] buffer, _ in
      guard let self = self, !self.muted else { return }
      let ratio = inputRate / inFmt.sampleRate
      let outCap = AVAudioFrameCount(ceil(Double(buffer.frameLength) * ratio)) + 32
      guard outCap > 0,
            let outBuf = AVAudioPCMBuffer(pcmFormat: targetFmt, frameCapacity: outCap) else { return }

      var err: NSError?
      var consumed = false
      let status = converter.convert(to: outBuf, error: &err) { _, outStatus in
        if consumed {
          outStatus.pointee = .noDataNow
          return nil
        }
        consumed = true
        outStatus.pointee = .haveData
        return buffer
      }

      if status == .error || err != nil {
        converter.reset()
        return
      }

      if outBuf.frameLength > 0, let ch = outBuf.int16ChannelData?[0] {
        let count = Int(outBuf.frameLength)
        var sum: Double = 0
        for i in 0..<count {
          let v = Double(ch[i]) / 32768.0
          sum += v * v
        }
        let rms = sqrt(sum / Double(count))
        let data = Data(bytes: ch, count: count * 2)
        self.sendEvent("onAudioChunk", ["base64": data.base64EncodedString(), "rms": rms])
      }
    }

    eng.prepare()
    try eng.start()
    player.play()

    // Apply speaker routing AFTER eng.start() because VoiceProcessingIO resets the route on init
    applySpeakerRouting(self.speakerEnabled)

    self.audioQueue.sync {
      self.engine = eng
      self.playerNode = player
      self.outFormat = outFmt
    }
  }

  private func stopEngine() {
    self.audioQueue.sync {
      self.engine?.inputNode.removeTap(onBus: 0)
      self.playerNode?.stop()
      self.engine?.stop()
      self.engine = nil
      self.playerNode = nil
      self.outFormat = nil
    }
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
