/* Recent, public original-language releases from publisher catalogs. */
const FerryReleases=(()=>{
  const naver="https://comic.naver.com", jump="https://shonenjumpplus.com";
  const providers=[
    {id:"naver",name:"NAVER WEBTOON",lang:"ko",home:naver+"/webtoon"},
    {id:"jump",name:"Shōnen Jump+",lang:"ja",home:jump+"/"},
  ];
  const dayMs=86400000,ttl=30*60000, rows=new Map();
  const clean=s=>typeof s==="string"?s.replace(/\s+/g," ").trim().slice(0,200):"";
  function marketDate(now){
    return new Date(now+9*3600000).toISOString().slice(0,10);
  }
  function naverDate(raw){
    const m=clean(raw).match(/^(\d{2}|\d{4})\.(\d{1,2})\.(\d{1,2})\.?$/);
    if(!m)return "";
    const date=m[1].padStart(4,"0").replace(/^00/,"20")+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0");
    return Number.isFinite(Date.parse(date))?date:"";
  }
  function validURL(raw,base,host){
    const url=FerryCatalog.address(raw,base);
    return url&&new URL(url).hostname===host?url:"";
  }
  function image(raw,home,hosts){
    const url=FerryCatalog.address(raw,home);
    return url&&hosts.includes(new URL(url).hostname)?url:"";
  }
  function articleRows(doc,id){
    if(Number(doc.titleId)!==id)return [];
    return (Array.isArray(doc.articleList)?doc.articleList:[]).filter(r=>!r.charge&&!r.thumbnailLock&&Number.isSafeInteger(r.no)&&r.no>0).map(r=>({
      name:clean(r.subtitle)||"Episode "+r.no,number:r.no,date:naverDate(r.serviceDateDescription),
      url:"https://m.comic.naver.com/webtoon/detail?titleId="+id+"&no="+r.no,
      thumb:image(r.thumbnailUrl,naver,["image-comic.pstatic.net"]),
    }));
  }
  async function naverSeries(id,page=1){
    if(!Number.isSafeInteger(id)||id<1)throw Error("Invalid publisher title.");
    const data=JSON.parse((await FerryCatalog.fetchDoc(naver+"/api/article/list?titleId="+id+"&page="+page)).body);
    return {rows:articleRows(data,id),more:Number(data.pageInfo?.totalPages??data.pageInfo?.totalPage)>page?String(page+1):""};
  }
  async function naverUpdates(now){
    const p=providers[0],today=marketDate(now),days=["SUNDAY","MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY"];
    const list=JSON.parse((await FerryCatalog.fetchDoc(naver+"/api/webtoon/titlelist/weekday?week=all")).body).titleListMap;
    const weekday=new Date(today).getUTCDay(),found=[],seen=new Set();
    for(let offset=0;offset<3;offset++){
      const day=days[(weekday+7-offset)%7],fresh=(list?.[day]||[]).filter(t=>t.adult===false&&!t.rest&&!t.finish);
      for(const t of [...fresh.sort((a,b)=>Number(!!b.up)-Number(!!a.up)||Number(!!b.openToday)-Number(!!a.openToday))].slice(0,3)){
        if(!Number.isSafeInteger(t.titleId)||seen.has(t.titleId)||!clean(t.titleName))continue;
        seen.add(t.titleId);found.push(t);
      }
    }
    const recent=[];
    // Limit requests even when the publisher lists hundreds of series.
    for(let i=0;i<found.length;i+=4){
      const batch=await Promise.allSettled(found.slice(i,i+4).map(async t=>{
        const {rows:chapters}=await naverSeries(t.titleId);
        const first=chapters.find(c=>c.date&&c.date<=today&&now-Date.parse(c.date)<14*dayMs);
        if(!first)return null;
        return {...first,source:p.id,lang:p.lang,title:clean(t.titleName),
          titleId:naver+"/webtoon/list?titleId="+t.titleId,
          thumb:first.thumb||image(t.thumbnailUrl,naver,["image-comic.pstatic.net"])};
      }));
      recent.push(...batch.filter(r=>r.status==="fulfilled"&&r.value).map(r=>r.value));
      if(recent.length>=6)break;
    }
    if(!recent.length)throw Error("NAVER has no recent public episodes available.");
    return recent;
  }
  function jumpSchedule(body,now){
    const d=FerryCatalog.html(body),today=marketDate(now),y=Number(today.slice(0,4));
    const listing=[];
    for(const group of d.querySelectorAll(".serial-series section.daily")){
      const month=Number(group.querySelector(".date .month")?.textContent);
      const day=Number(group.querySelector(".date .day")?.textContent);
      if(month<1||month>12||day<1||day>31||!month||!day)continue;
      const md=String(month).padStart(2,"0")+"-"+String(day).padStart(2,"0");
      const year=Number(today.slice(5,7))<=1&&month===12?y-1:y,date=year+"-"+md;
      if(date>today||now-Date.parse(date)>8*dayMs)continue;
      for(const a of group.querySelectorAll(".daily-series-item > a[href]")){
        const url=validURL(a.getAttribute("href"),jump,"shonenjumpplus.com");
        const title=clean(a.querySelector(".daily-series-title")?.textContent);
        if(!url||!title||!/^\/episode\/\d+\/?$/.test(new URL(url).pathname))continue;
        const cover=a.querySelector(".daily-series-thumb-horizontal")?.getAttribute("data-catalog-resource");
        listing.push({url,title,date,thumb:image(cover,jump,["cdn-scissors.gigaviewer.com","cdn-ak-img.shonenjumpplus.com"])});
      }
    }
    return listing.sort((a,b)=>b.date.localeCompare(a.date));
  }
  async function jumpUpdates(now){
    const p=providers[1],recent=jumpSchedule((await FerryCatalog.fetchDoc(p.home)).body,now),seen=new Set();
    if(!recent.length)throw Error("Shōnen Jump+ has no current release list available.");
    const unique=recent.filter(r=>{if(seen.has(r.title))return false;seen.add(r.title);return true;}).slice(0,10),verified=[];
    for(let i=0;i<unique.length;i+=4){
      const batch=await Promise.allSettled(unique.slice(i,i+4).map(async r=>{
        const response=await FerryCatalog.fetchDoc(r.url),doc=FerryCatalog.html(response.body);
        const raw=doc.querySelector("#episode-json")?.getAttribute("data-value");
        const ep=raw?JSON.parse(raw).readableProduct:null,time=Date.parse(ep?.publishedAt||"");
        if(!ep?.isPublic||!Number.isFinite(time)||time>now||now-time>8*dayMs)return null;
        return {...r,date:marketDate(time),name:clean(ep.title)||"Latest episode",source:p.id,lang:p.lang,
          title:clean(ep.series?.title)||r.title};
      }));
      verified.push(...batch.filter(r=>r.status==="fulfilled"&&r.value).map(r=>r.value));
      if(verified.length>=6)break;
    }
    if(!verified.length)throw Error("No recent episodes could be verified.");
    return verified;
  }
  let cached,request;
  function read(){return cached??(FerryData.read("session",["original-releases-v1"]).then(([data])=>data||{},()=>{}));}
  async function load(manual=false,changed=()=>{}){
    if(request)return request;
    request=(async()=>{
      const state=await read()||{},now=Date.now();cached=state;
      function report(){
        rows.clear();
        const last=Object.values(state).flatMap(s=>s.rows||[]).filter(r=>Date.parse(r.date)>now-14*dayMs)
          .sort((a,b)=>b.date.localeCompare(a.date));
        for(const row of last)rows.set(row.url,row);
        changed([...rows.values()]);
      }
      report();
      await Promise.allSettled([naverUpdates,jumpUpdates].map(async (update,i)=>{
        const key=providers[i].id;
        if(!manual&&now-(state[key]?.attempt||0)<(state[key]?.error?2*60000:ttl))return;
        try{state[key]={rows:await update(now),attempt:now};}
        catch{state[key]={...state[key],attempt:now,error:true};}
        report();
      }));
      await FerryData.write("session",[["original-releases-v1",state]]).catch(()=>{});
      return [...rows.values()];
    })();
    try{return await request;}finally{request=null;}
  }
  return {providers,load,naverSeries,jumpSchedule};
})();

