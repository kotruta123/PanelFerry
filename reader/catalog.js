/* Reader-side metadata only. Only public HTTPS links are opened in the separate publisher view. */
const FerryCatalog=(()=>{
  const store="FerryCatalog22",providers=new Map(FerrySources.providers.map(p=>[p.id,p])),starts=new Map(FerrySources.titles.map(t=>[t.id,t])),hot=new Map(),requests=new Map();
  function load(){try{return JSON.parse(localStorage.getItem(store)||"{}");}catch{return {};}}
  const state={titles:{},follows:{},read:{},...load()};function save(){try{localStorage.setItem(store,JSON.stringify(state));}catch{}}
  const name=v=>String(v||"").replace(/\s+/g," ").trim().slice(0,240);
  function address(raw,base){
    if(!raw||!String(raw).trim())return "";try{const u=new URL(raw,base);if(u.protocol!=="https:"||u.username||u.password)return "";u.hash="";return u.href;}catch{return "";}
  }
  function same(a,b){try{return new URL(a).hostname.replace(/^(www\.|m\.|us\.)/,"")===new URL(b).hostname.replace(/^(www\.|m\.|us\.)/,"");}catch{return false;}}
  function canonical(raw){const u=new URL(raw);for(const k of [...u.searchParams.keys()])if(/^(utm_|ref$|source$)/.test(k))u.searchParams.delete(k);u.searchParams.sort();return u.href;}
  const all=()=>[...new Map([...starts,...Object.entries(state.titles)]).values()];
  const title=id=>state.titles[id]||starts.get(id);
  function source(t){return providers.get(t.source)||{id:"custom",name:"My feeds",type:"feed"};}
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
    const seen=new Set(),out=[];for(const r of rows){if(!r.url||!r.name)continue;const url=canonical(r.url);if(seen.has(url))continue;seen.add(url);out.push({...r,url,name:name(r.name)});}return out;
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
    return {rows:entries(rows.sort((a,b)=>b.number-a.number)),more};
  }
  async function chapters(t,more=""){
    const p=source(t);if(p.type==="feed")return xml(await fetchDoc(t.url));
    if(p.type==="naver")return FerryReleases.naverSeries(Number(new URL(t.url).searchParams.get("titleId")),Number(more)||1);
    if(p.type==="pepper"){
      const doc=await fetchDoc(p.index),arr=JSON.parse(doc.body);
      const rows=arr.filter(a=>/^ep\d+_[\w-]+$/i.test(a.name)).map(a=>({name:a.name.replace(/^ep(\d+)_/i,"Episode $1 · ").replace(/-/g," "),url:address("/en/webcomic/"+a.name+".html",p.home),number:Number(a.name.match(/\d+/)[0])})).sort((a,b)=>b.number-a.number);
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
    if(feedURL)try{const result=xml(await fetchDoc(feedURL));if(result.rows.length)return result;}catch{}
    const containers=dom.querySelectorAll('[class*="series-episode"],[class*="episode-list"],[class*="EpisodeList"],[id*="episode-list"]');
    const links=Array.from(containers).flatMap(c=>Array.from(c.querySelectorAll("a[href]")));
    const rows=links.map(a=>({name:name(a.querySelector('[class*="title"],h3,h4')?.textContent||a.textContent),url:address(a.getAttribute("href"),doc.url)})).filter(r=>r.url&&same(r.url,doc.url)&&/\/episode\/\d+\/?$/.test(new URL(r.url).pathname));
    if(!rows.length)throw Error("The publisher has not exposed a chapter list here.");return {rows:entries(rows)};
  }
  function starter(t){return {rows:t.seed?[t.seed]:[],more:"",updated:0};}
  async function cached(t){if(hot.has(t.id))return hot.get(t.id);const d=(await FerryData.read("session",["catalog:"+t.id]))[0]||starter(t);hot.set(t.id,d);return d;}
  function compareUpdates(id,rows,older){
    const f=state.follows[id];if(!f||older||!rows.length)return;
    if(f.head?.length){const known=new Set(f.head);let overlap=rows.findIndex(r=>known.has(r.url));
      if(overlap<0){const date=Date.parse(f.date);overlap=Number.isFinite(date)?rows.findIndex(r=>!(Date.parse(r.date)>date)):0;if(overlap<0)overlap=rows.length;}
      const added=rows.slice(0,overlap).map(r=>r.url).filter(url=>!state.read[url]);f.news=[...new Set([...added,...f.news])].slice(0,160);
    }f.head=rows.slice(0,120).map(r=>r.url);f.date=rows[0].date||"";save();
  }
  const refreshes=new Map();
  async function refresh(t,older=false){
    const id=t.id;if(refreshes.has(id))return refreshes.get(id);
    const task=(async()=>{const old=await cached(t),result=await chapters(t,older?old.more:"");
      if(!result.rows.length)throw Error("This feed currently lists no readable chapter links.");
      const fresh=entries(result.rows);compareUpdates(id,fresh,older);
      const list=entries(older?[...old.rows,...fresh]:[...fresh,...old.rows]);
      const value={rows:list,more:older?result.more||"":result.more||"",updated:Date.now()};
      hot.set(id,value);await FerryData.write("session",[["catalog:"+id,value]]);return value;})();
    refreshes.set(id,task);try{return await task;}finally{refreshes.delete(id);}
  }
  async function setFollow(t,on,sync=true){
    if(!on)delete state.follows[t.id];else if(!state.follows[t.id]){
      const c=await cached(t);state.follows[t.id]={head:c.updated?c.rows.slice(0,120).map(r=>r.url):[],date:c.rows[0]?.date||"",news:[]};
    }
    save();if(sync&&starts.has(t.id))FerryAccount.queue("follow:"+t.id,on);
  }
  const follow=t=>setFollow(t,!state.follows[t.id]);
  function mark(t,url,on){if(on){state.read[url]=Date.now();if(state.follows[t.id])state.follows[t.id].news=state.follows[t.id].news.filter(u=>u!==url);}else delete state.read[url];save();}
  async function addFeed(raw){
    const url=address(raw);if(!url)throw Error("Enter the full HTTPS feed URL.");const data=xml(await fetchDoc(url));
    if(!data.rows.length)throw Error("This feed has no readable chapter links.");
    const t={id:url,source:"custom",title:data.name||new URL(url).hostname,original:"",url};state.titles[url]=t;
    const value={rows:data.rows,more:"",updated:Date.now()};hot.set(url,value);await FerryData.write("session",[["catalog:"+url,value]]);
    if(!state.follows[url])await follow(t);save();return t;
  }
  let followingCheck=null,lastChecked=0;
  async function updateFollowed(force=false){
    if(followingCheck)return followingCheck;
    const titles=Object.keys(state.follows).map(title).filter(Boolean);
    if(!titles.length||(!force&&Date.now()-lastChecked<15*60000))return 0;
    lastChecked=Date.now();let cursor=0,failed=0;
    const run=Promise.all([0,1].map(async()=>{
      while(cursor<titles.length){
        const t=titles[cursor++];
        try{
          const data=await cached(t);
          if(force||Date.now()-data.updated>15*60000)await refresh(t);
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
      const key=canonical(url.href);if(title(key))continue;
      state.titles[key]={id:key,source:id,title:label,original:"",url:key,seed:web?null:{name:"Publisher’s episode",url:key}};known.add(label);if(++n>=100)break;
    }save();return n;
  }
  return {providers,all,title,source,cached,refresh,follow,setFollow,mark,addFeed,discover,updateFollowed,state,xml,webPage,address,fetchDoc,html};
})();
