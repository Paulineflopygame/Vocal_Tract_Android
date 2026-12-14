#!/usr/bin/env bash
set -eo pipefail
pkg=io.github.paulineflopygame.tractolab
mkdir -p store-media/qa
adb devices
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell settings put system screen_off_timeout 1800000
adb shell svc power stayon true
adb shell wm size 1080x1920
adb shell wm density 400
adb shell cmd package resolve-activity --brief "$pkg"
adb logcat -c
if [[ $1 == 33 ]]; then
    adb shell am start -W -n "$pkg/.LabActivity"
    python3 tools/check-microphone.py
else
    adb shell am instrument -w -r -e class "$pkg.LabSmokeTest#nativeCapturePersistsAndSharesAReadableWav" \
      "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tr -d '\r' | tee store-media/qa/results.txt
    adb logcat -d -s TractoLab AudioRecord AndroidRuntime chromium > store-media/qa/logcat.txt
    adb exec-out screencap -p > store-media/qa/final.png
    grep -qE 'OK \(1 test\)' store-media/qa/results.txt
fi
