/* Applied in the isolated publisher browser. The page receives its own translated content only. */
(() => {
  "use strict";
  if(window.__panelFerryLayout)return;
  const key=(type,source)=>type+":"+source;
  let targets=[],bySource=new Map(),translated=true,frame=0,dialog;
  const text=new Map(),art=new Map(),promotions=new Map(),layers=new Map();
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
  function write(row,replacement){
    const nodes=row.parts;
    if(!nodes.every(p=>p.node.isConnected&&p.node.nodeValue===p.value))return;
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
      p.value=translated?lead+fragment+tail:p.original;
      p.node.nodeValue=p.value;
    }
  }
  function imageBounds(img,r,style){
    const scaleX=r.width/Math.max(1,img.offsetWidth),scaleY=r.height/Math.max(1,img.offsetHeight);
    const inset=(edge,scale)=>((parseFloat(style.getPropertyValue("border-"+edge+"-width"))||0)+
      (parseFloat(style.getPropertyValue("padding-"+edge))||0))*scale;
    const left=inset("left",scaleX),right=inset("right",scaleX),top=inset("top",scaleY),bottom=inset("bottom",scaleY);
    return {left:r.left+left,top:r.top+top,width:r.width-left-right,height:r.height-top-bottom};
  }
  function imageRect(img,r,style){
    const fit=style.objectFit;
    if(fit==="fill"||!fit)return r;
    const iw=img.naturalWidth,ih=img.naturalHeight;
    if(!iw||!ih)return null;
    let scale=Math.min(r.width/iw,r.height/ih);
    if(fit==="cover")scale=Math.max(r.width/iw,r.height/ih);
    if(fit==="none")scale=1;
    if(fit==="scale-down")scale=Math.min(1,scale);
    const [x,y]=style.objectPosition.split(" ");
    const pos=(v,n)=>v?.endsWith("%")?n*parseFloat(v)/100:Number.parseFloat(v)||0;
    return {left:r.left+pos(x,r.width-iw*scale),top:r.top+pos(y,r.height-ih*scale),width:iw*scale,height:ih*scale};
  }
  function readBubble(line){
    dialog?.remove();
    dialog=document.createElement("dialog");
    Object.assign(dialog.style,{maxWidth:"min(85vw,32rem)",padding:"20px",border:"1px solid #d3ddd8",
      borderRadius:"14px",background:"white",color:"#20312a",font:"16px/1.45 system-ui"});
    const text=document.createElement("p");text.dir="auto";text.style.whiteSpace="pre-wrap";text.textContent=line;
    const close=document.createElement("button");close.type="button";close.textContent="Close";
    close.addEventListener("click",event=>{event.stopPropagation();dialog.close();});
    dialog.addEventListener("close",()=>dialog?.remove(),{once:true});
    dialog.append(text,close);document.documentElement.append(dialog);dialog.showModal();
  }
  function layerFor(img) {
    if(layers.has(img))return layers.get(img);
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
    p.visual?.remove();p.visual=null;
  }
  function marker(p,view,x,y,geometry){
    if(!p.visual){
      const button=document.createElement("button");button.type="button";button.textContent="↗";
      button.setAttribute("aria-label","Read translation");
      Object.assign(button.style,{position:"absolute",pointerEvents:"auto",width:"26px",height:"26px",padding:"0",
        margin:"0",border:"1px solid #638178",borderRadius:"50%",background:"#fff",color:"#20312a",
        font:"bold 16px system-ui",lineHeight:"24px",textAlign:"center",cursor:"pointer"});
      button.addEventListener("click",event=>{event.preventDefault();event.stopPropagation();readBubble(p.text);});
      p.visual=button;view.clip.append(button);
    }
    const left=Math.max(0,Math.min(geometry.width-26,x-13)),top=Math.max(0,Math.min(geometry.height-26,y-10));
    Object.assign(p.visual.style,{left:left+"px",top:top+"px",display:"block"});
  }
  async function decode(p,id,view){
    p.pending=true;let bitmap;
    try{
      const bytes=Uint8Array.from(atob(p.data),c=>c.charCodeAt(0));
      bitmap=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
      if(art.get(id)!==p||!view.clip.isConnected)return;
      const canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
      canvas.setAttribute("data-panel-ferry-lettering","");canvas.setAttribute("aria-hidden","true");
      Object.assign(canvas.style,{position:"absolute",maxWidth:"none",maxHeight:"none",margin:"0",padding:"0",
        border:"0",pointerEvents:"none",display:"none"});
      canvas.getContext("2d").drawImage(bitmap,0,0);
      p.visual=canvas;view.clip.append(canvas);
    }catch{p.data="";}
    finally{bitmap?.close();p.pending=false;redraw();}
  }
  function draw(){
    frame=0;
    for(const [img,view] of layers)if(!img.isConnected){
      sizes?.unobserve(img);view.portal.remove();layers.delete(img);
    }
    if(!translated)return;
    const geometry=new Map();
    for(const [id,p] of art){
      const img=target(p,"image")?.node;
      if(!img?.isConnected||!img.complete||!img.naturalWidth){removeVisual(p);continue;}
      if(!geometry.has(img)){
        const r=img.getBoundingClientRect();
        let row=null;
        if(r.bottom>=-innerHeight*.7&&r.top<=innerHeight*1.7&&r.width&&r.height){
          const css=getComputedStyle(img),bounds=imageBounds(img,r,css),visible=imageRect(img,bounds,css);
          if(visible&&bounds.width>0&&bounds.height>0){
            const view=layerFor(img),origin=view.portal.getBoundingClientRect();
            const sx=origin.width/64||1,sy=origin.height/64||1,width=bounds.width/sx,height=bounds.height/sy;
            place(view.clip,(bounds.left-origin.left)/sx,(bounds.top-origin.top)/sy,width,height);
            row={view,visible,bounds,sx,sy,width,height};
          }
        }
        geometry.set(img,row);
      }
      const g=geometry.get(img);
      if(!g||p.visual&&!g.view.clip.contains(p.visual)){removeVisual(p);if(!g)continue;}
      const [a,b,c,d]=p.box,iw=c*g.visible.width/g.sx,ih=d*g.visible.height/g.sy;
      const x=(g.visible.left-g.bounds.left)/g.sx+a*g.visible.width/g.sx;
      const y=(g.visible.top-g.bounds.top)/g.sy+b*g.visible.height/g.sy;
      if(iw<=0||ih<=0||x+iw<=0||x>=g.width||y+ih<=0||y>=g.height||
          g.bounds.top+y*g.sy>innerHeight*1.8||g.bounds.top+(y+ih)*g.sy<-innerHeight*.8){removeVisual(p);continue;}
      const aspectMatches=!p.width||!p.height||Math.abs(img.naturalWidth/img.naturalHeight-p.width/p.height)<.035;
      const useCanvas=!!p.data&&aspectMatches;
      if(p.visual&&(p.visual.tagName==="CANVAS")!==useCanvas)removeVisual(p);
      if(useCanvas){
        if(p.visual){place(p.visual,x,y,iw,ih);p.visual.style.display="block";}
        else if(!p.pending)decode(p,id,g.view);
      }else if(p.text)marker(p,g.view,x+iw,y,g);
    }
  }
  function redraw(){if(!frame)frame=requestAnimationFrame(draw);}
  function receive(p){
    if(!p||pageKey(location.href)!==pageKey(p.page)||!Number.isInteger(p.ref)||p.ref<0||p.ref>4000)return;
    if(typeof p.source!=="string"||p.source.length>8500)return;
    if(p.type==="promotion"){
      promotions.set(p.ref,p);hidePromotion(p);
    }else if(p.type==="clearArt"){
      for(const [id,previous] of art)if(previous.ref===p.ref&&previous.source===p.source){
        removeVisual(previous);art.delete(id);
      }
      redraw();
    }else if(p.type==="text"){
      if(typeof p.text!=="string"||p.text.length>10000)return;
      text.set(p.ref,p);const row=target(p,"text");if(row)write(row,p.text);
    }else if(p.type==="image"&&Number.isInteger(p.line)&&p.line>=0&&p.line<120&&
      p.box?.length===4&&p.box.every(v=>Number.isFinite(v)&&v>=0&&v<=1)){
      const id=p.ref+":"+p.line;
      if(!art.has(id)&&art.size>=650)return;
      const data=typeof p.data==="string"&&p.data.length<=148000&&/^[A-Za-z0-9+/=]+$/.test(p.data)?p.data:"";
      const text=typeof p.text==="string"?p.text.trim().slice(0,2500):"";
      if(!data&&!text)return;
      const previous=art.get(id);
      if(previous)removeVisual(previous);
      art.set(id,{...p,data,text,visual:null,pending:false});redraw();
    }
  }

  function hidePromotion(p){
    const img=target(p,"image")?.node;
    if(!img?.isConnected)return;
    if(!p.top){img.hidden=true;img.style.setProperty("display","none","important");return;}
    if(!Number.isFinite(p.top)||p.top<=0||p.top>.47)return;
    if(!img.complete){img.addEventListener("load",()=>hidePromotion(p),{once:true});return;}
    if(!img.naturalWidth||!p.width||!p.height||Math.abs(img.naturalWidth/img.naturalHeight-p.width/p.height)>.035)return;
    const clip="inset("+(p.top*100).toFixed(4)+"% 0 0)";
    if(img.style.clipPath===clip)return;
    const css=getComputedStyle(img);
    if(css.clipPath==="none"&&(!css.objectFit||css.objectFit==="fill"))img.style.clipPath=clip;
  }
  function register(list){
    targets=list;bySource=new Map();
    for(const row of list){
      const id=key(row.type,row.source),matches=bySource.get(id)||[];
      matches.push(row);bySource.set(id,matches);
    }
    for(const p of text.values()){const row=target(p,"text");if(row)write(row,p.text);}
    for(const p of promotions.values())hidePromotion(p);
    redraw();
  }
  function show(yes){
    translated=!!yes;
    for(const {portal} of layers.values())portal.style.display=translated?"block":"none";
    if(!translated&&dialog?.open)dialog.close();
    for(const p of text.values()){const row=target(p,"text");if(row)write(row,p.text);}
    redraw();
  }
  function near(){
    const center=innerHeight*.65;
    for(let i=0;i<targets.length;i++){
      const r=targets[i].node?.getBoundingClientRect();
      if(r&&r.height>45&&r.bottom>=center&&r.top<innerHeight)return i;
    }
    return -1;
  }
  addEventListener("scroll",redraw,{passive:true,capture:true});addEventListener("resize",redraw,{passive:true});
  document.addEventListener("load",redraw,true);
  function scrollToRef(ref){
    const row=targets[ref];
    (row?.node||row?.parts[0]?.node.parentElement)?.scrollIntoView({block:"start",behavior:"auto"});
  }
  window.__panelFerryLayout={register,receive,show,near,scrollToRef};
})();

