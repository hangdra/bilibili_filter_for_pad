#!/usr/bin/env bash
# Sync the extension source into the Safari Xcode project, build it for the
# connected iPad, install it, and launch the shell app.
#
# Usage:
#   scripts/push-to-ipad.sh [device-udid]
#
# Environment:
#   IPAD_UDID      Device UDID when multiple iPads are connected.
#   APP_BUNDLE_ID  Override the installed app bundle id.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT_DIR="$ROOT/safari-project"
PROJECT_FILE="$PROJECT_DIR/BiliFilter/BiliFilter.xcodeproj"
APP_BUNDLE_ID="${APP_BUNDLE_ID:-com.hangliu.bilifilter.ipad}"
DERIVED_DATA="$ROOT/build/DerivedData"
APP_PATH="$DERIVED_DATA/Build/Products/Debug-iphoneos/BiliFilter.app"
RESOURCES_DIR="$PROJECT_DIR/BiliFilter/BiliFilter Extension/Resources"
STAGE_DIR="$ROOT/safari-build/extension"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  sed -n '2,10p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

for tool in xcodebuild xcrun python3; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "缺少命令：$tool（构建 iOS App 需要完整 Xcode）" >&2
    exit 1
  fi
done

if [[ ! -d "$PROJECT_FILE" ]]; then
  echo "找不到 Xcode 工程：$PROJECT_FILE" >&2
  echo "请先运行 scripts/build-safari.sh 生成工程。" >&2
  exit 1
fi

DEVICE="${1:-${IPAD_UDID:-}}"
DEVICE_NAME=""

if [[ -z "$DEVICE" ]]; then
  DEVICE_JSON="$TMP_DIR/devices.json"
  if ! xcrun devicectl list devices --json-output "$DEVICE_JSON" >/dev/null 2>&1; then
    echo "无法读取设备列表，请确认 Xcode 和 devicectl 可用。" >&2
    exit 1
  fi
  FOUND="$(python3 - "$DEVICE_JSON" <<'PY'
import json
import sys

try:
    with open(sys.argv[1], encoding="utf-8") as handle:
        data = json.load(handle)
except (OSError, ValueError) as error:
    print(f"无法解析设备列表：{error}", file=sys.stderr)
    sys.exit(1)

candidates = []
unpaired = []
for device in (data.get("result") or {}).get("devices") or []:
    properties = device.get("properties") or {}
    connection = properties.get("connection") or device.get("connectionProperties") or {}
    hardware = properties.get("hardware") or device.get("hardwareProperties") or {}
    state = properties.get("state") or device.get("deviceProperties") or {}
    family = hardware.get("productFamily") or hardware.get("deviceType") or ""
    if family != "iPad":
        continue
    udid = hardware.get("udid") or hardware.get("UDID") or device.get("identifier")
    if not udid:
        continue
    name = (
        state.get("name")
        or (device.get("deviceProperties") or {}).get("name")
        or udid
    )
    connected = connection.get("state") == "connected"
    paired = connection.get("pairingState") == "paired"
    if not connected and not paired:
        unpaired.append((udid, name))
        continue
    # Prefer a device whose CoreDevice tunnel is already up.
    candidates.append((0 if connected else 1, udid, name))

if not candidates:
    if unpaired:
        print("检测到尚未与 CoreDevice 配对的 iPad：", file=sys.stderr)
        for udid, name in unpaired:
            print(f"  {name} ({udid})", file=sys.stderr)
        print(
            "请先运行：xcrun devicectl manage pair --device <UDID>",
            file=sys.stderr,
        )
    else:
        print(
            "没有找到已连接的 iPad。请用数据线连接、解锁并信任这台 Mac。",
            file=sys.stderr,
        )
    sys.exit(1)

candidates.sort(key=lambda item: item[0])
if len(candidates) > 1:
    print("检测到多台 iPad，默认使用第一台；可用 IPAD_UDID 或参数指定：", file=sys.stderr)
    for _, udid, name in candidates:
        print(f"  {name} ({udid})", file=sys.stderr)

udid, name = candidates[0][1], candidates[0][2]
print(f"{udid}\t{name}")
PY
)" || exit 1
  IFS=$'\t' read -r DEVICE DEVICE_NAME <<< "$FOUND"
fi

if [[ -z "${DEVICE_NAME:-}" ]]; then
  DEVICE_NAME="$DEVICE"
fi

echo "目标设备：$DEVICE_NAME ($DEVICE)"

# Keep both the Safari converter staging dir and the Xcode project resources in
# sync with the root extension source.
for destination in "$STAGE_DIR" "$RESOURCES_DIR"; do
  mkdir -p "$destination"
  for item in \
    manifest.json \
    background.js \
    shared.js \
    content.js \
    content.css \
    popup.html \
    popup.css \
    popup.js \
    options.html \
    options.css \
    options.js \
    icons; do
    if [[ "$item" == "icons" ]]; then
      rm -rf "$destination/icons"
      cp -R "$ROOT/icons" "$destination/icons"
    else
      cp "$ROOT/$item" "$destination/$item"
    fi
  done
done
echo "[1/3] 扩展源码已同步"

echo "[2/3] 正在构建 Debug 版 App..."
BUILD_LOG="$TMP_DIR/build.log"
if ! xcodebuild \
  -project "$PROJECT_FILE" \
  -scheme BiliFilter \
  -configuration Debug \
  -destination "id=$DEVICE" \
  -derivedDataPath "$DERIVED_DATA" \
  -quiet \
  build >"$BUILD_LOG" 2>&1; then
  cat "$BUILD_LOG" >&2
  echo "构建失败，请查看上面的错误信息。" >&2
  exit 1
fi
grep -v "Supported platforms for the buildables in the current scheme is empty" "$BUILD_LOG" >&2 || true
echo "      构建成功"

echo "[3/3] 正在安装到 iPad 并启动壳 App..."
xcrun devicectl device install app --device "$DEVICE" "$APP_PATH"
if ! xcrun devicectl device process launch --device "$DEVICE" "$APP_BUNDLE_ID"; then
  echo "提示：安装成功，但自动启动壳 App 失败；请在 iPad 上手动打开一次 BiliFilter。" >&2
fi

echo "完成：已推送到 ${DEVICE_NAME}。请重新打开 Safari 并刷新 B 站页面。"
