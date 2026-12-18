/* The publisher WebView receives only patches for the image or text it actually displays. */
(() => {
  "use strict";
  if(window.__panelFerryLayout)return;
  const key=(type,source)=>type+":"+source;
  const layerSelector="[data-panel-ferry-overlay]";
  const maxPatchBytes=24000000;
  let targets=[],bySource=new Map(),translated=true,frame=0,staged=null,artBytes=0;
  let registeredPage="",registeredSignature="";
  let review=false,placing=false;
  const text=new Map(),art=new Map(),layers=new Map();
  const sizes=typeof ResizeObserver==="function"?new ResizeObserver(redraw):null;
  function pageKey(raw){
    try{const u=new URL(raw);u.hash="";return u.href;}catch{return "";}
  }
  function target(p,type){
    const row=targets[p.ref];
    if(row?.type===type&&row.source===p.source)return row;
    const matches=bySource.get(key(type,p.source));
    return matches?.length===1?matches[0]:null;
  }
  function loadedSource(img){
    return img?.isConnected&&img.complete&&img.naturalWidth&&img.naturalHeight?img.currentSrc:"";
  }
  function imageTarget(p,live){
    const row=target(p,"image");
    if(!row)return null;
    if(loadedSource(row.node)===p.source)return row.node;
    // A virtualized reader can re-create a panel's image node. Only use a unique, exact match.
    if(row.node?.isConnected||bySource.get(key("image",p.source))?.length!==1)return null;
    const matches=live().get(p.source);
    return matches?.length===1?matches[0]:null;
  }
  function imageIndex(){
    const index=new Map();
    for(const img of document.images){
      const source=loadedSource(img);
      if(!source)continue;
      const nodes=index.get(source)||[];nodes.push(img);index.set(source,nodes);
    }
    return index;
  }
  function write(row,replacement){
    const nodes=row.parts;
    if(!nodes.every(p=>p.node.isConnected&&p.node.nodeValue===p.value))return false;
    if(!translated||replacement===row.source){
      for(const p of nodes){p.value=p.original;p.node.nodeValue=p.value;}
      return true;
    }
    const original=nodes.map(p=>p.original).join("");
    const length=nodes.reduce((n,p)=>n+p.original.trim().length,0);
    const words=replacement.trim().match(/\S+\s*/gu)||[];
    let passed=0,end=0;
    for(const [i,p] of nodes.entries()){
      passed+=p.original.trim().length;
      const limit=i===nodes.length-1?words.length:Math.round(words.length*passed/Math.max(1,length));
      const fragment=words.slice(end,limit).join("");
      end=limit;
      const lead=i===0?original.match(/^\s*/)[0]:"",tail=i===nodes.length-1?original.match(/\s*$/)[0]:"";
      p.value=lead+fragment+tail;p.node.nodeValue=p.value;
    }
    return true;
  }
  function axisAligned(img){
    for(let el=img;el;el=el.parentElement){
      const style=getComputedStyle(el);
      if(style.perspective!=="none"||style.rotate&&style.rotate!=="none")return false;
      const scale=style.scale?.split(" ").map(Number);
      if(scale?.some(v=>Number.isFinite(v)&&v<=0))return false;
      if(style.transform==="none")continue;
      const m=new DOMMatrixReadOnly(style.transform);
      if(!m.is2D||m.b||m.c||m.a<=0||m.d<=0)return false;
    }
    return true;
  }
  function imageBounds(img,r,style){
    const sx=r.width/Math.max(1,img.offsetWidth),sy=r.height/Math.max(1,img.offsetHeight);
    const inset=(edge,scale)=>((parseFloat(style.getPropertyValue("border-"+edge+"-width"))||0)+
      (parseFloat(style.getPropertyValue("padding-"+edge))||0))*scale;
    const left=inset("left",sx),right=inset("right",sx),top=inset("top",sy),bottom=inset("bottom",sy);
    return {left:r.left+left,top:r.top+top,width:r.width-left-right,height:r.height-top-bottom,sx,sy};
  }
  function imageRect(img,r,style){
    const fit=style.objectFit;
    if(fit==="fill"||!fit)return r;
    const iw=img.naturalWidth,ih=img.naturalHeight;
    if(!iw||!ih)return null;
    let scale=Math.min(r.width/r.sx/iw,r.height/r.sy/ih);
    if(fit==="cover")scale=Math.max(r.width/r.sx/iw,r.height/r.sy/ih);
    if(fit==="none")scale=1;
    if(fit==="scale-down")scale=Math.min(1,scale);
    const width=iw*scale*r.sx,height=ih*scale*r.sy;
    const position=style.objectPosition.split(/\s+/);
    // Unsupported CSS offsets and transforms leave the publisher artwork intact.
    if(position.length!==2||position.some(v=>!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:%|px)$/.test(v)))return null;
    const pos=(v,n,s)=>v.endsWith("%")?n*parseFloat(v)/100:parseFloat(v)*s;
    return {left:r.left+pos(position[0],r.width-width,r.sx),top:r.top+pos(position[1],r.height-height,r.sy),width,height};
  }
  function layerFor(img) {
    const mounted=layers.get(img);
    if(mounted?.portal.parentElement===img.parentElement)return mounted;
    mounted?.portal.remove();
    const portal=document.createElement("div"),clip=document.createElement("div");
    portal.setAttribute("data-panel-ferry-overlay","");
    Object.assign(portal.style,{position:"absolute",left:"0",top:"0",height:"64px",width:"64px",maxWidth:"none",
      margin:"0",padding:"0",border:"0",display:"block",pointerEvents:"none",zIndex:"2",overflow:"visible"});
    Object.assign(clip.style,{position:"absolute",pointerEvents:"none",overflow:"hidden",margin:"0",padding:"0",border:"0"});
    portal.append(clip);img.parentElement.append(portal);sizes?.observe(img);
    const view={portal,clip};layers.set(img,view);return view;
  }
  function place(node,l,t,w,h){
    Object.assign(node.style,{left:l+"px",top:t+"px",width:w+"px",height:h+"px"});
  }
  function removeVisual(p){
    if(p.visual?.tagName==="CANVAS")p.visual.width=p.visual.height=1;
    p.visual?.remove();p.visual=null;p.fitSize="";
  }
  function lettering(p,view,x,y,w,h){
    if(!p.visual){
      const el=document.createElement("div");el.dir="auto";el.textContent=p.text;
      el.setAttribute("data-panel-ferry-lettering","");
      Object.assign(el.style,{position:"absolute",boxSizing:"border-box",display:"grid",placeItems:"center",padding:"1px",
        margin:"0",border:"0",background:p.overlay.background,color:p.overlay.foreground,font:"650 14px/1.1 system-ui",
        textAlign:"center",overflow:"hidden",overflowWrap:"anywhere",whiteSpace:"normal"});
      p.visual=el;view.clip.append(el);
    }
    place(p.visual,x,y,w,h);
    const size=Math.floor(w)+"/"+Math.floor(h);
    if(size===p.fitSize)return p.fits;
    p.fitSize=size;p.fits=false;
    p.visual.style.visibility="hidden";
    const width=p.visual.clientWidth,height=p.visual.clientHeight;
    for(let px=Math.min(32,Math.floor(height/1.12),width);px>=5;px--){
      p.visual.style.fontSize=px+"px";
      if(p.visual.scrollWidth<=width&&p.visual.scrollHeight<=height){p.fits=true;break;}
    }
    if(p.fits)p.visual.style.visibility="visible";
    return p.fits;
  }
  async function decode(p,group,view){
    p.pending=true;let bitmap;
    try{
      const bytes=Uint8Array.from(atob(p.data),c=>c.charCodeAt(0));
      bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
      if(art.get(group.ref)!==group||!view.clip.isConnected)return;
      const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
      canvas.setAttribute("data-panel-ferry-lettering","");
      if(p.text){canvas.setAttribute("role","img");canvas.setAttribute("aria-label",p.text);}
      else canvas.setAttribute("aria-hidden","true");
      Object.assign(canvas.style,{position:"absolute",maxWidth:"none",maxHeight:"none",margin:"0",padding:"0",
        border:"0",pointerEvents:"none",display:"none"});
      canvas.getContext("2d").drawImage(bitmap,0,0);
      p.visual=canvas;view.clip.append(canvas);
    }catch{p.badData=true;}
    finally{bitmap?.close();p.pending=false;redraw();}
  }
  function geometry(img){
    const r=img.getBoundingClientRect();
    if(r.bottom< -innerHeight*.7||r.top>innerHeight*1.7||!r.width||!r.height||!axisAligned(img))return null;
    const css=getComputedStyle(img);
    if(css.visibility!=="visible"||css.clipPath!=="none"||css.opacity!=="1"||css.filter!=="none")return null;
    const bounds=imageBounds(img,r,css),visible=imageRect(img,bounds,css);
    if(!visible||bounds.width<=0||bounds.height<=0)return null;
    const view=layerFor(img),origin=view.portal.getBoundingClientRect();
    if(!origin.width||!origin.height)return null;
    const sx=origin.width/64,sy=origin.height/64,width=bounds.width/sx,height=bounds.height/sy;
    place(view.clip,(bounds.left-origin.left)/sx,(bounds.top-origin.top)/sy,width,height);
    return {view,visible,bounds,sx,sy,width,height};
  }
  function draw(){
    frame=0;
    for(const [img,view] of layers)if(!img.isConnected||!view.portal.isConnected){
      sizes?.unobserve(img);view.portal.remove();layers.delete(img);
    }
    if(!translated)return;
    review=false;placing=false;
    const page=pageKey(location.href),dimensions=new Map();
    let live;
    for(const group of art.values()){
      const img=page===group.page?imageTarget(group,()=>live??=imageIndex()):null;
      const original=target(group,"image")?.node;
      const bounds=(img||original)?.getBoundingClientRect();
      const visible=bounds?.width&&bounds.height&&bounds.bottom>0&&bounds.top<innerHeight;
      if(img&&!dimensions.has(img))dimensions.set(img,geometry(img));
      const g=dimensions.get(img);
      for(const p of group.rows.values()){
        if(!g||p.width&&p.height&&Math.abs((img.naturalWidth/img.naturalHeight)/(p.width/p.height)-1)>.035){
          if(visible)review=true;
          removeVisual(p);continue;
        }
        if(p.visual&&!g.view.clip.contains(p.visual))removeVisual(p);
        const raster=p.data&&!p.badData;
        if(!raster&&!p.overlay){if(visible)review=true;continue;}
        const [a,b,c,d]=raster?p.box:p.overlay.box,iw=c*g.visible.width/g.sx,ih=d*g.visible.height/g.sy;
        const x=(g.visible.left-g.bounds.left)/g.sx+a*g.visible.width/g.sx;
        const y=(g.visible.top-g.bounds.top)/g.sy+b*g.visible.height/g.sy;
        if(iw<=0||ih<=0||x+iw<=0||x>=g.width||y+ih<=0||y>=g.height||
            g.bounds.top+y*g.sy>innerHeight*1.8||g.bounds.top+(y+ih)*g.sy<-innerHeight*.8){removeVisual(p);continue;}
        if(raster){
          if(p.visual){place(p.visual,x,y,iw,ih);p.visual.style.display="block";}
          else {
            if(visible)placing=true;
            if(!p.pending)decode(p,group,g.view);
          }
        }else if(p.text&&!lettering(p,g.view,x,y,iw,ih)&&visible)review=true;
      }
    }
  }
  function redraw(){if(!frame)frame=requestAnimationFrame(draw);}
  function clearArt(ref,source){
    const previous=art.get(ref);
    if(!previous||source!==undefined&&previous.source!==source)return;
    for(const p of previous.rows.values())removeVisual(p);
    artBytes-=previous.bytes;art.delete(ref);
  }
  function resetRegisteredState(){
    // A source WebView can be reused across SPA chapter changes. Drop every
    // patch tied to the previous snapshot before accepting the new target
    // list; otherwise the same ref/source pair can briefly replay old text or
    // lettering on the next chapter.
    for(const p of text.values()){
      const row=target(p,"text");
      if(row)for(const part of row.parts||[])if(part.node?.isConnected&&part.node.nodeValue===part.value){
        part.node.nodeValue=part.original;part.value=part.original;
      }
    }
    text.clear();
    for(const group of art.values())for(const p of group.rows.values())removeVisual(p);
    art.clear();
    staged=null;artBytes=0;
    for(const [img,{portal}] of layers){sizes?.unobserve(img);portal.remove();}
    layers.clear();
  }
  function normalizeRegisteredParts(list){
    // Capture may snapshot a DOM node before the reset above restores its
    // source text. Align the new row's baseline with the node that will be
    // rendered, preventing the first patch from being rejected as stale.
    for(const row of list)if(row?.type==="text")for(const part of row.parts||[]){
      if(part?.node?.nodeType!==3)continue;
      const value=part.node.nodeValue??"";
      if(part.value!==value){part.original=value;part.value=value;}
    }
  }
  const validBox=box=>Array.isArray(box)&&box.length===4&&box.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&
    box[2]>0&&box[3]>0&&box[0]+box[2]<=1.000001&&box[1]+box[3]<=1.000001;
  const color=value=>typeof value==="string"&&/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(value);
  function receive(p){
    const page=pageKey(location.href);
    if(!p||page!==pageKey(p.page)||!Number.isInteger(p.ref)||p.ref<0||p.ref>4000)return false;
    if(typeof p.source!=="string"||p.source.length>8500)return false;
    if(p.type==="text"){
      const row=target(p,"text");
      if(!row||typeof p.text!=="string"||p.text.length>10000||!write(row,p.text))return false;
      text.set(p.ref,p);return true;
    }
    if(!target(p,"image"))return false;
    if(p.type==="clearArt"){
      if(staged?.ref===p.ref)staged=null;
      clearArt(p.ref,p.source);redraw();return true;
    }
    if(!Number.isInteger(p.revision)||p.revision<=0)return false;
    if(p.type==="beginArt"&&Number.isInteger(p.count)&&p.count>0&&p.count<=120){
      staged={page,source:p.source,ref:p.ref,revision:p.revision,count:p.count,rows:new Map(),bytes:0};return true;
    }
    if(!staged||staged.ref!==p.ref||staged.source!==p.source||staged.revision!==p.revision)return false;
    if(p.type==="image"&&Number.isInteger(p.line)&&p.line>=0&&p.line<120&&
       !staged.rows.has(p.line)&&staged.rows.size<staged.count&&validBox(p.box)){
      const data=typeof p.data==="string"&&p.data.length<=148000&&/^[A-Za-z0-9+/=]+$/.test(p.data)?p.data:"";
      const text=typeof p.text==="string"?p.text.trim().slice(0,2500):"";
      const {box,width,height}=p;
      const overlay=text&&validBox(p.overlay?.box)&&color(p.overlay.background)&&color(p.overlay.foreground)?p.overlay:null;
      if(!data&&!overlay)return false;
      staged.bytes+=data.length;
      staged.rows.set(p.line,{box,width,height,data,text,overlay,visual:null,pending:false});return true;
    }
    if(p.type==="commitArt"&&staged.rows.size===staged.count){
      clearArt(p.ref);
      let fits=true;
      for(const row of staged.rows.values()){
        if(artBytes+row.data.length<=maxPatchBytes){artBytes+=row.data.length;continue;}
        staged.bytes-=row.data.length;row.data="";
        if(!row.overlay)fits=false;
      }
      art.set(p.ref,staged);staged=null;redraw();return fits;
    }
    return false;
  }
  function register(list){
    const page=pageKey(location.href);
    const signature=page+"|"+list.map(row=>row.type+":"+row.source).join("\u001f");
    if(registeredPage&&signature!==registeredSignature)resetRegisteredState();
    normalizeRegisteredParts(list);
    registeredPage=page;registeredSignature=signature;
    targets=list;bySource=new Map();
    for(const row of list){
      const id=key(row.type,row.source),matches=bySource.get(id)||[];
      matches.push(row);bySource.set(id,matches);
    }
    for(const p of text.values()){const row=target(p,"text");if(row)write(row,p.text);}
    redraw();
  }
  function show(yes){
    translated=!!yes;
    for(const {portal} of layers.values())portal.style.display=translated?"block":"none";
    for(const p of text.values()){const row=target(p,"text");if(row)write(row,p.text);}
    redraw();
  }
  const readingLine=()=>Math.min(96,innerHeight*.2);
  function near(){
    // Also recheck geometry after publisher-only changes (for example, after CSS transitions).
    redraw();
    const center=readingLine();
    let live,ref=-1,offset=0,distance=Infinity;
    for(const [i,row] of targets.entries()){
      const node=row.type==="image"?imageTarget({ref:i,source:row.source},()=>live??=imageIndex()):
        row.parts?.find(p=>p.node.isConnected)?.node.parentElement;
      const r=node?.getBoundingClientRect();
      if(!r||r.height<=0||r.bottom<=0||r.top>=innerHeight)continue;
      const gap=Math.max(0,r.top-center,center-r.bottom);
      if(gap<distance){
        ref=i;offset=Math.min(1,Math.max(0,(center-r.top)/r.height));distance=gap;
      }
      if(gap===0)break;
    }
    return {ref,offset,review,placing};
  }
  addEventListener("scroll",redraw,{passive:true,capture:true});addEventListener("resize",redraw,{passive:true});
  addEventListener("pageshow",redraw);addEventListener("popstate",redraw);
  window.visualViewport?.addEventListener("resize",redraw,{passive:true});
  window.visualViewport?.addEventListener("scroll",redraw,{passive:true});
  document.addEventListener("load",redraw,true);
  new MutationObserver(events=>{
    if(events.some(e=>!e.target.closest?.(layerSelector)&&
      (e.type==="attributes"||[...e.addedNodes,...e.removedNodes].some(n=>!n.matches?.(layerSelector)))))redraw();
  }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["src","srcset","sizes","style","class","hidden"]});
  function scrollToRef(ref,offset=0){
    const row=targets[ref];
    const node=row?.type==="image"?imageTarget({ref,source:row.source},imageIndex)||row.node:row?.parts[0]?.node.parentElement;
    if(!node?.isConnected)return;
    const position=Number.isFinite(offset)?Math.min(1,Math.max(0,offset)):0;
    node.scrollIntoView({block:"start",behavior:"instant"});
    const rect=node.getBoundingClientRect(),delta=rect.top+position*rect.height-readingLine();
    let container=node.parentElement;
    for(;container&&container!==document.body;container=container.parentElement){
      if(/^(auto|scroll|overlay)$/.test(getComputedStyle(container).overflowY)&&container.scrollHeight>container.clientHeight){
        container.scrollBy({top:delta,behavior:"instant"});return;
      }
    }
    window.scrollBy({top:delta,behavior:"instant"});
  }
  function controlsHit(x,y){
    if(x<.28||x>.72||y<0||y>1||(window.visualViewport?.scale||1)>1.05||window.getSelection()?.toString())return false;
    const target=document.elementFromPoint(x*innerWidth,y*innerHeight);
    return !!target&&!target.closest("a,button,input,select,textarea,summary,iframe,[role=button],[contenteditable],dialog");
  }
  window.__panelFerryLayout={register,receive,show,near,scrollToRef,controlsHit};
})();
