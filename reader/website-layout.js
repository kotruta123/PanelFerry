/* Publisher layout work starts only after native has registered the publisher DOM. */
const FerryLayout=(()=>{
  let session=null;
  const supported=()=>FerryDevice.apple||typeof window.PanelHost?.layout==="function";
  const send=(op,data)=>FerryDevice.call("layout",{op,...data});
  function close(){
    if(!session)return;
    const token=session.token;session=null;
    send("close",{token});
  }
  function status(doc,state){
    if(session?.doc!==doc)return;
    session.state=state;showStatus(session);
  }
  function showStatus(view){
    const state=view.state;
    if(!state)return;
    const message=state.complete?(!view.ready||view.active||view.queue.size||view.placing?"Placing lettering…":
      state.scanIssue?state.scanIssue+" Tap Reader to retry.":
      state.failed||state.partial||view.review.size||view.placementReview?"Some text to review":
      state.aiIssue||state.visionIssue?"Translated with fallback":"Translated"):
      state.error?"Translation needs attention":!state.running?"Paused":
      state.phase?state.phase:
      state.scanned<state.panels?state.scanned+" / "+state.panels+" panels checked":
      state.target?(state.ready+state.failed+state.partial)+" / "+state.total+" sections processed":"Recognizing text";
    if(view.status!==message){
      view.status=message;
      send("status",{token:view.token,message:typeof FerryUI==="undefined"?message:FerryUI.text(message)});
    }
  }
  function queue(view,i){
    const item=view.doc.items[i];
    if(!Number.isInteger(item?.ref)||item.ref<0||item.type==="image"&&!item.originalURL)return;
    const source=item.type==="text"?item.text:item.originalURL;
    const key=item.ref+":"+item.type+":"+source;
    const result=item.type==="text"?item.translated||source:"";
    const regions=item.type==="image"?FerryLettering.panelRegions(view.doc.items,i):[];
    const rows=item.promotion?[]:regions.flatMap((r,line)=>
      FerryDialogue.visible(r)&&FerryDialogue.needsLettering(r)?[{line,region:r}]:[]);
    const fingerprint=JSON.stringify([key,result,regions.map(r=>
      [r.box,r.ink,r.confidence,r.text,r.translated,r.cropped,r.incomplete,r.edited,r.uncertainBox,r.seam?.mask])]);
    const previous=view.planned.get(i);
    if(previous?.fingerprint===fingerprint||!previous&&!rows.length&&(!result||result===source))return;
    const job={item,source,result,regions,rows,fingerprint};
    view.planned.set(i,job);view.queue.set(i,job);
  }
  function update(i){
    const view=session;
    if(!view?.ready)return;
    queue(view,i);pump(view);
  }
  function image(src){
    return new Promise(resolve=>{
      if(!src?.startsWith("media?url=")){resolve(null);return;}
      const img=new Image(),timer=setTimeout(()=>done(null),12000);
      function done(result){
        clearTimeout(timer);img.onload=img.onerror=null;
        if(!result)img.removeAttribute("src");
        resolve(result);
      }
      img.onload=()=>done(img);img.onerror=()=>done(null);img.src=src;
    });
  }
  async function apply(view,job,current){
    const {item,source,result,regions,rows}=job;
    const push=async patch=>(await send("patch",{token:view.token,patch:{...patch,page:view.doc.url,ref:item.ref,source}})).applied===true;
    if(item.type==="text")return push({type:"text",text:result});
    if(!rows.length)return push({type:"clearArt"});
    const img=await image(item.src);
    if(!current())return false;
    const patches=[];
    if(img)for(const {line,region} of rows){
      if(line>=120)break;
      const patch=FerryLettering.patch(img,region,regions);
      const overlay=FerryLettering.overlay(img,region,regions);
      if(patch||overlay)patches.push({line,box:overlay?.box,width:img.naturalWidth,height:img.naturalHeight,
        ...patch,overlay,text:region.translated});
    }
    if(!patches.length){await push({type:"clearArt"});return false;}
    const revision=++view.revision;
    if(!await push({type:"beginArt",revision,count:patches.length}))return false;
    for(const patch of patches){
      if(!current()||!await push({type:"image",revision,...patch}))return false;
    }
    const committed=current()&&await push({type:"commitArt",revision});
    return committed&&patches.length===rows.length;
  }
  async function pump(view){
    if(view.active||!view.queue.size)return;
    view.active=true;showStatus(view);
    try{
      while(session===view&&view.ready&&view.queue.size){
        const start=view.near;
        const n=[...view.queue.keys()].sort((a,b)=>Math.abs(a-start)-Math.abs(b-start)||a-b)[0];
        const job=view.queue.get(n);view.queue.delete(n);
        const current=()=>session===view&&view.planned.get(n)===job;
        const applied=await apply(view,job,current).catch(()=>false);
        if(current()){
          if(applied)view.review.delete(n);else view.review.add(n);
        }
        await new Promise(ok=>setTimeout(ok,0));
      }
    }finally{view.active=false;if(session===view)showStatus(view);}
  }
  async function open(doc,priority,notice,navigate,ref,blockAds=true,offset=0){
    if(!supported()||doc.local||!doc.layoutVersion)return false;
    close();
    const token="layout-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
    offset=Number.isFinite(offset)?Math.min(1,Math.max(0,offset)):0;
    const view={token,doc,priority,notice,navigate,near:Math.max(0,doc.items.findIndex(it=>it.ref===ref)),offset,
      ready:false,active:false,revision:0,queue:new Map(),review:new Set(),planned:new Map()};
    session=view;
    const reply=await send("open",{token,url:doc.url,ref,offset,blockAds});
    if(!reply.opened||session!==view){if(session===view)session=null;return false;}
    return true;
  }
  window.panelLayoutEvent=r=>{
    const view=session;
    if(!view||r?.token!==view.token)return;
    if(r.url){close();view.navigate(r.url);return;}
    if(r.closed){session=null;if(r.error)view.notice(r.error);return;}
    if(r.preparing){
      view.ready=false;view.queue.clear();view.planned.clear();view.review.clear();
      view.placementReview=false;view.placing=false;showStatus(view);
    }
    if(Number.isInteger(r.ref)&&r.ref>=0){
      const index=view.doc.items.findIndex(it=>it.ref===r.ref);
      const offset=Number.isFinite(r.offset)?Math.min(1,Math.max(0,r.offset)):0;
      if(index>=0&&(view.near!==index||Math.abs(view.offset-offset)>=.01)){
        view.near=index;view.offset=offset;view.priority(index,offset);
      }
    }
    if(typeof r.review==="boolean"){view.placementReview=r.review;view.placing=!!r.placing;showStatus(view);}
    if(r.ready&&!view.ready){
      view.ready=true;
      view.doc.items.forEach((_,i)=>queue(view,i));
      pump(view);showStatus(view);
    }
  };
  return {get available(){return supported();},open,update,status,close};
})();
