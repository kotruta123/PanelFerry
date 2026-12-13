"""Verify the signed Android installer and standard App Bundle with official tools."""
from pathlib import Path
import argparse
import os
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
    cli.add_argument("--version",default="2.11.10")
    cli.add_argument("--build",type=int,default=33)
    cli.add_argument("--signer",default=SIGNER,help="Expected SHA-256 of the authorized APK signing certificate")
    args=cli.parse_args()
    windows=os.name=="nt"
    version=command(args.build_tools/("aapt.exe" if windows else "aapt"),"dump","badging",args.apk)
    assert re.search(rf"package: name='studio\.panelferry\.reader' versionCode='{args.build}' versionName='{re.escape(args.version)}'",version)
    assert "sdkVersion:'28'" in version and "targetSdkVersion:'36'" in version
    signature=command(args.build_tools/("apksigner.bat" if windows else "apksigner"),"verify","--verbose","--print-certs",args.apk)
    assert args.signer.lower() in signature.lower() and "v2 scheme (APK Signature Scheme v2): true" in signature
    command(args.build_tools/("zipalign.exe" if windows else "zipalign"),"-c","-P","16","-v","4",args.apk)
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
