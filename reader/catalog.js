/* Reader-side metadata only. Only public HTTPS links are opened in the separate publisher view. */
const FerryCatalog=(()=>{
  const store="FerryCatalog22",providers=new Map(FerrySources.providers.map(p=>[p.id,p])),starts=new Map(FerrySources.titles.map(t=>[t.id,t])),hot=new Map(),requests=new Map();
  function load(){try{return JSON.parse(localStorage.getItem(store)||"{}");}catch{return {};}}
  const state={titles:{},follows:{},read:{},links:{},...load()};
  let onNewChapters,onStateChange;
  function save(){
    try{localStorage.setItem(store,JSON.stringify(state));}catch{}
    onStateChange?.();
  }
  const name=v=>String(v||"").replace(/\s+/g," ").trim().slice(0,240);
  function address(raw,base){
    if(!raw||!String(raw).trim())return "";try{const u=new URL(raw,base);if(u.protocol!=="https:"||u.username||u.password)return "";u.hash="";return u.href;}catch{return "";}
  }
  const publisherHost=url=>url.hostname.replace(/^(www\.|m\.|us\.)/,"");
  const publishers=new Map(FerrySources.providers.map(p=>[publisherHost(new URL(p.home)),p]));
  function same(a,b){try{return publisherHost(new URL(a))===publisherHost(new URL(b));}catch{return false;}}
  function cleanURL(raw){
    const u=new URL(raw);
    u.hash="";
    for(const k of [...u.searchParams.keys()])if(/^(utm_|ref$|source$)/.test(k))u.searchParams.delete(k);
    u.searchParams.sort();
    return u;
  }
  const all=()=>[...new Map([...starts,...Object.entries(state.titles)]).values()];
  const title=id=>state.titles[id]||starts.get(id);
  function source(t){
    if(t.source==="website")return {id:t.source,name:new URL(t.url).hostname,type:"website"};
    return providers.get(t.source)||{id:"custom",name:"My feeds",type:"feed"};
  }
  async function fetchDoc(url){
    if(!address(url))throw Error("Choose a public HTTPS source.");
    if(requests.has(url))return requests.get(url);
    const task=(async()=>{const r=await FerryDevice.call("catalog",{op:"fetch",url});if(typeof r.body!=="string"||!r.body.trim())throw Error("The publisher could not be reached.");return {body:r.body,url:address(r.url)||url};})();
    requests.set(url,task);try{return await task;}finally{requests.delete(url);}
  }
  function html(body){
    // Avoid loading resources while inspecting an inert catalog document.
    return new DOMParser().parseFromString(body.replace(/\s(?:srcset|src|poster|background)\s*=/gi," data-catalog-resource="),"text/html");
  }
  const direct=(node,k)=>Array.from(node?.children||[]).find(el=>el.localName.toLowerCase()===k);
  function entries(rows){
    const seen=new Set(),out=[];for(const r of rows){if(!r.url||!r.name)continue;const url=chapterURL(r.url);if(seen.has(url))continue;seen.add(url);out.push({...r,url,name:name(r.name)});}return out;
  }
  function xml(doc){
    const x=new DOMParser().parseFromString(doc.body,"application/xml");
    if(x.getElementsByTagName("parsererror").length)throw Error("This source did not return a readable feed.");
    const root=x.documentElement,channel=direct(root,"channel")||root,rows=[];
    if(!["rss","rdf","feed"].includes(root.localName.toLowerCase()))throw Error("Choose an RSS or Atom series feed.");
    const list=Array.from(x.getElementsByTagNameNS("*","item")).concat(Array.from(x.getElementsByTagNameNS("*","entry")));
    for(const node of list){
      const links=Array.from(node.children).filter(a=>a.localName.toLowerCase()==="link");
      const link=links.find(a=>(!a.getAttribute("rel")||a.getAttribute("rel")==="alternate")&&(!a.getAttribute("type")||a.getAttribute("type").includes("html")));
      const raw=link?.getAttribute("href")||link?.textContent||direct(node,"guid")?.textContent;
      const date=direct(node,"published")||direct(node,"pubdate")||direct(node,"updated")||direct(node,"date");
      const base=address(node.getAttribute("xml:base")||root.getAttribute("xml:base"),doc.url)||doc.url;
      rows.push({name:name(direct(node,"title")?.textContent),url:address(raw,base),date:date?.textContent||""});
    }
    return {name:name(direct(channel,"title")?.textContent),rows:entries(rows),more:""};
  }
  function webPage(doc,t){
    const dom=html(doc.body),id=new URL(t.url).searchParams.get("title_no"),rows=[];
    for(const a of dom.querySelectorAll("a[href]")){
      const u=address(a.getAttribute("href"),doc.url);if(!u||!same(u,t.url))continue;const p=new URL(u),n=p.searchParams.get("episode_no");
      if(p.searchParams.get("title_no")!==id||!n||!p.pathname.includes("/viewer"))continue;
      const text=name(a.querySelector(".subj,.title,.episode_title")?.textContent||a.getAttribute("title")||a.textContent);
      rows.push({url:u,name:text||"Episode "+n,number:Number(n),date:name(a.querySelector(".date,time")?.textContent)});
    }
    const current=Number(new URL(doc.url).searchParams.get("page")||1);
    let more="";for(const a of dom.querySelectorAll("a[href]")){const u=address(a.getAttribute("href"),doc.url);if(!u||!same(u,t.url))continue;
      const p=new URL(u);if(p.searchParams.get("title_no")===id&&Number(p.searchParams.get("page"))===current+1&&!p.searchParams.has("episode_no")){more=u;break;}}
    return {name:pageTitle(dom),rows:entries(rows.sort((a,b)=>b.number-a.number)),more};
  }
  const noChapters="No chapter list found. Try the series page or its RSS or Atom feed.";
  const chapterText=/(?:^|\s)(?:chapter|chap|ch|episode|ep|cap[ií]tulo|cap|глава|第)[-. #:]*(\d+(?:[.,]\d+)?)|(\d+(?:\.\d+)?)\s*(?:화|話|话|章)/iu;
  function chapterPath(path){
    const trimmed=path.replace(/\/$/,""),boundary=trimmed.lastIndexOf("/");
    let leaf=trimmed.slice(boundary+1);
    try{leaf=decodeURIComponent(leaf);}catch{return;}
    const match=leaf.match(/^(?:chapter|chap|ch|episode|ep|cap[ií]tulo|cap|глава|glava|第)[-_. ]*(\d+(?:[.-]\d+)?)/iu)||
      leaf.match(/^(\d+(?:\.\d+)?)(?:화|話|话|章)/u);
    if(match)return {parent:trimmed.slice(0,boundary),number:match[1]};
  }
  function seriesName(label){
    return name(label).replace(/\s*(?:[-|–:]\s*)?(?:(?:chapter|chap\.?|episode|ep\.?|cap[ií]tulo|глава|第)\s*#?\s*\d+|\d+\s*(?:화|話|话|章)).*$/iu,"").trim();
  }
  function pageTitle(dom){
    return seriesName(dom.querySelector('meta[property="og:title"]')?.content||dom.querySelector("h1")?.textContent||dom.title);
  }
  // Keep the series identity stable even when a saved chapter was opened on a mobile site.
  function websiteRoute(raw){
    const url=cleanURL(raw),path=url.pathname,params=url.searchParams;
    const provider=publishers.get(publisherHost(url));
    if(provider?.type==="naver"&&/^\d+$/.test(params.get("titleId")||"")&&/^\/webtoon\/(list|detail)/.test(path)){
      const id=provider.home+"/webtoon/list?titleId="+params.get("titleId");
      return {id,url:id,source:provider.id};
    }
    if(provider?.type==="webtoon"&&/^\d+$/.test(params.get("title_no")||"")&&/\/(list|viewer)\/?$/.test(path)){
      const series=path.replace(/\/[^/]+\/viewer\/?$/, "/list").replace(/\/$/,"");
      const id=provider.home+series+"?title_no="+params.get("title_no");
      return {id,url:id,source:provider.id};
    }
    if(provider?.type==="xkcd"&&/^\/(\d+|archive)?\/?$/.test(path))return FerrySources.titles.find(t=>t.source===provider.id);
    if(provider?.type==="pepper"&&/^\/[\w-]+\/webcomic\//.test(path)){
      const first=FerrySources.titles.find(t=>t.source===provider.id);
      const id=first.id.replace("/en/", "/"+path.split("/")[1]+"/");
      return {id,url:id,source:provider.id,title:first.title,original:first.original};
    }
    if(provider?.type==="manga"&&/^\/episode\/\d+\/?$/.test(path)){
      const id=provider.home+path.replace(/\/$/,"");
      return {id,url:id,source:provider.id};
    }
    const parent=chapterPath(path)?.parent;
    const id=parent?url.origin+parent:url.href.replace(/\/$/,"");
    return {id,url:url.href,source:"website"};
  }
  function chapterURL(raw){
    const url=cleanURL(raw),params=url.searchParams;
    if(/^(m\.)?comic\.naver\.com$/.test(url.hostname)&&url.pathname==="/webtoon/detail"&&params.has("no")&&params.has("titleId")){
      url.hostname="m.comic.naver.com";
      url.search=new URLSearchParams({no:params.get("no"),titleId:params.get("titleId")});
    }else if(/^(www\.|m\.)?webtoons\.com$/.test(url.hostname)&&/\/viewer\/?$/.test(url.pathname)&&params.has("episode_no")&&params.has("title_no")){
      url.hostname="www.webtoons.com";
      url.search=new URLSearchParams({episode_no:params.get("episode_no"),title_no:params.get("title_no")});
    }
    return url.href;
  }
  function websiteRows(dom,base){
    const rows=[],page=new URL(base),chapter=chapterPath(page.pathname);
    const parent=chapter?.parent??page.pathname.replace(/\/$/,"");
    let indexed=!chapter;
    for(const node of dom.querySelectorAll("a[href],select option[value],select option[data-c]")){
      const raw=node.getAttribute("href")||node.getAttribute("data-c")||node.getAttribute("value");
      const option=node.tagName==="OPTION";
      const url=address(raw,option&&chapter?page.origin+parent+"/":base);if(!url||!same(url,base))continue;
      const path=new URL(url).pathname,label=name(node.textContent||node.getAttribute("title"));
      const matched=chapterPath(path),text=label.match(chapterText);
      if(!matched&&!text)continue;
      // Exclude links to recommendations and advertisements outside this series.
      if(parent&&path!==parent&&!path.startsWith(parent+"/"))continue;
      const number=Number((matched?.number||text?.[1]||text?.[2]).replace(/[,-]/,"."));
      if(!Number.isFinite(number))continue;
      if(option||node.closest('[class*="chapter-list"],[class*="list-chapter"],[id*="chapter-list"]'))indexed=true;
      rows.push({url,number,name:text?label:"Chapter "+number});
    }
    const list=entries(rows.sort((a,b)=>b.number-a.number));
    // Two adjacent links on a chapter page can stay unchanged as the series grows.
    return indexed||list.length>2?list:[];
  }
  async function websitePage(t){
    const doc=await fetchDoc(t.url);
    if(/^\s*(?:(?:<\?[^>]*>|<!--[\s\S]*?-->)\s*)*<(rss|feed|rdf:RDF)\b/i.test(doc.body))return {...xml(doc),feed:t.url};
    const dom=html(doc.body),rows=websiteRows(dom,doc.url);
    if(rows.length)return {name:pageTitle(dom),rows};
    const alternate=dom.querySelector('link[rel~="alternate"][type="application/rss+xml"],link[rel~="alternate"][type="application/atom+xml"]');
    const feed=address(alternate?.getAttribute("href"),doc.url);
    if(chapterPath(new URL(t.url).pathname)?.parent&&t.url!==t.id){
      const listing=await websitePage({id:t.id,url:t.id});
      return {...listing,index:t.id};
    }
    if(feed&&same(feed,doc.url))return {...xml(await fetchDoc(feed)),feed};
    throw Error(noChapters);
  }
  async function chapters(t,more=""){
    const p=source(t);if(p.type==="feed")return xml(await fetchDoc(t.url));
    if(p.type==="website")return websitePage(t);
    if(p.type==="naver")return FerryReleases.naverSeries(Number(new URL(t.url).searchParams.get("titleId")),Number(more)||1);
    if(p.type==="pepper"){
      const doc=await fetchDoc(p.index),arr=JSON.parse(doc.body);
      const rows=arr.filter(a=>/^ep\d+_[\w-]+$/i.test(a.name)).map(a=>({name:a.name.replace(/^ep(\d+)_/i,"Episode $1 · ").replace(/-/g," "),url:address(a.name+".html",t.url),number:Number(a.name.match(/\d+/)[0])})).sort((a,b)=>b.number-a.number);
      return {rows:entries(rows)};
    }
    if(p.type==="xkcd"){
      const doc=await fetchDoc(p.index),rows=Array.from(html(doc.body).querySelectorAll("a[href]")).map(a=>({url:address(a.getAttribute("href"),doc.url),name:name(a.textContent),date:a.getAttribute("title")||""})).filter(r=>r.url&&same(r.url,p.home)&&/^\/\d+\/?$/.test(new URL(r.url).pathname));return {rows:entries(rows)};
    }
    if(p.type==="webtoon"){
      try{const doc=await fetchDoc(more||t.url),result=webPage(doc,t);if(result.rows.length)return result;}catch(e){if(more)throw e;}
      return xml(await fetchDoc(t.url.replace("/list?","/rss?")));
    }
    const doc=await fetchDoc(t.url),dom=html(doc.body);
    const feed=Array.from(dom.querySelectorAll("link[href],a[href]")).map(a=>address(a.getAttribute("href"),doc.url)).find(u=>u&&same(u,doc.url)&&/\/atom\/series\/\d+/.test(u));
    const series=dom.querySelector("[data-giga_series]")?.getAttribute("data-giga_series");
    const feedURL=feed||(/^\d+$/.test(series||"")?address("/atom/series/"+series,doc.url):"");
    if(feedURL)try{const result=xml(await fetchDoc(feedURL));if(result.rows.length)return {...result,feed:feedURL};}catch{}
    const containers=dom.querySelectorAll('[class*="series-episode"],[class*="episode-list"],[class*="EpisodeList"],[id*="episode-list"]');
    const links=Array.from(containers).flatMap(c=>Array.from(c.querySelectorAll("a[href]")));
    const rows=links.map(a=>({name:name(a.querySelector('[class*="title"],h3,h4')?.textContent||a.textContent),url:address(a.getAttribute("href"),doc.url)})).filter(r=>r.url&&same(r.url,doc.url)&&/\/episode\/\d+\/?$/.test(new URL(r.url).pathname));
    if(!rows.length)throw Error("The publisher has not exposed a chapter list here.");return {name:pageTitle(dom),rows:entries(rows)};
  }
  function starter(t){return {rows:t.seed?[t.seed]:[],more:"",updated:0};}
  async function cached(t){if(hot.has(t.id))return hot.get(t.id);const d=(await FerryData.read("session",["catalog:"+t.id]))[0]||starter(t);hot.set(t.id,d);return d;}
  function onUpdate(callback,changed){onNewChapters=callback;onStateChange=changed;}
  function baseline(rows){
    return {head:rows.slice(0,120).map(r=>r.url),date:rows[0]?.date||"",number:rows[0]?.number};
  }
  function compareUpdates(t,rows,previous){
    const f=state.follows[t.id];if(!f)return;
    const known=new Set([...(f.head||[]),...f.news,...previous.map(row=>row.url)]);
    let added=[];
    if(f.head?.length){
      // If the feed has completely rotated, compare sequence numbers or publication dates.
      const overlap=rows.findIndex(r=>known.has(r.url)),date=Date.parse(f.date);
      added=rows.filter((row,index)=>{
        if(known.has(row.url)||state.read[row.url])return false;
        if(Number.isFinite(f.number)&&Number.isFinite(row.number))return row.number>f.number;
        return overlap>=0?index<overlap:Date.parse(row.date)>date;
      });
    }
    Object.assign(f,baseline(rows));
    f.news=[...added.map(row=>row.url),...f.news].slice(0,160);
    save();
    if(added.length&&onNewChapters)Promise.resolve().then(()=>onNewChapters(t,added)).catch(()=>{});
  }
  async function saveRows(t,result,previous,older=false){
    const fresh=entries(result.rows);
    if(!fresh.length)throw Error(noChapters);
    const [first,rest]=older?[previous.rows,fresh]:[fresh,previous.rows];
    const included=new Set(first.map(row=>row.url));
    const rows=first.concat(rest.filter(row=>!included.has(row.url)));
    const value={rows,more:result.more||"",updated:Date.now()};
    hot.set(t.id,value);
    await FerryData.write("session",[["catalog:"+t.id,value]]);
    if(!older)compareUpdates(t,fresh,previous.rows);
    return value;
  }
  const refreshes=new Map();
  async function refresh(t,older=false){
    const id=t.id;if(refreshes.has(id))return refreshes.get(id);
    const task=(async()=>{const old=await cached(t),result=await chapters(t,older?old.more:"");
      if(!result.rows.length)throw Error("This feed currently lists no readable chapter links.");
      return saveRows(t,result,old,older);})();
    refreshes.set(id,task);try{return await task;}finally{refreshes.delete(id);}
  }
  async function setFollow(t,on,sync=true){
    if(!on)delete state.follows[t.id];else if(!state.follows[t.id]){
      const c=await cached(t);state.follows[t.id]={...baseline(c.updated?c.rows:[]),news:[]};
    }
    save();if(sync&&starts.has(t.id))FerryAccount.queue("follow:"+t.id,on);
  }
  const follow=t=>setFollow(t,!state.follows[t.id]);
  function mark(t,url,on){
    url=chapterURL(url);
    if(on){
      state.read[url]=Date.now();
      const follow=state.follows[t.id];
      if(follow)follow.news=follow.news.filter(u=>u!==url);
    }else delete state.read[url];
    save();
  }
  function canFollow(doc){
    return !!doc&&!doc.local&&!!address(doc.url)&&!!FerryWeb.address(doc.url);
  }
  function savedTitle(doc){
    if(!canFollow(doc))return;
    const route=websiteRoute(doc.url),row=chapterURL(address(doc.catalog?.url)||doc.url);
    const known=title(state.links[route.id])||title(doc.catalog?.titleId)||title(route.id)||title(route.url);
    if(known&&state.follows[known.id])return known;
    for(const [id,follow] of Object.entries(state.follows)){
      if(follow.head?.includes(row)||follow.news.includes(row)||title(id)?.origin===route.id)return title(id);
    }
    return known;
  }
  function isFollowing(doc){return !!state.follows[savedTitle(doc)?.id];}
  function markWebsite(doc){
    const t=savedTitle(doc);
    if(t)mark(t,address(doc.catalog?.url)||doc.url,true);
  }
  async function addFeed(raw,doc={}){
    if(!canFollow({url:raw}))throw Error("Enter a chapter, series or feed URL.");
    const route=websiteRoute(raw),known=savedTitle({url:raw,catalog:raw===doc.url?doc.catalog:null});
    const requested=doc.url&&raw!==doc.url?websiteRoute(doc.url).id:"";
    if(known){
      const data=await cached(known);
      if(!data.updated||Date.now()-data.updated>=15*60000)await refresh(known);
      if(requested)state.links[requested]=known.id;
      await setFollow(known,true);
      return known;
    }
    const result=await chapters(route);
    if(!result.rows.length)throw Error(noChapters);
    let label=doc.catalog?.series||route.title||result.name||seriesName(doc.publisherTitle||doc.title);
    if(!label&&route.source==="naver"){
      try{
        const page=await fetchDoc(route.url.replace("://comic.","://m.comic."));
        label=pageTitle(html(page.body));
      }catch{}
    }
    const bundled=result.feed&&FerrySources.titles.find(t=>t.source===route.source&&result.rows.some(row=>row.url===t.url));
    const id=bundled?.id||result.feed||route.id;
    const t=title(id)||{id,source:result.feed?"custom":route.source,url:result.feed||result.index||route.url,
      title:name(label)||new URL(route.url).hostname,original:route.original||"",origin:route.id};
    await saveRows(t,result,await cached(t));
    if(!title(id))state.titles[id]=t;
    if(requested)state.links[requested]=id;
    await setFollow(t,true);
    return t;
  }
  async function toggleWebsite(doc){
    if(!canFollow(doc))throw Error("Enter a chapter, series or feed URL.");
    const known=savedTitle(doc);
    if(known&&state.follows[known.id]){
      await setFollow(known,false);
      return false;
    }
    await addFeed(doc.url,doc);
    return true;
  }
  let followingCheck=null;
  async function updateFollowed(force=false){
    if(followingCheck)return followingCheck;
    const titles=Object.keys(state.follows).map(title).filter(Boolean);
    if(!titles.length)return 0;
    let cursor=0,failed=0;
    const run=Promise.all([0,1].map(async()=>{
      while(cursor<titles.length){
        const t=titles[cursor++];
        try{
          const data=await cached(t);
          if(force||Date.now()-data.updated>=15*60000)await refresh(t);
        }catch{failed++;}
      }
    })).then(()=>failed);
    followingCheck=run;try{return await run;}finally{if(followingCheck===run)followingCheck=null;}
  }
  async function discover(id){
    const p=providers.get(id);if(!p||!["manga","webtoon"].includes(p.type))return 0;
    const doc=await fetchDoc(p.index),dom=html(doc.body),known=new Set(all().filter(t=>t.source===id).map(t=>t.title)),prior=all();let n=0;
    for(const a of dom.querySelectorAll("a[href]")){
      const u=address(a.getAttribute("href"),doc.url);if(!u||!same(u,p.home))continue;
      const url=new URL(u),web=p.type==="webtoon";if(web?!/\/list\/?$/.test(url.pathname)||!url.searchParams.get("title_no"):!/^\/episode\/\d+\/?$/.test(url.pathname))continue;
      const label=name(a.querySelector('[class*="subj"],[class*="title"],h2,h3')?.textContent||a.querySelector("img[alt]")?.alt||a.getAttribute("title"));
      if(!label||known.has(label)||/^(第?\d+[話回]|read more)$/i.test(label))continue;
      if(web){const k=url.searchParams.get("title_no");url.search="";url.searchParams.set("title_no",k);if(prior.some(t=>t.source===id&&new URL(t.url).searchParams.get("title_no")===k))continue;}
      const key=cleanURL(url.href).href;if(title(key))continue;
      state.titles[key]={id:key,source:id,title:label,original:"",url:key,seed:web?null:{name:"Publisher’s episode",url:key}};known.add(label);if(++n>=100)break;
    }save();return n;
  }
  return {providers,all,title,source,cached,refresh,follow,setFollow,mark,addFeed,discover,updateFollowed,state,xml,webPage,address,fetchDoc,html,
    canFollow,isFollowing,toggleWebsite,markWebsite,onUpdate,chapterURL};
})();
