require 'json'
package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))
Pod::Spec.new do |s|
  s.name             = 'MediCareAlarmKit'
  s.version          = package['version']
  s.summary          = package['description']
  s.description      = package['description']
  s.license          = { :type => 'MIT' }
  s.author           = 'MediCare AI'
  s.homepage         = 'https://github.com/thaogiang0405/MediCareAI-v2'
  s.platforms        = { :ios => '16.4' }
  s.swift_version    = '5.9'
  s.source           = { git: '' }
  s.static_framework = true
  s.dependency       'ExpoModulesCore'
  s.source_files     = '*.swift'
  # The framework is newer than the app's fallback iOS deployment target.
  s.weak_frameworks  = 'AlarmKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
