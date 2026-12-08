"""Install the official Gradle wrapper used by Android Studio. Requires Python 3."""
import hashlib
import os
from pathlib import Path
import tempfile
from urllib.request import urlopen

ROOT=Path(__file__).resolve().parent.parent
VERSION="8.11.1"
SHA256="2db75c40782f5e8ba1fc278a5574bab070adccb2d21ca5a6e5ed840888448046"
URL="https://raw.githubusercontent.com/gradle/gradle/v"+VERSION+"/gradle/wrapper/gradle-wrapper.jar"


def main():
    jar=ROOT/"android"/"gradle"/"wrapper"/"gradle-wrapper.jar"
    if jar.exists() and hashlib.sha256(jar.read_bytes()).hexdigest()==SHA256:
        print("The Gradle wrapper is ready.")
        return
    with urlopen(URL,timeout=45) as response:
        data=response.read(160000)
    if hashlib.sha256(data).hexdigest()!=SHA256:
        raise SystemExit("The Gradle wrapper checksum did not match its published value.")
    jar.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=jar.parent,delete=False) as tmp:
        tmp.write(data)
        path=Path(tmp.name)
    os.replace(path,jar)
    print("The Gradle wrapper is ready. Open the android folder in Android Studio.")


if __name__=="__main__":
    main()

