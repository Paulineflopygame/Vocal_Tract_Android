# TractoLab for Android

English · [Español](README.md)

Record a vowel, open an audio file or play the built-in demo to see how pitch, formants and a 3D vocal tract model change over time. The app includes the Vocal Tract Lab engine and works offline. Microphone takes are saved on your device as uncompressed WAV files. Imported audio is analyzed in memory.

The [privacy policy](app/src/main/assets/privacy/README.md#english) is also available offline under **Guide → Privacy policy**.

## Language

By default TractoLab follows the first supported language on the phone and refreshes it when you return from Settings. Tap the globe marked **EN** or **ES** in the top bar to choose **English**, **Español** or **Device language**. Switching keeps the current audio, playhead and view. Android 13 and later also expose the choice in the system’s app language settings. English is used when neither supported language is in the device language list.

## Using the lab

- Tap **Record** to grant microphone access and start a take. The timer starts when the first samples arrive. Recording stops when you tap **Stop**, leave the app or reach 20 seconds. If you denied the permission, tap **App settings** in the message to enable it. If Android has muted the microphone, check the device’s Mic access tile.
- Open **Recordings** to reopen any take for playback and analysis, or tap **Share** to send the original WAV with the Android share sheet. New WAVs appear in **Files → Recordings → TractoLab** on Android 12+ and **Music → TractoLab** on Android 8–11. Older Music files stay in place and remain in the list. Android 8–9 asks once for optional storage access. If Android rejects the Recordings folder, TractoLab tries Music, then private storage. Each row shows the actual location. Use **Save a copy** before uninstalling to keep those private files. Short and silent takes are saved too.
- **Open audio** uses the Android file picker. The first 20 seconds are analyzed. WAV, MP3, M4A, OGG and FLAC support depends on the installed Android System WebView codecs.
- **Demo** plays five synthesized vowels followed by nasal sounds. You can loop playback and choose 1×, ½×, ¼× or ⅒× speed.
- Drag the model to rotate. Use two fingers to zoom or pan. Choose X-ray, sagittal or tract-only views, or switch between head, profile and larynx cameras.
- Touch or drag the waveform and spectrogram to scrub. Pinch the timeline to zoom and pan. Use **−10 ms** and **+10 ms** to compare nearby moments, and **Fit all** to show the full recording.
- The charts show the vocal folds in slow motion, the spectrum with its envelope and harmonics, the tract area and an F1–F2 vowel chart. Open **Guide** for an explanation.

The model estimates tract shape from sound. Different tongue positions and tract shapes can produce similar sounds. The fold animation follows the measured pitch and level.

## Build and install

Open the project in Android Studio or use the Gradle wrapper. Builds use JDK 17, Android SDK Platform 36 and Build Tools 35.0.0. The app runs on Android 8.0 (API 26) and later with an up-to-date Android System WebView.

| Task | Linux or macOS | Windows PowerShell |
| --- | --- | --- |
| Build a debug APK | `./gradlew assembleDebug` | `.\gradlew.bat assembleDebug` |
| Build the unsigned release app bundle | `./gradlew :app:bundleRelease` | `.\gradlew.bat :app:bundleRelease` |
| Install on a connected device | `./gradlew installDebug` | `.\gradlew.bat installDebug` |
| Run Android tests | `./gradlew connectedDebugAndroidTest` | `.\gradlew.bat connectedDebugAndroidTest` |

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. Run the signal-processing tests with `node --test tests/signal.test.cjs` (Node.js 20+). The Android workflow also builds the APK and runs the tests in an emulator.

## Test through Google Play

1. Open a successful [Android workflow run](https://github.com/Paulineflopygame/Vocal_Tract_Android/actions/workflows/android.yml). Under **Artifacts**, download **TractoLab-Google-Play** and extract the ZIP on Windows.
2. With JDK 17 or 21 installed, double-click `Sign-TractoLab.cmd`. On the first upload, choose a password and back up `%USERPROFILE%\.tractolab\play-upload.p12`. If you already registered an upload key for TractoLab, use the existing keystore and alias as described in the [signing guide](google-play/README.md).
3. In Play Console, open **TractoLab → Testing → Internal testing → Create new release** and upload **`TractoLab-for-Play.aab`** from the extracted folder.

For a local build, Gradle writes the unsigned bundle to `app/build/outputs/bundle/release/app-release.aab`. The [signing guide](google-play/README.md) also covers local builds, macOS/Linux and automated signing in GitHub Actions.

## Credits

The upstream Vocal Tract Lab supplies the signal processing, procedural WebGL anatomy and synthesized demo under MIT. The launcher icon, interface vectors, translations and Android integration are project source under MIT. The app uses the Android microphone, storage and sharing APIs locally. The device supplies the WebView and fonts. Users choose when and where to share their recordings.

Version 1.2 replaces the upstream detector weights. The upstream author fitted those weights on the NLTK TIMIT sample, which NLTK lists under CC BY-NC-SA 3.0. This release generates its own weights entirely from synthesized speech. Run `node tools/generate-nasal-model.cjs` to reproduce the MIT-licensed model. It estimates /m/, /n/ and /ŋ/. Its accuracy on human speech has not been established.

The app includes the full licence texts under **Guide → Open-source licences**. [Upstream revision](https://github.com/chiranjeevi-sagi/vocal-tract-lab/tree/e46e3bca0383676f8e76a459cda023e514e04a70) · [MIT licence](LICENSE) · [Component and asset notices](app/src/main/assets/NOTICES.txt) · [NLTK dataset licences](https://github.com/nltk/nltk_data/blob/gh-pages/DATASET-LICENSES.md)
