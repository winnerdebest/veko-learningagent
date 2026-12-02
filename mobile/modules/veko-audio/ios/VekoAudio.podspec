Pod::Spec.new do |s|
  s.name           = 'VekoAudio'
  s.version        = '1.0.0'
  s.summary        = 'Full-duplex 16kHz/24kHz PCM audio engine for Veko'
  s.homepage       = 'https://veko.app'
  s.license        = 'MIT'
  s.author         = 'Veko'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
end
