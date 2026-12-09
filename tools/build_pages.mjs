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
  aiOrigin:origin("PANELFERRY_AI_ORIGIN",process.env.PANELFERRY_AI_ORIGIN?.trim()||defaults.aiOrigin)
};
await fs.mkdir(destination,{recursive:true});
await fs.cp(reader,destination,{recursive:true});
await fs.cp(path.join(root,"web","fixtures"),path.join(destination,"fixtures"),{recursive:true});
await fs.copyFile(path.join(root,"web","install.js"),path.join(destination,"install.js"));
await fs.copyFile(path.join(root,"web","app.webmanifest"),path.join(destination,"app.webmanifest"));
const index=path.join(destination,"index.html");
// The browser imports CORS-enabled HTTPS pages and images directly.
const page=(await fs.readFile(index,"utf8")).replace("img-src 'self' blob: data:","img-src 'self' blob: data: https:")
  .replace("connect-src 'self'","connect-src 'self' https:")
  .replace("form-action 'none'","form-action 'none'; frame-src 'none'")
  .replace("</head>",'<link rel="manifest" href="app.webmanifest"></head>')
  .replace("</body>",'<script src="install.js"></script></body>');
await fs.writeFile(index,page);
await fs.writeFile(path.join(destination,"web-config.js"),"window.FERRY_WEB_CONFIG = Object.freeze("+JSON.stringify(config)+");\n");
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
