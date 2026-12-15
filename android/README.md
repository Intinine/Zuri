# Zuri for Android

A native Kotlin and Compose app for the same lights, fans and Cast speakers as the desktop app. Everything stays on your Wi-Fi.

Lights (WiZ, Yeelight, LIFX, WLED, Hue bridges) answer only when asked, so the app searches when it opens with none saved, and whenever you press refresh. Atomberg fans announce themselves and appear on their own.

## Build

Needs JDK 17 or 21 (the Gradle version here doesn't run on 25) and the Android SDK, API 36.

```sh
cd android
./gradlew testDebugUnitTest assembleRelease
```

The release APK is signed with the builder's own debug key. A store release needs its own key.

Fonts are under the SIL Open Font License; see [FONTS-OFL.txt](FONTS-OFL.txt).
