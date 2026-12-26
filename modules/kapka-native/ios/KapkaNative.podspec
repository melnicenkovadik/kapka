Pod::Spec.new do |s|
  s.name           = 'KapkaNative'
  s.version        = '1.0.0'
  s.summary        = 'On-device OCR, translation and language model access for Kapka'
  s.author         = 'Kapka'
  s.homepage       = 'https://kapka.app'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision', 'UIKit', 'SwiftUI', 'NaturalLanguage', 'Network'
  s.weak_frameworks = 'FoundationModels', 'Translation'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
