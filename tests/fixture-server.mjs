import {createServer} from "node:http";
import {readFileSync} from "node:fs";
export async function fixtureServer(){
  const root=new URL("../reader/",import.meta.url);
  const mime={html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",webp:"image/webp",svg:"image/svg+xml",wasm:"application/wasm",ttf:"font/ttf"};
  const server=createServer((request,response)=>{
    const path=new URL(request.url,"http://localhost").pathname.slice(1)||"index.html";
    if(!/^[a-z0-9_-]+(?:\/[a-z0-9_.-]+)*\.[a-z0-9]+$/i.test(path)||path.includes("..")){response.writeHead(404).end();return;}
    try{
      const body=readFileSync(new URL(path,root));
      response.writeHead(200,{"Content-Type":mime[path.split(".").at(-1)]||"application/octet-stream"}).end(request.method==="HEAD"?null:body);
    }catch{response.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  return {url:"http://127.0.0.1:"+server.address().port+"/",close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve);})};
}
