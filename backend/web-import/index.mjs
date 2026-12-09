// Publisher-scoped import for Panel Ferry's browser reader.
const publisherHosts=new Map([
  ["webtoons.com","webtoon"],["www.webtoons.com","webtoon"],["m.webtoons.com","webtoon"],
  ["comic.naver.com","naver"],["m.comic.naver.com","naver"],
  ["peppercarrot.com","pepper"],["www.peppercarrot.com","pepper"],
  ["xkcd.com","xkcd"],["www.xkcd.com","xkcd"],
  ["mangadna.com","mangadna"],["www.mangadna.com","mangadna"],
  ["mangaforfree.com","mangaforfree"],["www.mangaforfree.com","mangaforfree"],
  ...["shonenjumpplus.com","tonarinoyj.jp","comic-days.com","kuragebunch.com","comic-gardo.com","sunday-webry.com","comic-zenon.com","magcomi.com"]
    .flatMap(host=>[[host,"giga"],["www."+host,"giga"]])
]);
const imageHosts=new Map([
  ["swebtoon-phinf.pstatic.net","webtoon"],["webtoon-phinf.pstatic.net","webtoon"],
  ["image-comic.pstatic.net","naver"],["shared-comic.pstatic.net","naver"],["imgs.xkcd.com","xkcd"],
  ["cdn-scissors.gigaviewer.com","giga"],["cdn-ak-img.shonenjumpplus.com","giga"]
]);
const chapterMedia=new Map([
  ["mangadna",new Map([["cdn01.mangadna.com","/online/"],["cdn33.mangadna.com","/chapters/"]])],
  ["mangaforfree",new Map([
    ["mangaforfree.com","/wp-content/uploads/WP-manga/data/"],
    ["www.mangaforfree.com","/wp-content/uploads/WP-manga/data/"]
  ])]
]);
const chapterPath=/^\/manga\/[^/%]+\/[^/%]+\/?$/;
const imageMime=/^image\/(?:jpeg|png|gif|webp|avif|bmp)$/i;
const sourceMime=/^(?:text\/(?:html|plain|xml)|application\/(?:xhtml\+xml|atom\+xml|rss\+xml|xml|json))$/i;
const imageLimit=12*1024*1024,sourceLimit=1200000;
class ImportError extends Error {
  constructor(status,message){super(message);this.status=status;}
}

function address(raw) {
  if(typeof raw!=="string"||raw.length>2600)throw new ImportError(400,"Choose a valid HTTPS source.");
  let url;
  try{url=new URL(raw);}catch{throw new ImportError(400,"Choose a valid HTTPS source.");}
  if(url.protocol!=="https:"||url.port||url.username||url.password)throw new ImportError(400,"Choose a valid HTTPS source.");
  url.hash="";
  return url;
}
function publisherGroup(url) {
  return publisherHosts.get(url.hostname)||"";
}
function validateSource(url,group) {
  if(!group||publisherGroup(url)!==group)throw new ImportError(403,"This publisher is unavailable for web import.");
  const p=url.pathname;
  if(chapterMedia.has(group)&&!chapterPath.test(p))
    throw new ImportError(403,"Open a chapter link from this website.");
  if(group==="naver"&&p.startsWith("/api/")&&!["/api/article/list","/api/webtoon/titlelist/weekday"].includes(p))
    throw new ImportError(403,"This publisher route is unavailable for web import.");
}
function validateImage(url,group) {
  const scoped=chapterMedia.get(group);
  if(scoped){
    const prefix=scoped.get(url.hostname);
    if(!prefix||!url.pathname.startsWith(prefix)||url.pathname.includes("%"))
      throw new ImportError(403,"This image host or path is unavailable for the selected publisher.");
    return;
  }
  if(!group||(imageHosts.get(url.hostname)||publisherGroup(url))!==group)
    throw new ImportError(403,"This image host is unavailable for the selected publisher.");
  if(publisherGroup(url))validateSource(url,group);
}
function output(responseOrigin) {
  return {
    "Access-Control-Allow-Origin":responseOrigin,
    "Access-Control-Allow-Methods":"GET, OPTIONS",
    "Vary":"Origin",
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"
  };
}
function configuredOrigin(request,env) {
  const origin=request.headers.get("Origin");
  return origin&&String(env.READER_ORIGINS||"").split(",").map(s=>s.trim()).includes(origin)?origin:"";
}
function readEncoding(response) {
  const label=/charset\s*=\s*["']?([\w-]+)/i.exec(response.headers.get("Content-Type")||"")?.[1]||"utf-8";
  try{return new TextDecoder(label);}catch{return new TextDecoder();}
}
async function readSource(response) {
  const reader=response.body.getReader(), decoder=readEncoding(response);
  let bytes=0,text="";
  try{
    while(true){
      const {value,done}=await reader.read();if(done)break;
      bytes+=value.byteLength;
      if(bytes>sourceLimit)throw new ImportError(413,"Open one chapter or image at a time.");
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  }catch(error){await reader.cancel().catch(()=>{});throw error;}
}
async function fetchKnown(url,verify,options,fetcher) {
  const {page,signal}=options;
  let current=url;
  for(let i=0;i<4;i++){
    verify(current);
    const headers=new Headers({Accept:page?"image/avif,image/webp,image/png,image/jpeg,image/*":"text/html, application/xhtml+xml, application/json, application/xml, image/*, text/plain"});
    if(page)headers.set("Referer",page.origin+"/");
    const response=await fetcher(current.href,{redirect:"manual",headers,signal,credentials:"omit"});
    if(![301,302,303,307,308].includes(response.status))return {response,url:current};
    response.body?.cancel().catch(()=>{});
    const location=response.headers.get("Location");
    if(!location)throw new ImportError(502,"The publisher returned an invalid redirect.");
    let redirected;try{redirected=new URL(location,current).href;}catch{throw new ImportError(502,"The publisher returned an invalid redirect.");}
    current=address(redirected);
  }
  throw new ImportError(502,"The publisher redirected too many times.");
}
function limitedImage(response){
  let count=0;
  return response.body.pipeThrough(new TransformStream({transform(chunk,controller){
    count+=chunk.byteLength;
    if(count>imageLimit)throw new ImportError(413,"The publisher image exceeds the import limit.");
    controller.enqueue(chunk);
  }}));
}
export async function importRequest(request,env,fetcher=fetch) {
  const permitted=configuredOrigin(request,env),headers=output(permitted);
  if(!permitted)return new Response("Panel Ferry origin required.",{status:403});
  const route=new URL(request.url);
  const isImage=route.pathname==="/v1/image";
  if(!isImage&&route.pathname!=="/v1/source")return new Response(null,{status:404,headers});
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(request.method!=="GET")return new Response(null,{status:405,headers:{...headers,Allow:"GET, OPTIONS"}});
  try{
    const target=address(route.searchParams.get("url"));
    const page=isImage?address(route.searchParams.get("page")):null;
    const group=publisherGroup(page||target);
    if(page)validateSource(page,group);
    const allowed=url=>isImage?validateImage(url,group):validateSource(url,group);
    const {response,url}=await fetchKnown(target,allowed,{page,signal:AbortSignal.timeout(11000)},fetcher);
    if(!response.ok){
      response.body?.cancel().catch(()=>{});
      throw new ImportError(502,"The publisher returned HTTP "+response.status+".");
    }
    const type=(response.headers.get("Content-Type")||"").split(";",1)[0].trim().toLowerCase();
    if(isImage?!imageMime.test(type):!sourceMime.test(type)&&!imageMime.test(type)){
      response.body?.cancel().catch(()=>{});
      throw new ImportError(415,"The publisher returned an unsupported file type.");
    }
    if(!response.body||Number(response.headers.get("Content-Length"))>(isImage?imageLimit:sourceLimit)){
      response.body?.cancel().catch(()=>{});
      throw new ImportError(413,"This publisher resource is too large to import.");
    }
    if(isImage)return new Response(limitedImage(response),{headers:{...headers,"Content-Type":type}});
    let body="";
    if(sourceMime.test(type))body=await readSource(response);
    else response.body.cancel().catch(()=>{});
    return Response.json({url:url.href,mime:type,body},{headers});
  }catch(error){
    const status=error instanceof ImportError?error.status:502;
    return Response.json({error:status===502?"The publisher could not be reached.":error.message},{status,headers});
  }
}
export default {fetch(request,env){return importRequest(request,env);}};
