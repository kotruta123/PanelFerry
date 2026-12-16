/* Browser adapter for the same structured snapshots used by the mobile reader. */
const FerryWeb=(()=>{
  const web=location.protocol.startsWith("http")&&!window.PanelHost&&!window.webkit?.messageHandlers?.panel;
  const config=window.FERRY_WEB_CONFIG||{};
  const requests=new Map();
  const supportedImage=/^image\/(?:png|jpeg|gif|webp|avif|bmp)$/i;
  const imagePath=/\.(?:png|jpe?g|gif|webp|avif|bmp)$/i;
  const skip="script,style,noscript,template,svg,form,input,button,textarea,select,video,audio,canvas,iframe,object,embed,head,[hidden],[aria-hidden='true'],[contenteditable]:not([contenteditable=false i]),[role=textbox i],[role=searchbox i]";
  const policy=window.__panelFerryAdPolicy;
  const promotionalImage=(src,className,alt,id)=>{
    const value=[src,className,alt,id].join(" ");
    return /\b(?:logo|banner|sponsor|advert(?:isement)?|promo(?:tion)?|avatar|watermark)\b/i.test(value)||
      /\b(?:read|watch)\s+(?:manga|manhwa|webtoon|comics?)\s+online\b/i.test(value)||
      /\b(?:manga|manhwa|webtoon|comics?)\s+online\s+(?:free|for\s+free)\b/i.test(value);
  };
  const storySelector=policy.story;
  const block=new Set("ADDRESS ARTICLE ASIDE BLOCKQUOTE CAPTION DD DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER LI MAIN NAV OL P PRE SECTION TABLE TD TH TR UL BR".split(" "));
  const chapterNext=/^(?:next|next chapter|next page|next episode|siguiente(?: cap[ií]tulo)?|cap[ií]tulo siguiente|página siguiente|следующая глава|следующая страница|次の話|次のページ|次へ|次話|次のエピソード|다음 화|다음화|다음 페이지|다음 회차|다음편|下一話|下一话|下一章|下一页|下一頁)$/iu;

  function targetURL(raw,base){
    if(typeof raw!=="string"||!raw.trim()||raw.length>3000)return null;
    try{
      const url=new URL(raw,base), host=url.hostname;
      if(location.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(location.hostname)&&
          url.origin===location.origin&&!url.username&&!url.password){
        url.hash="";
        return url;
      }
      if(url.protocol!=="https:"||url.username||url.password||url.port||!host.includes(".")||
          !/[a-z]/i.test(host)||/^(?:\[|localhost$)/i.test(host)||
          /\.(?:local|localhost|internal|home\.arpa|lan)\.?$/i.test(host)||host.endsWith("."))return null;
      url.hash="";
      return url;
    }catch{return null;}
  }
  const relay=targetURL(config.importOrigin);
  const origin=relay&&relay.protocol==="https:"&&relay.pathname==="/"&&!relay.search?relay.origin:"";
  function endpoint(kind,params){
    const url=new URL("/v1/"+kind,origin);
    Object.entries(params).forEach(([key,value])=>url.searchParams.set(key,value));
    return url.href;
  }
  // The server independently validates hosts. This is for routing requests to known sources.
  const publisher=/^(?:www\.)?(?:webtoons\.com|peppercarrot\.com|xkcd\.com|shonenjumpplus\.com|tonarinoyj\.jp|comic-days\.com|kuragebunch\.com|comic-gardo\.com|sunday-webry\.com|comic-zenon\.com|magcomi\.com)$|^m\.webtoons\.com$|^(?:m\.)?comic\.naver\.com$/i;
  const cdn=/^(?:swebtoon-phinf\.pstatic\.net|webtoon-phinf\.pstatic\.net|image-comic\.pstatic\.net|shared-comic\.pstatic\.net|imgs\.xkcd\.com|cdn-scissors\.gigaviewer\.com|cdn-ak-img\.shonenjumpplus\.com)$/i;
  const mangaChapter=/^\/manga\/[^/%]+\/[^/%]+\/?$/;
  const mangaDNA=/^(?:www\.)?mangadna\.com$/i;
  const mangaForFree=/^(?:www\.)?mangaforfree\.com$/i;
  function relaysSource(url){
    return publisher.test(url.hostname)||mangaChapter.test(url.pathname)&&
      (mangaDNA.test(url.hostname)||mangaForFree.test(url.hostname));
  }
  function relaysImage(url,source){
    if(publisher.test(source.hostname))return publisher.test(url.hostname)||cdn.test(url.hostname);
    if(!mangaChapter.test(source.pathname)||url.pathname.includes("%"))return false;
    if(mangaDNA.test(source.hostname))return (url.hostname==="cdn01.mangadna.com"&&url.pathname.startsWith("/online/"))||
      (url.hostname==="cdn33.mangadna.com"&&url.pathname.startsWith("/chapters/"));
    return mangaForFree.test(source.hostname)&&mangaForFree.test(url.hostname)&&
      url.pathname.startsWith("/wp-content/uploads/WP-manga/data/");
  }
  function media(raw,page){
    const url=targetURL(raw);
    if(!url)return "";
    const source=targetURL(page);
    return origin&&source&&relaysImage(url,source)?
      endpoint("image",{url:url.href,page:source.href}):url.href;
  }
  function isImportImage(raw){
    const url=origin&&targetURL(raw);
    return !!url&&url.origin===origin&&url.pathname==="/v1/image";
  }
  async function smallBody(response,limit){
    if(Number(response.headers.get("content-length"))>limit)throw Error("This source is too large. Open one chapter or image.");
    if(!response.body)throw Error("The source did not return content.");
    const charset=/charset\s*=\s*["']?([\w-]+)/i.exec(response.headers.get("content-type")||"")?.[1];
    let decode;
    try{decode=new TextDecoder(charset||"utf-8");}catch{decode=new TextDecoder();}
    const reader=response.body.getReader();let text="",bytes=0;
    try{
      while(true){
        const {value,done}=await reader.read();if(done)break;
        bytes+=value.byteLength;if(bytes>limit)throw Error("This source is too large. Open one chapter or image.");
        text+=decode.decode(value,{stream:true});
      }
      return text+decode.decode();
    }catch(error){await reader.cancel().catch(()=>{});throw error;}
  }
  async function direct(url,signal,method="GET"){
    const response=await fetch(url,{method,signal,mode:"cors",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer"});
    if(!response.ok)throw Error("The publisher returned HTTP "+response.status+".");
    return response;
  }
  async function imageBlob(raw,signal){
    const url=targetURL(raw);
    if(!url)throw Error("The image link is unavailable.");
    const response=await direct(url.href,signal),type=mime(response),limit=16*1024*1024;
    if(!response.body||!supportedImage.test(type)||Number(response.headers.get("content-length"))>limit){
      response.body?.cancel().catch(()=>{});
      throw Error("The publisher returned an unsupported or oversized image.");
    }
    const reader=response.body.getReader(),chunks=[];
    let bytes=0;
    try{
      while(true){
        const {value,done}=await reader.read();if(done)break;
        bytes+=value.byteLength;
        if(bytes>limit)throw Error("Open images up to 16 MB.");
        chunks.push(value);
      }
      return new Blob(chunks,{type});
    }catch(error){await reader.cancel().catch(()=>{});throw error;}
  }
  async function readSource(url,signal){
    if(origin&&relaysSource(url)){
      const response=await direct(endpoint("source",{url:url.href}),signal);
      const snapshot=JSON.parse(await smallBody(response,2600000));
      if(!targetURL(snapshot.url)||typeof snapshot.mime!=="string"||typeof snapshot.body!=="string")throw Error("The import service returned an invalid response.");
      return snapshot;
    }
    if(imagePath.test(url.pathname)){
      try{
        const head=await direct(url.href,signal,"HEAD"),type=mime(head);
        if(supportedImage.test(type))return {url:url.href,mime:type,body:""};
      }catch(error){if(signal?.aborted)throw error;}
    }
    let response;
    try{response=await direct(url.href,signal);}
    catch(error){
      if(signal?.aborted)throw error;
      throw Error(origin?"This website does not allow direct browser imports. Open a supported publisher, or import the chapter images or CBZ.":
        "This website does not allow direct browser imports. Try a CORS-enabled link, or import the chapter images or CBZ.");
    }
    const type=mime(response);
    if(supportedImage.test(type)){
      response.body?.cancel().catch(()=>{});
      return {url:url.href,mime:type,body:""};
    }
    if(!/^(?:text\/(?:html|plain|xml)|application\/(?:xhtml\+xml|atom\+xml|rss\+xml|xml|json))$/i.test(type))
      throw Error("This source is not an HTML page, feed, or supported image.");
    return {url:url.href,mime:type,body:await smallBody(response,1800000)};
  }
  const mime=response=>(response.headers.get("content-type")||"").split(";",1)[0].trim();
  let adRules;
  function lookupRules(){
    // Shared reduced EasyList rules are local assets; publisher HTML never contributes rules.
    return adRules||=(Promise.all(["publisher-network.txt","publisher-blocklist.json"].map(path=>fetch(path).then(r=>{
      if(!r.ok)throw Error("Rules unavailable");
      return path.endsWith(".json")?r.json():r.text();
    }))).then(([text,extra])=>buildRules(text,extra)).catch(()=>buildRules("",["doubleclick.net","adnxs.com","exoclick.com","instacams.com"])));
  }
  function buildRules(text,extra){
    const hosts=new Set(extra),except=new Set(),pathRules=new Map();
    for(const raw of text.split(/\r?\n/)){
      if(raw[0]!=="+"&&raw[0]!=="-")continue;
      const [host,...path]=raw.slice(1).split("/");
      if(!path.length)(raw[0]==="+"?hosts:except).add(host);
      else{
        const entries=pathRules.get(host)||[];
        entries.push({prefix:"/"+path.join("/"),allow:raw[0]==="-"});
        pathRules.set(host,entries);
      }
    }
    return url=>{
      let blocked=false;
      for(let part=url.hostname;part.includes(".");part=part.slice(part.indexOf(".")+1)){
        if(except.has(part))return false;
        if(hosts.has(part))blocked=true;
        for(const row of pathRules.get(part)||[]){
          if(!((url.pathname+url.search).toLowerCase().startsWith(row.prefix.toLowerCase())))continue;
          if(row.allow)return false;
          blocked=true;
        }
      }
      return blocked||policy.adURL(url);
    };
  }
  function snapshot(source,blocks){
    const url=source.url;
    if(blocks?.(new URL(url)))throw Error("The link matches an advertising filter. You can turn off ad filtering in Settings.");
    if(supportedImage.test(source.mime)){
      return {url,title:new URL(url).hostname,items:[{type:"image",src:url}]};
    }
    if(source.mime==="text/plain"&&!/^\s*<(?:!doctype|html|head|body|main|article|section|div|p|img|h[1-6])\b/i.test(source.body)){
      const text=source.body.trim().slice(0,20000);
      if(!text)throw Error("The publisher returned an empty document.");
      return {url,title:new URL(url).hostname,items:text.split(/\n\s*\n/u).filter(Boolean).slice(0,200).map(text=>({type:"text",text}))};
    }
    if(source.mime==="application/json")throw Error("Open a chapter link instead of a publisher’s data endpoint.");
    // Template content is inert and remains detached. Never adopt publisher nodes into the reader.
    const template=document.createElement("template");
    template.innerHTML=source.body;
    const content=template.content;
    const publisherTitle=content.querySelector('meta[property="og:title"]')?.content?.trim().slice(0,200);
    for(const element of content.querySelectorAll(skip))element.remove();
    let ads=0;
    if(blocks){
      for(const el of content.querySelectorAll(policy.slots+","+policy.overlays+",a[href]")){
        if(!content.contains(el))continue;
        const href=targetURL(el.getAttribute("href"),url);
        const ad=el.matches(policy.slots)||href&&blocks(href)||el.matches(policy.overlays)&&policy.promotional(el);
        if(ad&&!policy.protectsContent(el)){el.remove();ads++;}
      }
    }
    const story=content.querySelector(storySelector)||content.querySelector("article,main");
    const comicTitle=story?.id==="toonLayer"&&publisherTitle;
    const title=(comicTitle||content.querySelector("title")?.textContent||story?.querySelector("h1")?.textContent||new URL(url).hostname).trim().slice(0,200);
    const rootLang=(/<html\b[^>]*?\slang\s*=\s*["']?([A-Za-z-]{2,20})(?=[\s"'>])/i.exec(source.body.slice(0,4000))||[])[1]||"";
    const items=[],seen=new Set();
    let buffer="",lastLang="",secondary=false,level=0;
    function flush(){
      const text=buffer.replace(/\s+/g," ").trim();buffer="";
      if(text)items.push({type:"text",text:text.slice(0,4000),lang:lastLang,level,secondary});
    }
    function visit(node,state,depth=0){
      if(depth>80||items.length>=500)return;
      if(node.nodeType===3){
        if(state.lang!==lastLang||state.secondary!==secondary||state.level!==level)flush();
        ({lang:lastLang,secondary,level}=state);
        buffer+=(node.nodeValue||"").slice(0,4000);
        return;
      }
      if(node.nodeType!==1||node.tagName==="TITLE"||node.tagName==="LINK"||node.tagName==="META"||node.tagName==="BASE")return;
      if(node.matches("#toonLayer .viewerGnb"))return;
      if(/display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.getAttribute("style")||""))return;
      const {tagName}=node;
      const nextState={lang:node.getAttribute("lang")||state.lang,level:/^H[1-6]$/.test(tagName)?1:state.level,
        secondary:state.secondary||["ASIDE","FOOTER","NAV"].includes(tagName)||!!(story&&!story.contains(node)&&!node.contains(story))};
      if(tagName==="IMG"){
        flush();
        const lazy=node.dataset;
        const resolution=(lazy.srcset||node.getAttribute("srcset")||node.parentElement?.querySelector("source[srcset]")?.getAttribute("srcset")||"").split(",").map(candidate=>candidate.trim().split(/\s+/)[0]).filter(Boolean);
        const src=[lazy.original,lazy.src,lazy.lazySrc,lazy.url,...resolution.reverse(),node.getAttribute("src")].map(raw=>targetURL(raw,url)).find(Boolean);
        if(!src)return;
        if(blocks?.(src)){ads++;return;}
        const width=Number(node.getAttribute("width"))||0,height=Number(node.getAttribute("height"))||0;
        if(width>0&&width<=2||height>0&&height<=2||seen.has(src.href))return;
        seen.add(src.href);
        const alt=(node.getAttribute("alt")||"").slice(0,300);
        const promotion=promotionalImage(src.href,node.className,alt,node.id);
        items.push({type:"image",src:src.href,alt,width,height,lang:nextState.lang,artLang:node.getAttribute("lang")||"",
          secondary:nextState.secondary||promotion,promotion});
        return;
      }
      if(block.has(tagName))flush();
      for(const child of node.childNodes)visit(child,nextState,depth+1);
      if(block.has(tagName))flush();
    }
    for(const node of content.childNodes)visit(node,{lang:rootLang,secondary:false,level:0});
    flush();
    if(!items.length)throw Error("No readable content was available without running the publisher’s scripts. Try importing the images or CBZ.");
    const base=new URL(url),warnings=[];
    policy.transcripts(content,base,rootLang,items);
    function nextLink(link){
      const candidate=targetURL(link.getAttribute("href"),url);
      if(!candidate||candidate.href===base.href.split("#")[0]||!policy.samePublisher(candidate,base)||blocks?.(candidate))return "";
      return candidate.href;
    }
    let next="";
    for(const link of content.querySelectorAll("a[rel~=next],link[rel~=next]")){
      next=nextLink(link);
      if(next)break;
    }
    if(!next)for(const link of content.querySelectorAll("a[href]")){
      const label=link.getAttribute("aria-label")||link.getAttribute("title")||link.textContent;
      if(!chapterNext.test(label.trim().replace(/^[ ›»→➜]+|[ ›»→➜]+$/gu,"")))continue;
      next=nextLink(link);
      if(next)break;
    }
    if(items.length>=500)warnings.push("Only the first 500 readable sections were imported.");
    if(ads)warnings.push("Filtered "+ads+" identified advertising elements.");
    return {url,title,publisherTitle,lang:rootLang,items,next,warnings,blockedAds:ads,
      comic:!!story?.matches(storySelector)&&items.some(item=>item.type==="image")};
  }
  function open(raw,token,blockAds=true){
    if(!web)return false;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort("timeout"),18000);
    stopPreload(token);requests.set(token,controller);
    Promise.resolve().then(async()=>{
      const url=targetURL(raw);
      if(!url)throw Error("Choose a public HTTPS link.");
      const rules=blockAds?await lookupRules():null;
      if(rules?.(url))throw Error("The link matches an advertising filter. You can turn off ad filtering in Settings.");
      const source=await readSource(url,controller.signal);
      return {snapshot:snapshot(source,rules)};
    }).catch(error=>({error:controller.signal.reason==="timeout"?"The publisher took too long to respond.":error.message})).then(result=>{
      clearTimeout(timer);
      if(requests.get(token)!==controller)return;
      requests.delete(token);
      window.panelCaptured?.({...result,token});
    });
    return true;
  }
  function stopPreload(token){
    const controller=requests.get(token);if(!controller)return;
    requests.delete(token);controller.abort();
  }
  async function catalog(payload){
    const url=targetURL(payload.url);
    if(!url)return {};
    if(payload.op==="external"){window.open(url.href,"_blank","noopener,noreferrer");return {};}
    if(payload.op!=="fetch")return {};
    try{return await readSource(url,AbortSignal.timeout(10000));}catch{return {};}
  }
  return {web,relayAvailable:!!origin,address:(raw,base)=>targetURL(raw,base)?.href||"",media,isImportImage,imageBlob,open,preload:open,stopPreload,catalog,buildRules,snapshot};
})();
