# Baut das CentPilot-Widget (WidgetKit) in das per „npx cap add ios“ erzeugte iOS-Projekt ein.
# Aufruf (nach cap add/sync, auf einem Mac): ruby tools/add-ios-widget.rb   (braucht: gem install xcodeproj)
# Quelle: native/ios-widget/. Das iOS-Projekt selbst liegt nicht im Repo.
require 'xcodeproj'
require 'fileutils'

root = File.expand_path('..', __dir__)
src = File.join(root, 'native/ios-widget')
ios = File.join(root, 'native/ios/App')
proj = Xcodeproj::Project.open(File.join(ios, 'App.xcodeproj'))
app = proj.targets.find { |t| t.name == 'App' } or abort 'Ziel „App“ fehlt'
abort 'Widget ist schon eingebaut' if proj.targets.any? { |t| t.name == 'CentPilotWidget' }
bundle = app.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] || 'de.centpilot.dev'
version = app.build_configurations.first.build_settings['MARKETING_VERSION'] || '1.0'
build = app.build_configurations.first.build_settings['CURRENT_PROJECT_VERSION'] || '1'

# 1) App: Plugin, eigener Start-Controller, gemeinsamer Speicher
app_dir = File.join(ios, 'App')
%w[WidgetBridge.swift CPViewController.swift App.entitlements].each { |f| FileUtils.cp(File.join(src, 'App', f), app_dir) }
FileUtils.cp(File.join(src, 'Shared/CPGroup.swift'), app_dir)
app_group = proj.main_group['App'] or abort 'Gruppe „App“ fehlt'
refs = %w[WidgetBridge.swift CPViewController.swift CPGroup.swift].map { |f| app_group.new_reference(f) }
app.add_file_references(refs)
app_group.new_reference('App.entitlements')
app.add_system_framework('WidgetKit')
app.build_configurations.each { |c| c.build_settings['CODE_SIGN_ENTITLEMENTS'] = 'App/App.entitlements' }

sb = File.join(app_dir, 'Base.lproj/Main.storyboard')
xml = File.read(sb)
abort 'Main.storyboard: CAPBridgeViewController nicht gefunden' unless xml.include?('customClass="CAPBridgeViewController"')
xml = xml.sub(/customClass="CAPBridgeViewController" customModule="Capacitor"( customModuleProvider="target")?/, 'customClass="CPViewController" customModule="App" customModuleProvider="target"')
File.write(sb, xml)

# Link-Schema für Widget-Tasten: centpilot-dev://heute, centpilot-dev://add
plist_path = File.join(app_dir, 'Info.plist')
plist = Xcodeproj::Plist.read_from_path(plist_path)
plist['CFBundleURLTypes'] = (plist['CFBundleURLTypes'] || []) + [{ 'CFBundleURLName' => bundle, 'CFBundleURLSchemes' => ['centpilot-dev'] }]
Xcodeproj::Plist.write_to_path(plist, plist_path)

# 2) Widget-Erweiterung
w_dir = File.join(ios, 'CentPilotWidget')
FileUtils.mkdir_p(w_dir)
Dir[File.join(src, 'CentPilotWidget/*')].each { |f| FileUtils.cp(f, w_dir) }
FileUtils.cp(File.join(src, 'Shared/CPGroup.swift'), w_dir)
w = proj.new_target(:app_extension, 'CentPilotWidget', :ios, '14.0', nil, :swift)
wg = proj.main_group.new_group('CentPilotWidget', 'CentPilotWidget')
w.add_file_references(%w[CentPilotWidget.swift CPGroup.swift].map { |f| wg.new_reference(f) })
wg.new_reference('Info.plist')
wg.new_reference('CentPilotWidget.entitlements')
w.add_system_framework(%w[WidgetKit SwiftUI])
w.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = bundle + '.widget'
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = 'CentPilotWidget/Info.plist'
  s['CODE_SIGN_ENTITLEMENTS'] = 'CentPilotWidget/CentPilotWidget.entitlements'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '14.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['SKIP_INSTALL'] = 'YES'
  s['MARKETING_VERSION'] = version
  s['CURRENT_PROJECT_VERSION'] = build
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
end
app.add_dependency(w)
embed = app.new_copy_files_build_phase('Embed App Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
bf = embed.add_file_reference(w.product_reference, true)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
proj.save
puts "iOS-Widget eingebaut (#{bundle}.widget, App Group group.de.centpilot.dev)"
