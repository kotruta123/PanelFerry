import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";

const root=fileURLToPath(new URL("..",import.meta.url));
const destination=path.join(root,"outputs","pages");
const reader=path.join(root,"reader");
function origin(name,value=process.env[name]){
  const setting=value?.trim();
  if(!setting)return "";
  const url=new URL(setting);
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash)
    throw Error(name+" must be a bare HTTPS origin.");
  return url.origin;
}
const configScript=await fs.readFile(path.join(reader,"web-config.js"),"utf8");
const configMatch=/Object\.freeze\((\{[\s\S]*?\})\)/.exec(configScript);
if(!configMatch)throw Error("reader/web-config.js does not contain a valid deployment config.");
const defaults=JSON.parse(configMatch[1]);
const config={
  importOrigin:origin("PANELFERRY_IMPORT_ORIGIN",process.env.PANELFERRY_IMPORT_ORIGIN?.trim()||defaults.importOrigin),
  aiOrigin:origin("PANELFERRY_AI_ORIGIN",process.env.PANELFERRY_AI_ORIGIN?.trim()||defaults.aiOrigin),
  membershipOrigin:origin("PANELFERRY_MEMBERSHIP_ORIGIN",process.env.PANELFERRY_MEMBERSHIP_ORIGIN?.trim()||defaults.membershipOrigin)
};
await fs.mkdir(destination,{recursive:true});
await fs.cp(reader,destination,{recursive:true});
await fs.cp(path.join(root,"web","fixtures"),path.join(destination,"fixtures"),{recursive:true});
await fs.cp(path.join(root,"web","videos"),path.join(destination,"videos"),{recursive:true});
await fs.copyFile(path.join(root,"web","install.js"),path.join(destination,"install.js"));
await fs.copyFile(path.join(root,"web","app.webmanifest"),path.join(destination,"app.webmanifest"));
// Link only the APK produced by the same run as this web deployment.
const version=(await fs.readFile(path.join(root,"android/app/build.gradle"),"utf8")).match(/versionName '([0-9.]+)'/)[1];
const run=process.env.GITHUB_RUN_NUMBER;
const releases="https://github.com/kotruta123/PanelFerry/releases";
const apk=/^\d+$/.test(run)?releases+"/download/v"+version+"-test."+run+"/PanelFerry-"+version+"-debug.apk":releases;
const testers=path.join(destination,"testers");
await fs.mkdir(testers,{recursive:true});
const invite=await fs.readFile(path.join(root,"web/testers.html"),"utf8");
await fs.writeFile(path.join(testers,"index.html"),invite.replace("{{APK}}",apk).replace("{{VERSION}}",version));
const index=path.join(destination,"index.html");
// The browser imports CORS-enabled HTTPS pages and images directly.
const page=(await fs.readFile(index,"utf8")).replace("img-src 'self' blob: data:","img-src 'self' blob: data: https:")
  .replace("connect-src 'self'","connect-src 'self' https:")
  .replace("form-action 'none'","form-action 'none'; frame-src 'none'")
  .replace("</head>",'<link rel="manifest" href="app.webmanifest"></head>')
  .replace("</body>",'<script src="install.js"></script></body>');
await fs.writeFile(index,page);
await fs.writeFile(path.join(destination,"web-config.js"),"window.FERRY_WEB_CONFIG = Object.freeze("+JSON.stringify(config)+");\n");

// Keep the Play Console URLs public and readable without an app install or a session.
// The store copy uses only headings, paragraphs and bold control labels.
function noticeText(value){
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
    .replace(/\*\*(.+?)\*\*/g,"<strong>$1</strong>");
}
for(const language of ["en","ru"]){
  const ru=language==="ru";
  const file=ru?"ru.html":"index.html";
  const [source,terms]=await Promise.all(["PRIVACY","TERMS"].map(async name=>{
    const text=await fs.readFile(path.join(root,"store",name+(ru?".ru.md":".md")),"utf8");
    return text.trim().replaceAll("\r","");
  }));
  const [privacy,deletion,...extra]=source.split(/(?=^# )/m);
  if(!deletion||extra.length||!terms.startsWith("# "))throw Error("Check policy pages for "+language);
  const pages=[
    ["privacy",privacy,ru?"Политика конфиденциальности":"Privacy policy"],
    ["account-deletion",deletion,ru?"Как удалить аккаунт":"Delete your account"],
    ["terms",terms,ru?"Условия использования":"Terms of use"]
  ];
  for(const [folder,document] of pages){
    const [heading,...paragraphs]=document.trim().split(/\n\n+/);
    const title=noticeText(heading.slice(2));
    const body=paragraphs.map(text=>text.startsWith("## ")
      ? '<h2 class="section">'+noticeText(text.slice(3))+'</h2>'
      : '<p>'+noticeText(text)+'</p>');
    const settings=ru?"Открыть настройки аккаунта":"Open account settings";
    if(folder==="account-deletion")body.splice(1,0,
      '<a class="btn primary" href="../#account-'+language+'">'+settings+'</a>');
    const related=pages.filter(([target])=>target!==folder)
      .map(([target,,label])=>'<a href="../'+target+'/'+file+'">'+label+'</a>').join(" · ");
    const contact=ru?"Публичная поддержка":"Public support";
    const warning=ru?"Обращения видны всем. Сохраняйте личные данные в тайне.":"Posts are public. Keep personal details private.";
    const output=path.join(destination,folder);
    await fs.mkdir(output,{recursive:true});
    await fs.writeFile(path.join(output,file),`<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="icon" href="../assets/icon-192.png"><link rel="stylesheet" href="../style.css">
<style>article p { margin: 14px 0 } .brand,.btn { text-decoration:none } .brand {color:inherit}</style></head>
<body><header class="mast"><div class="mast-inner">
<a class="brand" href="../"><img src="../assets/icon-192.png" alt="">Panel Ferry</a>
${ru?'<a lang="en" href="index.html">English</a>':'<a lang="ru" href="ru.html">Русский</a>'}
</div></header>
<main><article class="single"><h1>${title}</h1>
${body.join("\n")}
<footer class="section">${related}
<p><a href="https://github.com/kotruta123/PanelFerry/issues">${contact}</a> <span class="muted">${warning}</span></p>
</footer></article></main></body></html>\n`);
  }
}
const paths=(await fs.readdir(reader,{recursive:true,withFileTypes:true}))
  .filter(entry=>entry.isFile())
  .map(entry=>path.relative(reader,path.join(entry.parentPath||entry.path,entry.name)).replaceAll("\\","/"))
  .filter(file=>!file.endsWith(".txt")||file==="publisher-network.txt")
  .concat("app.webmanifest","install.js").sort();
const hash=createHash("sha256");
for(const file of paths)hash.update(file).update(await fs.readFile(path.join(destination,file)));
const worker=await fs.readFile(path.join(root,"web","offline-worker.js"),"utf8");
hash.update(worker);
await fs.writeFile(path.join(destination,"offline-worker.js"),
  "const version="+JSON.stringify(hash.digest("hex").slice(0,16))+";\nconst assets="+JSON.stringify(paths)+";\n"+worker);
await fs.writeFile(path.join(destination,".nojekyll"),"");
console.log("GitHub Pages build: "+destination);
