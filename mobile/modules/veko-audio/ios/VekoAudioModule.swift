import AVFoundation
import ExpoModulesCore

public class VekoAudioModule: Module {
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
      guard let data = Data(base64Encoded: base64),
            let fmt = self.outFormat,
            let player = self.playerNode else { return }
      let frameCount = AVAudioFrameCount(data.count / 2)
      guard frameCount > 0,
            let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: frameCount) else { return }
      buf.frameLength = frameCount
      data.withUnsafeBytes { raw in
        if let src = raw.bindMemory(to: Int16.self).baseAddress,
           let dst = buf.int16ChannelData?[0] {
          dst.update(from: src, count: Int(frameCount))
        }
      }
      player.scheduleBuffer(buf, completionHandler: nil)
      if !player.isPlaying { player.play() }
    }

    Function("flushPlayback") {
      self.playerNode?.stop()
      self.playerNode?.play()
    }
  }

  private func applySpeakerRouting(_ enabled: Bool) {
    let session = AVAudioSession.sharedInstance()
    do {
      try session.overrideOutputAudioPort(enabled ? .speaker : .none)
    } catch {
      // Ignore if Bluetooth or external route takes precedence
    }
  }

  private func startEngine(inputRate: Double, outputRate: Double) throws {
    stopEngine()
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(
      .playAndRecord,
      mode: .voiceChat,
      options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP]
    )
    try session.setActive(true)
    applySpeakerRouting(self.speakerEnabled)

    let eng = AVAudioEngine()
    let input = eng.inputNode
    try? input.setVoiceProcessingEnabled(true)

    let player = AVAudioPlayerNode()
    eng.attach(player)
    let outFmt = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: outputRate, channels: 1, interleaved: true)!
    eng.connect(player, to: eng.mainMixerNode, format: outFmt)

    let inFmt = input.outputFormat(forBus: 0)
    let targetFmt = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: inputRate, channels: 1, interleaved: true)!
    let converter = AVAudioConverter(from: inFmt, to: targetFmt)

    input.installTap(onBus: 0, bufferSize: 2048, format: inFmt) { [weak self] buffer, _ in
      guard let self = self, !self.muted, let conv = converter else { return }
      let ratio = inputRate / inFmt.sampleRate
      let outCap = AVAudioFrameCount(Double(buffer.frameLength) * ratio) + 16
      guard let outBuf = AVAudioPCMBuffer(pcmFormat: targetFmt, frameCapacity: outCap) else { return }
      var err: NSError?
      var consumed = false
      conv.convert(to: outBuf, error: &err) { _, outStatus in
        if consumed {
          outStatus.pointee = .noDataNow
          return nil
        }
        consumed = true
        outStatus.pointee = .haveData
        return buffer
      }
      if err == nil, outBuf.frameLength > 0, let ch = outBuf.int16ChannelData?[0] {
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

    try eng.start()
    player.play()
    self.engine = eng
    self.playerNode = player
    self.outFormat = outFmt
  }

  private func stopEngine() {
    engine?.inputNode.removeTap(onBus: 0)
    playerNode?.stop()
    engine?.stop()
    engine = nil
    playerNode = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
