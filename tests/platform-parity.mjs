import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const android=read("android/app/build.gradle");
const iosProject=read("ios/PanelFerry.xcodeproj/project.pbxproj");
const iosApp=read("ios/PanelFerry/App.swift");
const pages=read("tools/build_pages.mjs");
const readerIndex=read("reader/index.html");
const version=android.match(/versionName\s+'([^']+)'/)?.[1];
const build=android.match(/versionCode\s+(\d+)/)?.[1];
const iosVersions=[...iosProject.matchAll(/MARKETING_VERSION\s*=\s*([^;]+);/g)].map(match=>match[1]);
const iosBuilds=[...iosProject.matchAll(/CURRENT_PROJECT_VERSION\s*=\s*([^;]+);/g)].map(match=>match[1]);

assert.ok(version&&build,"Android version metadata must be present.");
assert.deepEqual(iosVersions,[version,version],"iOS Debug and Release versions must match Android.");
assert.deepEqual(iosBuilds,[build,build],"iOS Debug and Release build numbers must match Android.");
const verifier=read("tools/verify_release.py");
assert.ok(verifier.includes('--version",default="'+version+'"')&&verifier.includes('--build",type=int,default='+build+')'),
  "Release package verification must use the same version and build as both native apps.");
assert.ok(read("store/RELEASE.md").includes("Panel Ferry "+version+" (build "+build+")"),"The release guide must identify the matching packages.");
assert.match(android,/assets\.srcDirs\s*=\s*\['\.\.\/\.\.\/reader'\]/,"Android packages the shared reader source.");
assert.match(iosProject,/path\s*=\s*"\.\.\/reader";\s*sourceTree\s*=\s*"<group>"/,"iOS includes the shared reader folder.");
assert.match(iosApp,/appendingPathComponent\("reader",isDirectory:true\)/,"iOS loads the shared reader folder at runtime.");
assert.match(pages,/fs\.cp\(reader,destination,\{recursive:true\}\)/,"The web build copies that same reader source.");
assert.match(readerIndex,/<script src="reader-tools\.js"><\/script>/,"All platforms load the saved translation tools from the shared reader folder.");
assert.ok(readerIndex.includes('<script src="chapter-sync.js"></script>'),"All platforms load private chapter sync.");
assert.match(read("android/app/src/main/java/studio/panelferry/reader/ReaderActivity.java"),/endsWith\("\.svg"\)\) return "image\/svg\+xml"/);
assert.match(iosApp,/"svg":"image\/svg\+xml"/);
assert.match(read("reader/assets/ferry-hero.svg"),/viewBox="0 0 720 520"/);

console.log("Android, iOS and web builds share the reader source and matching native version metadata.");
