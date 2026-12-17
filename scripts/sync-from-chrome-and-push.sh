#!/usr/bin/env bash
# Sync extension files from the Chrome extension checkout into this Safari/iPad
# port, adapt manifest.json for Safari, verify every permission is supported by
# iPad Safari, then build and install on the connected iPad.
#
# Usage:
#   scripts/sync-from-chrome-and-push.sh [device-udid]
#
# Environment:
#   CHROME_EXT_SOURCE  Chrome extension directory (default: ../bili_filter)
#   ALLOW_UNSUPPORTED_PERMISSIONS=1  Continue after unsupported permissions
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCE_DIR="${CHROME_EXT_SOURCE:-$ROOT/../bili_filter}"

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  sed -n '2,11p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  exit 0
fi

EXTENSION_ITEMS=(
  manifest.json
  background.js
  shared.js
  content.js
  content.css
  popup.html
  popup.css
  popup.js
  options.html
  options.css
  options.js
  icons
)

for tool in python3 diff cmp xcrun; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "缺少命令：$tool" >&2
    exit 1
  fi
done

if [[ ! -d "$SOURCE_DIR" ]]; then
  echo "找不到 Chrome 扩展目录：$SOURCE_DIR" >&2
  echo "可通过 CHROME_EXT_SOURCE=/path/to/bili_filter 指定。" >&2
  exit 1
fi

SOURCE_DIR="$(cd "$SOURCE_DIR" && pwd -P)"
ROOT_REAL="$(cd "$ROOT" && pwd -P)"
if [[ "$SOURCE_DIR" == "$ROOT_REAL" ]]; then
  echo "Chrome 扩展目录不能与本项目相同：$SOURCE_DIR" >&2
  exit 1
fi

missing=()
for item in "${EXTENSION_ITEMS[@]}"; do
  if [[ ! -e "$SOURCE_DIR/$item" ]]; then
    missing+=("$item")
  fi
done
if (( ${#missing[@]} > 0 )); then
  echo "源目录缺少以下扩展文件：${missing[*]}" >&2
  exit 1
fi
if [[ ! -d "$SOURCE_DIR/icons" ]]; then
  echo "源目录的 icons 不是目录：$SOURCE_DIR/icons" >&2
  exit 1
fi

echo "[1/5] 从 $SOURCE_DIR 同步扩展文件"
changed=()
unchanged=0
for item in "${EXTENSION_ITEMS[@]}"; do
  source_path="$SOURCE_DIR/$item"
  destination="$ROOT/$item"

  if [[ -d "$source_path" ]]; then
    if [[ -d "$destination" ]] && diff -rq "$source_path" "$destination" >/dev/null 2>&1; then
      unchanged=$((unchanged + 1))
      continue
    fi
    rm -rf "$destination"
    cp -R "$source_path" "$destination"
  else
    if [[ -f "$destination" ]] && cmp -s "$source_path" "$destination"; then
      unchanged=$((unchanged + 1))
      continue
    fi
    cp -f "$source_path" "$destination"
  fi
  changed+=("$item")
done

if (( ${#changed[@]} > 0 )); then
  echo "  已更新：${changed[*]}"
else
  echo "  扩展文件无变化"
fi
if (( unchanged > 0 )); then
  echo "  未变化：$unchanged 项"
fi

echo "[2/5] 适配 Safari manifest.json"
python3 - "$ROOT/manifest.json" <<'PY'
import json
import sys
from pathlib import Path

path = Path(sys.argv[1])
try:
    data = json.loads(path.read_text(encoding="utf-8"))
except (OSError, ValueError) as error:
    print(f"  manifest.json 解析失败：{error}", file=sys.stderr)
    sys.exit(1)

if not isinstance(data, dict):
    print("  manifest.json 顶层必须是对象", file=sys.stderr)
    sys.exit(1)

changes = []

# Chrome-only metadata: Safari either ignores it or rejects it.
for key in ("minimum_chrome_version", "update_url", "key"):
    if key in data:
        data.pop(key)
        changes.append(f"移除 Chrome 专用字段 {key}")

permissions = data.get("permissions")
if permissions is None:
    permissions = []
    data["permissions"] = permissions
elif not isinstance(permissions, list):
    print("  manifest.json 的 permissions 必须是数组", file=sys.stderr)
    sys.exit(1)

# Safari limits storage.local to 5 MB unless unlimitedStorage is requested.
if "unlimitedStorage" not in permissions:
    permissions.append("unlimitedStorage")
    changes.append("添加 unlimitedStorage（Safari 需要它解除 5 MB 存储上限）")

options_ui = data.get("options_ui")
if isinstance(options_ui, dict) and "open_in_tab" in options_ui:
    options_ui.pop("open_in_tab")
    changes.append("移除 options_ui.open_in_tab（与当前 iPad 移植保持一致）")

if changes:
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    for change in changes:
        print(f"  - {change}")
else:
    print("  manifest.json 无需适配")
PY

echo "[3/5] 检测 iPad Safari 扩展权限支持"
if ! python3 -u - "$ROOT/manifest.json" "${ALLOW_UNSUPPORTED_PERMISSIONS:-0}" <<'PY'
import json
import sys
from pathlib import Path

manifest_path = sys.argv[1]
allow_unsupported = sys.argv[2] == "1"

try:
    manifest = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
except (OSError, ValueError) as error:
    print(f"  无法读取 manifest.json：{error}", file=sys.stderr)
    sys.exit(1)

# API permissions accepted by WebKit's Safari web extension implementation.
# None means no special caveat for this extension.
safari_permissions = {
    "activeTab": None,
    "alarms": "需要 iPadOS 18.4 及以上；旧版本上定时任务不会运行",
    "clipboardWrite": "只支持写入剪贴板",
    "contextMenus": None,
    "cookies": "部分 cookies API 和事件在 Safari 不可用",
    "declarativeNetRequest": "需要较新 Safari，规则行为与 Chrome 有差异",
    "declarativeNetRequestFeedback": "需要较新 Safari",
    "declarativeNetRequestWithHostAccess": "需要较新 Safari，且需要主机授权",
    "menus": None,
    "nativeMessaging": "需要在原生 App 中实现消息处理器",
    "notifications": None,
    "scripting": "部分参数在 Safari 不支持",
    "storage": None,
    "tabs": "需要主机权限，部分 tabs API 在 iOS 不可用",
    "unlimitedStorage": None,
    "webNavigation": "部分事件在 Safari 不支持",
}

# Permissions present in WebKit but gated behind newer Safari/platform features.
feature_gated_permissions = {
    "bookmarks": "仅在部分较新 Safari 版本可用，iPad 上需要实测",
    "offscreen": "仅在部分较新 Safari 版本可用，iPad 上需要实测",
    "sidePanel": "仅在部分较新 Safari 版本可用，iPad 上需要实测",
}

unsupported_reasons = {
    "webRequest": "Apple 文档说明 iOS 上的 Safari 不支持 webRequest",
    "webRequestBlocking": "Safari 不支持阻塞式 webRequest",
    "downloads": "Safari 扩展没有 downloads API",
    "history": "Safari 扩展没有 history API",
    "idle": "Safari 扩展没有 idle API",
    "management": "Safari 扩展没有 management API",
    "identity": "Safari 扩展不支持 identity OAuth API",
    "geolocation": "Safari 扩展不支持 geolocation 权限",
}

errors = []
warnings = []
api_permissions = []
host_permissions = []

for key in ("permissions", "optional_permissions"):
    values = manifest.get(key)
    if values is None:
        continue
    if not isinstance(values, list):
        errors.append(f"manifest.json 的 {key} 必须是数组")
        continue
    for value in values:
        if not isinstance(value, str):
            errors.append(f"manifest.json 的 {key} 包含非字符串项")
            continue
        # MV2-style host patterns in permissions; MV3 should use host_permissions.
        if "://" in value or value == "<all_urls>":
            host_permissions.append(value)
        elif value not in api_permissions:
            api_permissions.append(value)

for key in ("host_permissions", "optional_host_permissions"):
    values = manifest.get(key)
    if values is None:
        continue
    if not isinstance(values, list):
        errors.append(f"manifest.json 的 {key} 必须是数组")
        continue
    for value in values:
        if isinstance(value, str):
            host_permissions.append(value)
        else:
            errors.append(f"manifest.json 的 {key} 包含非字符串项")

content_scripts = manifest.get("content_scripts")
if content_scripts is not None:
    if not isinstance(content_scripts, list):
        errors.append("manifest.json 的 content_scripts 必须是数组")
    else:
        for script in content_scripts:
            if not isinstance(script, dict):
                continue
            matches = script.get("matches")
            if isinstance(matches, list):
                for value in matches:
                    if isinstance(value, str):
                        host_permissions.append(value)

host_permissions = list(dict.fromkeys(host_permissions))

if api_permissions:
    print("  API 权限：" + ", ".join(api_permissions))
for permission in api_permissions:
    if permission in safari_permissions:
        note = safari_permissions[permission]
        if note:
            warnings.append(f"{permission}：{note}")
    elif permission in feature_gated_permissions:
        warnings.append(f"{permission}：{feature_gated_permissions[permission]}")
    else:
        reason = unsupported_reasons.get(
            permission, "不在 Safari 支持的权限列表中"
        )
        errors.append(f"{permission} — {reason}")

if host_permissions:
    print("  主机权限：" + ", ".join(host_permissions))
    for pattern in host_permissions:
        if pattern == "<all_urls>" or pattern in (
            "*://*/*",
            "http://*/*",
            "https://*/*",
        ):
            warnings.append(f"{pattern}：授予了所有站点访问权限，建议收窄")
        elif pattern.startswith("file://"):
            warnings.append(f"{pattern}：Safari 会忽略 file:// 权限")
        elif pattern.startswith(("chrome://", "edge://", "about:", "safari-web-extension://")):
            warnings.append(f"{pattern}：Safari 不支持该协议的主机权限")

for key in ("minimum_chrome_version", "update_url", "key"):
    if key in manifest:
        errors.append(f"{key} 是 Chrome 专用 manifest 字段")
if "devtools_page" in manifest:
    warnings.append("devtools_page：iPad Safari 不支持")

for warning in warnings:
    print(f"  [i] {warning}")

if host_permissions:
    print(
        "  提示：安装后需在 iPad 的 设置 → Safari → 扩展 → BiliFilter 中启用扩展，"
        "并授予上述站点的访问权限。"
    )

if errors:
    print("\n  以下权限/配置不被 iPad Safari 扩展支持：", file=sys.stderr)
    for error in errors:
        print(f"    [x] {error}", file=sys.stderr)
    if allow_unsupported:
        print(
            "  已设置 ALLOW_UNSUPPORTED_PERMISSIONS=1，继续构建与推送。",
            file=sys.stderr,
        )
        sys.exit(0)
    print(
        "  请移除不支持的权限，或设置 ALLOW_UNSUPPORTED_PERMISSIONS=1 强制继续。",
        file=sys.stderr,
    )
    sys.exit(1)

print("  权限检测通过。")
PY
then
  echo "权限检测未通过，已停止构建与推送。" >&2
  exit 1
fi

echo "[4/5] 检查 iPad 连接并完成必要配对"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

DEVICE_JSON="$TMP_DIR/devices.json"
TARGET_DEVICE="${1:-${IPAD_UDID:-}}"

print_connection_help() {
  cat >&2 <<'MSG'
请确认：
  - iPad 已亮屏、解锁，并已点击“信任此电脑”
  - 使用的数据线支持数据传输
  - iPad 的 设置 → 隐私与安全性 → 开发者模式 已开启
MSG
}

resolve_ipad() {
  if ! xcrun devicectl list devices --json-output "$DEVICE_JSON" >/dev/null 2>&1; then
    return 1
  fi
  python3 - "$DEVICE_JSON" "$TARGET_DEVICE" <<'PY'
import json
import sys

device_json, target = sys.argv[1:3]
try:
    with open(device_json, encoding="utf-8") as handle:
        data = json.load(handle)
except (OSError, ValueError) as error:
    print(f"无法解析设备列表：{error}", file=sys.stderr)
    sys.exit(1)


def device_info(device):
    properties = device.get("properties") or {}
    connection = (
        properties.get("connection")
        or device.get("connectionProperties")
        or {}
    )
    hardware = (
        properties.get("hardware")
        or device.get("hardwareProperties")
        or {}
    )
    state = (
        properties.get("state")
        or device.get("deviceProperties")
        or {}
    )
    family = hardware.get("productFamily") or hardware.get("deviceType") or ""
    udid = (
        hardware.get("udid")
        or hardware.get("UDID")
        or device.get("identifier")
        or ""
    )
    name = (
        state.get("name")
        or (device.get("deviceProperties") or {}).get("name")
        or udid
    )
    return {
        "family": family,
        "udid": udid,
        "identifier": device.get("identifier") or "",
        "name": name,
        "connection_state": connection.get("state") or "",
        "pairing_state": connection.get("pairingState") or "",
    }


devices = [
    device_info(device)
    for device in ((data.get("result") or {}).get("devices") or [])
]
ipads = [device for device in devices if device["family"] == "iPad"]

if target:
    matches = [
        device
        for device in devices
        if target in (
            device["udid"],
            device["identifier"],
            device["name"],
        )
    ]
    if not matches:
        print(f"ABSENT\t{target}")
        sys.exit(0)
    chosen = matches[0]
    if chosen["connection_state"] == "connected":
        status = "CONNECTED"
    elif chosen["pairing_state"] == "paired":
        status = "PAIRED"
    else:
        status = "PAIR"
else:
    connected = [
        device for device in ipads
        if device["connection_state"] == "connected"
    ]
    paired = [
        device for device in ipads
        if device["connection_state"] != "connected"
        and device["pairing_state"] == "paired"
    ]
    unpaired = [
        device for device in ipads
        if device["pairing_state"] != "paired"
    ]
    if connected:
        chosen = connected[0]
        status = "CONNECTED"
    elif paired:
        chosen = paired[0]
        status = "PAIRED"
    elif unpaired:
        chosen = unpaired[0]
        status = "PAIR"
    else:
        print("NONE\t\t")
        sys.exit(0)

print(f'{status}\t{chosen["udid"]}\t{chosen["name"]}')
PY
}

if ! DECISION="$(resolve_ipad)"; then
  echo "无法读取设备列表，请确认 Xcode 和 devicectl 可用。" >&2
  exit 1
fi
IFS=$'\t' read -r STATUS DEVICE_UDID DEVICE_NAME <<< "$DECISION"

case "$STATUS" in
  CONNECTED)
    echo "  使用已连接的 iPad：$DEVICE_NAME ($DEVICE_UDID)"
    ;;
  PAIRED)
    echo "  iPad $DEVICE_NAME ($DEVICE_UDID) 已配对，当前未建立连接，将直接尝试构建。"
    ;;
  PAIR)
    echo "  iPad $DEVICE_NAME ($DEVICE_UDID) 尚未与这台 Mac 完成开发配对，正在执行："
    echo "    xcrun devicectl manage pair --device $DEVICE_UDID"
    if ! xcrun devicectl --timeout 60 manage pair --device "$DEVICE_UDID"; then
      echo "开发配对失败。" >&2
      print_connection_help
      exit 1
    fi
    PAIRED=0
    for _ in {1..15}; do
      sleep 1
      if ! DECISION="$(resolve_ipad)"; then
        echo "读取设备列表失败，请确认 Xcode 和 devicectl 可用。" >&2
        exit 1
      fi
      IFS=$'\t' read -r STATUS DEVICE_UDID DEVICE_NAME <<< "$DECISION"
      if [[ "$STATUS" == "CONNECTED" || "$STATUS" == "PAIRED" ]]; then
        PAIRED=1
        break
      fi
    done
    if (( PAIRED == 0 )); then
      echo "开发配对后，设备仍未进入可构建状态。" >&2
      print_connection_help
      exit 1
    fi
    if [[ "$STATUS" == "CONNECTED" ]]; then
      echo "  已连接：$DEVICE_NAME ($DEVICE_UDID)"
    else
      echo "  已完成开发配对：$DEVICE_NAME ($DEVICE_UDID)"
    fi
    ;;
  ABSENT)
    echo "找不到指定设备：$DEVICE_UDID" >&2
    echo "当前设备列表：" >&2
    xcrun devicectl list devices >&2 || true
    exit 1
    ;;
  NONE)
    echo "没有找到 iPad。请先用数据线连接 iPad。" >&2
    print_connection_help
    exit 1
    ;;
  *)
    echo "无法判断 iPad 连接状态：$DECISION" >&2
    exit 1
    ;;
esac

echo "[5/5] 构建并推送到 iPad"
"$ROOT/scripts/push-to-ipad.sh" "$@"
