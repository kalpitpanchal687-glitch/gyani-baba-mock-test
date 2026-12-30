#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="/home/antigravity/GyaniBabaMockTest"
SDK_DIR="/opt/android-sdk"
BUILD_TOOLS="${SDK_DIR}/build-tools/35.0.0"
PLATFORM_JAR="${SDK_DIR}/platforms/android-35/android.jar"
KOTLIN_COMPILER_JAR="/usr/share/gradle/lib/kotlin-compiler-embeddable-1.9.22.jar"
KOTLIN_STDLIB_JAR="/usr/share/gradle/lib/kotlin-stdlib-1.9.22.jar"
KOTLIN_REFLECT_JAR="/usr/share/gradle/lib/kotlin-reflect-1.9.22.jar"
KOTLIN_SCRIPT_JAR="/usr/share/gradle/lib/kotlin-script-runtime-1.9.22.jar"

SRC_MAIN="${PROJECT_DIR}/app/src/main"
BUILD_DIR="${PROJECT_DIR}/build"
DIST_DIR="${PROJECT_DIR}/dist"
KEYSTORE="${PROJECT_DIR}/gyanibaba-debug.jks"

echo "==> Cleaning build directory..."
rm -rf "${BUILD_DIR}" "${DIST_DIR}"
mkdir -p "${BUILD_DIR}/compiled_res" "${BUILD_DIR}/gen" "${BUILD_DIR}/classes" "${BUILD_DIR}/dex" "${DIST_DIR}"

echo "==> [0/7] Bundling self-contained assets/index.html for rock-solid offline WebView..."
STAGED_ASSETS="${BUILD_DIR}/staged_assets"
mkdir -p "${STAGED_ASSETS}"
python3 - <<'PYEOF'
import base64, os
src = "/home/antigravity/GyaniBabaMockTest/app/src/main/assets"
dst = "/home/antigravity/GyaniBabaMockTest/build/staged_assets"
css = open(os.path.join(src, "styles.css"), encoding="utf-8").read()
parser_js = open(os.path.join(src, "parser.js"), encoding="utf-8").read()
seed_js = open(os.path.join(src, "seed.js"), encoding="utf-8").read()
app_js = open(os.path.join(src, "app.js"), encoding="utf-8").read()
logo_b64 = base64.b64encode(open(os.path.join(src, "logo.png"), "rb").read()).decode("ascii")
logo_uri = "data:image/png;base64," + logo_b64
app_js = app_js.replace(': "logo.png";', ': "' + logo_uri + '";')

# Prevent </script> issues inside inline JS if any exist
html = f"""<!DOCTYPE html>
<html lang="gu">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#071A2F" />
  <title>Gyani Baba</title>
  <style>
{css}
  </style>
  <script>
    window.addEventListener("error", function(ev) {{
      var r = document.getElementById("app");
      if (r && !r.innerHTML.trim()) {{
        r.style.cssText = "padding:24px;color:#FFE08A;background:#071A2F;min-height:100vh;font-family:sans-serif;";
        r.textContent = "Gyani Baba Error: " + (ev.message || "Unknown JS error");
      }}
    }});
  </script>
</head>
<body>
  <div id="app" class="app-root dark-surface"></div>
  <input id="fallback-file-input" type="file" accept=".txt,.pdf" style="display:none" />
  <script>
{parser_js}
  </script>
  <script>
{seed_js}
  </script>
  <script>
{app_js}
  </script>
</body>
</html>
"""
with open(os.path.join(dst, "index.html"), "w", encoding="utf-8") as f:
    f.write(html)
print("Bundled self-contained index.html:", os.path.getsize(os.path.join(dst, "index.html")), "bytes")
PYEOF

echo "==> [1/7] Compiling Android resources with aapt2..."
"${BUILD_TOOLS}/aapt2" compile \
  --dir "${SRC_MAIN}/res" \
  -o "${BUILD_DIR}/compiled_res/resources.zip"

echo "==> [2/7] Linking resources & assets with aapt2..."
"${BUILD_TOOLS}/aapt2" link \
  -I "${PLATFORM_JAR}" \
  --manifest "${SRC_MAIN}/AndroidManifest.xml" \
  --java "${BUILD_DIR}/gen" \
  -A "${STAGED_ASSETS}" \
  --min-sdk-version 24 \
  --target-sdk-version 35 \
  --version-code 8 \
  --version-name "1.0.7" \
  -o "${BUILD_DIR}/unaligned.apk" \
  "${BUILD_DIR}/compiled_res/resources.zip" \
  --auto-add-overlay

echo "==> [3/7] Compiling generated R.java..."
find "${BUILD_DIR}/gen" -name "*.java" > "${BUILD_DIR}/java_sources.txt"
javac -source 8 -target 8 -bootclasspath "${PLATFORM_JAR}" \
  -d "${BUILD_DIR}/classes" \
  @"${BUILD_DIR}/java_sources.txt"

echo "==> [4/7] Compiling Kotlin sources (LegacyGujaratiConverter, GeminiPdfOcr, PdfTextExtractor, MainActivity)..."
java -cp "${KOTLIN_COMPILER_JAR}:${KOTLIN_STDLIB_JAR}:${KOTLIN_REFLECT_JAR}:${KOTLIN_SCRIPT_JAR}:/usr/share/gradle/lib/trove4j-1.0.20200330.jar:/usr/share/gradle/lib/annotations-24.0.1.jar" \
  org.jetbrains.kotlin.cli.jvm.K2JVMCompiler \
  -no-stdlib \
  -jvm-target 11 \
  -cp "${PLATFORM_JAR}:${BUILD_DIR}/classes:${KOTLIN_STDLIB_JAR}" \
  -d "${BUILD_DIR}/classes" \
  "${SRC_MAIN}/kotlin/com/gyanibaba/mocktest/LegacyGujaratiConverter.kt" \
  "${SRC_MAIN}/kotlin/com/gyanibaba/mocktest/GeminiPdfOcr.kt" \
  "${SRC_MAIN}/kotlin/com/gyanibaba/mocktest/PdfTextExtractor.kt" \
  "${SRC_MAIN}/kotlin/com/gyanibaba/mocktest/MainActivity.kt"

echo "==> [5/7] Dexing classes + kotlin-stdlib with d8..."
"${BUILD_TOOLS}/d8" \
  --release \
  --min-api 24 \
  --lib "${PLATFORM_JAR}" \
  --output "${BUILD_DIR}/dex" \
  $(find "${BUILD_DIR}/classes" -name "*.class") \
  "${KOTLIN_STDLIB_JAR}"

echo "==> [6/7] Adding classes.dex to APK & zipaligning..."
cp "${BUILD_DIR}/unaligned.apk" "${BUILD_DIR}/with_dex.apk"
(
  python3 -c "
import zipfile
with zipfile.ZipFile('${BUILD_DIR}/with_dex.apk', 'a', compression=zipfile.ZIP_DEFLATED) as z:
    z.write('${BUILD_DIR}/dex/classes.dex', 'classes.dex')
"
)
"${BUILD_TOOLS}/zipalign" -f -p 4 \
  "${BUILD_DIR}/with_dex.apk" \
  "${BUILD_DIR}/aligned.apk"

echo "==> [7/7] Signing APK with apksigner (v1 + v2 + v3)..."
if [ ! -f "${KEYSTORE}" ]; then
  keytool -genkeypair -v \
    -keystore "${KEYSTORE}" \
    -storepass gyanibaba123 \
    -keypass gyanibaba123 \
    -alias gyanibaba \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=Gyani Baba, OU=Education, O=Gyani Baba, L=Gujarat, ST=Gujarat, C=IN"
fi

"${BUILD_TOOLS}/apksigner" sign \
  --v1-signing-enabled true \
  --v2-signing-enabled true \
  --v3-signing-enabled true \
  --ks "${KEYSTORE}" \
  --ks-pass pass:gyanibaba123 \
  --key-pass pass:gyanibaba123 \
  --ks-key-alias gyanibaba \
  --out "${DIST_DIR}/GyaniBaba-MockTest.apk" \
  "${BUILD_DIR}/aligned.apk"

echo "==> Verifying APK..."
"${BUILD_TOOLS}/apksigner" verify --verbose "${DIST_DIR}/GyaniBaba-MockTest.apk" | head -n 20
ls -lh "${DIST_DIR}/GyaniBaba-MockTest.apk"
