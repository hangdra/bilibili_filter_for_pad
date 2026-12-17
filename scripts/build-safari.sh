#!/usr/bin/env bash
# Rebuild the iOS Safari Web Extension Xcode project from the Chrome extension source.
# The Xcode project is generated from a clean staging copy so build artifacts are
# never copied into the extension bundle (and never recurse into safari-project).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STAGE="$ROOT/safari-build/extension"
PROJECT_DIR="$ROOT/safari-project"
PROJECT_FILE="$PROJECT_DIR/BiliFilter/BiliFilter.xcodeproj/project.xcproj"

# Free "Personal Team" signing identity. Override with DEVELOPMENT_TEAM=... if needed.
TEAM_ID="${DEVELOPMENT_TEAM:-FTLTSPQ3X3}"
APP_BUNDLE_ID="${APP_BUNDLE_ID:-com.hangliu.bilifilter.ipad}"
EXTENSION_BUNDLE_ID="${EXTENSION_BUNDLE_ID:-${APP_BUNDLE_ID}.Extension}"

rm -rf "$STAGE"
mkdir -p "$STAGE"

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
  cp -R "$ROOT/$item" "$STAGE/$item"
done

xcrun safari-web-extension-converter "$STAGE" \
  --project-location "$PROJECT_DIR" \
  --app-name BiliFilter \
  --bundle-identifier com.hangliu.bilifilter \
  --ios-only \
  --swift \
  --no-open \
  --no-prompt \
  --copy-resources \
  --force

# The converter writes the app id as <passed prefix>.<AppName> and the
# extension id as <passed id>.Extension. Patch both to the stable identifiers
# used for the installed app, and persist the development team so that
# `xcodebuild` and Xcode's Run button both work without manual setup.
python3 - "$PROJECT_FILE" "$APP_BUNDLE_ID" "$EXTENSION_BUNDLE_ID" "$TEAM_ID" <<'PY'
import re
import sys
from pathlib import Path

project_file, app_id, extension_id, team_id = sys.argv[1:]
path = Path(project_file)
text = path.read_text()

text, app_count = re.subn(
    r'"PRODUCT_BUNDLE_IDENTIFIER": "com\.hangliu\.BiliFilter"',
    '"PRODUCT_BUNDLE_IDENTIFIER": "%s"' % app_id,
    text,
)
text, extension_count = re.subn(
    r'"PRODUCT_BUNDLE_IDENTIFIER": "com\.hangliu\.bilifilter\.Extension"',
    '"PRODUCT_BUNDLE_IDENTIFIER": "%s"' % extension_id,
    text,
)
text, team_count = re.subn(
    r'"CODE_SIGN_STYLE": "Automatic",',
    '"CODE_SIGN_STYLE": "Automatic",\n        "DEVELOPMENT_TEAM": "%s",' % team_id,
    text,
)

if (app_count, extension_count, team_count) != (1, 1, 2):
    raise SystemExit(
        "Unexpected generated project layout "
        f"(app={app_count}, extension={extension_count}, team={team_count})"
    )

path.write_text(text)
PY

echo
echo "Xcode 工程已生成：$PROJECT_DIR/BiliFilter/BiliFilter.xcodeproj"
echo "Bundle ID: $APP_BUNDLE_ID"
echo "Development Team: $TEAM_ID"
