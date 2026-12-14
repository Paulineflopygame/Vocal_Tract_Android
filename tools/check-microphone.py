"""Fresh-install Record test for the API 33 CI emulator. Never records on a physical phone."""
import io
import re
import subprocess
import time
import wave
import xml.etree.ElementTree as ET
from pathlib import Path

serial = subprocess.check_output(['adb', 'get-serialno'], text=True).strip()
assert serial.startswith('emulator-'), 'Only use the disposable emulator'
out = Path('store-media/qa')
out.mkdir(parents=True, exist_ok=True)

def adb(*args):
    return subprocess.check_output(['adb', '-s', serial, *args], timeout=20)

def find(step, match):
    deadline = time.monotonic() + 35
    scrolled = False
    while time.monotonic() < deadline:
        time.sleep(0.65)
        raw = adb('exec-out', 'uiautomator', 'dump', '/dev/tty').split(b'</hierarchy>')[0]
        if b'<hierarchy' not in raw:
            continue
        xml = raw[raw.index(b'<hierarchy'):] + b'</hierarchy>'
        (out / (step + '.xml')).write_bytes(xml)
        nodes = list(ET.fromstring(xml).iter('node'))
        for el in nodes:
            if el.get('enabled') == 'true' and match(el):
                print(step, el.get('text'), el.get('resource-id'), el.get('bounds'), flush=True)
                return el
        if not scrolled and time.monotonic() > deadline - 25 and any(node.get('scrollable') == 'true' for node in nodes):
            adb('shell', 'input', 'swipe', '480', '1450', '480', '1300', '300')
            scrolled = True
    raise AssertionError('Could not find ' + step)

def tap(node):
    x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
    adb('shell', 'input', 'tap', str((x1+x2)//2), str((y1+y2)//2))

def button(word):
    return lambda n: any(n.get(key, '').strip().startswith(word) for key in ('text', 'content-desc'))

def screenshot(name):
    (out / (name + '.png')).write_bytes(adb('exec-out', 'screencap', '-p'))

def files():
    return set(adb('shell', 'ls -1 /sdcard/Recordings/TractoLab/ 2>/dev/null || true').decode().splitlines())

try:
    before = files()
    record = lambda n: any(n.get(k, '').strip() == 'Record' for k in ('text','content-desc'))
    rec = find('01-record', record)
    tap(rec)
    tap(find('02-deny', lambda n: n.get('resource-id', '').endswith(':id/permission_deny_button')))
    find('03-permission-help', button('App settings'))
    screenshot('03-permission-help')
    # The controller can suppress WebView accessibility nodes after dismissal.
    # Record remains in the same row of this fixed, unscrolled test layout.
    tap(rec)
    tap(find('05-allow', lambda n: n.get('resource-id', '').endswith(':id/permission_allow_foreground_only_button')))
    time.sleep(2)
    screenshot('06-recording')
    # Use the lab's documented R shortcut to stop without relying on a changing timer label.
    adb('shell', 'input', 'keyevent', 'KEYCODE_R')
    for _ in range(25):
        time.sleep(.4)
        new = files() - before
        if any(f.startswith('TractoLab_') and f.endswith('.wav') for f in new):
            break
    name = next(f for f in new if re.fullmatch(r'TractoLab_[0-9_-]+[.]wav', f))
    data = adb('exec-out', 'cat', '/sdcard/Recordings/TractoLab/' + name)
    with wave.open(io.BytesIO(data), 'rb') as wav:
        assert wav.getnchannels() == 1 and wav.getsampwidth() == 2 and wav.getnframes() > 0
        print('Saved PCM WAV after denial and retry:', wav.getparams(), flush=True)
    time.sleep(2)
    screenshot('07-saved')
finally:
    (out / 'logcat.txt').write_bytes(adb('logcat', '-d', '-s', 'TractoLab', 'AudioRecord', 'AndroidRuntime'))
    screenshot('last-screen')
