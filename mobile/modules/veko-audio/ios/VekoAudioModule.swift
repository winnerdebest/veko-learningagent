import AVFoundation
import ExpoModulesCore

public class VekoAudioModule: Module {
  private let audioQueue = DispatchQueue(label: "com.veko.audio.engine", qos: .userInteractive)

  private var engine: AVAudioEngine?
  private var playerNode: AVAudioPlayerNode?
  private var outFormat: AVAudioFormat?
  private var configObserver: NSObjectProtocol?
  private var interruptionObserver: NSObjectProtocol?
  private var routeObserver: NSObjectProtocol?

  private var sessionGen: Int = 0
  private var isStarted = false
  private var muted = false
  private var speakerEnabled = true
  private var lastInputRate: Double = 16000
  private var lastOutputRate: Double = 24000
  private var playedFirstChunk = false
  private var capturedFirstChunk = false

  public func definition() -> ModuleDefinition {
    Name("VekoAudio")
    Events("onAudioChunk", "onAudioDebug")

    AsyncFunction("start") { (inputRate: Double, outputRate: Double) in
      try self.startEngine(inputRate: inputRate, outputRate: outputRate)
    }

    AsyncFunction("stop") {
      self.stopEngine()
    }

    Function("setMuted") { (isMuted: Bool) in
      self.audioQueue.async { [weak self] in
        self?.muted = isMuted
      }
    }

    Function("setSpeakerphone") { (enabled: Bool) in
      self.audioQueue.async { [weak self] in
        guard let self = self else { return }
        self.speakerEnabled = enabled
        guard self.isStarted else { return }
        let session = AVAudioSession.sharedInstance()
        self.applySpeakerRoutingLocked(enabled, session: session)
        // If iOS stopped the engine during the route override, rebuild cleanly
        if let eng = self.engine, !eng.isRunning {
          let gen = self.sessionGen
          self.rebuildEngineLocked(expectedGen: gen, reason: "speaker_toggle")
        }
      }
    }

    Function("playPcmBase64") { (base64: String) in
      guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
            data.count >= 2 else { return }

      self.audioQueue.async { [weak self] in
        guard let self = self, self.isStarted else { return }

        if self.engine == nil || self.playerNode == nil || self.outFormat == nil {
          return
        }

        if let eng = self.engine, !eng.isRunning {
          let gen = self.sessionGen
          self.rebuildEngineLocked(expectedGen: gen, reason: "play_while_stopped")
        }

        guard let eng = self.engine,
              eng.isRunning,
              let fmt = self.outFormat,
              let player = self.playerNode else {
          self.emitDebug("play_dropped_engine_not_running")
          return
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

        if !self.playedFirstChunk {
          self.playedFirstChunk = true
          let route = self.describeOutputs(AVAudioSession.sharedInstance())
          self.emitDebug(
            "first_play frames=\(frameCount) engRunning=\(eng.isRunning) playerPlaying=\(player.isPlaying) route=\(route)"
          )
        }
      }
    }

    Function("flushPlayback") {
      self.audioQueue.async { [weak self] in
        guard let self = self,
              self.isStarted,
              let eng = self.engine,
              let player = self.playerNode else { return }
        if eng.isRunning {
          // player.stop() discards all scheduled buffers cleanly without resetting the AudioUnit graph
          player.stop()
          player.play()
        } else {
          let gen = self.sessionGen
          self.rebuildEngineLocked(expectedGen: gen, reason: "flush_while_stopped")
        }
      }
    }

    OnDestroy {
      self.stopEngine()
    }
  }

  private func emitDebug(_ message: String) {
    self.sendEvent("onAudioDebug", ["message": message])
  }

  private func describeOutputs(_ session: AVAudioSession) -> String {
    let ports = session.currentRoute.outputs.map { $0.portType.rawValue }
    return ports.isEmpty ? "none" : ports.joined(separator: ",")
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

  private func applySpeakerRoutingLocked(_ enabled: Bool, session: AVAudioSession) {
    do {
      if enabled && !hasExternalAudioOutput(session) {
        try session.overrideOutputAudioPort(.speaker)
      } else {
        try session.overrideOutputAudioPort(.none)
      }
    } catch {
      emitDebug("speaker_route_err=\(error.localizedDescription)")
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

  private func removeObserversLocked() {
    if let obs = configObserver {
      NotificationCenter.default.removeObserver(obs)
      configObserver = nil
    }
    if let obs = interruptionObserver {
      NotificationCenter.default.removeObserver(obs)
      interruptionObserver = nil
    }
    if let obs = routeObserver {
      NotificationCenter.default.removeObserver(obs)
      routeObserver = nil
    }
  }

  private func teardownEngineLocked(deactivateSession: Bool) {
    removeObserversLocked()
    if let eng = self.engine {
      eng.inputNode.removeTap(onBus: 0)
      self.playerNode?.stop()
      eng.stop()
      eng.reset()
    }
    self.engine = nil
    self.playerNode = nil
    self.outFormat = nil
    if deactivateSession {
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
  }

  private func buildAndStartEngineLocked(inputRate: Double, outputRate: Double, gen: Int) throws {
    let session = AVAudioSession.sharedInstance()

    // Configure AVAudioSession & speaker route BEFORE starting AVAudioEngine
    // so VoiceProcessingIO boots directly on the target output route without triggering a config-change stall.
    try session.setCategory(
      .playAndRecord,
      mode: .voiceChat,
      options: [.defaultToSpeaker, .allowBluetooth]
    )
    try? session.setPreferredIOBufferDuration(0.02)
    try session.setActive(true)
    applySpeakerRoutingLocked(self.speakerEnabled, session: session)

    let eng = AVAudioEngine()
    let input = eng.inputNode
    let output = eng.outputNode
    try? input.setVoiceProcessingEnabled(true)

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
    eng.connect(eng.mainMixerNode, to: output, format: nil)
    eng.mainMixerNode.outputVolume = 1.0
    player.volume = 1.0

    var inFmt = input.outputFormat(forBus: 0)
    if inFmt.sampleRate <= 0 || inFmt.channelCount == 0 {
      inFmt = input.inputFormat(forBus: 0)
    }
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
      guard let self = self, self.isStarted, self.sessionGen == gen, !self.muted else { return }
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
        if !self.capturedFirstChunk {
          self.capturedFirstChunk = true
          self.emitDebug("first_mic frames=\(count) inRate=\(inFmt.sampleRate) ch=\(inFmt.channelCount)")
        }
        self.sendEvent("onAudioChunk", ["base64": data.base64EncodedString(), "rms": rms])
      }
    }

    eng.prepare()
    try eng.start()
    player.play()

    self.engine = eng
    self.playerNode = player
    self.outFormat = outFmt

    // Observe hardware config changes (e.g. AirPods / speaker route switches) and recover automatically
    self.configObserver = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange,
      object: eng,
      queue: nil
    ) { [weak self] _ in
      self?.audioQueue.async {
        guard let self = self, self.isStarted, self.sessionGen == gen else { return }
        self.rebuildEngineLocked(expectedGen: gen, reason: "config_change")
      }
    }

    // Observe iOS audio interruptions (phone calls, Siri, alarms) and resume when ended
    self.interruptionObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.interruptionNotification,
      object: session,
      queue: nil
    ) { [weak self] note in
      guard let info = note.userInfo,
            let typeVal = info[AVAudioSessionInterruptionTypeKey] as? UInt,
            let type = AVAudioSession.InterruptionType(rawValue: typeVal) else { return }
      self?.audioQueue.async {
        guard let self = self, self.isStarted, self.sessionGen == gen else { return }
        if type == .ended {
          self.rebuildEngineLocked(expectedGen: gen, reason: "interruption_ended")
        }
      }
    }

    // Observe audio route changes (headphones plugged/unplugged)
    self.routeObserver = NotificationCenter.default.addObserver(
      forName: AVAudioSession.routeChangeNotification,
      object: session,
      queue: nil
    ) { [weak self] note in
      guard let info = note.userInfo,
            let reasonVal = info[AVAudioSessionRouteChangeReasonKey] as? UInt,
            let reason = AVAudioSession.RouteChangeReason(rawValue: reasonVal) else { return }
      self?.audioQueue.async {
        guard let self = self, self.isStarted, self.sessionGen == gen else { return }
        if reason == .newDeviceAvailable || reason == .oldDeviceUnavailable {
          self.applySpeakerRoutingLocked(self.speakerEnabled, session: AVAudioSession.sharedInstance())
          if let currentEng = self.engine, !currentEng.isRunning {
            self.rebuildEngineLocked(expectedGen: gen, reason: "route_change_\(reason.rawValue)")
          }
        }
      }
    }

    let route = describeOutputs(session)
    emitDebug(
      "started gen=\(gen) in=\(inFmt.sampleRate)Hz/\(inFmt.channelCount)ch out=\(outputRate)Hz route=\(route) running=\(eng.isRunning)"
    )
  }

  private func rebuildEngineLocked(expectedGen: Int, reason: String) {
    guard isStarted, sessionGen == expectedGen else { return }
    emitDebug("rebuilding reason=\(reason) gen=\(expectedGen)")
    teardownEngineLocked(deactivateSession: false)
    do {
      try buildAndStartEngineLocked(
        inputRate: self.lastInputRate,
        outputRate: self.lastOutputRate,
        gen: expectedGen
      )
    } catch {
      emitDebug("rebuild_failed reason=\(reason) err=\(error.localizedDescription)")
    }
  }

  private func startEngine(inputRate: Double, outputRate: Double) throws {
    let session = AVAudioSession.sharedInstance()
    try ensureMicPermission(session)

    var thrownError: Error?
    self.audioQueue.sync {
      self.sessionGen += 1
      let gen = self.sessionGen
      self.isStarted = false
      self.playedFirstChunk = false
      self.capturedFirstChunk = false
      self.lastInputRate = inputRate
      self.lastOutputRate = outputRate

      self.teardownEngineLocked(deactivateSession: false)
      do {
        try self.buildAndStartEngineLocked(inputRate: inputRate, outputRate: outputRate, gen: gen)
        self.isStarted = true
      } catch {
        self.teardownEngineLocked(deactivateSession: false)
        self.emitDebug("start_failed err=\(error.localizedDescription)")
        thrownError = error
      }
    }

    if let err = thrownError {
      throw err
    }
  }

  private func stopEngine() {
    self.audioQueue.sync {
      self.sessionGen += 1
      self.isStarted = false
      self.playedFirstChunk = false
      self.capturedFirstChunk = false
      self.teardownEngineLocked(deactivateSession: true)
    }
  }
}
