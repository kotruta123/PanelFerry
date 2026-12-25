(() => {
  "use strict";
  const $ = sel => document.querySelector(sel);
  const main = $("#main"), modal = $("#modal");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&" : "&amp;", "<" : "&lt;", ">" : "&gt;", '"' : "&quot;", "'" : "&#39;"}[c]));
  const paths = {
    search : "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0zM16 16l5 5",
    refresh : "M20 5v5h-5M4 19v-5h5M4 10a8 8 0 0 1 15-2l1 2M4 14l1 2a8 8 0 0 0 15-2",
    panels : "M3 4h18v16H3zM11 4v16M11 12h10",
    dialogue : "M7 4h10a4 4 0 0 1 4 4v6a4 4 0 0 1-4 4h-7l-6 3 1-4a4 4 0 0 1-2-3V8a4 4 0 0 1 4-4zM8 9h8M8 13h5",
    archive : "M3 4h18v4H3zM5 8v12h14V8M9 12h6",
    more : "m6 12 6 6 6-6",
    bell : "M18 9a6 6 0 0 0-12 0c0 5-2 6-2 8h16c0-2-2-3-2-8M10 20a2 2 0 0 0 4 0M12 2v1",
    book : "M3 5c4-1 6 0 9 2 3-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2zm9 2v14", shelf : "M4 4h4v16H4z M10 4h3v16h-3z M15 5l3-1 4 15-3 1z",
    settings : "M4 7h8m4 0h4M4 17h3m4 0h9 M14 4v6M9 14v6", arrow : "M4 12h15m-6-6 6 6-6 6",
    link : "M9 15l6-6m-5-3 2-2a5 5 0 0 1 7 7l-3 3M14 18l-2 2a5 5 0 0 1-7-7l3-3",
    globe : "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-18 0h18M12 3c-4 5-4 13 0 18 4-5 4-13 0-18z", back : "M20 12H4m6-6-6 6 6 6",
    bookmark : "M6 3h12v18l-6-4-6 4z", download : "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5", check : "m4 12 5 5L20 6", close : "m6 6 12 12M18 6 6 18",
    page : "M5 3h11l3 3v15H5z M8 10h8m-8 4h8", swap : "M3 8h16l-4-4m6 12H5l4 4", sun : "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
    expand:"M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4", contract:"M4 8h4V4m12 4h-4V4M8 20v-4H4m12 4v-4h4",
    lock : "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3", trash : "M3 6h18m-15 0 1 15h10l1-15M9 6V3h6v3", clock : "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zm-9-5v6l4 2", scan : "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M5 12h14", image : "M3 4h18v16H3z M4 18l5-5 3 3 3-4 5 6 M8 9h.01",
    font : "m3 18 4-12 4 12m-6-4h4m5 0h6m-3-3v7", plug : "M7 3v5m10-5v5M5 8h14v3a7 7 0 0 1-7 7v3", flag : "M5 21V3c5-3 10 3 15 0v10c-5 3-10-3-15 0"
  };
  const ic = name => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + paths[name] + '"/></svg>';
  const art = filename => window.FERRY_ASSETS?.[filename] || "assets/" + filename;
  const sample = window.FERRY_SAMPLE;
  const browser = typeof FerryWeb!=="undefined"&&FerryWeb.web;
  const contextReady = () => typeof FerryCloudAI!=="undefined"&&FerryCloudAI.configured();
  const cloudReady=()=>typeof FerryChapters!=="undefined"&&FerryChapters.eligible();
  const cloudOwner=()=>cloudReady()?FerryChapters.owner():"";
  let sourceOverride='';
  let draft=null,draftVersion=0,draftWrites=Promise.resolve();
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const languageNames = {
    pl:"Polish", tr:"Turkish", ar:"Arabic", vi:"Vietnamese", th:"Thai", id:"Indonesian", hi:"Hindi", pt : "Portuguese", en : "English", ru : "Russian", ja : "Japanese", ko : "Korean", zh : "Chinese", ro : "Romanian", uk : "Ukrainian", fr : "French", es : "Spanish", de : "German", it : "Italian", und : "Uncertain"
  };
  function lang(code) {
    if(code==="ROMANCE")return "Romance languages";
    if (code === "original")return "Original artwork";
    try {
      return languageNames[code] || FerryTargets[code]?.name || new Intl.DisplayNames(["en"], {type : "language"}).of(code) || code;
    } catch {
      return code || "Uncertain";
    }
  }
  function loadPrefs() {
    try {
      return JSON.parse(localStorage.getItem("ferry-prefs") || "{}");
    } catch {
      return {};
    }
  }
  const translationEngine=engine=>["ai","horde","portable"].includes(engine)?engine:"device";
  function selectedEngine(){
    return !FerryAccount.profile()&&["ai","horde"].includes(prefs.engine)?"device":prefs.engine;
  }
  // Sharing is a local choice for one verified reader, not a synced reading
  // preference. Neither a guest nor another account inherits an opt-in.
  const canUseCloud=()=>FerryAccount.profile()?.verified===true&&contextReady()&&FerryCloudAI.available();
  const localReader=()=>FerryAccount.localNamespace?.()||"";
  const cloudFirst=()=>canUseCloud()&&selectedEngine()==="device"&&prefs.contextAI===true&&prefs.contextOwner===localReader();
  const visionEnabled=()=>canUseCloud()&&prefs.cloudVision===true&&prefs.visionOwner===localReader();
  const prefs = Object.assign({theme : "system", size : 20, mode : "translated", target:"en",quality:"best",engine:"device",scope:"auto",artLanguage:"",ocrDetail:"standard",autoNext:"off",websiteLayout:"on",adBlock:"on",hidePromotions:"on"}, loadPrefs());
  const migratePrefs=prefs.engine!==translationEngine(prefs.engine)||["deepLDefault","lettering","letteringRevision"].some(key=>Object.hasOwn(prefs,key));
  prefs.notifyUpdates??="off";
  prefs.notifyReady??="off";
  prefs.engine=translationEngine(prefs.engine);
  prefs.localMode=["adaptive","checked"].includes(prefs.localMode)?prefs.localMode:"fast";
  prefs.finishOffline=prefs.finishOffline==="off"?"off":"on";
  if(!["fast","team","all"].includes(prefs.hordeMode))prefs.hordeMode="standard";
  delete prefs.deepLDefault;
  delete prefs.lettering;
  delete prefs.letteringRevision;
  if(!FerryTargets[prefs.target])prefs.target="en";
  if(migratePrefs){
    try{localStorage.setItem("ferry-prefs",JSON.stringify(prefs));}catch{}
  }
  function theme() {
    let t = prefs.theme === "system" ? (matchMedia("(prefers-color-scheme:dark)").matches ? "night" : "paper") : prefs.theme;
    document.documentElement.dataset.theme = t;
    window.PanelHost?.theme?.(t);
    $('meta[name="theme-color"]').content=t==="night"?"#1b1e25":"#ffffff";
    document.documentElement.style.setProperty("--reader-size", prefs.size + "px");
  }
  function savePrefs(sync=true) {
    try {
      localStorage.setItem("ferry-prefs", JSON.stringify(prefs));
    } catch { }
    theme();
    if(sync)FerryAccount.queue("prefs",syncPrefs());
  }
  theme();
  const media = matchMedia("(prefers-color-scheme:dark)");
  if (media.addEventListener)media.addEventListener("change", theme);
  let db = null, records = [], screen = "home", page = null, current = null, filter = "all", query = "", epoch = 0, notice = "", job = null, openToken = "", renderedMode = "", toastTimer, progressTimer, modalFocus = null;
  let rowWrites = Promise.resolve();
  const membership=FerryMembership({dialog,closeModal,action,esc,toast,screen:()=>screen,go,authDialog,cloudFirst});
  function toast(msg) {
    $("#toast").textContent = FerryUI.engine(msg);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      $("#toast").textContent = "";
    }, 2800);
  }
  function connectDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error("Device storage is unavailable."));
        return;
      }
      const r = indexedDB.open("panel-ferry-v1", 1);
      r.onblocked = () => reject(new Error("Device storage is unavailable."));
      r.onupgradeneeded = () => r.result.createObjectStore("reads", {keyPath : "key"});
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  function transact(mode, op) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("reads", mode);
      let req = op(tx.objectStore("reads"));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }
  function put(record) {
    if(record.inFlight&&live?.rec===record){
      return FerryData.write("session",[[live.flow.token+"/position",{progress:record.progress||0,anchor:record.anchor,bookmark:!!record.bookmark}]]).then(()=>true);
    }
    const meta=syncRecord(record);
    if(meta)FerryAccount.queue("read:"+meta.url,meta);
    if (!db)return Promise.resolve(false);
    const snapshot = Object.assign({}, record);
    rowWrites = rowWrites.catch (() => { }).then(() => transact("readwrite", s => s.put(snapshot)));
    return rowWrites.then(() => true);
  }
  function storeRecord(rec) {
    rememberRecord(rec);
    return put(rec);
  }
  function rememberRecord(rec){
    records = [rec, ...records.filter(x => x.key !== rec.key)].sort((a, b) => b.time-a.time);
  }
  const saveReceipt=rec=>records.includes(rec)?put(rec):false;
  function syncChapter(rec){
    if(!rec?.cloud?.pending||rec.cloud.owner!==cloudOwner())return;
    FerryChapters.upload(rec,saveReceipt).catch(e=>{
      if(rec.cloud?.owner===cloudOwner())toast(e.message);
    });
  }
  function retryChapters(){
    if(cloudOwner())for(const rec of records)syncChapter(rec);
  }
  function nav() {
    const active = (["shelf","settings","library"].includes(screen)) ? screen : "home";
    const html = [["home", "book", "Reader"], ["library","globe","Library"], ["shelf", "shelf", "Shelf"], ["settings", "settings", "Settings"]].map(([v, i, n]) => '<button class="nav" data-do="' +
    v + '"' + (active === v ? ' aria-current="page"' : '') + '>' + ic(i) + n + '</button>').join("");
    document.querySelectorAll("nav").forEach(n => n.innerHTML = html);
  }
  function closeModal() {
    modal.innerHTML = "";
    if (modalFocus && document.contains(modalFocus))modalFocus.focus({preventScroll : true});
    modalFocus = null;
  }
  function dialog(title, body) {
    modalFocus = document.activeElement;
    modal.innerHTML = '<div class="modal-back"><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialogtitle"><div class="spread"><h2 id="dialogtitle">' +
    esc(title) + '</h2><button class="close" data-do="close" aria-label="Close">' + ic("close") + '</button></div>' + body + '</section></div>';
    const f = modal.querySelector("input,button");
    if (f)f.focus();
  }
  function msg(text) {
    return text ? '<p class="error" role="alert">' + esc(FerryUI.engine(text)) + '</p>' : "";
  }
  function action(act, label, icon = "", classes = "btn") {
    return '<button class="' + classes + '" data-do="' + act + '">' + (icon ? ic(icon) : "") + esc(label) + '</button>';
  }
  function mini(act, title, icon, pressed = null) {
    return '<button class="mini" data-do="' + act + '" aria-label="' + esc(title) + '" title="' + esc(title) + '"' + (pressed === null ? '' : ' aria-pressed="' +
    Boolean(pressed) + '"') + '>' + ic(icon) + '</button>';
  }
  function back(dest, label) {
    return '<button class="back" data-do="' + dest + '">' + ic("back") + esc(label) + '</button>';
  }
  function slimUrl(url) {
    if (url === "panelferry:sample")return "Panel Ferry originals";
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }
  function safeUrl(raw) {
    let s = String(raw || "").trim();
    if (!s || /\s/.test(s))throw Error("Paste a full website or chapter link.");
    if (!/^[a-z][a-z\d+.-]*:/i.test(s))s = "https://" + s;
    if(browser){
      if(s.startsWith("http:")&&!s.startsWith(location.origin+"/"))s="https:"+s.slice(5);
      const address=FerryWeb.address(s);
      if(address)return address;
      throw Error("Use a public HTTPS website or image link.");
    }
    let u;
    try {
      u = new URL(s);
    } catch {
      throw Error("That link does not look valid.");
    }
    if (u.protocol==="http:")u.protocol="https:";
    if (u.protocol!=="https:" || !u.hostname || u.username || u.password)throw Error("Use a public HTTPS website or image link.");
    return u.href;
  }
  async function panelBlob(path,signal) {
    if(browser)return FerryWeb.imageBlob(path,signal);
    if(FerryDevice.apple){
      const query=new URL(path,document.baseURI).searchParams;
      const r=await FerryDevice.call("imageData",{url:query.get("url"),page:query.get("page")});
      if(!r.content)throw Error("The publisher’s image could not be saved.");
      const text=atob(r.content),bytes=new Uint8Array(text.length);
      for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
      return new Blob([bytes],{type:r.mime||"application/octet-stream"});
    }
    const r=await fetch(path,{signal});
    if(!r.ok)throw Error("The publisher’s image could not be saved. Reopen the chapter online and try again.");
    return r.blob();
  }
  async function approvePacks(){return true;}
  const readingLine=()=>Math.min(96,innerHeight*.2);
  const fraction=value=>Math.max(0,Math.min(1,value));
  function readingAnchor(){
    const line=readingLine();
    for(const el of main.querySelectorAll(".read-piece:not([hidden])")){
      const rect=el.getBoundingClientRect();
      if(!rect.height||rect.top>line||rect.bottom<=line)continue;
      const image=el.querySelector(".art>img")?.getBoundingClientRect();
      const target=image?.height?image:rect;
      return {index:Number(el.id.slice(6)),offset:fraction((line-target.top)/target.height)};
    }
    return null;
  }
  function scrollToAnchor(anchor){
    if(!Number.isInteger(anchor?.index)||!Number.isFinite(anchor.offset))return false;
    const el=document.getElementById("piece-"+anchor.index);
    if(!el||el.hidden)return false;
    const rect=el.getBoundingClientRect();
    if(!rect.height)return false;
    const image=el.querySelector(".art>img")?.getBoundingClientRect();
    const target=image?.height?image:rect;
    const point=Math.max(rect.top,Math.min(rect.bottom-1,target.top+fraction(anchor.offset)*target.height));
    window.scrollTo({top:Math.max(0,scrollY+point-readingLine()),behavior:"instant"});
    return true;
  }
  function restorePosition(rec){
    if(!scrollToAnchor(rec.anchor))window.scrollTo({top:Math.max(0,document.documentElement.scrollHeight-innerHeight)*(rec.progress||0),behavior:"instant"});
  }
  function flushProgress() {
    if (screen !== "read" || !current)return;
    const max = Math.max(0, document.documentElement.scrollHeight-innerHeight);
    const position=max > 1 ? Math.min(1, Math.max(0, scrollY/max)) : 0;
    const anchor=readingAnchor(),prev=current.anchor;
    if(Math.abs(position-(current.progress||0))<.001&&prev?.index===anchor?.index&&
      Math.abs((prev?.offset||0)-(anchor?.offset||0))<.005)return;
    current.progress=position;current.anchor=anchor;current.positionTime=Date.now();
    put(current).catch (() => { });
  }
  function change(view, keep = false) {
    releasePageText();
    if(view!=="home")FerryWelcome.leave();
    FerryLayout.close();
    clearTimeout(progressTimer);clearTimeout(toastTimer);$("#toast").textContent="";
    if (screen==='loading'){
      FerryDevice.cancel();
      if(browser&&openToken)FerryDevice.stopPreload(openToken);
      openToken="";
    }
    if (!keep)flushProgress();
    FerryFullscreen.leave(false);
    screen = view;
    epoch++;
    closeModal();
    artworkURLs.forEach(url=>URL.revokeObjectURL(url));
    artworkURLs.clear();localArt.clear();localObserver?.disconnect();
    nav();
    main.innerHTML = "";
    queueMicrotask(()=>view==="settings"?membership.refresh():membership.ads());
    window.scrollTo({top : 0, behavior : "auto"});
    main.focus({preventScroll : true});
    return epoch;
  }
  function go(view) {
    const keepQueue=preparation&&["home","shelf"].includes(view);
    if(!keepQueue){
      cancelPreload();
      if(live&&!live.flow.status().complete){live.flow.pause();remember(live);}
    }
    change(view);
    notice = "";
    render();
  }
  function followButton(doc,key=""){
    if(!FerryCatalog.canFollow(doc))return "";
    const active=FerryCatalog.isFollowing(doc),label=active?"Unfollow series":"Follow series";
    return '<button class="'+(key?"mini":"btn")+'" data-do="followWebsite" data-key="'+esc(key)+'" aria-pressed="'+active+
      '" aria-label="'+label+'" title="'+label+'">'+ic(active?"check":"bell")+(key?"":label)+'</button>';
  }
  function refreshFollows(){
    const buttons=main.querySelectorAll('[data-do="followWebsite"]');
    if(!buttons.length)return;
    const saved=new Map(records.map(rec=>[rec.key,rec.doc]));
    for(const button of buttons){
      const key=button.dataset.key,doc=key?saved.get(key):current?.doc;
      if(doc)button.outerHTML=followButton(doc,key);
    }
  }
  async function toggleFollow(button){
    const key=button.dataset.key,doc=key?records.find(r=>r.key===key)?.doc:current?.doc;
    if(!doc||button.disabled)return;
    button.disabled=true;
    try{
      const following=await FerryCatalog.toggleWebsite(doc);
      if(following&&!key)FerryCatalog.markWebsite(doc);
      refreshFollows();
      toast(following?"Following this series. See Updates in Library.":"Unfollowed this series.");
    }catch(error){
      if(button.isConnected)addFeedDialog(async url=>{
        await FerryCatalog.addFeed(url,doc);
        if(!key)FerryCatalog.markWebsite(doc);
        refreshFollows();
      },doc.url,error.message);
    }finally{button.disabled=false;}
  }
  function readingProgress(value) {
    const percent = Math.floor(Math.max(0, Math.min(1, value || 0)) * 100);
    return '<span class="read-progress"><progress value="' + percent + '" max="100" aria-label="Reading progress"></progress>' + percent + '%</span>';
  }
  function row(rec) {
    const thumb = rec.doc.id === sample.id ? '<img class="thumb" alt="" src="' + esc(art("harbor.webp")) + '">' : '<span class="thumb icon">' +
    ic("page") + '</span>';
    return '<div class="saved-row"><button class="rowbtn" data-do="openRecord" data-key="' + esc(rec.key) + '">' + thumb + '<span class="meta"><strong>' +
    esc(rec.doc.translatedTitle || rec.doc.title) + '</strong><small>' + esc(lang(rec.doc.target)) + ' · ' + esc(slimUrl(rec.doc.url)) +
    (rec.offline ? ' · Offline' : '') + '</small>' + readingProgress(rec.progress) + '</span>' + ic("arrow") + '</button>' + (screen === "shelf" ? followButton(rec.doc,rec.key)+'<button class="mini" data-do="deleteRecord" data-key="' +
    esc(rec.key) + '" aria-label="Remove from shelf">' + ic("trash") + '</button>' : '') + '</div>';
  }
  let releaseRows=[],releaseFilter="all",releaseBusy=false,releaseTried=false;
  window.addEventListener("ferry-language",drawReleases);
  function releasesSection(){
    return '<section class="section releases" aria-labelledby="newChapters"><div class="section-head"><h2 id="newChapters">New original chapters</h2>'+
      action("refreshReleases","Refresh","refresh","linkbtn")+'</div><div id="releaseTiles" aria-live="polite"></div></section>';
  }
  function drawReleases(){
    const el=$("#releaseTiles");if(!el)return;
    const releaseDate=new Intl.DateTimeFormat(document.documentElement.lang,{month:"short",day:"numeric",timeZone:"UTC"});
    const base=FerryReleases.providers, categories=[["all","All"],...base.map(p=>[p.lang,lang(p.lang)])];
    const rows=releaseRows.filter(r=>releaseFilter==="all"||r.lang===releaseFilter).slice(0,10);
    const filters='<div class="tabs" aria-label="Release language">'+categories.map(([id,label])=>'<button data-do="releaseFilter" data-val="'+id+'" aria-pressed="'+(id===releaseFilter)+'">'+esc(label)+'</button>').join("")+'</div>';
    const displayed=rows.map(r=>{
      const p=base.find(p=>p.id===r.source);
      const src=r.thumb?FerryLanguage.media(r.thumb,p.home):"";
      const viaRelay=browser&&FerryWeb.isImportImage(src);
      const art=src?'<img '+(viaRelay?'crossorigin="anonymous" ':'')+'loading="lazy" alt="" src="'+esc(src)+'">':'';
      return '<button class="release-card" data-do="releaseRead" data-val="'+esc(r.url)+'"><span class="release-cover">'+ic("book")+art+'</span><span class="release-meta"><small>'+esc(p.name)+' · '+esc(releaseDate.format(new Date(r.date)))+'</small><strong dir="auto">'+esc(r.title)+'</strong><span dir="auto">'+esc(r.name)+'</span></span></button>';
    }).join("");
    const loading=releaseBusy||!releaseTried;
    const publishers=base.filter(p=>releaseFilter==="all"||p.lang===releaseFilter).map(p=>
      '<button class="linkbtn" data-do="releasePublisher" data-val="'+p.id+'">'+esc(p.name)+'</button>').join("");
    const fallback='<div class="release-empty"><div><p class="small muted">'+
      (loading?"Checking for new chapters…":"No recent releases could be loaded.")+'</p>'+
      (loading?"":publishers)+'</div>'+action("library","Browse library","shelf")+'</div>';
    el.innerHTML=filters+(displayed?'<div class="release-grid">'+displayed+'</div>':fallback);
    for (const img of el.querySelectorAll(".release-cover img")) img.onerror = () => img.remove();
    const refresh=el.parentElement.querySelector('[data-do="refreshReleases"]');refresh.disabled=releaseBusy;
  }
  async function refreshReleases(manual=false){
    if(releaseBusy)return;releaseBusy=true;drawReleases();
    try{releaseRows=await FerryReleases.load(manual,rows=>{releaseRows=rows;drawReleases();});}
    finally{releaseBusy=false;releaseTried=true;drawReleases();}
  }
  function home() {
    const latest = records[0],link=$("#link")?.value;
    const focused=document.activeElement?.id==="link";
    const resume=draft&&!live?.background&&!(preparation&&live?.flow.status().running)?'<div class="resume-card"><div><strong>Unfinished translation</strong><p>'+
      esc(draft.page?.title||draft.snapshot?.title||slimUrl(draft.url||""))+'</p></div>'+
      action("resumeDraft","Resume","arrow","btn primary")+action("forgetDraft","Dismiss","","linkbtn")+'</div>':"";
    const recent=latest||resume?'<section class="section"><div class="section-head"><h2>Continue reading</h2>'+
      action("shelf","Open shelf","arrow","linkbtn")+'</div>'+resume+(latest?row(latest):"")+'</section>':"";
    main.innerHTML='<section class="hero"><img class="hero-art" alt="" width="720" height="520" src="'+esc(art("ferry-hero.svg"))+'">'+
      '<div class="hero-form"><h1>Read manga in your language</h1><form id="openform" autocomplete="off">'+
      '<label class="field" for="link">Website or chapter link</label><div class="inputwrap">'+ic("link")+
      '<input id="link" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Paste a link" required>'+
      '<button class="btn primary" type="submit">Open page '+ic("arrow")+'</button></div><p id="formerror" class="error" role="alert"></p></form>'+
      '<div class="hero-actions"><label class="hero-language">'+ic("globe")+optionPref("target",Object.entries(FerryTargets).map(([k,v])=>[k,v.native]))+'</label>'+
      action("importFiles","Open comic or images","image","linkbtn")+'</div>'+
      (browser&&!FerryWeb.relayAvailable?'<p class="small">Open a site that allows browser imports, or bring your own images or CBZ.</p>':"")+
      '<p class="hero-access">Free offline translation. No account needed.</p>'+
      '<p class="hero-access">Sign in for AI translation that uses story context.</p>'+
      action("sample","Try the sample chapter","book","linkbtn sample-link")+'</div></section><aside id="nextStatus" class="next-card" hidden></aside>'+recent+releasesSection()+
      '<footer class="home-actions">'+action("replayTour","Quick guide","book","linkbtn")+
      (browser?action("testWebChapter","Open Korean test chapter","scan","linkbtn"):"")+
      action("terms","Terms of use","","linkbtn")+action("privacy","Privacy policy","","linkbtn")+'</footer>';
    FerryWelcome.home(main,{prefs,ic,optionPref});
    if(link)$("#link").value=link;
    if(focused)$("#link").focus({preventScroll:true});
    showNext();drawReleases();if(!releaseTried)refreshReleases();
  }
  function shelfMatch(record) {
    if (filter === "saved") return record.bookmark;
    if (filter === "offline") return record.offline;
    if (filter === "reading") return record.progress > 0 && record.progress < 1;
    return true;
  }
  function shelfRows() {
    const term = query.trim().toLowerCase();
    const matches = records.filter(r => shelfMatch(r) &&
      [r.doc.title,r.doc.translatedTitle,slimUrl(r.doc.url)].join(" ").toLowerCase().includes(term));
    const empty = {
      all:"Your first chapter will appear here.",
      reading:"Chapters you’ve started reading will appear here.",
      saved:"Bookmark a chapter in the reader to keep it here.",
      offline:"Choose Save offline inside a chapter to read it without a connection."
    };
    const rows = matches.map(row).join("") + syncedShelf(term);
    $("#shelfrows").innerHTML = rows || '<div class="empty"><span class="tileicon">' + ic("book") +
      '</span><p>' + esc(term ? "No titles match your search." : empty[filter]) + '</p></div>';
  }
  function shelf() {
    const tabs = [["all","Recent"],["reading","In progress"],["saved","Bookmarks"],["offline","Offline"]];
    main.innerHTML = '<section class="single"><div class="spread"><h1>Your shelf</h1>'+
      (cloudReady()?action("cloudShelf","Cloud chapters","archive"):"")+'</div><div class="inputwrap">' + ic("search") +
      '<input type="search" id="search" aria-label="Search your shelf" placeholder="Search titles or websites" value="' +
      esc(query) + '"></div><div class="tabs shelf-tabs" aria-label="Shelf filter">' + tabs.map(([v,label]) =>
        '<button data-do="filter" data-val="' + v + '" aria-pressed="' + (v === filter) + '">' + label + '</button>'
      ).join("") + '</div><aside id="nextStatus" class="next-card" hidden></aside><div id="shelfrows"></div></section>';
    shelfRows();showNext();
  }
  function pref(title, desc, ctrl) {
    return '<div class="pref"><div class="pref-info"><strong>' + title + '</strong><p>' + desc + '</p></div>' + ctrl + '</div>';
  }
  function picker(p, options) {
    const selected=p==="engine"?(cloudFirst()?"auto":selectedEngine()):prefs[p];
    return '<div class="tabs">' + options.map(([k, v]) => '<button data-do="pref" data-pref="' + p + '" data-val="' + k + '" aria-pressed="' +
    (String(selected) === String(k)) + '">' + v + '</button>').join("") + '</div>';
  }
  const notificationDenied="Allow notifications in your browser or device settings.";
  async function notificationPermission(request){
    if(!browser){
      const result=await FerryDevice.call("notifications",{op:request?"request":"status"});
      return result.granted===true;
    }
    if(!window.Notification?.requestPermission)return false;
    if(request&&Notification.permission==="default")return (await Notification.requestPermission())==="granted";
    return Notification.permission==="granted";
  }
  async function checkNotifications(){
    const status=$("#notificationStatus");
    if(!status)return;
    if(browser&&!window.Notification?.requestPermission){
      status.textContent="Notifications are unavailable in this browser.";
      return;
    }
    const enabled=prefs.notifyUpdates==="on"||prefs.notifyReady==="on";
    status.textContent=enabled&&!await notificationPermission(false)?notificationDenied:"";
  }
  async function setNotification(key,value){
    const controls=$("#notifications");
    if(!controls)return;
    const buttons=controls.querySelectorAll("button");
    buttons.forEach(b=>b.disabled=true);
    try{
      if(value==="on"&&!await notificationPermission(true)){
        controls.querySelector("#notificationStatus").textContent=browser&&!window.Notification?.requestPermission?
          "Notifications are unavailable in this browser.":notificationDenied;
        return;
      }
      prefs[key]=value;
      savePrefs(false);
      if(screen==="settings")settings();
    }catch{toast(notificationDenied);}
    finally{buttons.forEach(b=>b.disabled=false);}
  }
  async function notify(key,label,text){
    if(prefs[key]!=="on")return;
    const title=FerryUI.text(label),body=String(text||"").slice(0,240);
    const action=key==="notifyUpdates"?"updates":"";
    try{
      if(!browser){
        await FerryDevice.call("notifications",{op:"notify",title,body,...(action?{action}:{})});
        return;
      }
      if(window.Notification?.permission!=="granted")return;
      const options={body,icon:art("icon-192.png"),data:{action}};
      const registration=await navigator.serviceWorker?.getRegistration();
      if(registration?.active&&registration.showNotification){
        await registration.showNotification(title,options);
        return;
      }
      const notice=new Notification(title,options);
      notice.onclick=()=>{
        notice.close();window.focus();
        if(action==="updates")window.panelFerryShowUpdates();
      };
    }catch{if(!document.hidden)toast(title+" · "+body);}
  }
  function settings() {
    function group(id,icon,title){
      return '<details class="settings-group" id="'+id+'"><summary><h2>'+ic(icon)+title+'</h2></summary><div class="settings-body">';
    }
    main.innerHTML='<section class="single preferences"><div class="spread"><h1>Settings</h1>'+
      '<button class="btn" type="button" id="quickGuide" data-do="home">'+ic("book")+'Quick guide</button></div>'+
      '<div class="settings-layout"><div class="settings-profile">'+
      '<section class="settings-group" id="account"><h2>'+ic("lock")+'Account</h2>'+cloudAccountControls()+'</section>'+
      '<section class="settings-group" id="plan"><h2>'+ic("bookmark")+'Reading plan</h2><div id="membership"></div></section>'+
      '<section class="settings-group" id="readerTools"><h2>'+ic("settings")+'Reader tools</h2><p class="small muted">Save translation presets and your own phrase translations on this device.</p><div class="actions">'+
      (FerryAccount.profile()?action("translationPresets","Translation presets")+action("savedPhrases","Saved translations"):action("accountIn","Sign in to use reader tools","lock"))+'</div></section>'+
      '</div><div class="settings-preferences">'+group("readingPreferences","book","Reading")+
      pref("Appearance","Choose the reader’s colors.",picker("theme",[["system","System"],["paper","Light"],["night","Dark"]]))+
      (browser?"":pref("Website layout","Keep the publisher’s design when translating websites and online chapters.",picker("websiteLayout",[["on","Automatic"],["off","Manual"]])))+
      pref("Website ad blocker",browser?"Filter known ad images and slots from imports. Publisher scripts stay off.":"Block advertising requests and pop-up banners on opened sites.",picker("adBlock",[["on","On"],["off","Off"]]))+
      pref("Hide promotional images","Hide recognized promotional panels and strips in the comic reader.",picker("hidePromotions",[["on","On"],["off","Off"]]))+
      pref("Prepare next chapter","Start the next chapter while you read. Only online AI counts toward the daily limit.",picker("autoNext",[["off","Manual"],["on","Automatic"]]))+
      pref("Text size","Applies to the reading text.",picker("size",[[17,"Small"],[20,"Medium"],[24,"Large"]]))+
      '</div></details>'+group("translationPreferences","globe","Translation")+
      pref("Preferred language","Used when opening a chapter.",optionPref("target",Object.entries(FerryTargets).map(([k,v])=>[k,v.native])))+
      cloudFirstControls()+
      pref("Translation engine",FerryAccount.profile()?"Online AI sends the chapter title, text, notes and nearby dialogue to external servers. Operators can read these requests.":"Offline translation is free and needs no account. Download the language packs once while online.",engineControls())+
      (canUseCloud()?pref("Cloud image recognition","Use Cloud AI to recheck panels that the local scan could not read.",
        action(visionEnabled()?"cloudVisionOff":"cloudVisionOn",visionEnabled()?"Turn off":"Enable image recognition")):"")+
      (prefs.engine==="portable"?pref("Offline translation quality","Choose the best available offline result or a faster response.",picker("quality",[["best","Best"],["quick","Quick"]])):"")+
      pref("Page content","Main content skips menus and sidebars when the website marks its main text.",optionPref("scope",[["auto","Automatic"],["all","Whole page"],["story","Main content"]]))+
      pref("Recognition detail","Detailed uses larger lettering models for the identified script. Its first scan may take longer.",picker("ocrDetail",[["standard","Standard"],["detailed","Detailed"]]))+
      pref("Artwork language","Set a known language to focus recognition on lettering.",optionPref("artLanguage",[["","Detect automatically"],...Object.keys(languageNames).filter(k=>k!=="und").map(k=>[k,lang(k)])]))+
      '</div></details>'+group("notifications","bell","Notifications")+
      pref("New chapters","Notify me about followed series while the app is open and when I return.",picker("notifyUpdates",[["on","On"],["off","Off"]]))+
      pref("Translation ready","Notify me when a chapter finishes processing.",picker("notifyReady",[["on","On"],["off","Off"]]))+
      '<p class="small muted" role="status" id="notificationStatus"></p>'+
      '</div></details>'+group("installedPacks","download","Offline translation packs")+
      '<p class="small muted">The reader prepares the models it needs on the first translation and reuses them. Larger expanded offline packs appear here after installation.</p><div id="packs"></div>'+
      '</div></details>'+group("readingData","shelf","Reading data")+
      '<p class="small muted">Your shelf and reading position are saved on this device. Use Save offline to keep a chapter’s illustrations.</p>'+
      action("clearMemory","Clear translation & OCR cache")+'</div></details>'+
      '<section class="settings-group" id="about"><h2>'+ic("page")+'About</h2>'+
      action("privacy","Privacy policy","lock","linkbtn")+
      action("terms","Terms of use","page","linkbtn")+
      action("subscriptionPolicy","Subscriptions and refunds","clock","linkbtn")+
      action("accountRemoval","How to delete your account","trash","linkbtn")+
      '</section></div></div>'+msg(notice)+'</section>';
    membership.render();
    FerryWelcome.settings(main);
    checkNotifications();
    const installed=$("#installedPacks");
    async function loadPacks(){
      const area=installed.querySelector("#packs");
      const rows=await Promise.all(Object.keys(FerryPacks).map(async pair=>[pair,await FerryDevice.installed(pair)]));
      if(!area.isConnected)return;
      area.innerHTML=rows.filter(r=>r[1]).map(([p])=>pref(esc(p.split("-").map(lang).join(" → ")),"Downloaded",'<button class="btn" data-do="deletePack" data-val="'+esc(p)+'">Remove</button>')).join("") || '<p class="small muted">Automatic models are managed by the device.</p>';
    }
    if(installed.open)loadPacks();
    else installed.addEventListener("toggle",loadPacks,{once:true});
  }
  function chips(doc) {
    return (doc.languages || []).length ? doc.languages.map(l => '<span class="chip">' + esc(lang(l)) + '</span>').join("") : '<span class="chip">Language uncertain</span>';
  }
  function warnings(doc) {
    return doc.warnings?.length ? '<details class="warns"><summary>' + esc(doc.warnings.length === 1 ? "1 import note" : doc.warnings.length +
    " import notes") + '</summary><ul>' + doc.warnings.map(w => '<li>' + esc(w) + '</li>').join("") + '</ul></details>' : "";
  }
  function targetOptions(value){
    return Object.entries(FerryTargets).map(([code,t])=>{
      const label=FerryUI.text(t.name);
      return '<option value="'+code+'" '+(code===value?"selected":"")+'>'+esc(t.native===label?label:t.native+" · "+label)+'</option>';
    }).join("");
  }
  window.addEventListener("ferry-language",()=>{
    const target=$("#targetLanguage");
    if(target)target.innerHTML=targetOptions(target.value);
    if(screen==="library")FerryLibrary.update();
  });
  function optionPref(key,values){
    return '<select aria-label="'+esc({artLanguage:"Artwork language",scope:"Page content",target:"Preferred reading language"}[key]||key)+'" data-setting="'+key+'">'+values.map(([code,name])=>'<option value="'+esc(code)+'" '+(prefs[key]===code?"selected":"")+'>'+esc(name)+'</option>').join("")+'</select>';
  }
  function cloudFirstControls(){
    if(!canUseCloud())return "";
    const active=cloudFirst();
    return pref(active?"Cloud first is on":"Cloud first",
      "Share titles, text, notes and nearby dialogue with Cloud AI for this and future chapters on this device. Operators can read requests. Uses your AI chapter allowance. If offline or out of allowance, translation continues on this device.",
      active?action("contextOff","Use on-device instead","check"):action("contextOn","Enable Cloud first","globe","btn primary"));
  }
  const phoneResult=provider=>/(?:^| · )On-device (?:translation|preview)(?:$| · )/u.test(provider||"");
  function translateButton(){
    return page?.id!==sample.id&&selectedEngine()==="device"&&!cloudFirst()&&FerryDevice.compact&&
      prefs.target!=="zh-Hant"?"Translate with Google":"Translate to "+lang(prefs.target);
  }
  function phoneCredit(hidden=false){
    return '<button type="button" class="phone-credit" data-do="translationAbout"'+(hidden?" hidden":"")+'>'+
      '<img src="assets/google-translate.png" width="176" height="16" alt="Powered by Google Translate"></button>';
  }
  function engineControls(){
    const engines=[["device","On-device"],["portable","Offline language packs"],["horde","AI translation"]];
    if(contextReady())engines.push(["ai","Cloud AI"]);
    const guide='<div class="engine-guide"><strong>Recommended for manga dialogue</strong>'+
      '<span>Start with Standard for dialogue. Use Multiple AI checks for difficult scenes. For the shortest wait, use On-device → Fast.</span></div>';
    const online=["ai","horde"].includes(selectedEngine());
    const local=FerryDevice.compact&&!online&&selectedEngine()==="device"&&!cloudFirst()?
      '<div class="engine-local"><strong>Offline dialogue</strong>'+
      picker("localMode",[["fast","Fast"],["adaptive","Adaptive"],["checked","Double-check"]])+
      '<span>'+(prefs.localMode==="adaptive"?"Rechecks missing sentences on your phone. No chapter limit.":prefs.localMode==="checked"?"Compares alternate readings of tricky dialogue on your phone. Takes longer. No chapter limit.":"Fastest after the first language download. No chapter limit.")+'</span></div>':"";
    const recovery=online&&FerryDevice.compact?
      '<div class="engine-local"><strong>When AI misses a line</strong>'+
      picker("finishOffline",[["on","Finish on device"],["off","Keep original"]])+
      '<span>'+(prefs.finishOffline==="on"?"Installed packs preview dialogue while AI works. Missing lines can use a phone translation, which may need a download.":"Unfinished lines stay visible for another attempt.")+'</span></div>':"";
    const tabs=picker("engine",engines)+local+(local?phoneCredit():"")+(FerryAccount.profile()&&online?guide:"");
    if(!FerryAccount.profile())return tabs+'<p class="small muted">AI can improve dialogue using story context. Sign in and connect to the internet to use it.</p>';
    if(selectedEngine()==="ai")return tabs+'<p class="small muted">The cloud service receives recognized text and nearby dialogue. If the daily allowance runs out, you can retry the remaining passages later.</p>'+recovery;
    const sharing='<p class="small muted">Online AI sends the chapter title, text, notes and nearby dialogue to external servers. Operators can read these requests.</p>';
    if(selectedEngine()!=="horde")return tabs+(screen==="choose"&&!canUseCloud()?sharing:"");
    const help={
      standard:"AI Horde uses nearby dialogue and avoids workers that returned unusable lines. Tap a translation to see its model.",
      fast:"Uses the first available compatible model. Finish on device limits the wait for missing lines.",
      team:"A second online model checks the draft against the original when available. This takes longer.",
      all:"AI and Cloud AI draft in parallel. Another available model checks disagreements. Cloud AI needs a verified email and available quota."
    };
    return '<div class="horde-options">'+tabs+'<p class="field">AI mode</p>'+
      picker("hordeMode",[["standard","Standard"],["fast","Fast"],["team","Second opinion"],["all","Multiple AI checks"]])+
      '<p class="small muted">'+help[prefs.hordeMode]+'</p>'+recovery+(screen==="choose"?sharing:"")+'</div>';
  }
  const dialogueCount=value=>value+(value===1?" dialogue line":" dialogue lines");
  const pendingNotes=new WeakMap();
  function chapterNotes(doc){
    return pendingNotes.get(doc)??doc.translationNotes??"";
  }
  function chooseView(keepOptions=false){
    const counts=page.items.reduce((n,x)=>{x.type==="image"?n.images++:n.text++;n.lines+=x.regions?.length||0;return n;},{images:0,text:0,lines:0});
    const progressive=live&&page===live.flow.doc;const readable=counts.text||counts.lines||progressive&&counts.images;
    const notes=cloudFirst()||["ai","horde"].includes(selectedEngine())?
      '<label class="field" for="translationNotes">Chapter context (optional)</label>'+
      '<textarea id="translationNotes" rows="2" maxlength="320" aria-describedby="translationNotesHelp">'+esc(chapterNotes(page))+'</textarea>'+
      '<p class="small muted" id="translationNotesHelp">Add names, relationships or the narrator’s perspective. The selected AI receives these notes for this chapter.</p>':"";
    const info='<p class="small muted">'+esc(page.local?"Imported files":slimUrl(page.url))+' · '+counts.text+(counts.text===1?' text block · ':' text blocks · ')+counts.images+(counts.images===1?' image · ':' images · ')+'<span id="dialogueCount">'+dialogueCount(counts.lines)+'</span></p>';
    const artLanguage=progressive&&counts.images?'<label class="field" for="chapterArtworkLanguage">Artwork language</label><select id="chapterArtworkLanguage"><option value="">Detect automatically</option>'+
      Object.keys(languageNames).filter(c=>c!=="und").map(c=>'<option value="'+c+'" '+(live.flow.header().scanOptions.artLanguage===c?"selected":"")+'>'+esc(lang(c))+'</option>').join("")+'</select>':"";
    const details='<details class="scan-details"><summary>Page details & source language</summary><div class="chips">'+chips(page)+'</div>'+(page.artLanguages?.length?'<p class="small">Artwork: '+esc(page.artLanguages.map(lang).join(", "))+'</p>':"")+(page.id===sample.id?"":'<label class="field" for="sourceLanguage">Source language override</label><select id="sourceLanguage"><option value="">Detect each text block</option>'+Object.keys(languageNames).filter(c=>c!=="und").map(c=>'<option value="'+c+'" '+(sourceOverride===c?"selected":"")+'>'+esc(lang(c))+'</option>').join("")+'</select>')+artLanguage+(progressive?'<button id="liveReview" class="linkbtn" data-do="reviewPage" '+(counts.lines?"":"hidden")+'>Review detected dialogue</button>':counts.lines&&page.id!==sample.id?action("reviewPage","Review detected dialogue","","linkbtn"):"")+warnings(page)+'</details>' ;
    main.innerHTML='<section class="single setup">'+back("home","Reader")+'<div class="paper scan"><div class="eyebrow">'+ic("scan")+' Page opened</div><h2>'+esc(page.title)+'</h2>'+info+(progressive&&counts.images?'<small id="scanningCount">Recognizing artwork while you choose</small>':"")+details+'</div>'+(readable?'<div class="paper destination"><h2>Read this in…</h2>'+(page.id===sample.id?"":cloudFirstControls())+'<label class="field" for="targetLanguage">Translation language</label><select id="targetLanguage">'+targetOptions(prefs.target)+'</select><div class="quick-langs" aria-label="Choose and translate immediately"><button data-do="target" data-val="en">English</button><button data-do="target" data-val="ru">Русский</button><button data-do="target" data-val="ro">Română</button></div>'+(page.id===sample.id?"":'<details class="scan-details" '+(keepOptions?"open":"")+'><summary>Translation options</summary><p class="field">Engine</p>'+engineControls()+notes+(prefs.engine==="portable"?'<p class="small muted">The larger portable models use more storage and are prepared automatically.</p>':"")+'</details>')+action("translateNow",translateButton(),"arrow","btn primary full")+'</div>':action("artwork","View original artwork","image"))+msg(notice)+'</section>';
    if(progressive&&page.id!==sample.id&&cloudReady())main.querySelector('.destination')?.insertAdjacentHTML('beforeend',action('cloudRestore','Restore cloud translation','download','btn full'));
  }

  function loadingView() {
    if(job.opening){
      main.innerHTML='<dialog class="loading scan-popup" aria-labelledby="scanTitle" aria-describedby="phase">'+
        '<div class="tileicon" aria-hidden="true">'+ic("scan")+'</div><h1 id="scanTitle">'+esc(job.title)+'</h1>'+
        '<p id="phase" role="status" class="muted">'+esc(job.phase)+'</p><div class="progress-track busy" aria-hidden="true"><span></span></div>'+
        '<p class="small muted">'+esc(job.host)+'</p>'+action("cancelOpen","Cancel")+'</dialog>';
      const popup=main.querySelector(".scan-popup");
      popup.addEventListener("cancel",e=>{e.preventDefault();cancelOpen();});
      popup.showModal();
      return;
    }
    main.innerHTML = '<section class="loading">' + back(job?.back || "home", "Back") + '<div class="tileicon">' + ic("scan") + '</div><h1>' +
    esc(job.title) + '</h1><p class="muted" id="phase" role="status">' + esc(job.phase) + '</p><div class="progress-track busy" aria-hidden="true"><span></span></div><p class="small muted">' +
    esc(job.host || "") + '</p>'+((draft||job.back==="choose")?action("pauseJob","Pause and return to reader"):"")+'</section>';
  }
  function cancelOpen(){
    if(screen!=="loading"||!job?.opening)return;
    if(draft?.stage==="open")draftWrite(null).catch(()=>{});
    go(libraryContext?"library":"home");
  }
  function step(label, done, total) {
    const el = $("#phase");
    if (el)el.textContent = FerryUI.engine(label) + (total ? " · " + done + " / " + total : "");
    let tr = document.querySelector(".loading .progress-track");
    if (tr && total) {
      tr.classList.remove("busy");
      tr.firstElementChild.style.width = Math.max(3, done/total * 100) + "%";
    }
  }
  function failOpen(e) {
    const url=draft?.stage==="open"?draft.url:"";
    change("error");notice=FerryUI.engine(e.message);
    main.innerHTML='<section class="single">'+back("home","Reader")+'<h1>Page unavailable</h1><p class="lede">'+esc(notice)+'</p><div class="actions">'+
      action(libraryContext?"library":"home",libraryContext?"Back to library":"Try another link",libraryContext?"shelf":"link")+
      action("importFiles","Import images or CBZ","image")+
      (browser&&url?'<a class="btn" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Open source</a>':'')+
      (browser?action("testWebChapter","Open Korean test chapter","book"):"")+'</div></section>';
  }
  async function openLink(raw,chapter=null){
    let url;try{url=safeUrl(raw);}catch(e){const el=$("#formerror");if(el)el.textContent=e.message;else toast(e.message);return;}
    stopLive();cancelPreload();libraryContext=chapter;sourceOverride="";change("loading");openToken=String(epoch);
    job={opening:true,title:"Opening page",phase:"Pages stay hidden during the scan.",host:slimUrl(url)};loadingView();
    const stamp=epoch;await draftWrite({stage:"open",url,chapter}).catch(()=>{});if(stamp!==epoch)return;
    if(!FerryDevice.open(url,openToken,prefs.adBlock!=="off"))failOpen(Error("This link could not be opened."));
  }
  window.panelCaptured=async data=>{
    if(backgroundLink&&data?.token===backgroundLink.token){await receiveNext(data);return;}
    if(screen!=="loading"||!data||data.token!==openToken||openToken!==String(epoch))return;
    const stamp=epoch;openToken="";
    if(data.cancelled){cancelOpen();return;}if(data.error){failOpen(Error(data.error));return;}
    setChapter(data.snapshot,libraryContext);
    await scan(data.snapshot,stamp);
  };
  async function originalArtwork() {
    const opening=epoch;
    await shelfLoad;
    if(opening!==epoch||!page)return;
    const doc = {...page, target : "original", originalOnly : true, translatedTitle : page.title};
    const rec = {
      key : "original|" + doc.url, doc, time : Date.now(), progress : 0, offline : false, blobs : {}, bookmark : false
    };
    await storeRecord(rec).catch (() => { });
    if(draft?.page?.url===doc.url)await draftWrite(null);
    openRecord(rec);
  }
  function sampleOpen() {
    stopLive();cancelPreload();libraryContext=null;sourceOverride="";page = structuredCloneSafe(sample);
    notice = "";
    change("choose");
    chooseView();
  }
  function structuredCloneSafe(v) {
    return JSON.parse(JSON.stringify(v));
  }
  function sampleTranslation(target) {
    const d = structuredCloneSafe(sample);
    d.translatedTitle = d["title_" + target];
    d.engine = "Panel Ferry sample translation";
    d.target = target;
    for (const item of d.items) {
      if (item.type === "text")item.translated = item[target];
      else item.regions.forEach(r => r.translated = r[target]);
    }
    return d;
  }
  const needsReview=doc=>doc.items.some(FerryFlow.needsReview);
  async function choose(target) {
    const captured = page;
    if (!captured||!FerryTargets[target])return;
    if(captured.id!==sample.id&&!allowEngine(selectedEngine()))return;
    if(browser&&selectedEngine()==="device"&&captured.id!==sample.id){
      const source=prefs.artLanguage||captured.artLanguages?.[0]||captured.items.find(it=>it.hint)?.hint||sourceOverride||captured.lang;
      FerryDevice.prepareBrowser(source,target);
    }
    if(live&&captured===live.flow.doc)return edition(live,target);
    // The sample and cached editions can be opened before IndexedDB has
    // returned the old shelf. Do not lose a first save or overwrite an
    // existing bookmark/translation with defaults from an empty list.
    const opening=epoch;
    await shelfLoad;
    if(opening!==epoch||page!==captured)return;
    prefs.target=target;savePrefs();
    const options=translationOptions(chapterNotes(captured));
    const signature=JSON.stringify([compactOptions(options),captured.sourceRevision||""]);
    const key = target + "|" + captured.url;
    let prior = records.find(r => r.key === key);
    if (prior && !prior.doc.aiIssue && !prior.doc.visionIssue && !needsReview(prior.doc) && (captured.id===sample.id||prior.doc.recognition===captured.recognition&&prior.doc.recipe===signature) && (prior.doc.sourceOverride||"")===sourceOverride && (prior.doc.id === captured.id || prior.offline && !navigator.onLine)) {
      if(draft?.page?.url===captured.url)await draftWrite(null);
      openRecord(prior);
      return;
    }
    if((options.cloudVision||options.engine==="horde"||options.engine==="ai")&&current?.doc===captured&&captured.id!==sample.id&&
        (captured.comic||captured.items.length===1)&&captured.items.some(it=>it.type==="image"&&!it.promotion))
      return repairChapter(target,sourceOverride);
    const prepared=captured.id===sample.id&&sample["title_"+target];
    const before=epoch,backupOwner=cloudOwner();
    const permit=prepared?{}:await membership.permit(captured,options);
    if(!permit||epoch!==before||captured!==page)return;
    change("loading");
    let stamp = epoch;
    job = {title : "Translating page", phase : "Preparing the " + lang(target) + " edition…", host : slimUrl(captured.url), back : "choose"};
    loadingView();
    try {
      let d;
      if(prepared)d=sampleTranslation(target);
      else {
        await draftWrite({stage:"translation",page:captured,target,override:sourceOverride,options});
        if(stamp!==epoch)return;
        d=await FerryDevice.translate(captured,target,sourceOverride,(...args)=>{if(stamp===epoch)step(...args);},approvePacks,()=>stamp===epoch,{...options,...permit});
        d.sourceOverride=sourceOverride;d.recipe=signature;
        d.translationNotes=options.translationNotes;
      }
      if (!d || stamp !== epoch)return;
      if(prior?.doc.id===d.id&&prior.doc.target===target&&(prior.doc.sourceOverride||"")===sourceOverride){
        d.items.forEach((item,i)=>item.regions?.forEach((r,j)=>{const old=prior.doc.items[i]?.regions?.[j];if(old?.edited&&(!captured.sourceRevision||old.text===r.text))Object.assign(r,{text:old.text,translated:old.translated,edited:true});}));
      }
      const rec = {
        key, doc : d, time : Date.now(), progress : prior?.progress || 0, bookmark : prior?.bookmark || false, offline : d.id === sample.id || !!(prior?.offline&&prior.doc.id===d.id), blobs : prior?.doc.id===d.id?prior.blobs||{}:{}
      };
      if(backupOwner&&d.id!==sample.id)FerryChapters.mark(rec,backupOwner,prior);
      await storeRecord(rec).catch (() => toast("Device storage is unavailable."));
      syncChapter(rec);
      if (stamp === epoch) {
        if(draft?.page?.url===captured.url)await draftWrite(null);
        if(stamp===epoch)openRecord(rec);
      }
    }
    catch (e) {
      if (stamp === epoch) {
        notice = FerryUI.engine(e.message);
        change("choose");
        chooseView();
      }
    }
  }
  const localArt=new Map(),artworkURLs=new Map();
  function artworkURL(blob){
    if(!artworkURLs.has(blob))artworkURLs.set(blob,URL.createObjectURL(blob));
    return artworkURLs.get(blob);
  }
  let localObserver;
  function attachLocal(box){
    const images=box.querySelectorAll("img[data-import-src]");
    if(!images.length)return;
    if(!localObserver)localObserver=new IntersectionObserver(rows=>{
      for(const {target,isIntersecting} of rows){
        if(!isIntersecting||!target.isConnected)continue;
        localObserver.unobserve(target);
        const key=target.dataset.importSrc,stamp=epoch;
        let loading=localArt.get(key);
        if(!loading){
          loading=FerryImports.blob(key).then(blob=>{
            if(!blob||stamp!==epoch)return "";
            return artworkURL(blob);
          });
          localArt.set(key,loading);
        }
        loading.then(url=>{if(url&&stamp===epoch&&target.isConnected)target.src=url;});
      }
    },{rootMargin:"650px 0px"});
    for(const image of images)localObserver.observe(image);
  }
  function importDialog(){
    dialog("Open comic or images",'<p>Choose up to 100 PNG, JPEG or WebP images, or one ZIP or CBZ archive. '+
      (translationOptions().cloudVision?"Cloud image recognition can send cropped copies to the cloud service during translation.":"The originals stay on this device.")+
      '</p><form id="importForm"><label class="field" for="imageFiles">Images or comic archive</label><input id="imageFiles" type="file" accept="image/png,image/jpeg,image/webp,.zip,.cbz,application/zip,application/vnd.comicbook+zip" multiple required><p class="error" id="importError" role="alert"></p><button class="btn primary" type="submit">Open for translation</button></form>');
    $("#importForm").onsubmit=async e=>{
      e.preventDefault();const input=$("#imageFiles"),button=e.target.querySelector("button"),error=$("#importError"),stamp=epoch;
      button.disabled=true;
      try{
        const snapshot=await FerryImports.importFiles([...input.files]);
        if(stamp!==epoch||!input.isConnected){await FerryImports.remove(snapshot.items);return;}
        cancelPreload();libraryContext=null;
        change("loading");job={title:"Opening your files",phase:"Preparing the reader…",host:"Local files"};loadingView();
        await scan(snapshot,epoch);
      }catch(err){error.textContent=err.message;}finally{button.disabled=false;}
    };
  }
  function artSrc(item,i) {
    if (!item.src)return "";
    if (item.src === "assets/last-ferry.webp")return art("last-ferry.webp");
    if(!remoteArtwork(item))return "";
    const blob=current?.blobs?.[item.src]||(live&&current===live.rec&&live.flow.getBlob(i));
    return blob?artworkURL(blob):item.src;
  }
  function remoteArtwork(item){
    return !!item.src&&(browser?!!item.originalURL&&!!FerryWeb.address(item.src):item.src.startsWith("media?url="));
  }
  function bubble(region, itemIndex, index) {
    if(!Array.isArray(region.box)||region.box.length!==4||!region.box.every(Number.isFinite))return "";
    const text=region.translated||"";
    if(!FerryDialogue.needsLettering(region))return "";
    return '<canvas class="ink-repair" hidden aria-hidden="true" data-ink-line="'+index+'"></canvas><button hidden class="overlay" dir="auto" lang="'+
      esc(current.doc.target)+'" data-do="line" data-item="'+itemIndex+'" data-line="'+index+'" aria-label="'+esc(text)+'">'+esc(text)+'</button>';
  }
  function panelScript(notes,i){
    if(!notes.length)return "";
    return '<figcaption><details class="panel-script"><summary>Text on this page</summary>'+
      notes.map(({region:r,index})=>'<button class="find-hit" data-do="line" data-item="'+i+'" data-line="'+index+'">'+
        '<span dir="auto" lang="'+esc(r.lang)+'">'+esc(r.text)+'</span>'+
        (r.translated&&r.translated!==r.text?'<span dir="auto" lang="'+esc(current.doc.target)+'">'+esc(r.translated)+'</span>':"")+
        '</button>').join("")+'</details></figcaption>';
  }
  // Webtoons split a single drawing into consecutive image files, including
  // through balloons. Keep the transcript with its panel, but never insert a
  // visible row between the files. A viewport observer drives the controls
  // without measuring a whole chapter on every scroll event.
  let pageObserver;
  const visibleStrips=new Set();
  function releasePageText(){
    pageObserver?.disconnect();pageObserver=null;visibleStrips.clear();
    $(".bottomnav [data-do=pageText]")?.remove();
  }
  function pageNotes(){
    return [...visibleStrips].filter(el=>el.isConnected&&!el.hidden&&el.querySelector(".panel-script"))
      .sort((a,b)=>Number(a.id.slice(6))-Number(b.id.slice(6)));
  }
  function updatePageText(){
    if(!pageObserver)return;
    const hide=!pageNotes().length;
    for(const button of document.querySelectorAll("[data-do=pageText]")){
      if(button.hidden!==hide)button.hidden=hide;
    }
  }
  function attachPageText(){
    const root=$(".reading-content.continuous");
    if(!root||renderedMode!=="translated")return;
    $(".bottomnav").insertAdjacentHTML("beforeend",'<button hidden class="nav" data-do="pageText" aria-label="Text on this page">'+ic("dialogue")+'Page text</button>');
    root.insertAdjacentHTML("afterend",'<button hidden class="mini strip-notes" data-do="pageText" title="Text on this page" aria-label="Text on this page">'+ic("dialogue")+'</button>');
    $(".focus-top").insertAdjacentHTML("beforeend",'<button hidden class="mini" data-do="pageText" aria-label="Text on this page">'+ic("dialogue")+'</button>');
    pageObserver=new IntersectionObserver((entries,observer)=>{
      if(observer!==pageObserver)return;
      for(const row of entries){
        if(row.isIntersecting)visibleStrips.add(row.target);
        else visibleStrips.delete(row.target);
      }
      updatePageText();
    });
    for(const el of root.querySelectorAll(".comic-strip"))pageObserver.observe(el);
  }
  function showPageText(){
    const panels=pageNotes();if(!panels.length)return;
    dialog("Text on this page",'<div class="find-results"></div>');
    const list=modal.querySelector(".find-results");
    for(const panel of panels)for(const button of panel.querySelectorAll(".panel-script .find-hit")){
      list.append(button.cloneNode(true));
    }
  }
  function figure(item, i, mode, retained) {
    const src=retained?.getAttribute("src")||artSrc(item,i),local=item.localImage;
    if(!src&&!local)return '<p class="notice warn">'+esc(item.error||"Image unavailable.")+'</p>';
    const link=local?'data-import-src="'+esc(local)+'"':(browser&&!src.startsWith("blob:")?'crossorigin="anonymous" ':"")+'src="'+esc(src)+'"';
    const image='<img '+link+' width="'+Number(item.width)+'" height="'+Number(item.height)+'" alt="'+esc(item.alt||"Chapter artwork")+'" loading="lazy" referrerpolicy="no-referrer">';
    const lines=FerryLettering.panelRegions(current.doc.items,i).map((region,index)=>({region,index})).filter(row=>FerryDialogue.visible(row.region));
    const trim=mode==="translated"&&prefs.hidePromotions==="on"&&item.promotionTop>0&&item.promotionTop<=.47&&item.width>0&&item.height>0;
    const panel=translated=>{
      const art='<div class="art">'+image+(translated?
        lines.map(({region,index})=>bubble(region,i,index)).join(""):"")+'</div>';
      return trim?'<div class="art-crop" style="aspect-ratio:'+Number(item.width)+' / '+(item.height*(1-item.promotionTop)).toFixed(2)+'">'+art+'</div>':art;
    };
    const notes=mode==="original"?[]:lines.filter(({region})=>region.unplaced);
    const script=panelScript(notes,i);
    return '<figure>'+(mode==="compare"?'<div class="compare"><div><div class="eyebrow">Original</div>'+panel(false)+
      '</div><div><div class="eyebrow">'+esc(lang(current.doc.target))+'</div>'+panel(true)+'</div></div>':panel(mode!=="original"))+script+'</figure>';
  }

  function isContinuous(d,mode){
    return mode!=="compare"&&(d.comic||d.id===sample.id||d.local||d.catalog||d.items.filter(it=>it.type==="image").length>=4);
  }
  function readerPiece(item,i,mode,continuous){
    const strip=continuous&&item.type==="image",l=strip?item.layout:null;
    const width=Math.max(.1,Math.min(1,Number(l?.width)||1)),offset=Math.max(0,Math.min(1-width,Number(l?.offset)||0));
    const gap=Math.max(0,Math.min(1,Number(l?.gap)||0));
    const geom=l?' style="--strip-width:'+(width*100).toFixed(4)+'%;--strip-offset:'+(offset*100).toFixed(4)+'%;--strip-gap:'+(gap*100).toFixed(4)+'%"':"";
    return '<div tabindex="-1" class="read-piece'+(strip?' comic-strip':'')+'" id="piece-'+i+'"'+geom+(hidePromotion(item,mode)?' hidden':'')+'>'+partContent(item,i,mode)+'</div>';
  }
  function paragraph(item, mode) {
    const orig = '<p class="bodycopy' + (item.level ? ' heading' : '') + '" lang="' + esc(item.lang) + '">' + esc(item.text) + '</p>';
    const tr = '<p class="bodycopy' + (item.level ? ' heading' : '') + '" lang="' + esc(current.doc.target) + '">' + esc(item.translated ||
    item.text) + '</p>';
    return mode === "compare" ? '<div class="compare"><div><div class="eyebrow">Original</div>' + orig + '</div><div><div class="eyebrow">' +
    esc(lang(current.doc.target)) + '</div>' + tr + '</div></div>' : mode === "original" ? orig : tr;
  }
  let fitPending=false,fitAll=false,fontRevision=0;
  const pendingPieces=new Set(),fittedArt=new WeakMap();
  function fit(piece) {
    // Panel updates arrive one at a time. Avoid forcing layout for every
    // earlier speech balloon as each image or draft arrives.
    if(piece?.classList?.contains("read-piece"))pendingPieces.add(piece);
    else fitAll=true;
    if (fitPending)return;
    fitPending = true;
    requestAnimationFrame(() => {
      fitPending = false;
      const panels=fitAll?main.querySelectorAll(".read-piece .art"):
        [...pendingPieces].filter(piece=>main.contains(piece)).flatMap(piece=>[...piece.querySelectorAll(".art")]);
      // Measure once per loaded panel, before any text writes. A browser toolbar
      // or keyboard resize often leaves every panel exactly the same size.
      const jobs=[];
      for(const art of panels){
        const img=art.querySelector("img");
        if(!img?.complete||!img.naturalWidth||!art.querySelector(".overlay"))continue;
        const {width,height}=art.getBoundingClientRect();
        if(!width||!height)continue;
        const size=width+":"+height+":"+fontRevision;
        if(fittedArt.get(art)===size&&!pendingPieces.has(art.closest(".read-piece")))continue;
        jobs.push({art,size});
      }
      pendingPieces.clear();fitAll=false;
      let updated=false,notesChanged=false;
      for(const {art,size} of jobs){
        const overlays=art.querySelectorAll(".overlay");
        const i=Number(overlays[0].dataset.item),item=current?.doc.items[i];
        if(!item)continue;
        const regions=FerryLettering.panelRegions(current.doc.items,i);
        const missing=[];
        for(const el of overlays){
          FerryLettering.fit(el,regions);
          if(el.hidden)missing.push(Number(el.dataset.line));
        }
        fittedArt.set(art,size);
        // A trustworthy translation can still lack a safe erasure mask. Keep
        // it accessible beside the art, once per line, even after resizing.
        const failed=!!missing.length;
        if((art.dataset.missing||"")!==missing.join(",")){
          art.dataset.missing=missing.join(",");
          const figure=art.closest("figure"),caption=figure.querySelector("figcaption");
          const expanded=caption?.querySelector("details")?.open;
          const rows=regions.map((region,index)=>({region,index})).filter(({region:r,index})=>
            r.unplaced?FerryDialogue.visible(r):missing.includes(index)&&r.continued===undefined&&!r.incomplete);
          const next=panelScript(rows,i);
          if(caption)caption.outerHTML=next;
          else if(next)figure.insertAdjacentHTML("beforeend",next);
          if(next&&expanded)figure.querySelector(".panel-script").open=true;
          notesChanged=true;
        }
        if(renderedMode!=="translated")continue;
        if(!!item.placementReview===failed)continue;
        item.placementReview=failed;updated=true;
      }
      if(notesChanged)updatePageText();
      if(updated&&live?.rec===current)liveStatus();
    });
  }
  function fullscreenTools(d,mode){
    const title=mode==="original"?d.title:d.translatedTitle||d.title;
    return '<button class="focus-reveal" data-do="focusReveal">Show reading controls</button>'+
      '<div class="focus-toolbar" role="group" aria-label="Fullscreen reading controls" hidden>'+
      '<div class="focus-top"><span>'+esc(title)+'</span>'+
      mini("fullscreen","Exit fullscreen","contract")+'</div>'+
      '<div class="focus-bottom">'+
      mini("focusPrev","Previous panel","back")+
      '<button class="btn" data-do="focusPanelList" data-focus-panel>Panels</button>'+
      mini("focusNext","Next panel","arrow")+
      (d.originalOnly?"":'<button class="btn" data-do="mode" data-val="'+(mode==="original"?"translated":"original")+'">'+
        (mode==="original"?"Translation":"Original")+'</button>')+
      mini("bookmark",current.bookmark?"Remove bookmark":"Bookmark","bookmark",current.bookmark)+
      (d.next?action("next","Next chapter","arrow","btn focus-chapter"):"")+
      '</div></div>';
  }
  function reader() {
    if (!current)return go("home");
    releasePageText();
    const d = current.doc, mode = d.originalOnly ? "original" : prefs.mode;
    const continuous=isContinuous(d,mode);renderedMode=mode;
    const illustrated=d.items.some(it=>it.type==="image");
    const extraActions=(d.next?action("prepareNext","Prepare next","arrow"):"")+
      (cloudReady()&&d.id!==sample.id&&!d.originalOnly?action("cloudSave","Save translation to cloud","archive"):"")+
      (d.layoutVersion&&FerryLayout.available&&!d.originalOnly?action("websiteLayout","Website layout","globe"):"")+
      (browser&&!d.local&&d.id!==sample.id?action("originalSite","Publisher site","globe"):"")+
      followButton(d);
    const extraTools=extraActions?'<button class="btn" data-do="chapterMore" aria-controls="chapterExtra" aria-expanded="false">'+
      ic("more")+'More</button><div id="chapterExtra">'+extraActions+'</div>':"";
    const modes=[["translated","Translated"],["original","Original"],["compare","Compare"]];
    const modePicker=d.originalOnly?"":'<div class="tabs" aria-label="Reading mode">'+modes.map(([key,label])=>
      '<button data-do="mode" data-val="'+key+'" aria-pressed="'+(key===mode)+'">'+label+'</button>').join("")+'</div>';
    main.innerHTML = '<section class="reader" tabindex="-1">'+fullscreenTools(d,mode)+'<div class="reader-progress" aria-hidden="true"></div>'+
      '<div class="reader-top"><div class="spread">'+back("home","Reader")+'<div class="saved-tools">'+
      mini("bookmark",current.bookmark?"Remove bookmark":"Bookmark","bookmark",current.bookmark)+
      mini("offline",current.offline?"Available offline":"Save offline",current.offline?"check":"archive",current.offline)+
      (d.originalOnly?"":mini("language","Change translation language","swap"))+mini("fullscreen","Fullscreen","expand")+
      '</div></div><h1 lang="'+esc(mode==="original"?d.lang:d.target)+'">'+esc(mode==="original"?d.title:d.translatedTitle||d.title)+'</h1>'+
      '<div class="chapter-meta"><span>'+esc(d.local?"Imported files":slimUrl(d.url))+'</span><span>'+
      esc(d.originalOnly?"Original artwork":lang(d.target))+'</span><span id="translationProvider">'+esc(FerryUI.engine(d.engine))+'</span>'+
      (mode==="original"?"":phoneCredit(!phoneResult(d.engine)))+'</div>'+
      (d.originalOnly?"":'<div class="bar">'+modePicker+action("exportChapter","Download or share","download","btn primary")+'</div>')+
      '<div class="chapter-tools">'+action("findChapter","Find","search")+
      (illustrated?action("jumpPanels","Panels","panels"):"")+
      (illustrated&&!d.originalOnly?action("chapterDialogue","Dialogue","dialogue"):"")+extraTools+
      '</div></div><aside id="nextStatus" class="next-card" hidden></aside>'+(live?.rec&&current===live.rec?liveInfo():d.aiIssue||d.visionIssue?'<aside class="live-info"><div><strong>'+(!d.visionIssue&&!needsReview(d)?"Completed with on-device fallback":"Cloud AI needs review")+'</strong><small>'+esc(FerryUI.engine(d.visionIssue||d.aiIssue))+'</small></div>'+action("language","Translation choices","swap")+'</aside>':"")+'<div id="chapterNotes">'+warnings(d)+legacyArtNote(d)+'</div>'+
      '<div class="reading-content'+(continuous?' continuous':'')+'">'+d.items.map((it,i)=>readerPiece(it,i,mode,continuous)).join("")+'</div>' +
    '<div id="nextProgress" class="next-card" hidden></div><div class="spread footline"><span class="small muted">End of this page</span>' + (d.next ? action("prepareNext","Prepare next chapter","download")+action("next", "Read next page", "arrow") : action("shelf", "Your shelf", "shelf")) +
    '</div></section>';
    FerryFullscreen.attach(main.firstElementChild,{readAnchor:readingAnchor,restoreAnchor:scrollToAnchor,fit,native:on=>{
      if(typeof window.PanelHost?.immersive!=="function"&&!FerryDevice.apple)return false;
      return FerryDevice.call("immersive",{enabled:on});
    }});
    attachPageText();attachLocal(main);fit();if(live)liveStatus();showNext();

  }
  function legacyArtNote(doc){
    if(doc.id===sample.id||doc.originalOnly)return "";
    if(doc.recognition===FerryLanguage.recognitionVersion){
      if(live?.rec===current||!needsReview(doc))return "";
      const failed=doc.items.find(it=>it.ocr==="failed");
      if(failed)return '<div class="pending-piece"><div><strong>'+esc(failed.ocrIssue||"A panel could not be recognized.")+
        '</strong></div>'+action("repairChapter","Reprocess chapter","scan")+'</div>';
      return '<div class="pending-piece"><strong>Review needed</strong>'+action("reviewIssues","Review sections")+
        action("repairChapter","Reprocess chapter","scan")+'</div>';
    }
    if(!doc.items.some(it=>it.type==="image"&&(it.originalURL||it.localImage)))return "";
    return '<div class="pending-piece"><div><strong>Update this chapter’s lettering</strong><small>Run the new recognizer on the saved originals.</small></div>'+action("repairChapter","Reprocess chapter","scan")+'</div>';
  }
  async function repairChapter(target,source){
    if(!current||current.inFlight)return;
    const rec=current,doc=rec.doc,opts={scope:"all",artLanguage:prefs.artLanguage,ocrDetail:prefs.ocrDetail};
    const options=translationOptions(chapterNotes(doc));
    const before=epoch,permit=await membership.permit(doc,options);
    if(!permit||current!==rec||before!==epoch)return;
    const items=doc.items.map(it=>it.type==="text"?{type:"text",lang:it.lang,level:it.level,text:it.text,ref:it.ref}:
      {type:"image",src:it.originalURL,localImage:it.localImage,artLang:it.hint,alt:it.alt,width:it.width,height:it.height,layout:it.layout,ref:it.ref,transcript:it.transcript});
    const snapshot={url:doc.url,title:doc.title,publisherTitle:doc.publisherTitle,lang:doc.lang,items,comic:doc.comic,local:doc.local,catalog:doc.catalog,next:doc.next,layoutVersion:doc.layoutVersion};
    const cached=rec.blobs||{};
    cancelPreload();
    const stamp=change("loading");job={title:"Updating lettering",phase:"Checking the original dialogue…",host:doc.local?"Local artwork":slimUrl(doc.url)};loadingView();
    const ctx=await createLive(snapshot,opts,null,false,cached);
    if(!ctx||stamp!==epoch)return;
    sourceOverride=source??doc.sourceOverride??"";
    pendingNotes.set(ctx.flow.doc,chapterNotes(doc));
    const use=target||(FerryTargets[doc.target]?doc.target:prefs.target);
    if(use===doc.target)ctx.flow.restoreEdits(doc);
    await edition(ctx,use,false,{options,permit});
  }
  function openRecord(rec,fromQueue=false) {
    if(!fromQueue)cancelPreload();
    if(!fromQueue&&live?.rec!==rec&&!live?.flow.status().complete&&live){live.flow.pause();remember(live);}
    change("read");
    current=rec;
    // Older copies of the sample included the balloon borders in the text boxes.
    if(rec.doc.id===sample.id)rec.doc.items.forEach((item,i)=>item.regions?.forEach((region,j)=>{
      const source=sample.items[i]?.regions?.[j];
      if(source&&source.text===region.text)region.box=source.box.slice();
    }));
    FerryCatalog.markWebsite(rec.doc);
    const synced=readingSync.get(safeCatalogChapter(rec.doc.catalog));
    if(synced?.time>(rec.positionTime||rec.time)){rec.progress=synced.progress;rec.anchor=null;rec.bookmark=synced.bookmark;rec.positionTime=synced.time;}
    page = rec.doc;sourceOverride=rec.doc.sourceOverride||"";
    current.time = Date.now();
    storeRecord(current).catch (() => { });
    reader();
    const stamp = epoch;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (stamp === epoch)restorePosition(rec);
    }));
  }
  async function offline() {
    if(current?.inFlight&&live){live.queuedSave=true;toast("Artwork will be saved when this chapter is ready.");return;}
    if (current.offline||current.doc.local) {
      toast("This chapter is available offline.");
      return;
    }
    if (!db) {
      toast("This device does not allow offline storage.");
      return;
    }
    const rec = current, btn = document.querySelector('[data-do="offline"]');
    if (btn)btn.disabled = true;
    try {
      const blobs = {};
      for (const [i,item] of rec.doc.items.entries()) {
        if (item.type !== "image" || !item.src || blobs[item.src])continue;
        if(!remoteArtwork(item))continue;
        const scanned=live&&rec===live.rec&&live.flow.getBlob(i);
        blobs[item.src] = scanned||await panelBlob(item.src);
      }
      const changed = {...rec, blobs, offline : true};
      await put(changed);
      Object.assign(rec, changed);
      if (current === rec && screen === "read")refreshRead();
      toast("Chapter saved for offline reading.");
    } catch (e) {
      toast(e.message || "Your device storage is full.");
    } finally {
      if (btn)btn.disabled = false;
    }
  }
  function refreshRead() {
    const anchor=readingAnchor(),top=scrollY;
    // Imported panels refer to these URLs across mode changes and dialogue edits.
    // Release them only when leaving the chapter.
    localObserver?.disconnect();
    reader();
    if(!scrollToAnchor(anchor))window.scrollTo({top,behavior:"instant"});
  }
  function render() {
    nav();
    if (screen === "home")home();
    else if (screen === "shelf")shelf();
    else if (screen === "library")FerryLibrary.show(main,{open:openLink,toast,addFeed:addFeedDialog});
    else if (screen === "settings")settings();
    else if (screen === "choose")chooseView();
    else if (screen === "read")reader();
    else if (screen === "loading")loadingView();
  }
  function proofread(i,j){
    const r=page?.items[i]?.regions?.[j];if(!r)return;
    dialog("Correct recognized dialogue",'<form id="proofForm" data-item="'+i+'" data-line="'+j+'"><label class="field" for="proofText">Text in the original image</label><textarea id="proofText" rows="4" required>'+esc(r.text)+'</textarea><label class="field" for="proofLang">Language of this line</label><select id="proofLang">'+Object.keys(languageNames).filter(c=>c!=="und").map(c=>'<option value="'+c+'" '+(c===(r.lang==="und"?page.lang:r.lang)?"selected":"")+'>'+esc(lang(c))+'</option>').join("")+'</select><button class="btn primary">Use correction</button></form>');
  }
  function reviewPage(){
    const rows=[];let panel=0;
    page.items.forEach((item,i)=>{if(item.type!=="image")return;panel++;(item.regions||[]).forEach((r,j)=>{
      rows.push('<button class="find-hit" data-do="proofread" data-item="'+i+'" data-line="'+j+'"><small>Panel '+panel+' · '+esc(lang(r.lang))+(r.confidence<.65?" · Check lettering":"")+'</small><span>'+esc(r.text)+'</span></button>');
    });});
    dialog("Review detected dialogue",'<div class="find-results">'+rows.join("")+'</div>');
  }
  function reviewIssues(){
    const rows=[];
    let panel=0;
    for(const [i,item] of current.doc.items.entries()){
      const art=item.type==="image";
      if(art)panel++;
      if(!FerryFlow.needsReview(item))continue;
      const reason=item.ocrIssue||item.translationIssue||(item.placementReview?
        "Some translations could not fit safely inside the artwork.":"Some speech bubbles need another scan.");
      const button=(action,label)=>'<button type="button" class="btn" data-do="'+action+'" data-item="'+i+'">'+label+'</button>';
      const lines=[];
      for(const [j,line] of (item.regions||[]).entries()){
        if(!line.incomplete&&!line.translationIssue&&!item.placementReview)continue;
        if(!line.incomplete&&!line.translationIssue&&
           main.querySelector('#piece-'+i+' .overlay[data-line="'+j+'"]:not([hidden])'))continue;
        lines.push('<button class="find-hit" data-do="line" data-item="'+i+'" data-line="'+j+'"><span dir="auto">'+
          esc(line.text)+'</span>'+(line.translated&&line.translated!==line.text?'<span dir="auto">'+esc(line.translated)+'</span>':"")+'</button>');
      }
      const controls=[button("jump",art?"Panel "+panel:"Paragraph")];
      if(art&&!current.inFlight&&item.ocr!=="failed")controls.push(button("missingBubble","Add missed dialogue"));
      if(art&&live?.rec===current&&!current.inFlight)controls.push(button("retryPiece","Retry panel"));
      rows.push('<section class="stack"><div class="actions">'+controls.join("")+'</div><p class="small muted">'+
        esc(FerryUI.engine(reason))+'</p>'+lines.join("")+'</section>');
    }
    dialog("Review sections",'<div class="find-results">'+(rows.join("")||'<p>Ready</p>')+'</div>');
  }
  function findPanel(){
    dialog("Find in chapter",'<label class="field" for="findText">Original or translated words</label><input id="findText" type="search" placeholder="Search this chapter"><div id="findResults" class="find-results"></div>');
    $("#findText").focus();findResults("");
  }
  function findResults(term){
    const area=$("#findResults");if(!area||!current)return;const found=[];const q=term.trim().toLocaleLowerCase();
    if(q){let count=0;
      for(const [i,item] of current.doc.items.entries()){
        if(item.type==="image")count++;
        const lines=item.type==="text"?[item]:item.regions||[];
        for(const row of lines){const source=row.text||"",target=row.translated||"";
          const hit=[target,source].find(t=>t.toLocaleLowerCase().includes(q));
          if(hit){const at=hit.toLocaleLowerCase().indexOf(q);found.push('<button class="find-hit" data-do="jump" data-item="'+i+'"><small>'+esc(item.type==="text"?"Paragraph":"Panel "+count)+'</small><span>'+esc((at>35?"…":"")+hit.slice(Math.max(0,at-35),at+100))+'</span></button>');}
          if(found.length>=60)break;
        }if(found.length>=60)break;
      }
    }
    area.innerHTML=found.join("")||'<p class="small muted">'+(q?"No matching lines.":"Type a name or a phrase.")+'</p>';
  }
  function jump(i){
    closeModal();const element=document.getElementById("piece-"+i);if(!element)return;
    element.scrollIntoView({block:"start",behavior:"auto"});element.focus({preventScroll:true});
    element.classList.add("located");setTimeout(()=>element.classList.remove("located"),1300);
  }
  function panelList(select=false,fullscreen=false){
    if(fullscreen){
      const pieces=[...main.querySelectorAll(".read-piece:not([hidden])")];
      const images=pieces.filter(el=>el.querySelector("img"));
      const items=images.length?images:pieces;
      dialog("Jump to panel",'<div class="panel-grid">'+items.map((el,n)=>'<button class="btn" data-do="jump" data-item="'+
        Number(el.id.slice(6))+'">'+(images.length?"Panel ":"Passage ")+(n+1)+'</button>').join("")+'</div>');
      return;
    }
    const panels=current.doc.items.map((it,i)=>it.type==="image"&&!it.promotion?[it,i]:null).filter(Boolean);
    dialog(select?"Choose a panel":"Jump to panel",'<div class="panel-grid">'+panels.map(([it,i],n)=>'<button class="btn" data-do="'+
      (select?"missingBubble":"jump")+'" data-item="'+i+'">Panel '+(n+1)+'</button>').join("")+'</div>');
  }
  function addBubble(i){
    const item=current?.doc.items[i];if(!item||item.type!=="image"||current.inFlight)return;
    const source=artSrc(item,i),link=item.localImage?'data-import-src="'+esc(item.localImage)+'"':'src="'+esc(source)+'"';
    const suggested=item.regions.find(r=>r.lang!=="und")?.lang||item.hint||current.doc.lang;
    dialog("Add missed dialogue",'<form id="missingForm" data-item="'+i+'"><p class="small muted" id="bubbleHint">'+
      'Tap the top-left and bottom-right corners of the lettering.</p><div class="bubble-picker"><img '+link+
      ' alt="Select the missed lettering"><span hidden aria-hidden="true"></span></div><label class="field" for="missingText">Original text</label>'+
      '<textarea id="missingText" rows="2" maxlength="500" required></textarea><label class="field" for="missingLang">Artwork language</label><select id="missingLang">'+
      Object.keys(languageNames).filter(c=>c!=="und").map(c=>'<option value="'+c+'" '+(c===suggested?"selected":"")+'>'+esc(lang(c))+'</option>').join("")+
      '</select><label class="field" for="missingTarget">Translation (optional)</label><textarea id="missingTarget" rows="2" maxlength="800"></textarea>'+
      '<p class="small muted">Leave the translation blank to translate the line on this device.</p><button class="btn primary" type="submit">Save dialogue</button></form>');
    attachLocal($("#missingForm"));
    const form=$("#missingForm"),img=form.querySelector("img"),mark=form.querySelector(".bubble-picker span");
    offerMemory(form,$("#missingText"),$("#missingTarget"),()=>$("#missingLang").value);
    let first=null;
    img.addEventListener("click",e=>{
      const b=img.getBoundingClientRect();
      if(!b.width||!b.height)return;
      const at=[Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))];
      if(!first){first=at;delete form.dataset.box;mark.hidden=true;$("#bubbleHint").textContent="Tap the opposite corner.";return;}
      const box=[Math.min(first[0],at[0]),Math.min(first[1],at[1]),Math.abs(first[0]-at[0]),Math.abs(first[1]-at[1])];
      first=null;
      if(box[2]*b.width<12||box[3]*b.height<9){$("#bubbleHint").textContent="Select a larger area around the lettering.";return;}
      form.dataset.box=JSON.stringify(box);mark.hidden=false;
      ["left","top","width","height"].forEach((side,n)=>mark.style[side]=box[n]*100+"%");
      $("#bubbleHint").textContent="Lettering selected. Tap twice again to change the area.";
    });
  }
  async function saveBubble(form){
    const rec=current,i=Number(form.dataset.item),item=rec?.doc.items[i],button=form.querySelector("button[type=submit]");
    if(!item||rec.inFlight||button.disabled)return;
    if(!form.dataset.box){toast("Select the lettering on the image first.");return;}
    const box=JSON.parse(form.dataset.box),text=$("#missingText").value.trim(),source=$("#missingLang").value;
    const region={text,lang:source,box,ink:[box],cropped:true,confidence:.99,edited:true,manual:true,translated:$("#missingTarget").value.trim()};
    if(!text)return;
    button.disabled=true;
    try{
      if(!region.translated){
        const options=translationOptions(rec.doc.translationNotes);
        const permit=await membership.permit(rec.doc,options);
        if(!permit||current!==rec||!form.isConnected)return;
        const result=await FerryDevice.translate({lang:source,items:[{type:"image",regions:[region]}]},
            rec.doc.target,"",()=>{},approvePacks,()=>current===rec&&form.isConnected,
            {...options,...permit,...FerryFlow.lineContext(rec.doc,i,region,options.savedPhrases)});
        const line=result.items[0].regions[0];
        if(line.translationIssue)throw Error("Enter the translation, or try again when the language model is available.");
        region.translated=line.translated;
      }
      if(current!==rec||!form.isConnected)return;
      const index=item.regions.findIndex(r=>Array.isArray(r.box)&&FerryDialogue.coverage(r.box,box)>.70);
      await storeCorrection(rec,i,index,region);
      const message=rememberLine(form,region,rec.doc.target,"Dialogue saved.");
      if(form.isConnected){closeModal();refreshRead();toast(message);}
    }catch(e){if(form.isConnected)toast(e.message);}
    finally{if(form.isConnected)button.disabled=false;}
  }
  function matchingLines(rec,source){
    if(rec.inFlight||!source?.text||source.incomplete)return [];
    const key=text=>text.normalize("NFC").trim().replace(/\s+/gu," ");
    const original=key(source.text);
    const matches=[];
    rec.doc.items.forEach((item,i)=>item.regions?.forEach((row,j)=>{
      if(row!==source&&!row.edited&&!row.incomplete&&row.continued===undefined&&row.text&&
        row.lang===source.lang&&!!row.effect===!!source.effect&&key(row.text)===original)matches.push([i,j]);
    }));
    return matches;
  }
  async function storeCorrection(rec,i,index,region,repeat=false){
    const source=rec.doc.items[i].regions[index];
    const matches=repeat?matchingLines(rec,source):[];
    const previous=new Map();
    for(const [section,line] of [[i,index],...matches]){
      const item=rec.doc.items[section];
      if(!previous.has(section)){
        previous.set(section,{regions:item.regions,translationIssue:item.translationIssue,aiIssue:item.aiIssue,ocrReview:item.ocrReview});
        item.regions=item.regions.slice();
      }
      if(line<0)item.regions.push(region);
      else if(section===i&&line===index)item.regions[line]=region;
      else item.regions[line]={...item.regions[line],text:region.text,translated:region.translated,
        edited:true,translationProvider:"Manual correction",translationIssue:"",aiIssue:""};
    }
    for(const section of previous.keys()){
      const item=rec.doc.items[section];
      item.translationIssue=item.regions.find(r=>r.translationIssue)?.translationIssue||"";
      item.aiIssue=item.regions.find(r=>r.aiIssue)?.aiIssue||"";
      if(section===i&&source?.incomplete&&!item.regions.some(r=>r.incomplete))item.ocrReview=false;
    }
    const cloud=rec.cloud;
    if(cloud?.owner&&cloud.owner===cloudOwner())FerryChapters.mark(rec,cloud.owner);
    if(!await put(rec).catch(()=>false)){
      rec.cloud=cloud;
      for(const [section,prior] of previous)Object.assign(rec.doc.items[section],prior);
      throw Error("Dialogue could not be saved to this device.");
    }
    if(live?.rec===rec)for(const section of previous.keys())live.flow.saveItem(section);
    syncChapter(rec);
  }
  function offerMemory(form,source,translation,language){
    if(!localReader()||!FerryTargets[current.doc.target])return;
    const submit=form.querySelector("[type=submit]");
    const label=document.createElement("label");
    label.className="reader-filter";
    label.innerHTML='<input type="checkbox" id="rememberTranslation"><span>Remember this translation for exact matches in future chapters on this device</span>';
    const check=label.querySelector("input");
    const owner=localReader();
    const refresh=()=>{
      const text=FerryReaderTools.normalize(source.value),result=FerryReaderTools.normalize(translation.value);
      const from=language();
      check.disabled=label.hidden=!text||!result||!from||from==="und"||text.length>240||result.length>400||
        from===current?.doc.target||owner!==localReader();
      if(check.disabled)check.checked=false;
    };
    check.confirmed=()=>check.checked&&!check.disabled&&owner===localReader();
    (submit.closest(".actions")||submit).before(label);
    form.addEventListener("input",refresh);form.addEventListener("change",refresh);refresh();
  }
  function rememberLine(form,region,target,fallback){
    if(!form.querySelector("#rememberTranslation")?.confirmed())return fallback;
    try{
      FerryReaderTools.savePhrase({source:region.text,sourceLang:region.lang,translation:region.translated,target});
      return "Dialogue saved. Translation remembered on this device.";
    }catch(error){
      return error.message?.includes("80 phrases")?"Dialogue saved. Remove a saved phrase to remember another.":
        "Dialogue saved. Could not remember this translation on this device.";
    }
  }
  function editLine(i,j){
    const r=current?.doc.items[i]?.regions?.[j];if(!r)return;
    const repeats=matchingLines(current,r).length;
    dialog("Edit dialogue",'<form id="dialogueForm" data-item="'+i+'" data-line="'+j+'"><label class="field" for="lineSource">Recognized text · '+esc(lang(r.lang))+'</label><textarea id="lineSource" rows="3" required>'+esc(r.text)+'</textarea><label class="field" for="lineTarget">Translation · '+esc(lang(current.doc.target))+'</label><textarea id="lineTarget" rows="3" required>'+esc(r.translated||r.text)+'</textarea><p id="lineStatus" role="status" class="small muted">Edits are saved with this chapter on your device.</p>'+
      (repeats?'<label class="reader-filter"><input type="checkbox" id="repeatCorrection"><span>Apply to other exact matches in this chapter</span> ('+repeats+')</label>':"")+
      '<div class="actions">'+(!current.inFlight&&current.doc.id!==sample.id?
        '<button class="btn" type="button" data-do="translateLine">Translate this line again</button>':"")+
      '<button class="btn primary" type="submit">Save correction</button></div></form>');
    offerMemory($("#dialogueForm"),$("#lineSource"),$("#lineTarget"),()=>r.lang);
  }
  async function translateLine(button){
    const form=button.form,rec=current;
    const i=Number(form.dataset.item),row=rec?.doc.items[i]?.regions?.[Number(form.dataset.line)];
    const source=$("#lineSource"),target=$("#lineTarget"),text=source.value.trim();
    if(!row||!text||button.disabled||rec.inFlight)return;
    const options=translationOptions(rec.doc.translationNotes);
    if(!allowEngine(options.engine))return;
    const status=$("#lineStatus");
    const submit=form.querySelector("[type=submit]");
    button.disabled=submit.disabled=source.readOnly=target.readOnly=true;
    status.textContent="Translating text and dialogue";
    try{
      const permit=await membership.permit(rec.doc,options);
      if(!permit||current!==rec||!form.isConnected)return;
      const request={lang:row.lang,items:[{type:"image",regions:[{lang:row.lang,text,effect:row.effect,graphic:row.graphic}]}]};
      const result=await FerryDevice.translate(request,rec.doc.target,"",p=>status.textContent=FerryUI.engine(p),approvePacks,
        ()=>current===rec&&form.isConnected,{...options,...permit,...FerryFlow.lineContext(rec.doc,i,row,options.savedPhrases),fresh:true});
      if(!form.isConnected)return;
      const line=result.items[0].regions[0];
      if(line.translationIssue||!line.translated)throw Error(line.translationIssue||"Translation was unavailable for this passage.");
      target.value=line.translated;
      target.dispatchEvent(new Event("input",{bubbles:true}));
      status.textContent="Check the suggestion before saving.";
    }catch(error){status.textContent=FerryUI.engine(error.message);}
    finally{button.disabled=submit.disabled=source.readOnly=target.readOnly=false;}
  }
  async function saveLine(form){
    const item=Number(form.dataset.item),line=Number(form.dataset.line),r=current?.doc.items[item]?.regions?.[line];
    const text=$("#lineSource").value.trim(),translated=$("#lineTarget").value.trim();
    if(!r||!text||!translated)return;
    const button=form.querySelector("[type=submit]");
    if(button.disabled)return;
    button.disabled=true;
    try{
      const target=current.doc.target;
      await storeCorrection(current,item,line,{...r,text,translated,edited:true,incomplete:false,
        translationProvider:"Manual correction",translationIssue:"",aiIssue:""},!!$("#repeatCorrection")?.checked);
      const message=rememberLine(form,{text,translated,lang:r.lang},target,"Dialogue correction saved.");
      if(form.isConnected){closeModal();refreshRead();toast(message);}
    }catch{if(form.isConnected)toast("Your correction could not be saved. Check device storage.");}
    finally{if(form.isConnected)button.disabled=false;}
  }
  // Store a revision, not a copy of the dictionary in every chapter and
  // every progress checkpoint. Resolve it only against the current reader.
  const phraseRevisions=new WeakMap();
  function compactOptions(options){
    const rows=options?.savedPhrases;
    if(!Array.isArray(rows))return options;
    if(!phraseRevisions.has(rows)){
      const data=JSON.stringify(rows);
      let n=2166136261;
      for(let i=0;i<data.length;i++)n=Math.imul(n^data.charCodeAt(i),16777619);
      phraseRevisions.set(rows,"phrases:"+data.length+":"+(n>>>0).toString(36));
    }
    return {...options,savedPhrases:phraseRevisions.get(rows)};
  }
  function draftWrite(value){
    if(value?.options?.savedPhrases)value={...value,options:compactOptions(value.options)};
    draft=value;const version=++draftVersion;
    draftWrites=draftWrites.catch(()=>{}).then(()=>FerryData.setDraft(value)).then(()=>{if(version===draftVersion&&screen==="home")home();});
    return draftWrites;
  }
  let recordsReady=false;
  function resumeInterrupted(){
    // Let authentication restore the saved engine before resuming an interrupted
    // native run. A manual pause clears the native token and keeps the draft.
    if(!recordsReady||epoch||draftVersion||modal.firstChild||draft?.stage!=="live"||!draft.token)return;
    const token=window.PanelHost?.interruptedTranslation?.()||window.interruptedTranslation;
    if(token!==draft.token)return;
    if(!draft.target){resumeDraft();return;}
    const {chapterKey,...options}=draft.options||{};
    if(!FerryAccess.offline(options)&&!FerryAccount.profile())return;
    if(JSON.stringify(compactOptions(options))!==JSON.stringify(compactOptions(translationOptions(options.translationNotes))))return;
    if(allowEngine(draft.options.engine,true))resumeDraft();
  }
  async function resumeDraft(){
    const d=draft;if(!d)return;
    if(d.stage==="live"){
      change("loading");job={title:"Resuming image recognition",phase:"Reading the saved page…",host:slimUrl(d.snapshot.url)};
      loadingView();await scan(d.snapshot,epoch,d.scanOptions,d);return;
    }
    if(d.stage==="open"){await openLink(d.url,d.chapter);return;}
    if(d.stage==="scan"){change("loading");job={title:"Resuming image recognition",phase:"Reading the saved page…",host:slimUrl(d.snapshot.url)};loadingView();await scan(d.snapshot,epoch,d.options);return;}
    page=d.page;sourceOverride=d.override||"";if(d.target)prefs.target=d.target;
    savePrefs();change("choose");notice="";chooseView();
    if(d.stage==="translation")await choose(d.target);
  }
  function translationOptions(notes){
    const options={engine:selectedEngine(),quality:prefs.quality};
    if(FerryAccount.profile()&&typeof FerryReaderTools!=="undefined"){
      const phrases=FerryReaderTools.phrases();if(phrases.length)options.savedPhrases=phrases;
    }
    if(options.engine==="horde"&&prefs.hordeMode!=="standard")options.hordeMode=prefs.hordeMode;
    if(FerryDevice.compact){
      if(options.engine==="device"&&!cloudFirst()&&prefs.localMode!=="fast")options.localMode=prefs.localMode;
      if(["horde","ai"].includes(options.engine)&&prefs.finishOffline==="on")options.finishOffline=true;
    }
    if(cloudFirst())options.contextAI=true;
    // Image review is a separate, per-account opt-in. Honour it in
    // Standard and Fast too. Artwork is sent only to the cloud vision
    // endpoint. The community text service never receives image bytes.
    if(options.engine!=="portable"&&visionEnabled())options.cloudVision=true;
    if(notes?.trim()&&(options.contextAI||["ai","horde"].includes(options.engine)))options.translationNotes=notes.trim().slice(0,320);
    return options;
  }
  function allowEngine(engine,background=false){
    if(engine!=="ai"&&engine!=="horde")return true;
    if(!FerryAccount.profile()){
      if(!background)authDialog("signIn");
      return false;
    }
    if(engine==="ai"&&!canUseCloud()){
      if(!background)toast("Verify your email to use Cloud AI.");
      return false;
    }
    return true;
  }
  function chooseEngine(engine,automatic=false){
    prefs.engine=engine;prefs.contextAI=automatic;
    if(automatic)prefs.contextOwner=localReader();
    else delete prefs.contextOwner;
    if(!automatic&&(engine==="device"||engine==="portable")){
      // Selecting an offline engine also stops separately enabled panel uploads.
      prefs.cloudVision=false;delete prefs.visionOwner;
    }
    savePrefs(false);
    if(screen==="choose")chooseView(!automatic||!!main.querySelector(".destination details[open]"));
    else{settings();$("#translationPreferences").open=true;}
  }
  let live=null,liveRequest=0,backgroundLink=null,preparation=null,libraryContext=null;
  FerryAccess.subscribe(()=>{
    if(FerryAccess.plan()?.blocked&&live?.flow.status().running&&!FerryAccess.offline(live.flow.header().options))live.flow.pause();
  });
  function viewing(ctx){return screen==="read"&&current===ctx?.rec;}
  function remember(ctx){return ctx?.flow&&live===ctx?draftWrite({...ctx.flow.header(),progress:ctx.rec?.progress||0,anchor:ctx.rec?.anchor,bookmark:!!ctx.rec?.bookmark}):Promise.resolve();}
  function stopLive(){
    liveRequest++;
    const ctx=live;if(!ctx)return;
    const visible=viewing(ctx);
    if(visible)$("#liveInfo")?.remove();
    if(!ctx.flow.status().complete){remember(ctx);ctx.flow.flush();}
    ctx.flow.dispose();live=null;
    const notes=visible&&$("#chapterNotes");
    if(notes&&!ctx.rec.inFlight)notes.innerHTML=warnings(ctx.rec.doc)+legacyArtNote(ctx.rec.doc);
  }
  function hidePromotion(item,mode){return item.promotion&&mode==="translated"&&prefs.hidePromotions==="on";}
  function partContent(item,i,mode,retained){
    const ctx=live&&current===live.rec?live:null,state=ctx?.flow.state(i);
    if(hidePromotion(item,mode))return "";
    if(item.type==="text")return paragraph(item,mode);
    const art=figure(item,i,mode,retained);
    if(state==="failed")return art+'<button class="retry-badge" data-do="retryPiece" data-item="'+i+'">Retry panel</button>';
    return art;
  }
  function patchPiece(ctx,i){
    if(!viewing(ctx))return;
    FerryLayout.update(i);
    const el=document.getElementById("piece-"+i);if(!el)return;
    const item=ctx.flow.doc.items[i];
    const before=el.getBoundingClientRect(),above=before.bottom<0;
    const old=el.querySelector(".art>img");
    // Keep the decoded original in place when its translated layer arrives.
    const retained=old?.complete&&old.naturalWidth&&renderedMode!=="compare"?old:null;
    const hold=document.createElement("template");hold.innerHTML=partContent(item,i,renderedMode,retained);
    const incoming=hold.content.querySelector(".art>img");
    const details=hold.content.querySelector(".panel-script");
    if(details&&el.querySelector(".panel-script[open]"))details.open=true;
    if(retained&&incoming)incoming.replaceWith(retained);
    el.replaceChildren(hold.content);el.hidden=!!hidePromotion(item,renderedMode);attachLocal(el);
    if(visibleStrips.has(el))updatePageText();
    if(above){const diff=el.getBoundingClientRect().height-before.height;if(diff)scrollBy(0,diff);}
    if(el.querySelector(".overlay"))fit(el);
  }
  function liveStatus(){
    const ctx=live;if(!ctx)return;const s=ctx.flow.status();
    FerryLayout.status(ctx.flow.doc,s);
    if(screen==="choose"&&page===ctx.flow.doc){
      const el=$("#scanningCount");if(el)el.textContent=s.scanned+" of "+s.panels+" panels checked"+(page.artLanguages.length?" · "+page.artLanguages.map(lang).join(", "):"");
      if(el)el.toggleAttribute("data-scanning",s.running&&s.scanned<s.panels);
      const lines=page.items.reduce((sum,item)=>sum+(item.regions?.length||0),0);
      const count=$("#dialogueCount");if(count)count.textContent=dialogueCount(lines);
      const review=$("#liveReview");if(review)review.hidden=!lines;
    }
    if(viewing(ctx)){
      const el=$("#liveInfo");if(el){
        const remaining=s.failed+s.partial;
        el.hidden=s.complete&&!remaining&&!s.aiIssue&&!s.visionIssue;
        el.setAttribute("aria-busy",s.running?"true":"false");
        const heading=s.complete&&!remaining&&s.aiIssue?"Completed with on-device fallback":FerryFlow.statusLabel(s);
        const processed=s.ready+remaining;
        const value=FerryUI.engine(s.error)||(heading+" · "+processed+" of "+s.total+" sections processed"+
          (remaining?" · "+remaining+" to review":""));
        const counter=el.querySelector("strong"),button=el.querySelector("button");if(counter.textContent!==value)counter.textContent=value;
        button.hidden=s.complete&&!s.retryable;
        button.textContent=s.complete?"Retry remaining":s.error?"Retry translation":s.running?"Pause":"Resume";
        el.querySelector('[data-do="reviewIssues"]').hidden=!remaining;
        const meter=el.querySelector("progress");meter.max=Math.max(1,s.total);meter.value=processed;
        const scanning=s.scanned<s.panels?s.scanned+" of "+s.panels+" panels checked":"";
        const detail=[...new Set([s.scanIssue||s.issue,s.visionIssue||s.aiIssue].filter(Boolean))].join(" ");
        const activity=[s.phase,scanning&&!s.phase?.startsWith("Scanning section")?scanning:""].filter(Boolean).join(" · ");
        const phase=el.querySelector("small"),message=FerryUI.engine(s.complete?detail:
          s.running&&!s.error?activity||s.scanIssue||s.visionIssue||s.aiIssue:"");
        if(phase.textContent!==message)phase.textContent=message;
      }
      const name=main.querySelector(".reader h1");if(name&&prefs.mode!=="original"){const title=ctx.flow.doc.translatedTitle||ctx.flow.doc.title;if(name.textContent!==title)name.textContent=title;}
      const provider=$("#translationProvider"),engine=FerryUI.engine(ctx.flow.doc.engine);
      if(provider&&provider.textContent!==engine)provider.textContent=engine;
      const credit=main.querySelector(".chapter-meta .phone-credit");
      if(credit)credit.hidden=!phoneResult(ctx.flow.doc.engine);
    }
    showNext();
  }
  function liveInfo(){
    return '<aside id="liveInfo" class="live-info" aria-label="Chapter preparation"><div><strong role="status"></strong><small></small></div>'+
      '<button class="btn" data-do="livePause">Pause</button><button class="btn" data-do="reviewIssues" hidden>Review sections</button>'+
      '<progress aria-label="Sections processed" value="0" max="1"></progress></aside>';
  }
  // Keep the scanner's original blobs for prepared chapters without another
  // download. A large chapter can still be saved as text + panel coordinates.
  function collectArtwork(ctx,i,blob){
    if(!ctx.art||!blob?.size)return;
    const item=ctx.flow.doc.items[i];
    if(!remoteArtwork(item)||ctx.art[item.src])return;
    ctx.bytes+=blob.size;
    if(ctx.bytes>96*1048576){ctx.art=null;return;}
    ctx.art[item.src]=blob;
  }
  async function savePrepared(ctx){
    const rec=ctx.rec;
    const complete=ctx.art&&rec.doc.items.every(it=>it.type!=="image"||!remoteArtwork(it)||ctx.art[it.src]);
    if(complete&&!rec.offline){
      const copy={...rec,offline:true,blobs:ctx.art};
      try{
        if(await put(copy)){Object.assign(rec,copy);rememberRecord(rec);return;}
      }catch{/* Retry the much smaller translation alone if artwork exceeds quota. */}
    }
    if(!await put(rec))throw Error("Device storage is unavailable.");
    rememberRecord(rec);
  }
  async function createLive(snapshot,scanOptions,saved,background=false,cached={}){
    stopLive();const request=liveRequest,stamp=epoch;
    const ctx={rec:null,background,queuedSave:false,numbers:[],restored:null,
      batch:background?preparation:null,art:background?{}:null,bytes:0};
    const events={item:i=>{
      if(live!==ctx)return;
      patchPiece(ctx,i);
      if(ctx.flow.doc.items[i].regions?.some(r=>r.seam))patchPiece(ctx,i+1);
    },status:()=>{if(live===ctx)liveStatus();},header:()=>remember(ctx),
      image:(item,signal)=>item.localImage?FerryImports.blob(item.localImage):panelBlob(item.src,signal),
      blob:(i,blob)=>collectArtwork(ctx,i,blob),
      packs:pairs=>live===ctx?approvePacks(pairs):Promise.resolve(false),
      finished:async()=>{
        if(live!==ctx||!ctx.rec)return;const f=ctx.flow,d=f.doc;
        ctx.committing=true;ctx.rec.inFlight=false;
        const prior=records.find(r=>r.key===ctx.rec.key);
        if(prior?.doc.id===d.id){
          let sameArtwork=true;
          d.items.forEach((it,i)=>{
            const old=prior.doc.items[i];
            if(it.type!=="image")return;
            if(!it.digest||it.digest!==old?.digest){sameArtwork=false;return;}
            if(prior.doc.sourceRevision!==d.sourceRevision)return;
            const corrected=FerryFlow.preserveCorrections(it.regions,old.regions||[]);
            if(it.regions!==corrected){it.regions=corrected;patchPiece(ctx,i);}
          });
          if(prior.offline&&sameArtwork){ctx.rec.offline=true;ctx.rec.blobs=prior.blobs||{};}
        }
        if(ctx.backupOwner)FerryChapters.mark(ctx.rec,ctx.backupOwner,prior);
        try{
          if(ctx.batch)await savePrepared(ctx);
          else if(!await storeRecord(ctx.rec))toast("Device storage is unavailable.");
          ctx.art=null;
        }catch(e){ctx.rec.inFlight=true;ctx.committing=false;throw e;}
        syncChapter(ctx.rec);
        if(screen==="shelf")shelfRows();
        if(live===ctx)notify("notifyReady",needsReview(d)?"Translation needs review":"Translation ready",d.translatedTitle||d.title);
        if(live!==ctx)return;await draftWrite(null);await f.forget();if(live!==ctx)return;
        const warningsBox=$("#chapterNotes");if(viewing(ctx)&&warningsBox)warningsBox.innerHTML=warnings(d);
        if(ctx.queuedSave&&viewing(ctx))offline();
        ctx.committing=false;
        const batch=ctx.batch;ctx.batch=null;
        if(batch&&batch===preparation)completeNext(batch,ctx.rec);
        else if(preparation)startNext(preparation);
        else if(!ctx.background&&viewing(ctx)&&prefs.autoNext==="on"&&d.next)prepareNext(d.next,true);
        liveStatus();
      }};
    const originals=Object.keys(cached).length?cached:(saved&&records.find(r=>r.doc.url===snapshot.url&&r.doc.target===saved.target)?.blobs)||{};
    if(saved?.options?.savedPhrases){
      const active=translationOptions(saved.options.translationNotes);
      const match=compactOptions(saved.options).savedPhrases===compactOptions(active).savedPhrases;
      saved={...saved,options:{...saved.options,savedPhrases:match?active.savedPhrases:undefined}};
    }
    ctx.flow=await FerryFlow.create(snapshot,scanOptions,events,saved,originals);
    if(saved)ctx.restored=(await FerryData.read("session",[ctx.flow.token+"/position"]))[0]||saved;
    if(request!==liveRequest||(background?ctx.batch!==preparation:stamp!==epoch))return null;
    let n=0;ctx.flow.doc.items.forEach((it,i)=>ctx.numbers[i]=it.type==="image"?++n:0);live=ctx;return ctx;
  }
  async function edition(ctx,target,background=false,approved=null){
    if(live!==ctx||!FerryTargets[target])return;
    const f=ctx.flow,doc=f.doc,stamp=epoch;
    ctx.backupOwner=ctx.batch?ctx.batch.backupOwner:cloudOwner();
    const opts=approved?.options||ctx.batch?.options||translationOptions(chapterNotes(doc));
    if(!allowEngine(opts.engine,background))return;
    if(!background){prefs.target=target;savePrefs();notice="";}
    try{
      const permit=approved?.permit||await membership.permit(doc,opts,background);
      if(!permit){if(background)failNext(ctx.batch,"Check your reading plan before resuming.");return;}
      await shelfLoad;
      if(live!==ctx||(!background&&stamp!==epoch)||(background&&ctx.batch!==preparation))return;
      const prior=records.find(r=>r.key===target+"|"+doc.url);
      const resume=ctx.restored||readingSync.get(safeCatalogChapter(doc.catalog));doc.recipe=JSON.stringify([compactOptions(opts),doc.sourceRevision||""]);doc.target=target;doc.originalOnly=false;
      ctx.rec={key:target+"|"+doc.url,doc,time:Date.now(),progress:resume?.progress??prior?.progress??0,anchor:resume?resume.anchor:prior?.anchor,bookmark:resume?.bookmark??prior?.bookmark??false,offline:!!doc.local||ctx.flow.offline,blobs:ctx.flow.initialBlobs,inFlight:true};
      ctx.background=background;
      if(!background)showLive(ctx);else showNext();
      if(background)ctx.rec.preparedFrom=ctx.batch.url;
      f.select(target,background?ctx.batch.override:sourceOverride,{...opts,...permit});await remember(ctx);liveStatus();
    }catch(e){if(live===ctx){notice=FerryUI.engine(e.message);if(background)failNext(ctx.batch,notice);else if(screen==="choose")chooseView(true);else toast(notice);}}
  }
  async function showWebsiteLayout(){
    if(!current)return;
    closeModal();
    const doc=current.doc,anchor=readingAnchor(),ref=doc.items[anchor?.index]?.ref;
    const opened=await FerryLayout.open(doc,(i,offset)=>{
      if(screen!=="read"||current?.doc!==doc)return;
      if(live?.flow.doc===doc)live.flow.advance(i);
      if(scrollToAnchor({index:i,offset:offset??0}))flushProgress();
    },toast,openLink,ref,prefs.adBlock!=="off",anchor?.offset);
    if(!opened)toast("The website layout could not be opened.");
    else if(live?.flow.doc===doc)FerryLayout.status(doc,live.flow.status());
    else {
      const failed=doc.items.find(it=>it.ocr==="failed");
      FerryLayout.status(doc,{complete:true,partial:needsReview(doc),scanIssue:failed&&(failed.ocrIssue||"A panel could not be recognized."),
        aiIssue:doc.aiIssue,visionIssue:doc.visionIssue});
    }
  }
  function showLive(ctx){
    change("read");current=ctx.rec;page=ctx.flow.doc;reader();liveStatus();
    FerryCatalog.markWebsite(page);
    if(ctx.rec.progress||ctx.rec.anchor)requestAnimationFrame(()=>{if(viewing(ctx))restorePosition(ctx.rec);});
    if(!page.local&&!page.comic&&page.layoutVersion&&prefs.websiteLayout==="on"&&FerryLayout.available)
      requestAnimationFrame(()=>{if(viewing(ctx))showWebsiteLayout();});
  }
  function showNext(){
    if(!["read","home","shelf"].includes(screen))return;
    const q=preparation,active=q&&live?.background&&live.batch===q&&live.rec?.inFlight;
    const next=q&&preparedRecord(current?.doc.next,q.target);
    const s=active?live.flow.status():null;
    let status;
    if(q){
      if(q.issue||s?.error)status=q.issue||s.error;
      else if(!q.remaining)status=q.ended||"Ready to read";
      else if(s)status=s.running?s.phase||(s.ready+s.failed+s.partial)+" of "+s.total+" sections processed":"Paused";
      else status=backgroundLink?"Opening the next chapter in the background…":"Next chapter queued after this one.";
    }
    for(const el of main.querySelectorAll(".next-card")){
      el.hidden=!q;
      if(!q)continue;
      const title=next?.doc.title||(active?live.rec.doc.title:q.last?.doc.title)||"";
      const parts=[FerryUI.text(status),FerryUI.text("Saved to shelf")+": "+q.done+" / "+(q.done+q.remaining)];
      if(q.last)parts.push(FerryUI.text(needsReview(q.last.doc)?"Review needed":q.last.offline?"Available offline":"Artwork requires internet"));
      if(!FerryAccess.offline(q.options)&&q.remaining)parts.push(FerryUI.text("Only online AI counts toward the daily limit."));
      const controls=(next||active?action("openPrepared","Open chapter","arrow"):"")+
        (q.issue?action("retryNext","Retry translation","refresh"):"")+
        (q.url&&!q.ended&&!q.issue&&q.done+q.remaining<5?action("queueMore","Prepare one more"):"")+
        (q.remaining?action("stopNext","Cancel"):action("stopNext","Close"));
      // Reusing the buttons keeps keyboard focus and avoids lost taps as OCR progresses.
      if(el.dataset.controls!==controls){
        el.innerHTML='<div><strong dir="auto"></strong><small role="status"></small></div>'+controls;
        el.dataset.controls=controls;
      }
      const name=el.querySelector("strong"),detail=el.querySelector("small"),message=parts.join(" · ");
      if(name.textContent!==title)name.textContent=title;
      if(detail.textContent!==message)detail.textContent=message;
    }
  }
  function cancelPreload(){
    const link=backgroundLink;
    preparation=null;backgroundLink=null;
    if(link){clearTimeout(link.timer);FerryDevice.stopPreload(link.token);}
    if(live?.background)stopLive();
    showNext();
  }
  function setChapter(snapshot,info){
    if(!info||!snapshot)return;
    snapshot.catalog=info;
    if(info.next&&!snapshot.next)snapshot.next=info.next;
  }
  async function nextContext(url){
    const c=current?.doc.catalog;
    return c?FerryLibrary.context(c.titleId,url):null;
  }
  const chapterKey=url=>url?.split("#")[0]||"";
  function preparedRecord(url,target){
    if(!url)return null;
    const key=chapterKey(url);
    return records.find(r=>!r.inFlight&&r.doc.target===target&&
      (chapterKey(r.doc.url)===key||chapterKey(r.preparedFrom)===key));
  }
  function prepareNext(url,automatic=false){
    if(!url||!current)return;
    if(preparation?.remaining){
      showNext();
      if(!automatic)toast(preparation.issue||"Already in the preparation queue.");
      return;
    }
    if(!allowEngine(selectedEngine(),automatic))return;
    const doc=current.doc;
    preparation={url,target:FerryTargets[doc.target]?doc.target:prefs.target,remaining:1,done:0,
      seen:new Set([chapterKey(doc.url)]),titleId:doc.catalog?.titleId,profile:FerryAccount.profile(),backupOwner:cloudOwner(),
      options:translationOptions(chapterNotes(doc)),override:doc.sourceOverride||"",
      scan:{scope:prefs.scope,artLanguage:prefs.artLanguage,ocrDetail:prefs.ocrDetail}};
    if(!automatic)toast("Chapter added to the queue.");
    startNext(preparation);
  }
  function failNext(q,message){
    if(!q||q!==preparation)return;
    if(backgroundLink)clearTimeout(backgroundLink.timer);
    backgroundLink=null;
    q.issue=message||"The next chapter could not be prepared.";
    showNext();toast(q.issue);
  }
  function completeNext(q,rec){
    q.done++;q.remaining--;q.last=rec;
    q.seen.add(chapterKey(q.url));q.seen.add(chapterKey(rec.doc.url));
    q.url=rec.doc.next;
    if(!q.url||q.seen.has(chapterKey(q.url))){
      if(q.remaining)q.ended="No more chapters found.";
      q.remaining=0;q.url="";
    }
    startNext(q);
  }
  function startNext(q){
    showNext();
    if(!q||q!==preparation||!q.remaining||q.issue||backgroundLink||live?.committing||
      !["read","home","shelf"].includes(screen))return;
    if(live?.rec?.inFlight){
      if(live.rec!==current&&live.batch!==q)failNext(q,"Resume or dismiss the unfinished translation first.");
      return;
    }
    if(q.profile!==FerryAccount.profile()||!allowEngine(q.options.engine,true)){
      failNext(q,"Check your reading plan before resuming.");return;
    }
    const cached=preparedRecord(q.url,q.target);
    if(cached){completeNext(q,cached);return;}
    const link={q,token:"next-"+Date.now()+"-"+(++liveRequest)};
    backgroundLink=link;showNext();
    link.timer=setTimeout(()=>{
      if(backgroundLink!==link)return;
      FerryDevice.stopPreload(link.token);
      failNext(q,"The publisher took too long to respond.");
    },45000);
    try{
      if(!FerryDevice.preload(safeUrl(q.url),link.token,prefs.adBlock!=="off"))
        failNext(q,"Background chapter opening is unavailable.");
    }catch(error){failNext(q,error.message);}
  }
  async function receiveNext(data){
    const link=backgroundLink;if(!link||data.token!==link.token||link.received)return;
    link.received=true;clearTimeout(link.timer);
    const {q}=link;
    try{
      if(!data.snapshot)return failNext(q,data.error);
      const context=q.titleId?await FerryLibrary.context(q.titleId,q.url):null;
      if(backgroundLink!==link)return;
      if(q.seen.has(chapterKey(data.snapshot.url)))return failNext(q,"The publisher returned an earlier chapter.");
      setChapter(data.snapshot,context);
      const ctx=await createLive(data.snapshot,q.scan,null,true);
      if(!ctx||backgroundLink!==link)return;
      if(q.profile!==FerryAccount.profile()||!allowEngine(q.options.engine,true))
        return failNext(q,"Check your reading plan before resuming.");
      await edition(ctx,q.target,true);
      if(backgroundLink===link){backgroundLink=null;startNext(q);}
    }catch(error){failNext(q,error.message);}
  }

  async function scan(snapshot,stamp,options={scope:prefs.scope,artLanguage:prefs.artLanguage,ocrDetail:prefs.ocrDetail},saved=null){
    try{
      const ctx=await createLive(snapshot,options,saved);
      if(!ctx||stamp!==epoch)return;
      sourceOverride=saved?.override||"";page=ctx.flow.doc;notice="";change("choose");chooseView();await remember(ctx);
      if(live!==ctx)return;
      if(saved?.target)await edition(ctx,saved.target);
      else ctx.flow.start();
    }catch(e){if(stamp===epoch)failOpen(e);}
  }
  async function changeArtworkLanguage(code){
    const ctx=live;if(screen!=="choose"||page!==ctx?.flow.doc)return;
    const {snapshot,scanOptions}=ctx.flow.header();
    if(code===(scanOptions.artLanguage||""))return;
    const override=sourceOverride;
    const stamp=change("loading");
    job={title:"Rechecking lettering",phase:"Reading the chapter with "+(code?lang(code):"automatic detection")+"…",host:page.local?"Local artwork":slimUrl(page.url)};
    loadingView();
    await scan(snapshot,stamp,{...scanOptions,artLanguage:code});
    if(screen==="choose"&&page?.url===snapshot.url&&override){
      sourceOverride=override;chooseView();await remember(live);
    }
  }
  const readingSync=new Map();
  const syncedPrefs=["target","size","mode","theme"];
  function syncPrefs(){return Object.fromEntries(syncedPrefs.map(key=>[key,prefs[key]]));}
  function safeCatalogChapter(info){
    const t=FerrySources.titles.find(title=>title.id===info?.titleId),url=FerryCatalog.address(info?.url);if(!t||!url||url.length>540)return "";
    const p=FerryCatalog.source(t),site=new URL(url),home=new URL(p.home);
    if(site.hostname.replace(/^www\./,"")!==home.hostname.replace(/^www\./,"")||site.port)return "";
    if(p.type==="naver"){
      const id=new URL(t.url).searchParams.get("titleId"),no=site.searchParams.get("no");
      if(site.pathname!=="/webtoon/detail"||site.searchParams.get("titleId")!==id||!/^\d+$/.test(no||""))return "";
      site.search="";site.searchParams.set("titleId",id);site.searchParams.set("no",no);
    }else if(p.type==="webtoon"){
      const id=new URL(t.url).searchParams.get("title_no"),ep=site.searchParams.get("episode_no");
      if(!/\/viewer\/?$/.test(site.pathname)||site.searchParams.get("title_no")!==id||!/^\d+$/.test(ep||""))return "";
      site.search="";site.searchParams.set("episode_no",ep);site.searchParams.set("title_no",id);
    }else{
      const match=p.type==="xkcd"?/^\/\d+\/?$/:p.type==="pepper"?/^\/en\/webcomic\/ep\d+_[a-zA-Z0-9-]+\.html$/:/^\/episode\/\d+\/?$/;
      if(!match.test(site.pathname))return "";
      site.search="";
    }return site.href;
  }
  function syncRecord(rec){
    const info=rec.doc?.catalog,url=safeCatalogChapter(info);
    if(!url||rec.inFlight)return null;
    return {titleId:info.titleId,url,chapter:info.chapter.slice(0,150),target:rec.doc.target,bookmark:!!rec.bookmark,progress:Math.round((rec.progress||0)*1000)/1000,time:rec.positionTime||rec.time};
  }
  function collectSync(){
    const follows=FerrySources.titles.filter(t=>FerryCatalog.state.follows[t.id]).map(t=>["follow:"+t.id,true]);
    const recent=records.map(syncRecord).filter(Boolean).slice(0,80).map(r=>["read:"+r.url,r]);
    return [["prefs",syncPrefs()],...follows,...recent];
  }
  function applySync(entries){
    readingSync.clear();
    for(const [key,value] of entries){
      if(key==="prefs"&&value&&typeof value==="object"){
        if(FerryTargets[value.target])prefs.target=value.target;
        if([17,20,24].includes(value.size))prefs.size=value.size;
        if(["translated","original","compare"].includes(value.mode)&&screen!=="read")prefs.mode=value.mode;
        if(["system","paper","night"].includes(value.theme))prefs.theme=value.theme;
        savePrefs(false);
      }else if(key.startsWith("follow:")&&typeof value==="boolean"){
        const t=FerrySources.titles.find(t=>t.id===key.slice(7));
        if(t&&!!FerryCatalog.state.follows[t.id]!==value)FerryCatalog.setFollow(t,value,false).then(()=>{
          if(screen==="library")FerryLibrary.update();else refreshFollows();
        });
      }else if(key.startsWith("read:")&&value&&key.length>5&&safeCatalogChapter(value)===key.slice(5)&&typeof value.chapter==="string"&&Number.isFinite(value.progress)){
        readingSync.set(key.slice(5),{...value,url:key.slice(5),progress:Math.min(1,Math.max(0,value.progress))});
      }
    }
    if(screen==="shelf")shelfRows();
  }
  function syncedShelf(term){
    if(filter==="offline")return "";
    const known=new Set(records.map(r=>safeCatalogChapter(r.doc.catalog)));
    const hits=[...readingSync.values()].filter(r=>!known.has(r.url)&&shelfMatch(r)&&
      [r.chapter,slimUrl(r.url)].join(" ").toLowerCase().includes(term)).sort((a,b)=>b.time-a.time).slice(0,60);
    return hits.map(r=>'<div class="saved-row"><button class="rowbtn" data-do="readCloud" data-val="'+esc(r.url)+'"><span class="thumb icon">'+ic("page")+'</span><span class="meta"><strong>'+esc(r.chapter)+'</strong><small>Synced · '+esc(slimUrl(r.url))+'</small>'+readingProgress(r.progress)+'</span>'+ic("arrow")+'</button></div>').join("");
  }
  function addFeedDialog(add,url="",issue=""){
    dialog("Add a website",'<p>Paste a public HTTPS link to a chapter, series page, RSS or Atom feed.</p><form id="feedForm"><label class="field" for="feedUrl">Website URL</label><input id="feedUrl" type="url" autocapitalize="off" placeholder="https://…" value="'+esc(url)+'" required><p class="error" id="feedError" role="alert">'+esc(issue)+'</p><button class="btn primary" type="submit">Add and follow</button></form>');
    $("#feedForm").onsubmit=async e=>{
      e.preventDefault();const button=e.target.querySelector("button"),error=$("#feedError"),url=$("#feedUrl").value;button.disabled=true;
      try{await add(url);if(button.isConnected)closeModal();toast("Following this series. See Updates in Library.");}catch(err){error.textContent=err.message;}finally{button.disabled=false;}
    };
  }
  function cloudAccountControls(){
    const u=FerryAccount.profile();
    const buttons=!u?action("accountIn","Sign in","lock","btn primary")+action("accountNew","Create account"):
      (u.verified?action("accountSync","Sync now"):action("accountCheck","I verified my email")+action("accountVerify","Resend email"))+
      action("accountOut","Sign out")+'<span id="deleteControl"></span>';
    const status=u?FerryAccount.status():"No account is needed for offline translation. Sign in for AI translation and to sync your reading progress and followed series.";
    return pref(u?"Signed in":"Guest",esc(status),FerryAccount.configured?'<div class="actions">'+buttons+'</div>':"")+
      (cloudReady()?pref("Cloud chapters","Keep new translations and corrections in your private cloud shelf for 90 days. Artwork stays on this device.",
        '<div class="actions">'+(FerryChapters.enabled()?action("chapterSyncOff","Turn off"):action("chapterSyncOn","Enable chapter sync"))+
        action("cloudShelf","Cloud chapters")+'</div>'):"")+
      action("privacy","Privacy policy","","linkbtn");
  }
  const backupNotice="This sends the title, original text, translations, corrections, page fingerprints and text positions to Cloudflare. No images or publisher links. Up to 50 editions or 5 MiB per account. Each copy expires 90 days after its last save.";
  let cloudRows=[],cloudProfile=null;
  const privateDialog=(title,body)=>dialog(title,'<div data-cloud>'+body+'</div>');
  async function cloudShelf(){
    const profile=FerryAccount.profile();
    privateDialog("Cloud chapters",'<p role="status">Loading…</p>');
    const loading=modal.querySelector("[data-cloud]");
    try{
      const chapters=await FerryChapters.list();
      if(!loading.isConnected||profile!==FerryAccount.profile())return;
      cloudRows=chapters;cloudProfile=profile;
      const rows=chapters.map((r,i)=>'<li><div><strong dir="auto">'+esc(r.title)+'</strong><small>'+esc(lang(r.target))+' · '+
        esc(new Date(r.updated).toLocaleDateString(FerryUI.language))+'</small></div><div class="actions">'+
        '<button class="btn" data-do="cloudText" data-index="'+i+'">Read text</button>'+
        '<button class="linkbtn" data-do="cloudDelete" data-index="'+i+'">Remove</button></div></li>');
      privateDialog("Cloud chapters",'<p class="small muted">To restore lettering, reopen the same chapter or files, select the language and choose Restore cloud translation.</p>'+
        (rows.length?'<ul class="tool-list">'+rows.join("")+'</ul>':'<p>No cloud chapters yet.</p>'));
    }catch(e){if(loading.isConnected)loading.textContent=FerryUI.engine(e.message);}
  }
  async function restoreCloud(target,confirmed,button){
    const ctx=live,doc=page,profile=FerryAccount.profile();
    if(screen!=="choose"||!ctx||ctx.flow.doc!==doc||!Object.hasOwn(FerryTargets,target))return;
    const key=target+"|"+doc.url,prior=records.find(rec=>rec.key===key);
    if(prior&&!confirmed){
      privateDialog("Restore cloud translation",'<p>Replace this device’s translation and edits with the cloud copy?</p>'+
        '<div class="actions"><button class="btn primary" data-do="cloudRestoreConfirm" data-val="'+esc(target)+'">Restore</button>'+action("close","Cancel")+'</div>');
      return;
    }
    const active=()=>live===ctx&&page===doc&&profile===FerryAccount.profile()&&screen==="choose"&&
      button.isConnected&&!ctx.flow.status().target;
    const label=button.innerHTML;
    let result;
    try{
      if(doc.items.some(it=>it.ocr==="pending"))button.textContent="Checking original pages…";
      while(active()&&doc.items.some(it=>it.ocr==="pending")){
        if(!ctx.flow.status().running)return toast("Finish scanning before restoring the cloud copy.");
        await pause(180);
      }
      if(!active())return;
      button.textContent="Restoring…";
      result=await FerryChapters.restore(doc,target);
    }finally{
      if(button.isConnected)button.innerHTML=label;
    }
    if(!active())return;
    const same=prior?.offline&&doc.items.every((it,i)=>it.type!=="image"||it.digest&&it.digest===prior.doc.items[i]?.digest);
    const rec={...result,key,time:Date.now(),progress:prior?.progress||0,anchor:prior?.anchor,
      bookmark:!!prior?.bookmark,offline:!!(doc.local||same),blobs:same?prior.blobs:{}};
    if(!await put(rec))throw Error("Device storage is unavailable.");
    rememberRecord(rec);
    if(live!==ctx||page!==doc||profile!==FerryAccount.profile()||screen!=="choose")return;
    ctx.flow.dispose();live=null;
    await draftWrite(null);await ctx.flow.forget();
    if(screen!=="choose"||page!==doc||profile!==FerryAccount.profile())return;
    closeModal();openRecord(rec);toast("Cloud translation restored.");
  }
  async function cloudAction(a,b){
    if(!cloudReady())return;
    const profile=FerryAccount.profile();
    b.disabled=true;
    try{
      if(a==="chapterSyncOn"||a==="cloudSave"){
        const auto=a==="chapterSyncOn";
        if(!auto&&current?.inFlight)return toast("Finish translating before saving to the cloud.");
        privateDialog(auto?"Enable chapter sync":"Save translation to cloud",'<p>'+backupNotice+'</p><p>'+
          (auto?"Automatically save new translated and prepared chapters on this account from this device.":"Save only the current chapter.")+
          '</p><div class="actions">'+action(auto?"chapterSyncConfirm":"cloudSaveConfirm",auto?"Enable chapter sync":"Save","","btn primary")+action("close","Cancel")+'</div>');
        return;
      }
      if(a==="chapterSyncConfirm"||a==="chapterSyncOff"){
        FerryChapters.configure(a==="chapterSyncConfirm");
        closeModal();settings();retryChapters();return;
      }
      if(a==="cloudSaveConfirm"&&current){
        const saved=await FerryChapters.upload(current,saveReceipt,true);
        if(saved&&profile===FerryAccount.profile()){if(b.isConnected)closeModal();toast("Saved to cloud.");}
        return;
      }
      if(a==="cloudShelf")return await cloudShelf();
      if(a==="cloudRestore"||a==="cloudRestoreConfirm")return await restoreCloud(b.dataset.val||$("#targetLanguage")?.value,a==="cloudRestoreConfirm",b);
      const row=cloudRows[Number(b.dataset.index)];
      if(!row||profile!==cloudProfile)return;
      if(a==="cloudText"){
        const {doc}=await FerryChapters.get(row.id);
        if(!b.isConnected||profile!==FerryAccount.profile())return;
        const lines=doc.items.flatMap(it=>it.regions||[it]).map(r=>'<p class="bodycopy" dir="auto" lang="'+esc(doc.target)+'">'+esc(r.translated||r.text)+'</p>');
        privateDialog("Cloud chapter",action("cloudShelf","Cloud chapters","back")+'<h3 dir="auto">'+esc(row.title)+'</h3>'+lines.join(""));
      }
      if(a==="cloudDelete")privateDialog("Remove cloud copy?",'<p dir="auto">'+esc(row.title)+'</p><p>Local copies will stay on your devices.</p>'+
        '<div class="actions"><button class="btn primary" data-do="cloudDeleteConfirm" data-index="'+Number(b.dataset.index)+'">Remove</button>'+action("cloudShelf","Cancel")+'</div>');
      if(a==="cloudDeleteConfirm"){
        await FerryChapters.remove(row);
        if(profile!==FerryAccount.profile())return;
        for(const rec of records)if(rec.cloud?.id===row.id&&rec.cloud.revision===row.revision){
          delete rec.cloud;await put(rec);
        }
        if(b.isConnected)await cloudShelf();
      }
    }catch(e){if(profile===FerryAccount.profile())toast(e.message);}
    finally{if(b.isConnected)b.disabled=false;}
  }
  function presetDialog(){
    if(!FerryAccount.profile())return authDialog("signIn");
    const rows=FerryReaderTools.presets();
    dialog("Translation presets",'<p>Save the current language, translation method and scan settings. Applying a preset does not change your online sharing choices.</p>'+
      '<form id="presetForm"><label class="field" for="presetName">Preset name</label><input id="presetName" maxlength="48" required><p class="error" id="toolError" role="alert"></p><button type="submit" class="btn primary">Save current settings</button></form>'+
      '<ul class="tool-list">'+rows.map((p,i)=>'<li><div><strong>'+esc(p.name)+'</strong><small>'+esc(lang(p.target))+' · '+esc({device:"On-device",portable:"Offline language packs",horde:"AI translation",ai:"Cloud AI"}[p.engine])+'</small></div><div class="actions"><button class="btn" data-do="applyPreset" data-index="'+i+'">Apply</button><button class="linkbtn" data-do="removePreset" data-index="'+i+'">Remove</button></div></li>').join("")+'</ul>');
    $("#presetForm").onsubmit=e=>{
      e.preventDefault();if(!FerryAccount.profile())return authDialog("signIn");
      try{FerryReaderTools.savePreset({...prefs,name:$("#presetName").value});presetDialog();toast("Preset saved on this device.");}
      catch(error){$("#toolError").textContent=error.message;}
    };
  }
  function phrasesDialog(){
    if(!FerryAccount.profile())return authDialog("signIn");
    const rows=FerryReaderTools.phrases();
    dialog("Saved translations",'<p>Use your preferred translation when a complete original line matches. Matches preserve case and punctuation. These phrases stay on this device and are not synced.</p>'+
      '<form id="phraseForm"><label class="field" for="phraseSource">Original phrase</label><input id="phraseSource" maxlength="240" required dir="auto"><label class="field" for="phraseTranslation">Your translation</label><input id="phraseTranslation" maxlength="400" required dir="auto">'+
      '<label class="field" for="phraseLanguage">Translation language</label><select id="phraseLanguage">'+targetOptions(prefs.target)+'</select><p class="error" id="toolError" role="alert"></p><button type="submit" class="btn primary">Save phrase</button></form>'+
      '<ul class="tool-list">'+rows.map((p,i)=>'<li><div><strong dir="auto">'+esc(p.source)+'</strong><span dir="auto">'+esc(p.translation)+'</span><small>'+(p.sourceLang?esc(lang(p.sourceLang))+" → ":"")+esc(lang(p.target))+'</small></div><button class="linkbtn" data-do="removePhrase" data-index="'+i+'">Remove</button></li>').join("")+'</ul>');
    $("#phraseForm").onsubmit=e=>{
      e.preventDefault();if(!FerryAccount.profile())return authDialog("signIn");
      try{FerryReaderTools.savePhrase({source:$("#phraseSource").value,translation:$("#phraseTranslation").value,target:$("#phraseLanguage").value});phrasesDialog();toast("Phrase saved on this device.");}
      catch(error){$("#toolError").textContent=error.message;}
    };
  }
  function authDialog(mode){
    const reset=mode==="reset",remove=mode==="remove",create=mode==="create";
    if(remove&&(!FerryAccess.plan()||FerryAccess.plan().admin||FerryAccess.plan().deletionProtected))return;
    const title=remove?"Delete account":reset?"Reset password":create?"Create a Panel Ferry account":"Sign in to Panel Ferry";
    const intro=remove?"Cancel any subscription in Google Play separately. Enter your password to delete your account and synced data. Local chapters stay on this device.":
      reset?"We’ll email you a link to reset your password.":"Sign in for AI translation with story context and to sync your reading progress. Offline translation is free without an account.";
    dialog(title,'<p>'+esc(intro)+'</p><form id="accountForm">'+(remove?"":'<label class="field" for="accountEmail">Email</label><input id="accountEmail" type="email" autocomplete="username" required>')+
      (reset?"":'<label class="field" for="accountPass">Password</label><input id="accountPass" type="password" autocomplete="'+(create?"new-password":"current-password")+'" required '+(create?'minlength="10"':"")+'>')+
      '<p class="error" id="accountError" role="alert"></p><div class="actions"><button class="btn primary" type="submit">'+esc(remove?"Delete account":reset?"Send reset link":create?"Create account":"Sign in")+'</button>'+
      (mode==="signIn"?action("accountNew","Create account","","linkbtn")+action("accountReset","Forgot password?","","linkbtn"):"")+'</div></form>');
    $("#accountForm").onsubmit=async e=>{
      e.preventDefault();const email=$("#accountEmail")?.value||"",input=$("#accountPass"),password=input?.value||"",button=e.target.querySelector('button[type="submit"]'),error=$("#accountError");button.disabled=true;
      try{
        if(reset)await FerryAccount.reset(email);else if(remove)await FerryAccount.removeAccount(password);else await FerryAccount.enter(email,password,create);
        closeModal();
        if(screen==="settings"){
          settings();
          $("#account").scrollIntoView({block:"center"});
        }
        toast(reset?"If the email is registered, a reset link is on its way.":remove?"Cloud account deleted.":create?"Check your email for a verification link.":"Signed in.");
      }catch(err){
        error.textContent=err.code==="ADMIN_PROTECTED"?"Administrator accounts are protected from deletion.":
          err.code==="UNAVAILABLE"?"Could not check the reading plan. Try again.":err.message;
        if(input)input.value="";
      }finally{button.disabled=false;}
    };
  }
  async function openSynced(url){
    const meta=readingSync.get(url),t=FerryCatalog.title(meta?.titleId);if(!t||!meta)return;
    if(FerryTargets[meta.target]){prefs.target=meta.target;savePrefs(false);}
    const c=await FerryLibrary.context(t.id,url);
    openLink(url,c||{titleId:t.id,series:t.title,chapter:meta.chapter,url,next:""});
  }


  document.addEventListener("submit", async e => {
    e.preventDefault();
    if(e.target.id==="proofForm"){
      const text=$("#proofText").value.trim();if(!text)return;
      if(!live||live.flow.doc!==page)page=structuredCloneSafe(page);const row=page.items[Number(e.target.dataset.item)].regions[Number(e.target.dataset.line)];
      row.text=text;row.lang=$("#proofLang").value;page.sourceRevision=String(Date.now());if(live&&live.flow.doc===page){live.flow.saveItem(Number(e.target.dataset.item));await remember(live);}else await draftWrite({stage:"ready",page,override:sourceOverride});
      closeModal();chooseView();toast("Correction saved for translation.");return;
    }
    if(e.target.id==="dialogueForm"){await saveLine(e.target);return;}
    if(e.target.id==="missingForm"){await saveBubble(e.target);return;}
    if(e.target.id==="openform"){openLink($("#link").value);return;}
  });
  document.addEventListener("click", async ev => {
    const b = ev.target.closest("[data-do]");
    if (!b) {
      if (ev.target.classList.contains("modal-back"))closeModal();
      return;
    }
    const a = b.dataset.do;
    if(a==="cancelOpen")return cancelOpen();
    if(/^(?:chapterSync|cloud(?:Shelf|Text|Delete|Save|Restore))/.test(a))return cloudAction(a,b);
    if(a.startsWith("plan"))return membership.handle(a,b);
    if (["home", "settings", "library", "shelf"].includes(a)) {
      go(a);
      return;
    }
    if (a === "close")return closeModal();
    if(["translationPresets","savedPhrases","applyPreset","removePreset","removePhrase"].includes(a)){
      if(!FerryAccount.profile())return authDialog("signIn");
      if(a==="translationPresets")return presetDialog();if(a==="savedPhrases")return phrasesDialog();
      const index=Number(b.dataset.index);if(!Number.isInteger(index)||index<0)return;
      try{
        if(a==="removePreset"){FerryReaderTools.removePreset(index);return presetDialog();}
        if(a==="removePhrase"){FerryReaderTools.removePhrase(index);return phrasesDialog();}
        const preset=FerryReaderTools.presets()[index];if(!preset||!FerryTargets[preset.target]||!allowEngine(preset.engine))return;
        const {name,...values}=preset;Object.assign(prefs,{localMode:"fast",finishOffline:"on"},values);
        if(["portable","device"].includes(prefs.engine)){
          prefs.cloudVision=false;prefs.contextAI=false;delete prefs.visionOwner;delete prefs.contextOwner;
        }
        savePrefs();closeModal();if(screen==="settings")settings();else if(screen==="choose")chooseView(true);toast("Preset applied.");
      }catch{toast("Could not save reader tools. Check device storage.");}
      return;
    }
    if (a === "updates")return window.panelFerryShowUpdates();
    if(a==="replayTour")return FerryWelcome.replay(main,{prefs,ic,optionPref});
    if (a === "sample")return sampleOpen();
    if(a==="testWebChapter"&&browser)return openLink(new URL("fixtures/korean-chapter.html",document.baseURI).href);
    if(a==="exportChapter"&&current&&!current.doc.originalOnly){
      const record=current;
      return FerryExport.open(record,{dialog,closeModal,toast,action,panelBlob,
        getImage:i=>current===record&&main.querySelector("#piece-"+i+" .art > img"),
        getBlob:i=>live?.rec===record?live.flow.getBlob(i):null,hidePromotions:prefs.hidePromotions==="on"});
    }
    if(a==="originalSite"&&browser&&current)return FerryDevice.call("catalog",{op:"external",url:current.doc.url});
    if(a==="followWebsite")return toggleFollow(b);
    if(a==="contextOff"||a==="contextOn"){
      if(a==="contextOn"&&(!contextReady()||!allowEngine("ai")))return;
      chooseEngine("device",a==="contextOn");return;
    }
    if(a==="cloudVisionOn"){
      if(!FerryCloudAI.available()){
        toast("Sign in and verify your email to use cloud image recognition.");
        if(!FerryAccount.profile())authDialog("signIn");
        return;
      }
      dialog("Enable cloud image recognition?",'<p>When the local scan needs review, Panel Ferry can send JPEG crops of the affected panels, nearby recognized dialogue, and your selected language to the cloud service.</p>'+
        '<div class="actions">'+action("cloudVisionConfirm","Enable image recognition","","btn primary")+action("close","Cancel")+'</div>');
      return;
    }
    if(a==="cloudVisionOff"||a==="cloudVisionConfirm"){
      if(a==="cloudVisionConfirm"&&!allowEngine("ai"))return;
      prefs.cloudVision=a==="cloudVisionConfirm";
      if(prefs.cloudVision)prefs.visionOwner=localReader();
      else delete prefs.visionOwner;
      savePrefs(false);closeModal();settings();$("#translationPreferences").open=true;return;
    }
    if (a === "importFiles")return importDialog();
    if (a === "artwork")return originalArtwork();
    if(a==="translateNow")return choose($("#targetLanguage").value);
    if(a==="reviewPage")return reviewPage();
    if(a==="reviewIssues"&&current)return reviewIssues();
    if(a==="proofread")return proofread(Number(b.dataset.item),Number(b.dataset.line));
    if(a==="livePause"&&live&&live.rec===current){
      const f=live.flow,s=f.status();
      if((s.complete||s.error||!s.running)&&!allowEngine(f.header().options.engine))return;
      if(s.complete&&!s.retryable)return reviewIssues();
      if(s.complete||s.error||!s.running){
        const permit=await membership.permit(f.doc,f.header().options);
        if(!permit||f!==live?.flow)return;
        f.applyPermit(permit);
      }
      if(s.complete){
        live.rec.inFlight=true;f.retryRemaining();
      }
      else if(s.error||!s.running)f.start();else f.pause();
      await remember(live);return;
    }
    if(a==="websiteLayout")return showWebsiteLayout();
    if(a==="chapterMore"){
      b.setAttribute("aria-expanded",String(b.getAttribute("aria-expanded")!=="true"));
      return;
    }
    if(a==="chapterDialogue"){
      const groups=[];let n=0;
      current.doc.items.forEach((item,i)=>{
        if(item.type!=="image")return;
        n++;
        for(const [j,r] of (item.regions||[]).entries()){
          if(!FerryDialogue.visible(r))continue;
          groups.push('<button class="find-hit" data-do="line" data-item="'+i+'" data-line="'+j+'"><small>Panel '+n+
            ' · '+esc(lang(r.lang))+'</small><span dir="auto">'+esc(r.translated||r.text)+'</span></button>');
        }
      });
      dialog("Chapter dialogue",(!current.inFlight&&FerryTargets[current.doc.target]?action("chooseMissing","Add missed dialogue","scan"):"")+
        '<div class="find-results">'+(groups.join("")||'<p>Dialogue will appear as the artwork is recognized.</p>')+'</div>');
      return;
    }
    if(a==="retryPiece"&&live&&live.rec===current){
      if(!allowEngine(live.flow.header().options.engine))return;
      const ctx=live;
      const permit=await membership.permit(ctx.flow.doc,ctx.flow.header().options);
      if(!permit||live!==ctx)return;
      ctx.flow.applyPermit(permit);
      closeModal();
      if(live.rec)live.rec.inFlight=true;
      live.flow.retry(Number(b.dataset.item));await remember(live);return;
    }
    if(a==="prepareNext"){prepareNext(current?.doc.next);return;}
    if(a==="queueMore"&&preparation){
      const q=preparation;
      if(q.url&&!q.issue&&q.done+q.remaining<5){q.remaining++;startNext(q);toast("Chapter added to the queue.");}
      return;
    }
    if(a==="retryNext"&&preparation?.issue){
      preparation.issue="";startNext(preparation);return;
    }
    if(a==="stopNext"){cancelPreload();return;}
    if(a==="pageText")return showPageText();
    if(a==="findChapter")return findPanel();
    if(a==="fullscreen")return FerryFullscreen.active?FerryFullscreen.leave():FerryFullscreen.enter();
    if(a==="focusReveal")return FerryFullscreen.reveal();
    if(a==="focusPrev"||a==="focusNext")return FerryFullscreen.step(a==="focusPrev"?-1:1);
    if(a==="focusPanelList")return panelList(false,true);
    if(a==="jumpPanels")return panelList();
    if(a==="chooseMissing")return panelList(true);
    if(a==="missingBubble")return addBubble(Number(b.dataset.item));
    if(a==="jump")return jump(Number(b.dataset.item));
    if(a==="editLine")return editLine(Number(b.dataset.item),Number(b.dataset.line));
    if(a==="translateLine")return translateLine(b);
    if(a==="repairChapter")return repairChapter();
    if(a==="pauseJob"){go("home");toast("Paused. Open Resume to continue.");return;}
    if(a==="resumeDraft")return resumeDraft();
    if(a==="forgetDraft"){const snapshot=draft?.snapshot;if(snapshot?.local&&!records.some(r=>r.doc.url===snapshot.url))await FerryImports.remove(snapshot.items);if(live&&!live.flow.status().complete){const ctx=live;stopLive();await ctx.flow.forget();}else if(draft?.stage==="live"){await FerryData.write("session",[...Array(draft.snapshot?.items?.length||0)].map((_,i)=>[draft.token+"/"+i,null]).concat([[draft.token+"/position",null]]));}await draftWrite(null);if(screen==="home")home();return;}
    if(a==="clearMemory"){dialog("Clear reusable translations?",'<p>This clears saved recognition results and translated phrases. Your shelf and downloaded language packs are kept.</p>'+action("confirmClear","Clear cache"));return;}
    if(a==="confirmClear"){try{await FerryData.clearMemory();closeModal();toast("Translation and OCR cache cleared.");}catch{toast("Device storage is unavailable.");}return;}
    if (a === "target")return choose(b.dataset.val);
    if (a === "choose" || a === "language") {
      if (page) {
        cancelPreload();
        notice = "";
        change("choose");
        chooseView();
      }
      return;
    }
    if (a === "filter") {
      filter = b.dataset.val;
      for (const tab of main.querySelectorAll(".shelf-tabs button")) tab.setAttribute("aria-pressed",String(tab===b));
      shelfRows();
      return;
    }
    if (a === "openRecord") {
      const rec = records.find(r => r.key === b.dataset.key);
      if (rec)openRecord(rec);
      return;
    }
    if (a === "deleteRecord") {
      dialog("Remove this chapter?", '<p class="small muted">This removes the saved position, bookmark and offline copy from this device.</p><button class="btn" data-do="confirmDelete" data-key="' +
      esc(b.dataset.key) + '">Remove chapter</button>');
      return;
    }
    if (a === "confirmDelete") {
      const key = b.dataset.key;
      try {
        if (db) {
          await rowWrites.catch (() => { });
          await transact("readwrite", s => s.delete(key));
        }
        const deleted=records.find(r=>r.key===key);
        records=records.filter(r=>r.key!==key);
        if(deleted?.doc.local&&!records.some(r=>r.doc.url===deleted.doc.url)&&draft?.snapshot?.url!==deleted.doc.url)await FerryImports.remove(deleted.doc.items);
        const syncUrl=safeCatalogChapter(deleted?.doc.catalog);
        if(syncUrl&&!records.some(r=>safeCatalogChapter(r.doc.catalog)===syncUrl)){readingSync.delete(syncUrl);FerryAccount.queue("read:"+syncUrl,null);}
        closeModal();
        shelf();
      } catch {
        toast("The chapter could not be removed.");
      }
      return;
    }
    if(a==="refreshReleases")return refreshReleases(true);
    if(a==="releaseFilter"){releaseFilter=b.dataset.val;drawReleases();return;}
    if(a==="releasePublisher"){
      const p=FerryReleases.providers.find(p=>p.id===b.dataset.val);
      if(p)await FerryDevice.call("catalog",{op:"external",url:p.home});
      return;
    }
    if(a==="releaseRead"){
      const r=releaseRows.find(row=>row.url===b.dataset.val);
      if(r)return openLink(r.url,{titleId:r.titleId||r.url,series:r.title,chapter:r.name,url:r.url,language:r.lang});
    }
    if(a==="readCloud")return openSynced(b.dataset.val);
    if(a==="subscriptionPolicy")return dialog("Subscriptions and refunds",
      '<div class="stack"><p>Monthly Google Play subscriptions renew automatically until you cancel. Check the price and billing date at checkout.</p>'+
      '<p>In Google Play, open Payments &amp; subscriptions → Subscriptions → Panel Ferry. Choose Cancel subscription and follow the prompts.</p>'+
      '<p>Access normally continues through the paid period. Uninstalling the app or deleting your account leaves renewal active.</p>'+
      '<p>To request a refund, follow the Google Play instructions below. Eligibility depends on the purchase, your location and applicable law.</p>'+
      action("refundHelp","Google Play refund policy","globe","linkbtn")+'</div>');
    if(a==="translationAbout")return dialog("On-device translation",
      '<div class="stack"><p>Google Translate powers automatic translation with ML Kit on Android. Language packs run on your phone. A chapter can also contain reader edits or other translations.</p>'+
      '<p>Automatic translations may be inaccurate. Google makes no guarantees about their accuracy, reliability, suitability or freedom from infringement. See the full disclaimer below.</p>'+
      action("translationTerms","Google Translate disclaimer","globe","linkbtn")+
      action("translationHelp","About Google Translate","globe","linkbtn")+'</div>');
    if(a==="translationTerms"||a==="translationHelp"){
      const url=a==="translationTerms"?"https://cloud.google.com/translate/attribution#disclaimer":"https://cloud.google.com/translate";
      if(browser)return window.open(url,"_blank","noopener,noreferrer");
      return FerryDevice.call("catalog",{op:"external",url});
    }
    if(a==="privacy"||a==="accountRemoval"||a==="refundHelp"||a==="terms"){
      const folder=a==="privacy"?"privacy/":a==="terms"?"terms/":"account-deletion/";
      const url=a==="refundHelp"?"https://support.google.com/googleplay/answer/2479637?hl="+FerryUI.language:
        new URL(folder+(FerryUI.language==="ru"?"ru.html":""),browser?document.baseURI:"https://kotruta123.github.io/PanelFerry/").href;
      if(browser)return window.open(url,"_blank","noopener,noreferrer");
      return FerryDevice.call("catalog",{op:"external",url});
    }
    if(a==="accountIn")return authDialog("signIn");
    if(a==="accountNew")return authDialog("create");
    if(a==="accountReset")return authDialog("reset");
    if(a==="accountDelete")return authDialog("remove");
    if(["accountVerify","accountCheck","accountOut","accountSync"].includes(a)){
      const invoke={accountVerify:FerryAccount.verifyMail,accountCheck:FerryAccount.check,accountOut:FerryAccount.signOut,accountSync:FerryAccount.sync};
      b.disabled=true;try{await invoke[a]();if(a==="accountSync")retryChapters();toast(FerryAccount.status());}catch(e){toast(e.message);}finally{b.disabled=false;}
      return;
    }
    if(a==="deletePack"){const p=b.dataset.val;dialog("Remove this language pack?",'<p>'+esc(p.split("-").map(lang).join(" → "))+'</p><p class="small muted">Your saved chapters remain available. You can download the pack again when translating.</p><button class="btn" data-do="confirmPack" data-val="'+esc(p)+'">Remove pack</button>');return;}
    if(a==="confirmPack"){try{await FerryDevice.remove(b.dataset.val);closeModal();settings();}catch{toast("Could not remove this pack.");}return;}
    if (a === "pref") {
      const k = b.dataset.pref;
      if(k==="notifyUpdates"||k==="notifyReady")return setNotification(k,b.dataset.val);
      if(k==="engine"){
        const engine=translationEngine(b.dataset.val);
        if(allowEngine(engine))chooseEngine(engine);
        return;
      }
      if(k==="hordeMode"&&(selectedEngine()!=="horde"||!allowEngine("horde")))return;
      prefs[k] = k === "size" ? Number(b.dataset.val) : b.dataset.val;
      savePrefs();
      if(screen==="choose")chooseView(true);else settings();
      return;
    }
    if (a === "mode") {
      prefs.mode = b.dataset.val;
      savePrefs();
      refreshRead();
      return;
    }
    if (a === "bookmark") {
      current.bookmark = !current.bookmark;current.positionTime=Date.now();
      put(current).catch (() => toast("Bookmark could not be saved."));
      refreshRead();
      return;
    }
    if (a === "offline")return offline();
    if (a === "line") {
      const i=Number(b.dataset.item),j=Number(b.dataset.line);
      const r=FerryLettering.panelRegions(current.doc.items,i)[j];
      if (r)dialog("Dialogue", '<div class="stack" style="margin-top:16px"><div><div class="eyebrow">' + esc(lang(r.lang)) + '</div><p lang="' +
      esc(r.lang) + '">' + esc(r.text) + '</p></div><div><div class="eyebrow">' + esc(lang(current.doc.target)) + '</div><p lang="' + esc(current.doc.target) +
      '">' + esc(r.translated || r.text) + '</p></div>' + (r.translationProvider ? '<p class="small muted provider-source">'+esc(FerryUI.engine(r.translationProvider))+
        (r.translationProvider.includes("AI Horde")&&r.translationModel?' · '+esc(r.translationModel):'')+'</p>' : '') +
      (phoneResult(r.translationProvider)?phoneCredit():"")+
      (r.aiIssue||r.translationIssue ? '<p class="small muted">'+esc(FerryUI.engine(r.aiIssue||r.translationIssue))+'</p>' : '') +
      (r.confidence < .55 ? '<p class="small muted">Low OCR confidence. Compare with the original lettering.</p>' : '') +
      '<button class="btn" data-do="editLine" data-item="'+(r.continued===undefined?i:i-1)+'" data-line="'+(r.continued??j)+'">Edit dialogue</button></div>');
      return;
    }
    if((a==="next"||a==="openPrepared")&&current?.doc.next){
      const url=current.doc.next,stamp=epoch;
      const saved=preparedRecord(url,preparation?.target||current.doc.target);
      if(saved){openRecord(saved,!!preparation);return;}
      if(live?.background&&live.rec&&chapterKey(live.rec.preparedFrom)===chapterKey(url)){
        live.background=false;sourceOverride=live.rec.doc.sourceOverride||"";showLive(live);return;
      }
      if(a==="openPrepared")return;
      const context=await nextContext(url);if(epoch===stamp)openLink(url,context);
    }
  });
  document.addEventListener("change",e=>{
    if(e.target.id==="chapterArtworkLanguage"){changeArtworkLanguage(e.target.value);return;}
    if(e.target.id==="sourceLanguage"){sourceOverride=e.target.value;if(live&&live.flow.doc===page)remember(live);else if(page&&page.id!==sample.id)draftWrite({stage:"ready",page,override:sourceOverride});}
    if(e.target.id==="targetLanguage"){prefs.target=e.target.value;savePrefs();const b=main.querySelector('[data-do="translateNow"]');if(b)b.innerHTML=ic("arrow")+esc(translateButton());}
    if(e.target.dataset.setting){
      const key=e.target.dataset.setting;
      if(!["target","artLanguage","scope","theme"].includes(key))return;
      prefs[key]=e.target.value;savePrefs();
      if(key==="target")for(const select of document.querySelectorAll('select[data-setting="target"]'))select.value=prefs.target;
    }
  });
  document.addEventListener("input", e => {
    if(e.target.id==="translationNotes"&&page){pendingNotes.set(page,e.target.value);return;}
    if(e.target.id==="findText"){findResults(e.target.value);return;}
    if (e.target.id === "search") {
      query = e.target.value;
      shelfRows();
    }
  });
  document.addEventListener("keydown", e => {
    if (!modal.firstChild){
      if(screen==="read"&&FerryFullscreen.key(e))e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
    }
    if (e.key === "Tab") {
      const els = [...modal.querySelectorAll("button,input,select,textarea,[tabindex='0']")].filter(el=>!el.disabled&&el.getClientRects().length);
      if(!els.length)return;
      if (e.shiftKey && document.activeElement === els[0]) {
        e.preventDefault();
        els.at(-1).focus();
      } else if (!e.shiftKey && document.activeElement === els.at(-1)) {
        e.preventDefault();
        els[0].focus();
      }
    }
  });
  window.addEventListener("scroll", () => {
    if (screen !== "read" || !current)return;
    const max = document.documentElement.scrollHeight-innerHeight;
    const value = max > 0 ? Math.max(0, Math.min(1, scrollY/max)) : 0;
    const bar = document.querySelector(".reader-progress");
    if (bar)bar.style.width = value * 100 + "%";
    clearTimeout(progressTimer);
    progressTimer = setTimeout(flushProgress, 400);
  }, {passive : true});
  window.addEventListener("resize", fit);
  document.fonts?.addEventListener?.("loadingdone",()=>{fontRevision++;if(screen==="read")fit();});
  main.addEventListener("load",event=>{
    const piece=event.target.closest?.(".read-piece");
    if(piece?.querySelector(".overlay"))fit(piece);
  },true);
  window.addEventListener("pagehide", flushProgress);
  $("#uiLanguages").insertAdjacentHTML("beforebegin",mini("updates","Updates","bell"));
  function displayUpdateCount(){
    const button=$(".mast [data-do=updates]");
    const count=FerryLibrary.totalNews();
    const label=count?"Updates · "+count+" new":"Updates";
    button.title=label;
    button.setAttribute("aria-label",label);
    button.dataset.count=count>99?"99+":String(count);
  }
  displayUpdateCount();
  FerryCatalog.onUpdate((series,rows)=>notify("notifyUpdates",rows.length===1?"New chapter":"New chapters",
    series.title+" · "+(rows.length===1?rows[0].name:FerryUI.text(rows.length+" new"))),displayUpdateCount);
  window.panelFerryShowUpdates=()=>{
    if(modal.firstChild){toast("See new chapters in Library under Updates.");return;}
    if(screen==="loading"||live&&!live.flow.status().complete){
      // Opening the library during a live translation would pause the current job.
      const items=FerryCatalog.all().filter(t=>FerryCatalog.state.follows[t.id]?.news.length)
        .map(t=>'<li>'+esc(t.title)+' · '+FerryCatalog.state.follows[t.id].news.length+' new</li>').join("");
      dialog("Updates",(items?'<ul>'+items+'</ul><p>See new chapters in Library under Updates.</p>':
        '<p>You’re caught up. Follow series to get new chapter updates.</p>')+action("close","Close"));
      return;
    }
    FerryLibrary.updates();
    go("library");
  };
  if(browser){
    navigator.serviceWorker?.addEventListener("message",event=>{
      if(event.data?.type==="ferry-updates")window.panelFerryShowUpdates();
    });
    if(/^#account(?:-ru|-en)?$/.test(location.hash)){
      history.replaceState(history.state,"",location.pathname+location.search);
      screen="settings";
      requestAnimationFrame(()=>$("#account")?.scrollIntoView({block:"center"}));
    }else if(location.hash==="#updates"){
      history.replaceState(history.state,"",location.pathname+location.search);
      FerryLibrary.updates();
      screen="library";
    }
  }
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden)flushProgress();
    else{
      const status=live?.flow?.status?.();
      if(status&&!status.complete&&!status.running)live.flow.resume?.();
      FerryLibrary.foreground();
      FerryAccount.foreground();
      if(screen==="settings")checkNotifications();
    }
  });
  window.addEventListener("online",()=>{FerryLibrary.foreground();FerryAccount.foreground();retryChapters();});
  window.addEventListener("pageshow",()=>FerryLibrary.foreground());
  window.ferryBack = () => {
    if(screen==="loading"&&job?.opening){cancelOpen();return true;}
    if(FerryWelcome.back())return true;
    if (modal.firstChild) {
      closeModal();
      return true;
    }
    if(FerryFullscreen.leave())return true;
    if(screen==="library"&&FerryLibrary.back())return true;
    if (screen !== "home") {
      go("home");
      return true;
    }
    return false;
  };
  render();
  const shelfLoad=connectDB().then(async d => {
    db = d;
    records = (await transact("readonly", s => s.getAll())).sort((a, b) => b.time-a.time);
    recordsReady=true;
    if (screen === "home" || screen === "shelf")render();
    resumeInterrupted();
  }).catch (() => { });
  shelfLoad.then(()=>FerryAccount.connect({protectDeletion:FerryAccess.protectDeletion,removeMembership:FerryAccess.remove,
    closeChapters:token=>FerryChapters.close(token),collect:collectSync,apply:applySync,changed:()=>{
    if(cloudProfile!==FerryAccount.profile()){
      if(modal.querySelector("[data-cloud]"))closeModal();
      cloudProfile=FerryAccount.profile();cloudRows=[];retryChapters();
      if(screen==="shelf")shelf();
    }
    if(FerryAccess.sessionChanged()&&!FerryAccount.profile()&&live?.flow.header().target&&
       !FerryAccess.offline(live.flow.header().options))live.flow.pause();
    resumeInterrupted();
    if(screen==="home")FerryWelcome.updateGuide(main);
    if(screen==="settings"){
      // Signing in can add several translation controls above the account section.
      const account=$("#account")?.getBoundingClientRect();
      settings();
      if(account?.top>=0&&account.bottom<=innerHeight)$("#account").scrollIntoView({block:"center"});
    }
    if(screen==="choose"&&page)chooseView(!!main.querySelector(".scan-details[open]"));
  }}));
  FerryData.getDraft().then(value=>{
    if(draftVersion===0){draft=value;if(screen==="home")home();resumeInterrupted();}
  });
})();
