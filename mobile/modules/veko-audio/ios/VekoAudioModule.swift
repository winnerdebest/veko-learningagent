import AVFoundation
import ExpoModulesCore

public class VekoAudioModule: Module {
  private let audioQueue = DispatchQueue(label: "com.veko.audio.engine", qos: .userInteractive)

  private var engine: AVAudioEngine?
  private var playerNode: AVAudioPlayerNode?
  private var outFormat: AVAudioFormat?
  private var sampleEngine: AVAudioEngine?
  private var samplePlayer: AVAudioPlayerNode?
  private var sampleGen: Int = 0
  private var configObserver: NSObjectProtocol?
  private var interruptionObserver: NSObjectProtocol?
  private var routeObserver: NSObjectProtocol?
  private var pendingConfigWork: DispatchWorkItem?

  private var sessionGen: Int = 0
  private var isStarted = false
  private var muted = false
  private var speakerEnabled = true
  private var lastInputRate: Double = 16000
  private var lastOutputRate: Double = 24000
  private var playedFirstChunk = false
  private var capturedFirstChunk = false

  // Real physical speaker playback tracking (via .dataPlayedBack) for iOS loudspeaker echo shield
  private var pendingPlayBuffers: Int = 0
  private var playbackGen: Int = 0
  private var lastPlaybackEndedAt: CFTimeInterval = 0
  private var isReportingPlaying = false
  private var usingLoudspeaker = true
  private let speakerEchoTailSec: CFTimeInterval = 0.30

  public func definition() -> ModuleDefinition {
    Name("VekoAudio")
    Events("onAudioChunk", "onAudioDebug", "onPlaybackState", "onSamplePlaybackEnd")

    AsyncFunction("start") { (inputRate: Double, outputRate: Double) in
      try self.startEngine(inputRate: inputRate, outputRate: outputRate)
    }

    AsyncFunction("stop") {
      self.stopEngine()
    }

    AsyncFunction("playSamplePcmBase64") { (base64: String, sampleRate: Double) in
      try self.playSample(base64: base64, sampleRate: sampleRate)
    }

    AsyncFunction("stopSample") {
      self.stopSample()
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
        self.scheduleEngineRecoveryLocked(expectedGen: self.sessionGen, reason: "speaker_toggle", delaySec: 0.15)
      }
    }

    Function("playPcmBase64") { (base64: String) in
      guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
            data.count >= 2 else { return }

      self.audioQueue.async { [weak self] in
        guard let self = self, self.isStarted else { return }

        guard let eng = self.engine,
              let fmt = self.outFormat,
              let player = self.playerNode else { return }

        if !eng.isRunning {
          do {
            try self.restartExistingEngineLocked(gen: self.sessionGen, reason: "play_while_stopped")
          } catch {
            self.emitDebug("play_restart_failed err=\(error.localizedDescription)")
            return
          }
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

        let currentPlayGen = self.playbackGen
        let currentSessionGen = self.sessionGen
        self.pendingPlayBuffers += 1
        self.updatePlayingStateLocked(true)

        player.scheduleBuffer(buf, completionCallbackType: .dataPlayedBack) { [weak self] _ in
          self?.audioQueue.async {
            guard let self = self,
                  self.sessionGen == currentSessionGen,
                  self.playbackGen == currentPlayGen else { return }
            self.pendingPlayBuffers = max(0, self.pendingPlayBuffers - 1)
            if self.pendingPlayBuffers == 0 {
              self.lastPlaybackEndedAt = CACurrentMediaTime()
              self.updatePlayingStateLocked(false)
            }
          }
        }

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
        // Advance playbackGen so any in-flight .dataPlayedBack callbacks from flushed buffers are ignored,
        // and immediately clear the speaker echo shield so user speech streams through in <10ms.
        self.playbackGen += 1
        self.pendingPlayBuffers = 0
        self.lastPlaybackEndedAt = 0
        self.updatePlayingStateLocked(false)

        if eng.isRunning {
          player.stop()
          player.play()
        } else {
          try? self.restartExistingEngineLocked(gen: self.sessionGen, reason: "flush_while_stopped")
        }
      }
    }

    OnDestroy {
      self.stopSample()
      self.stopEngine()
    }
  }

  private func emitDebug(_ message: String) {
    self.sendEvent("onAudioDebug", ["message": message])
  }

  private func updatePlayingStateLocked(_ playing: Bool) {
    guard self.isReportingPlaying != playing else { return }
    self.isReportingPlaying = playing
    self.sendEvent("onPlaybackState", ["playing": playing])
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

  private func refreshRouteFlagsLocked(_ session: AVAudioSession) {
    self.usingLoudspeaker = session.currentRoute.outputs.contains { $0.portType == .builtInSpeaker }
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
    refreshRouteFlagsLocked(session)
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
    pendingConfigWork?.cancel()
    pendingConfigWork = nil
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
    playbackGen += 1
    pendingPlayBuffers = 0
    lastPlaybackEndedAt = 0
    updatePlayingStateLocked(false)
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

  private func installInputTapLocked(eng: AVAudioEngine, inputRate: Double, gen: Int) throws -> AVAudioFormat {
    let input = eng.inputNode
    input.removeTap(onBus: 0)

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

      // Full-duplex hardware VPIO AEC (matching Android) so the student can interrupt naturally by voice.
      // We also attach real physical playback state (isPlaying + loudspeaker) so JS can tune any
      // optional loudspeaker echo handling live over Metro without native rebuilds.
      let isPhysicallyPlaying =
        self.pendingPlayBuffers > 0
        || (self.lastPlaybackEndedAt > 0 && (CACurrentMediaTime() - self.lastPlaybackEndedAt) < self.speakerEchoTailSec)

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
        self.sendEvent("onAudioChunk", [
          "base64": data.base64EncodedString(),
          "rms": rms,
          "isPlaying": isPhysicallyPlaying,
          "loudspeaker": self.usingLoudspeaker,
        ])
      }
    }

    return inFmt
  }

  /// Restarts the EXISTING AVAudioEngine in place without calling session.setCategory()
  /// or re-instantiating AVAudioEngine (prevents infinite AVAudioEngineConfigurationChange loops).
  private func restartExistingEngineLocked(gen: Int, reason: String) throws {
    guard isStarted, sessionGen == gen,
          let eng = self.engine,
          let player = self.playerNode,
          let outFmt = self.outFormat else { return }

    if eng.isRunning {
      return
    }

    emitDebug("recovering_existing_engine reason=\(reason) gen=\(gen)")
    eng.connect(player, to: eng.mainMixerNode, format: outFmt)
    eng.connect(eng.mainMixerNode, to: eng.outputNode, format: nil)
    let inFmt = try installInputTapLocked(eng: eng, inputRate: self.lastInputRate, gen: gen)

    eng.prepare()
    try eng.start()
    player.play()
    refreshRouteFlagsLocked(AVAudioSession.sharedInstance())

    let route = describeOutputs(AVAudioSession.sharedInstance())
    emitDebug(
      "recovered reason=\(reason) in=\(inFmt.sampleRate)Hz/\(inFmt.channelCount)ch route=\(route) running=\(eng.isRunning)"
    )
  }

  private func scheduleEngineRecoveryLocked(expectedGen: Int, reason: String, delaySec: TimeInterval) {
    pendingConfigWork?.cancel()
    let work = DispatchWorkItem { [weak self] in
      guard let self = self, self.isStarted, self.sessionGen == expectedGen else { return }
      guard let eng = self.engine else { return }
      if !eng.isRunning {
        do {
          try self.restartExistingEngineLocked(gen: expectedGen, reason: reason)
        } catch {
          self.emitDebug("recover_failed reason=\(reason) err=\(error.localizedDescription)")
        }
      }
    }
    pendingConfigWork = work
    audioQueue.asyncAfter(deadline: .now() + delaySec, execute: work)
  }

  private func buildAndStartEngineLocked(inputRate: Double, outputRate: Double, gen: Int) throws {
    let session = AVAudioSession.sharedInstance()

    // Configure AVAudioSession ONCE per session start (defaultToSpeaker routes VPIO straight to speaker
    // without needing overrideOutputAudioPort on initial startup, preventing spurious config-change loops).
    let options: AVAudioSession.CategoryOptions = self.speakerEnabled
      ? [.defaultToSpeaker, .allowBluetooth]
      : [.allowBluetooth]
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: options)
    try? session.setPreferredIOBufferDuration(0.02)
    try session.setActive(true)

    let eng = AVAudioEngine()
    let input = eng.inputNode
    let output = eng.outputNode

    // Enable hardware VoiceProcessingIO (AEC + NS + AGC) on BOTH input and output nodes
    try? input.setVoiceProcessingEnabled(true)
    try? output.setVoiceProcessingEnabled(true)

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

    let inFmt = try installInputTapLocked(eng: eng, inputRate: inputRate, gen: gen)

    eng.prepare()
    try eng.start()
    player.play()
    refreshRouteFlagsLocked(session)

    self.engine = eng
    self.playerNode = player
    self.outFormat = outFmt

    // Debounced in-place recovery if hardware configuration changes (e.g. AirPods plugged/unplugged)
    self.configObserver = NotificationCenter.default.addObserver(
      forName: .AVAudioEngineConfigurationChange,
      object: eng,
      queue: nil
    ) { [weak self] _ in
      self?.audioQueue.async {
        guard let self = self, self.isStarted, self.sessionGen == gen else { return }
        self.scheduleEngineRecoveryLocked(expectedGen: gen, reason: "config_change", delaySec: 0.25)
      }
    }

    // Resume cleanly after iOS interruptions (calls, alarms, Siri)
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
          try? AVAudioSession.sharedInstance().setActive(true)
          self.scheduleEngineRecoveryLocked(expectedGen: gen, reason: "interruption_ended", delaySec: 0.20)
        }
      }
    }

    // Respect headphones/AirPods plug & unplug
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
          self.scheduleEngineRecoveryLocked(expectedGen: gen, reason: "route_change", delaySec: 0.25)
        }
      }
    }

    let route = describeOutputs(session)
    emitDebug(
      "started gen=\(gen) in=\(inFmt.sampleRate)Hz/\(inFmt.channelCount)ch out=\(outputRate)Hz route=\(route) running=\(eng.isRunning)"
    )
  }

  private func stopSampleLocked(deactivateSession: Bool) {
    sampleGen += 1
    if let p = samplePlayer {
      p.stop()
    }
    if let eng = sampleEngine {
      eng.stop()
      eng.reset()
    }
    samplePlayer = nil
    sampleEngine = nil
    if deactivateSession && !self.isStarted {
      try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
  }

  /// Playback-only clip player (NO capture session, NO microphone permission).
  /// Uses .playback + .spokenAudio so bundled tutor previews play even when iOS Silent Mode is enabled.
  private func playSample(base64: String, sampleRate: Double) throws {
    guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
          data.count >= 2 else {
      return
    }
    let rate = sampleRate > 0 ? sampleRate : 16000.0
    var thrownError: Error?

    self.audioQueue.sync {
      self.stopSampleLocked(deactivateSession: false)
      self.sampleGen += 1
      let myGen = self.sampleGen

      do {
        if !self.isStarted {
          let session = AVAudioSession.sharedInstance()
          try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
          try session.setActive(true)
        }

        let eng = AVAudioEngine()
        let player = AVAudioPlayerNode()
        guard let fmt = AVAudioFormat(
          commonFormat: .pcmFormatFloat32,
          sampleRate: rate,
          channels: 1,
          interleaved: false
        ) else {
          throw NSError(
            domain: "VekoAudio",
            code: 5,
            userInfo: [NSLocalizedDescriptionKey: "Could not create iOS sample playback format."]
          )
        }

        let frameCount = AVAudioFrameCount(data.count / 2)
        guard frameCount > 0,
              let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: frameCount),
              let dst = buf.floatChannelData?[0] else {
          return
        }
        buf.frameLength = frameCount
        data.withUnsafeBytes { raw in
          let samples = raw.bindMemory(to: Int16.self)
          let count = min(Int(frameCount), samples.count)
          let scale: Float = 1.0 / 32768.0
          for i in 0..<count {
            dst[i] = Float(Int16(littleEndian: samples[i])) * scale
          }
        }

        eng.attach(player)
        eng.connect(player, to: eng.mainMixerNode, format: fmt)
        eng.connect(eng.mainMixerNode, to: eng.outputNode, format: nil)
        eng.mainMixerNode.outputVolume = 1.0
        player.volume = 1.0

        eng.prepare()
        try eng.start()

        self.sampleEngine = eng
        self.samplePlayer = player

        player.scheduleBuffer(buf, completionCallbackType: .dataPlayedBack) { [weak self] _ in
          self?.audioQueue.async {
            guard let self = self, self.sampleGen == myGen else { return }
            self.stopSampleLocked(deactivateSession: true)
            self.sendEvent("onSamplePlaybackEnd", ["finished": true])
          }
        }
        player.play()
      } catch {
        self.stopSampleLocked(deactivateSession: true)
        thrownError = error
      }
    }

    if let err = thrownError {
      throw err
    }
  }

  private func stopSample() {
    self.audioQueue.sync {
      self.stopSampleLocked(deactivateSession: true)
    }
  }

  private func startEngine(inputRate: Double, outputRate: Double) throws {
    let session = AVAudioSession.sharedInstance()
    try ensureMicPermission(session)

    var thrownError: Error?
    self.audioQueue.sync {
      // Tear down any preview sample player BEFORE configuring .playAndRecord for a live call
      self.stopSampleLocked(deactivateSession: false)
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
