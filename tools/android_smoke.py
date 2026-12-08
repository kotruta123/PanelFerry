"""Exercise the current Android reader UI on an isolated test device."""

import re
import subprocess
import time
import xml.etree.ElementTree as ET

APP = "studio.panelferry.reader"
WINDOW = "/data/local/tmp/panelferry-smoke.xml"


def adb(*args, timeout=35):
    return subprocess.check_output(
        ["adb", *args], text=True, stderr=subprocess.STDOUT, timeout=timeout
    )


def hierarchy():
    adb("shell", "uiautomator", "dump", WINDOW)
    return ET.fromstring(adb("shell", "cat", WINDOW))


def screen_size():
    return tuple(map(int, re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))[-1]))


def bounds(node):
    box = tuple(map(int, re.findall(r"\d+", node.get("bounds", ""))))
    if len(box) == 4 and box[0] < box[2] and box[1] < box[3]:
        return box
    return None


def matches(node, label):
    return label in (node.get("text"), node.get("content-desc"))


def find(root, label):
    boxes = (bounds(node) for node in root.iter("node") if matches(node, label))
    return next((box for box in boxes if box), None)


def swipe(up=True):
    width, height = screen_size()
    low, high = height * 79 // 100, height * 34 // 100
    start, end = (low, high) if up else (high, low)
    adb("shell", "input", "swipe", str(width // 2), str(start), str(width // 2), str(end), "360")


def locate(label, *, scroll=False, timeout=90):
    deadline = time.monotonic() + timeout
    steps = 0
    while time.monotonic() < deadline:
        try:
            root = hierarchy()
            box = find(root, label)
            if box:
                return box
            if scroll and steps < 10:
                swipe()
                steps += 1
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(0.5)
    raise AssertionError(f"Android did not show {label!r}")


def tap(label, **options):
    x1, y1, x2, y2 = locate(label, **options)
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def launch():
    adb("shell", "am", "start", "-W", "-n", APP + "/.ReaderActivity", timeout=120)


def check_account():
    tap("Settings")
    locate("Account", scroll=True)
    locate("Sign in", scroll=True)
    labels = [node.get(key, "") for node in hierarchy().iter("node")
              for key in ("text", "content-desc")]
    assert "Device owner sign-in" not in labels
    assert any("guest" in label.lower() for label in labels)


def smoke():
    launch()
    locate("Translate a page")
    locate("New original chapters", scroll=True)
    tap("Try the sample chapter", scroll=True)
    tap("Русский", scroll=True)
    locate("Последний паром")
    tap("Bookmark")
    tap("Shelf")
    tap("Bookmarks")
    locate("Последний паром")
    check_account()
    print("Android launch, release section, Russian sample, bookmark and single-account screen passed.")


if __name__ == "__main__":
    smoke()
