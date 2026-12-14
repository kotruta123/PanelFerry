/* Publisher directories, follow lists and chapter selection. */
const FerryLibrary=(()=>{
  const cat=FerryCatalog;
  let root,hooks,tab="browse",provider="",query="",selected=null,edition,limit=40,unread=false,oldest=false;
  let serial=0,refreshing=false,issue="",discovery=false,chapterQuery="";
  const esc=s=>String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const action=(cmd,label,extra="",primary=false)=>'<button class="btn'+(primary?' primary':'')+'" data-lib="'+cmd+'" '+extra+'>'+esc(label)+'</button>';
  const within=()=>root?.querySelector(".catalog");
  const byId=id=>cat.title(id);
  const followed=()=>Object.keys(cat.state.follows).map(byId).filter(Boolean);
  const news=t=>cat.state.follows[t.id]?.news?.length||0;
  const totalNews=()=>followed().reduce((n,t)=>n+news(t),0);
  const date=s=>{const t=typeof s==="number"?s:Date.parse(s);return Number.isFinite(t)?new Intl.DateTimeFormat(document.documentElement.lang||undefined,{dateStyle:"medium"}).format(t):"";};
  const titleCard=t=>'<button class="catalog-title" data-lib="title" data-key="'+esc(t.id)+'"><small>'+esc(cat.source(t).name)+'</small><strong>'+esc(t.title)+'</strong>'+
    (t.original?'<span>'+esc(t.original)+'</span>':"")+(news(t)?'<span class="catalog-badge">'+news(t)+' new</span>':"")+'</button>';
  function fillList(){
    const el=root.querySelector("#catalogList");if(!el)return;
    let titles=(tab==="browse"?cat.all():followed()).filter(t=>
      (tab!=="browse"||!provider||provider===t.source)&&(!query||[t.title,t.original,cat.source(t).name].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())));
    if(tab==="updates")titles=titles.filter(news);
    if(!titles.length){
      el.className="catalog-empty";el.textContent=query?"No matching series.":tab==="updates"?"You’re caught up. Follow series to get new chapter updates.":tab==="following"?"Follow a series to keep its latest chapters here.":"Use Add a website or browse another publisher.";return;
    }
    el.className="catalog-grid";el.innerHTML=titles.slice(0,limit).map(titleCard).join("")+(titles.length>limit?action("moreTiles","Show more titles"):"");
  }
  function browse(){
    const total=totalNews();
    const label={browse:"Browse",following:"Following",updates:"Updates"};
    const options=[["","All publishers"],...Array.from(cat.providers.values(),p=>[p.id,p.name]),["website","My websites"],["custom","My feeds"]];
    const expandable=provider&&["manga","webtoon"].includes(cat.providers.get(provider)?.type);
    root.innerHTML='<section class="catalog"><h1>Library</h1><p class="lede">Choose a series and a chapter to translate.</p><div class="filters catalog-tabs" role="group" aria-label="Library views">'+
      Object.keys(label).map(k=>'<button data-lib="tab" data-key="'+k+'" aria-pressed="'+(k===tab)+'">'+label[k]+(k==="updates"&&total?" · "+total:"")+'</button>').join("")+
      '</div><div class="catalog-controls"><input id="catalogSearch" type="search" aria-label="Search series" placeholder="Search series" value="'+esc(query)+'">'+
      (tab==="browse"?'<select id="catalogProvider" aria-label="Publisher">'+options.map(([id,n])=>'<option value="'+esc(id)+'"'+(id===provider?" selected":"")+'>'+esc(n)+'</option>').join("")+'</select>':"")+
      '<div class="actions">'+(tab==="browse"?(expandable?action("discover",discovery?"Loading titles…":"More from publisher",discovery?"disabled":""):"")+action("add","Add a website"):action("check",refreshing?"Checking…":"Check for new chapters",refreshing?"disabled":""))+'</div></div>'+
      '<p class="small muted catalog-status" role="status">'+esc(issue)+'</p><div id="catalogList"></div></section>';
    fillList();
  }
  function displayChapters(){
    const area=root.querySelector("#catalogChapters");if(!area||!selected)return;
    const newly=new Set(cat.state.follows[selected.id]?.news||[]),all=edition?.rows||[];
    const term=chapterQuery.trim().toLocaleLowerCase();
    const entries=(oldest?[...all].reverse():all).filter(r=>
      (!unread||!cat.state.read[r.url])&&(!term||[r.name,r.number].join(" ").toLocaleLowerCase().includes(term)));
    if(!entries.length)area.innerHTML='<p class="catalog-empty">'+esc(!edition?"Loading chapters…":refreshing?"Checking the publisher…":term?"No matching chapters in the loaded list.":unread?"You’ve read these chapters.":"This publisher has no chapter links available here.")+'</p>';
    else area.innerHTML='<ol class="catalog-chapters">'+entries.slice(0,limit).map(r=>{
      const key=all.indexOf(r),read=!!cat.state.read[r.url],metadata=[newly.has(r.url)?"New":read?"Read":"",date(r.date)].filter(Boolean).join(" · ");
      return '<li><button class="catalog-chapter" data-lib="chapter" data-key="'+key+'"><strong>'+esc(r.name)+'</strong>'+
        (metadata?'<small>'+esc(metadata)+'</small>':"")+'</button>'+action("mark",read?"Unread":"Mark read",'data-key="'+key+'" aria-label="'+esc((read?"Mark unread: ":"Mark read: ")+r.name)+'"')+'</li>';
    }).join("")+'</ol>'+(entries.length>limit?action("moreTiles","Show more chapters"):"");
    if(edition?.more)area.insertAdjacentHTML("beforeend",action("older",refreshing?"Loading chapters…":"Load older chapters",refreshing?"disabled":""));
  }
  function detail(){
    const t=selected;
    const active=document.activeElement;
    const caret=active?.id==="catalogChapterSearch"?[active.selectionStart,active.selectionEnd]:null;
    root.innerHTML='<section class="catalog">'+action("back","← Library")+'<header class="catalog-heading"><div><p class="small muted">'+esc(cat.source(t).name)+'</p><h1>'+esc(t.title)+'</h1>'+
      (t.original?'<p class="muted">'+esc(t.original)+'</p>':"")+'</div>'+action("follow",cat.state.follows[t.id]?"Unfollow series":"Follow series",'aria-pressed="'+!!cat.state.follows[t.id]+'"',!cat.state.follows[t.id])+
      '</header><div class="catalog-controls"><input type="search" id="catalogChapterSearch" aria-label="Search chapters" placeholder="Chapter number or title" value="'+esc(chapterQuery)+'">'+
      '<select id="catalogOrder" aria-label="Chapter order"><option value="new"'+(!oldest?" selected":"")+'>Latest first</option><option value="old"'+(oldest?" selected":"")+'>Oldest loaded first</option></select>'+
      action("unread",unread?"Unread only":"All chapters",'aria-pressed="'+unread+'"')+action("reload",refreshing?"Refreshing…":"Refresh",refreshing?"disabled":"")+action("publisher",t.source==="custom"?"Open feed":"Open publisher")+'</div>'+
      '<p class="small muted catalog-status" role="status">'+esc(issue||(!refreshing&&edition?.updated?"Checked "+date(edition.updated):""))+'</p><div id="catalogChapters"></div></section>';
    displayChapters();
    if(caret){
      const input=root.querySelector("#catalogChapterSearch");
      input.focus({preventScroll:true});
      input.setSelectionRange(...caret);
    }
  }
  function render(){if(within())selected?detail():browse();}
  async function loadChapter(older=false,manual=false){
    const t=selected,stamp=++serial;if(!t||!within())return;
    refreshing=true;issue="";const cached=edition||await cat.cached(t);
    if(stamp!==serial||!within())return;
    edition=cached;
    detail();
    try{if(manual||older||Date.now()-edition.updated>15*60000){const fresh=await cat.refresh(t,older);if(stamp!==serial)return;edition=fresh;if(older)limit=Math.max(40,limit+40);}}
    catch(e){if(stamp===serial)issue=edition?.rows?.length?"Couldn’t refresh. Showing saved chapter links.":e.message;}
    finally{if(stamp===serial){refreshing=false;render();}}
  }
  async function check(manual=false){
    const series=followed();if(!series.length||!within()||selected||refreshing)return;
    const stamp=++serial;refreshing=true;issue="";render();
    const failed=await cat.updateFollowed(manual);
    if(stamp===serial){refreshing=false;issue=failed?failed+" sources couldn’t refresh. Saved chapter links are available.":manual?"Chapter updates checked.":"";render();}
  }
  function back(){
    if(!within()||!selected)return false;
    serial++;selected=null;edition=null;refreshing=false;issue="";limit=40;browse();window.scrollTo(0,0);return true;
  }
  function chooseTab(key){
    serial++;tab=key;selected=null;edition=null;refreshing=false;issue="";limit=40;query="";
    if(within()){browse();if(tab!=="browse")check();}
  }
  function chapter(t,r,rows){
    const index=rows.findIndex(row=>row.url===r.url);
    return {titleId:t.id,series:t.title,chapter:r.name,url:r.url,next:index>0?rows[index-1].url:""};
  }
  async function handle(e){
    const b=e.target.closest("[data-lib]");if(!b||!within())return;
    const key=b.dataset.key,cmd=b.dataset.lib;
    if(cmd==="back")return back();
    if(cmd==="tab")return chooseTab(key);
    if(cmd==="title"){serial++;selected=byId(key);if(!selected)return;limit=40;oldest=unread=false;edition=null;issue=chapterQuery="";detail();window.scrollTo(0,0);await loadChapter();return;}
    if(cmd==="moreTiles"){const y=scrollY;limit+=40;if(selected)displayChapters();else fillList();window.scrollTo(0,y);return;}
    if(cmd==="check")return check(true);
    if(cmd==="add"){
      hooks.addFeed(async value=>{
        const t=await cat.addFeed(value),data=await cat.cached(t);
        if(!within())return;
        serial++;tab="following";selected=t;edition=data;issue=query=chapterQuery="";refreshing=oldest=unread=false;limit=40;
        detail();window.scrollTo(0,0);
      });
      return;
    }
    if(cmd==="discover"){
      const id=provider;discovery=true;issue="";render();
      try{const count=await cat.discover(id);if(provider===id)issue=count?count+" titles added.":"No additional titles were listed.";}
      catch(e){if(provider===id)issue=e.message;}
      finally{discovery=false;render();}return;
    }
    if(!selected)return;
    if(cmd==="follow"){b.disabled=true;await cat.follow(selected);if(within()&&selected)detail();return;}
    if(cmd==="unread"){unread=!unread;detail();return;}
    if(cmd==="older"||cmd==="reload")return loadChapter(cmd==="older",true);
    if(cmd==="publisher"){await FerryDevice.call("catalog",{op:"external",url:selected.url});return;}
    const r=edition?.rows[Number(key)];if(!r)return;
    if(cmd==="mark"){cat.mark(selected,r.url,!cat.state.read[r.url]);displayChapters();return;}
    if(cmd==="chapter")hooks.open(r.url,chapter(selected,r,edition.rows));
  }
  function show(el,events){
    if(root!==el){
      el.addEventListener("click",e=>{handle(e).catch(err=>hooks.toast(err.message));});
      el.addEventListener("input",e=>{
        if(e.target.id==="catalogSearch"){query=e.target.value;limit=40;fillList();}
        if(e.target.id==="catalogChapterSearch"){chapterQuery=e.target.value;limit=40;displayChapters();}
      });
      el.addEventListener("change",e=>{
        if(e.target.id==="catalogProvider"){provider=e.target.value;limit=40;issue="";browse();}
        if(e.target.id==="catalogOrder"){oldest=e.target.value==="old";limit=40;displayChapters();}
      });
    }
    root=el;hooks=events;serial++;refreshing=false;issue="";if(selected){detail();loadChapter();}else{browse();check();}
  }
  async function context(id,url){
    const t=byId(id);if(!t)return null;
    if(!cat.address(url))return null;
    const key=cat.chapterURL(url),{rows}=await cat.cached(t),r=rows.find(r=>r.url===key);
    return r?chapter(t,r,rows):null;
  }
  async function foreground(){
    if(document.hidden||!navigator.onLine)return;
    const t=selected,stamp=serial,before=totalNews();
    await cat.updateFollowed();
    if(!within()||stamp!==serial||refreshing)return;
    if(!t){
      const total=totalNews();
      if(total!==before){
        root.querySelector('[data-lib="tab"][data-key="updates"]').textContent="Updates"+(total?" · "+total:"");
        fillList();
      }
      return;
    }
    const fresh=await cat.cached(t);
    if(stamp===serial&&fresh!==edition){edition=fresh;render();}
  }
  // The catalog checks each title's refresh time before making a network request.
  window.setInterval(foreground,3*60*1000);
  return {show,context,back,foreground,totalNews,update:render,updates:()=>chooseTab("updates")};
})();
