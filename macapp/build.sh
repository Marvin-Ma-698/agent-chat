#!/bin/zsh
# 编译并安装到 /Applications/群聊工作台.app。改了 main.swift 后重跑即可。
set -e
cd "${0:A:h}"
work=$(mktemp -d)
app="$work/群聊工作台.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$work/icon.iconset"
# 必须指定最低系统版本：编译工具可能比系统新，默认会编出当前系统打不开的程序
target="$(uname -m)-apple-macos13.0"
swiftc -O -swift-version 5 -target "$target" main.swift -o "$app/Contents/MacOS/AgentChat"
swiftc -swift-version 5 -target "$target" icon.swift -o "$work/mkicon"
"$work/mkicon" ../static/logo.svg "$work/icon.iconset"
iconutil -c icns "$work/icon.iconset" -o "$app/Contents/Resources/AppIcon.icns"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>群聊工作台</string>
<key>CFBundleIdentifier</key><string>local.agentchat.app</string>
<key>CFBundleExecutable</key><string>AgentChat</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>NSMicrophoneUsageDescription</key><string>用来录语音消息和语音转文字。</string>
<key>AgentChatHome</key><string>${PWD:h}</string>
<key>LSMinimumSystemVersion</key><string>13.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
codesign --force --sign - "$app"
rm -rf "/Applications/群聊工作台.app"
ditto "$app" "/Applications/群聊工作台.app"
rm -rf "$work"
echo "已安装到 /Applications/群聊工作台.app"
