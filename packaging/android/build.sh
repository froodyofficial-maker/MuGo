#!/usr/bin/env bash
# Builds dist/MuGo-Android.apk from mugo/static/m (needs Node 20+, JDK 21 and the Android SDK).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; root="$here/../.."
cd "$here"
rm -rf www android && mkdir -p www
cp -r "$root/mugo/static/m/." www/
# shared with the desktop page
cp "$root"/mugo/static/{glass,effects,spatial,stretch}.js "$root/mugo/static/stretch-LICENSE.txt" www/
mkdir -p www/fonts && cp "$root"/mugo/static/fonts/{inter-latin-opsz-normal.woff2,inter-latin-ext-opsz-normal.woff2,Inter-LICENSE.txt} www/fonts/
npm install --no-audit --no-fund --silent
npx cap add android
# launcher icons (plain square PNGs; drop the adaptive-icon XML that would show the default icon)
for d in mdpi hdpi xhdpi xxhdpi xxxhdpi; do
  for n in ic_launcher ic_launcher_round ic_launcher_foreground; do cp "icons/$d.png" "android/app/src/main/res/mipmap-$d/$n.png"; done
done
rm -rf android/app/src/main/res/mipmap-anydpi-v26
# talk to MuGo on the PC over the home network (plain http on the LAN)
sed -i 's/<application/<application android:usesCleartextTraffic="true"/' android/app/src/main/AndroidManifest.xml
# YouTube search + downloads (yt-dlp) and saving edits (Android's AAC encoder)
cp native/*.java android/app/src/main/java/app/mugo/music/
sed -i 's/minSdkVersion = 23/minSdkVersion = 24/' android/variables.gradle
cat >> android/app/build.gradle <<GRADLE

android {
    defaultConfig { ndk { abiFilters ${ABIS:-"'arm64-v8a', 'armeabi-v7a'"} } }
    packagingOptions { jniLibs { useLegacyPackaging true } }   // yt-dlp's Python is started from the installed files
}
dependencies {
    implementation "io.github.junkfood02.youtubedl-android:library:0.18.1"
}
GRADLE
# version from CI
sed -i "s/versionCode [0-9]*/versionCode ${VERSION_CODE:-1}/; s/versionName \"[^\"]*\"/versionName \"${VERSION_NAME:-1.0}\"/" android/app/build.gradle
# one fixed signing key, so a new APK installs over the old one (keeps your synced songs)
mkdir -p ~/.android && cp debug.keystore ~/.android/debug.keystore
cd android
# Maven Central turns busy build machines away (HTTP 429): use Google's official mirror of it
cat > mirror.gradle <<'GRADLE'
def M = 'https://maven-central.storage-download.googleapis.com/maven2/'
def swap = { h -> h.all { r -> if (r instanceof MavenArtifactRepository && r.url.toString().contains('repo.maven.apache.org')) r.url = M } }
beforeSettings { s -> swap(s.pluginManagement.repositories) }
allprojects { buildscript { swap(repositories) }; swap(repositories) }
GRADLE
for i in 1 2 3; do ./gradlew --no-daemon -q -I mirror.gradle assembleDebug && break; [ $i = 3 ] && exit 1; echo "retrying ($i)"; sleep 30; done
mkdir -p "$root/dist" && cp app/build/outputs/apk/debug/app-debug.apk "$root/dist/MuGo-Android.apk"
ls -la "$root/dist/MuGo-Android.apk"
