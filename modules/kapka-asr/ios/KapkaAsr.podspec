Pod::Spec.new do |s|
  s.name           = 'KapkaAsr'
  s.version        = '1.0.0'
  s.summary        = 'On-device speech recognition for Kapka, built on tinyasr'
  s.author         = 'Kapka'
  s.homepage       = 'https://kapka.app'
  s.license        = 'GPL-3.0-or-later'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation'
  s.libraries = 'z'
  s.vendored_frameworks = 'TinyASR.xcframework'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '*.swift'
end
