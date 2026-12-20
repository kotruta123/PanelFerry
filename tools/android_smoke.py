"""Exercise the current Android reader UI on an isolated test device."""

import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APP = "studio.panelferry.reader"
WINDOW = "/data/local/tmp/panelferry-smoke.xml"


def adb(*args, timeout=35):
    return subprocess.check_output(
        ["adb", *args], encoding="utf-8", errors="replace", stderr=subprocess.STDOUT, timeout=timeout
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


def matches(node, label, prefix=False):
    values = (node.get("text", ""), node.get("content-desc", ""))
    return any(value.startswith(label) if prefix else value == label for value in values)


def find(root, label, *, button=False, prefix=False):
    nav = next((bounds(node) for node in root.iter("node") if matches(node, "Mobile navigation")), None)
    nav_labels = {"Reader", "Library", "Shelf", "Settings"}
    def visible_box(node):
        box = bounds(node)
        if box and nav and label not in nav_labels:
            if button and box[3] > nav[1]:
                return None
            box = (*box[:3], min(box[3], nav[1]))
            if box[3] - box[1] < 12:
                return None
        return box
    boxes = (visible_box(node) for node in root.iter("node") if matches(node, label, prefix)
             and (not button or node.get("class") == "android.widget.Button"))
    return next((box for box in boxes if box), None)


def swipe(up=True):
    width, height = screen_size()
    low, high = height * 79 // 100, height * 34 // 100
    start, end = (low, high) if up else (high, low)
    adb("shell", "input", "swipe", str(width // 2), str(start), str(width // 2), str(end), "360")


def locate(label, *, scroll=False, up=True, timeout=90, button=False, prefix=False):
    deadline = time.monotonic() + timeout
    steps = 0
    root = None
    while time.monotonic() < deadline:
        try:
            root = hierarchy()
            box = find(root, label, button=button, prefix=prefix)
            if box:
                return box
            if scroll and steps < 10:
                swipe(up)
                steps += 1
        except (subprocess.SubprocessError, ET.ParseError):
            pass
        time.sleep(0.5)
    visible = [node.get("text") or node.get("content-desc") for node in root.iter("node")
               if bounds(node) and (node.get("text") or node.get("content-desc"))] if root is not None else []
    raise AssertionError(f"Android did not show {label!r}. Visible controls: {visible[:35]}")


def tap(label, **options):
    x1, y1, x2, y2 = locate(label, **options)
    adb("shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def open_russian_sample():
    tap("Русский", scroll=True, button=True)
    # WebView can move the language buttons as the chapter preview finishes layout.
    # Retry only if the chooser is still on screen after the tap.
    time.sleep(0.5)
    if find(hierarchy(), "Choose and translate immediately"):
        tap("Русский", scroll=True, button=True)
    locate("Последний паром", prefix=True)


def launch():
    adb("shell", "am", "start", "-W", "-n", APP + "/.ReaderActivity", timeout=120)


def check_account():
    tap("Settings")
    locate("Quick guide", button=True)
    locate("Account", scroll=True)
    locate("Guest", scroll=True)
    locate("Sign in", scroll=True)
    labels = [node.get(key, "") for node in hierarchy().iter("node")
              for key in ("text", "content-desc")]
    assert "Device owner sign-in" not in labels
    assert "Admin dashboard" not in labels
    locate("Reading plan", scroll=True)
    locate("Free offline translation", scroll=True)
    tap("Sign in", button=True, scroll=True, up=False)
    locate("Sign in to Panel Ferry")
    locate("Email")
    locate("Password")


def smoke(upgrade=False):
    launch()
    if not upgrade:
        locate("Skip", button=True)
        tap("Skip", button=True)
    locate("Read manga in your language")
    locate("New original chapters", scroll=True)
    tap("Try the sample chapter", scroll=True, up=False)
    open_russian_sample()
    if not upgrade or not find(hierarchy(), "Remove bookmark"):
        tap("Bookmark")
    tap("Shelf")
    tap("Bookmarks")
    locate("Последний паром", prefix=True)
    check_account()
    print("Android", "upgrade" if upgrade else "quick guide",
          "release section, Russian sample, bookmark, guest plan and shared sign-in passed.")


if __name__ == "__main__":
    smoke("--upgrade" in sys.argv)
