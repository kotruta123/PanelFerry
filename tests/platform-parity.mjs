import assert from "node:assert/strict";
import fs from "node:fs";

const read=path=>fs.readFileSync(new URL("../"+path,import.meta.url),"utf8");
const android=read("android/app/build.gradle");
const pages=read("tools/build_pages.mjs");
const readerIndex=read("reader/index.html");
const version=android.match(/versionName\s+'([^']+)'/)?.[1];
const build=android.match(/versionCode\s+(\d+)/)?.[1];

assert.ok(version&&build,"Android version metadata must be present.");
const verifier=read("tools/verify_release.py");
assert.ok(verifier.includes('--version",default="'+version+'"')&&verifier.includes('--build",type=int,default='+build+')'),
  "Release package verification must use the same version and build as Android.");
const release=read("store/RELEASE.md");
assert.ok(release.includes("Panel Ferry "+version+" (build "+build+")"),"The release guide must identify the matching packages.");
assert.ok(read("README.md").includes("Panel Ferry "+version+" targets Android (build "+build+")"),"README must identify the current release.");
assert.ok(read("store/GOOGLE-PLAY.md").includes("Build "+version+" ("+build+")"),"Play listing guide must identify the current release.");
assert.ok(read("store/PLAY-SUBMISSION-CHECKLIST.md").includes("version code "+build),"Play checklist must identify the current version code.");
assert.match(read("web/install.js"),/updateViaCache:"none"/,"Web releases must bypass stale service-worker script caching.");
assert.match(read("web/install.js"),/registration\?\.update\(\)/,"Web releases must explicitly check for a new service-worker build.");
const bridge=read("android/app/src/main/java/studio/panelferry/reader/Bridge.java");
assert.match(bridge,/private static boolean valid\(String raw, int limit\)/,"Native bridge must reject null and oversized payloads.");
assert.match(bridge,/if \(!valid\(raw, 171000\)\) return;/,"Large native bridge messages must be bounded.");
assert.match(read("android/app/src/main/AndroidManifest.xml"),/android:stopWithTask="false"/,
  "Translation service must survive the reader activity being backgrounded.");
const activity=read("android/app/src/main/java/studio/panelferry/reader/ReaderActivity.java");
const work=read("android/app/src/main/java/studio/panelferry/reader/TranslationWork.java");
assert.match(activity,/onResume\(\) \{[^}]*translationWork\.foreground\(\)/);
assert.match(work,/void foreground\(\) \{[^}]*releaseWork\(\);[^}]*resume\(\)/,
  "Android foreground return must release CPU protection and reattach translation work.");
assert.match(activity,/onStop\(\) \{[^}]*translationWork\.background\(\)/);
assert.match(work,/processing\.acquire\(90000L\)/,"The background CPU lock must have a timeout.");
assert.match(work,/void stop\(boolean forget\) \{[^}]*releaseWork\(\)/);
assert.match(activity,/setRendererPriorityPolicy\(WebView\.RENDERER_PRIORITY_IMPORTANT, false\)/,
  "The bundled reader WebView must keep renderer priority while backgrounded.");
const pauseBody=activity.match(/@Override protected void onPause\(\) \{([\s\S]*?)\n    \}/)?.[1]||"";
assert.doesNotMatch(pauseBody,/translationWork\.(pause|close)\(/,
  "Switching apps must not cancel the active translation service.");
assert.match(android,/assets\.srcDirs\s*=\s*\['\.\.\/\.\.\/reader'\]/,"Android packages the shared reader source.");
assert.match(pages,/fs\.cp\(reader,destination,\{recursive:true\}\)/,"The web build copies that same reader source.");
assert.match(readerIndex,/<script src="reader-tools\.js"><\/script>/,"All platforms load the saved translation tools from the shared reader folder.");
assert.ok(readerIndex.includes('<script src="chapter-sync.js"></script>'),"All platforms load private chapter sync.");
assert.match(read("android/app/src/main/java/studio/panelferry/reader/ReaderActivity.java"),/endsWith\("\.svg"\)\) return "image\/svg\+xml"/);
assert.match(read("reader/assets/ferry-hero.svg"),/viewBox="0 0 720 520"/);

if(process.argv.includes("--built-web")){
  const root=new URL("../reader/",import.meta.url),web=new URL("../outputs/pages/",import.meta.url);
  const scripts=html=>[...html.matchAll(/<script src="([^"]+)"/g)].map(match=>match[1]);
  // The web entry point adds the install helper and has its own origin config.
  assert.deepEqual(scripts(read("outputs/pages/index.html")),[...scripts(readerIndex),"install.js"]);
  const check=folder=>{
    for(const entry of fs.readdirSync(new URL(folder,root),{withFileTypes:true})){
      const path=folder+entry.name;
      if(entry.isDirectory())check(path+"/");
      else if(!["index.html","web-config.js"].includes(path)){
        assert.ok(fs.readFileSync(new URL(path,root)).equals(fs.readFileSync(new URL(path,web))),path+" differs in the deployed web build");
      }
    }
  };
  check("");
}
console.log("Android and web share the reader source; Android version and package checks agree.");
