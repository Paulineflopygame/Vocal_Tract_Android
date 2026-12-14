#!/usr/bin/env bash
set -euo pipefail
pkg=io.github.paulineflopygame.tractolab
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb shell settings put system font_scale 1.0
adb shell settings put system accelerometer_rotation 0
adb shell settings put global sysui_demo_allowed 1
adb shell am broadcast -a com.android.systemui.demo -e command enter
adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 1010
adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false
adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4 -e fully true
adb shell am broadcast -a com.android.systemui.demo -e command network -e mobile show -e datatype lte -e level 4 -e fully true
adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false
adb shell settings put system screen_off_timeout 1800000
adb shell svc power stayon true

for device in phone tablet7 tablet10; do
  case "$device" in
    phone)   density=400; rotation=0; width=1080; height=1920 ;;
    tablet7) density=270; rotation=0; width=1080; height=1920 ;;
    tablet10) density=220; rotation=1; width=1920; height=1080 ;;
  esac
  adb shell wm size 1080x1920
  adb shell wm density "$density"
  adb shell wm user-rotation lock "$rotation"
  adb shell settings put system user_rotation "$rotation"
  sleep 3
  for locale in es en; do
    folder="store-media/$device/$locale"
    mkdir -p "$folder"
    adb shell am instrument -w -r -e class "$pkg.StoreCaptureTest#captureStoreMedia" \
      -e storeLocale "$locale" -e storeDevice "$device" -e storeWidth "$width" -e storeHeight "$height" \
      "$pkg.test/androidx.test.runner.AndroidJUnitRunner" | tr -d '\r' | tee "$RUNNER_TEMP/tractolab-capture.log"
    for shot in 01-model 02-profile 03-timeline 04-spectrum 05-recordings; do
      adb exec-out run-as "$pkg" cat "files/store-media/$device/$locale/$shot.png" > "$folder/$shot.png"
      file "$folder/$shot.png" | grep -q "PNG image data"
    done
    if [[ "$device" == tablet10 ]]; then
      adb pull "/sdcard/Download/TractoLab-$locale.mp4" "$folder/preview.mp4"
    fi
    grep -qE 'OK \(1 test\)' "$RUNNER_TEMP/tractolab-capture.log"
  done
done

# Exercise the system permission dialog on this disposable emulator, independently of pre-granted tests.
adb shell wm user-rotation lock 0
adb shell settings put system user_rotation 0
adb shell wm density 400
adb shell am force-stop "$pkg"
adb logcat -c
adb shell am start -W -n "$pkg/.LabActivity"
python3 tools/check-microphone.py
