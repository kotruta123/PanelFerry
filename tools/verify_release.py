"""Verify Android packages before publishing either a test build or a signed release."""
from pathlib import Path
import argparse
import os
import re
import struct
import subprocess
import zipfile

SIGNER = "ba80a17b4d03dfa8f0526942064c0615dd443b5df517371b8f8ad95651a0baf9"

def command(*args):
    return subprocess.run(map(str,args), check=True, stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True).stdout

def verify_native_libraries(package):
    # ZIP alignment alone cannot detect an incompatible prebuilt ML Kit library.
    # In ELF64, e_phoff, e_phentsize and e_phnum locate the program header table.
    for name in package.namelist():
        if not re.fullmatch(r"(?:base/)?lib/(?:arm64-v8a|x86_64)/[^/]+\.so", name):
            continue
        data = package.read(name)
        if not data.startswith(b"\x7fELF\x02\x01"):
            raise ValueError(f"{name} must be a little-endian 64-bit ELF file")
        offset, size, count = struct.unpack_from("<Q14xHH", data, 32)
        loads = 0
        for i in range(count):
            kind, _, file_offset, address, _, _, _, alignment = struct.unpack_from(
                "<IIQQQQQQ", data, offset + i * size)
            if kind != 1:  # PT_LOAD
                continue
            loads += 1
            if alignment < 16384 or (address - file_offset) % 16384:
                raise ValueError(f"{name} has a load segment incompatible with 16 KB pages")
        if not loads:
            raise ValueError(f"{name} has no loadable segments")

def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("apk",type=Path)
    cli.add_argument("bundle",type=Path)
    cli.add_argument("--build-tools",type=Path,required=True)
    cli.add_argument("--bundletool",type=Path)
    cli.add_argument("--test-packages", action="store_true",
                     help="Check a debug APK and unsigned CI bundle without requiring release signing")
    cli.add_argument("--ad-free", action="store_true", help="Reject advertising permissions, IDs and SDKs in test packages")
    cli.add_argument("--version",default="2.15.15")
    cli.add_argument("--build",type=int,default=64)
    cli.add_argument("--signer",default=SIGNER,help="Expected SHA-256 of the authorized APK signing certificate")
    args=cli.parse_args()
    if not args.test_packages and not args.bundletool:
        cli.error("--bundletool is required for signed release verification")
    windows=os.name=="nt"
    version=command(args.build_tools/("aapt.exe" if windows else "aapt"),"dump","badging",args.apk)
    assert re.search(rf"package: name='studio\.panelferry\.reader' versionCode='{args.build}' versionName='{re.escape(args.version)}'",version)
    assert "sdkVersion:'28'" in version and "targetSdkVersion:'36'" in version
    signature=command(args.build_tools/("apksigner.bat" if windows else "apksigner"),"verify","--verbose","--print-certs",args.apk)
    assert "v2 scheme (APK Signature Scheme v2): true" in signature
    if not args.test_packages:
        assert args.signer.lower() in signature.lower()
    command(args.build_tools/("zipalign.exe" if windows else "zipalign"),"-c","-P","16","-v","4",args.apk)
    if args.bundletool:
        command("java","-jar",args.bundletool,"validate",f"--bundle={args.bundle}")
        config=command("java","-jar",args.bundletool,"dump","config",f"--bundle={args.bundle}")
        assert "PAGE_ALIGNMENT_16K" in config
    if not args.test_packages:
        verification=command("jarsigner","-verify",args.bundle)
        assert "jar verified" in verification.lower()
    with zipfile.ZipFile(args.apk) as apk,zipfile.ZipFile(args.bundle) as aab:
        if args.ad_free:
            for package, manifest in [(apk, "AndroidManifest.xml"), (aab, "base/manifest/AndroidManifest.xml")]:
                xml = package.read(manifest).replace(b"\0", b"")
                for marker in (b"com.google.android.gms.permission.AD_ID", b"com.google.android.gms.ads.APPLICATION_ID"):
                    assert marker not in xml, (package.filename, marker)
                for name in package.namelist():
                    if name.endswith(".dex"):
                        dex = package.read(name)
                        for marker in (b"Lcom/google/android/libraries/ads/mobile/sdk/", b"Lcom/google/android/ump/", b"ca-app-pub-"):
                            assert marker not in dex, (package.filename, name, marker)
            print("Both packages exclude the ad ID permission, AdMob IDs, ad SDK and consent SDK.")
        assert not apk.testzip() and not aab.testzip()
        verify_native_libraries(apk)
        verify_native_libraries(aab)
        assert "lib/arm64-v8a/libtranslate_jni.so" in apk.namelist()
        assert "base/lib/x86_64/libtranslate_jni.so" in aab.namelist()
        for name in apk.namelist():
            if name.startswith("assets/") and not name.startswith("assets/dexopt/"):
                assert apk.read(name)==aab.read("base/"+name),name
        assert not any(name.endswith((".p12",".jks")) for name in apk.namelist()+aab.namelist())
    if args.test_packages:
        print("Verified test APK, 16 KB ZIP and native library alignment, and matching APK/AAB assets.")
    else:
        print("Verified package, update certificate, 16 KB alignment, bundle signature and assets.")

if __name__ == "__main__":
    main()
