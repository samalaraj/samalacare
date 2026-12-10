Pod::Spec.new do |s|
  s.name           = 'SamalaAi'
  s.version        = '0.1.0'
  s.summary        = 'SamalaCare on-phone AI (iPhone support comes in a later phase)'
  s.author         = 'SamalaCare'
  s.homepage       = 'https://example.invalid/samalacare'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
