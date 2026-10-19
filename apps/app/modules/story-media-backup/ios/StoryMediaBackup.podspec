Pod::Spec.new do |s|
  s.name           = 'StoryMediaBackup'
  s.version        = '1.0.0'
  s.summary        = 'Story media backup exclusion and read-back'
  s.description    = 'Local-only backup exclusion for synthetic Story recording validation.'
  s.author         = 'Family Story'
  s.homepage       = 'https://expo.dev'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '16.4' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.swift_version = '5.9'
  s.source_files = '**/*.swift'
end
