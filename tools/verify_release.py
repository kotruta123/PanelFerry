"""Verify the signed Android installer and standard App Bundle with official tools."""
from pathlib import Path
import argparse
import re
import subprocess
import zipfile

SIGNER = "ba80a17b4d03dfa8f0526942064c0615dd443b5df517371b8f8ad95651a0baf9"

def command(*args):
    return subprocess.run(map(str,args), check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True).stdout

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("apk",type=Path)
    cli.add_argument("bundle",type=Path)
    cli.add_argument("--build-tools",type=Path,required=True)
    cli.add_argument("--bundletool",type=Path,required=True)
    args=cli.parse_args()
    version=command(args.build_tools/"aapt","dump","badging",args.apk)
    assert re.search(r"package: name='studio\.panelferry\.reader' versionCode='12' versionName='2\.8\.1'",version)
    assert "sdkVersion:'28'" in version and "targetSdkVersion:'36'" in version
    signature=command(args.build_tools/"apksigner","verify","--verbose","--print-certs",args.apk)
    assert SIGNER in signature and "v2 scheme (APK Signature Scheme v2): true" in signature
    command(args.build_tools/"zipalign","-c","-P","16","-v","4",args.apk)
    command("java","-jar",args.bundletool,"validate",f"--bundle={args.bundle}")
    verification=command("jarsigner","-verify",args.bundle)
    assert "jar verified" in verification.lower()
    with zipfile.ZipFile(args.apk) as apk,zipfile.ZipFile(args.bundle) as aab:
        assert not apk.testzip() and not aab.testzip()
        assert "lib/arm64-v8a/libtranslate_jni.so" in apk.namelist()
        assert "base/lib/x86_64/libtranslate_jni.so" in aab.namelist()
        for name in apk.namelist():
            if name.startswith("assets/") and not name.startswith("assets/dexopt/"):
                assert apk.read(name)==aab.read("base/"+name),name
        assert not any(name.endswith((".p12",".jks")) for name in apk.namelist()+aab.namelist())
    print("Verified package, update certificate, 16 KB alignment, bundle signature and assets.")

if __name__ == "__main__":
    main()
