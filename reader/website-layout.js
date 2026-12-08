/* Translated text and small transparent lettering patches are sent to the matching publisher page. */
const FerryLayout=(()=>{
  let session=null;
  const supported=()=>FerryDevice.apple||typeof window.PanelHost?.layout==="function";
  const send=(op,data)=>FerryDevice.call("layout",{op,...data});
  function close(){
    if(!session)return;
    const token=session.token;session=null;
    send("close",{token});
  }
  function status(doc,state) {
    const view=session;
    if(!view||view.doc!==doc)return;
    view.state=state;showStatus(view);
  }
  function showStatus(view) {
    const state=view.state;
    if(!state)return;
    const message=state.complete?(state.failed||state.partial||view.review.size?"Some text to review":
      view.running||view.images.size?"Placing lettering…":"Translated"):
      state.error?"Translation needs attention":!state.running?"Paused":
      state.target?state.ready+" / "+state.total+" ready":"Recognizing text";
    if(view.status!==message){view.status=message;send("status",{token:view.token,message});}
  }
  function update(i){
    const view=session;if(!view)return;
    const item=view.doc.items[i];
    if(!Number.isInteger(item?.ref)||item.ref<0)return;
    const token=view.token,page=view.doc.url;
    if((item.promotion||item.promotionTop)&&!view.sentPromotions.has(i)){
      view.sentPromotions.add(i);
      send("patch",{token,patch:{page,type:"promotion",ref:item.ref,source:item.originalURL,
        top:item.promotion?0:item.promotionTop,width:item.width,height:item.height}});
    }
    if(item.promotion)return;
    if(item.type==="text"&&item.translated&&item.translated!==item.text){
      if(view.sentText.get(i)===item.translated)return;
      view.sentText.set(i,item.translated);
      send("patch",{token,patch:{page,type:"text",ref:item.ref,source:item.text,text:item.translated}});
    }
    if(item.type==="image"&&(view.sentImages.has(i)||item.regions?.some(r=>r.translated&&r.translated!==r.text))){
      if(view.sentImages.get(i)===item.regions)return;
      view.images.add(i);
      pump(view);
    }
  }
  async function image(src){
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=src;});
    return img;
  }
  async function pump(view){
    if(view.running)return;view.running=true;
    try{
      while(session===view&&view.images.size){
        const start=view.near;
        const n=[...view.images].sort((a,b)=>Math.abs(a-start)-Math.abs(b-start)||a-b)[0];
        view.images.delete(n);
        const item=view.doc.items[n],regions=item.regions;
        if(!item.src?.startsWith("media?url="))continue;
        const img=await image(item.src).catch(()=>null);
        if(session!==view)continue;
        if(view.sentImages.has(n))await send("patch",{token:view.token,patch:{page,type:"clearArt",ref:item.ref,source:item.originalURL}});
        if(!img||session!==view){view.review.add(n);continue;}
        const missing=[];
        const push=(line,overlay,text)=>send("patch",{token:view.token,patch:{...overlay,text,page:view.doc.url,
          type:"image",ref:item.ref,source:item.originalURL,line}});
        for(const [line,region] of regions.entries()){
          if(session!==view)break;
          if(!FerryDialogue.visible(region)||!region.translated?.trim()||FerryDialogue.equivalent(region.translated,region.text))continue;
          const patch=FerryLettering.patch(img,region,regions);
          if(patch)await push(line,patch,region.translated);
          else missing.push({line,box:region.box,text:region.translated});
        }
        if(session!==view)continue;
        if(missing.length)view.review.add(n);else view.review.delete(n);
        for(const row of missing)await push(row.line,{box:row.box},row.text);
        view.sentImages.set(n,regions);
        await new Promise(ok=>setTimeout(ok,0));
      }
    }finally{view.running=false;if(session===view)showStatus(view);}
  }
  async function open(doc,priority,notice,navigate,ref,blockAds=true){
    if(!supported()||doc.local||!doc.layoutVersion)return false;
    close();const token="layout-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2);
    const view={token,doc,priority,notice,navigate,near:0,running:false,images:new Set(),review:new Set(),sentImages:new Map(),sentText:new Map(),sentPromotions:new Set()};
    session=view;
    const reply=await send("open",{token,url:doc.url,ref,blockAds});
    if(!reply.opened||session!==view){if(session===view)session=null;return false;}
    doc.items.forEach((_,i)=>update(i));
    return true;
  }
  window.panelLayoutEvent=r=>{
    if(!session||r?.token!==session.token)return;
    if(r.url){const navigate=session.navigate;close();navigate(r.url);return;}
    if(r.closed){const notice=session.notice;session=null;if(r.error)notice(r.error);return;}
    if(Number.isInteger(r.ref)&&r.ref>=0){
      const index=session.doc.items.findIndex(it=>it.ref===r.ref);
      if(index>=0&&session.near!==index){session.near=index;session.priority(index);}
    }
  };
  return {get available(){return supported();},open,update,status,close};
})();

