/* The original website remains scrollable while its advertising overlays are removed. */
(() => {
  "use strict";
  if (window.__panelFerryClean) return;
  const policy=window.__panelFerryAdPolicy;
  const {slots,overlays,reader}=policy;
  const candidates=slots+","+overlays+",iframe,aside,[style],a[href],area[href],img[src],img[data-src]";
  const overlayPosition=style=>style.position==="fixed"||style.position==="sticky"||
    style.position==="absolute"&&Number(style.zIndex)>=10;
  const linkURL=raw=>{
    if(!raw)return null;
    try{return new URL(raw,document.baseURI);}catch{return null;}
  };

  // Register before publisher scripts. A tap on artwork is never permission to
  // open a separate window. Keep genuine chapter links in this WebView.
  let activated=null;
  function guardClick(event){
    const link=event.composedPath().find(node=>node.matches?.("a[href],area[href],button,[role=button]"));
    if(!link)return;
    const url=linkURL(link.getAttribute("href"));
    const slot=link.closest(slots);
    if(slot&&!policy.protectsContent(slot)||url&&(policy.adURL(url)||!event.isTrusted&&!policy.samePublisher(url,location))){
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if(!event.isTrusted)return;
    if(url&&policy.samePublisher(url,location)&&link.target)link.target="_self";
    activated=link;
    setTimeout(()=>{if(activated===link)activated=null;},0);
  }
  window.addEventListener("click",guardClick,true);
  window.addEventListener("auxclick",guardClick,true);
  window.open=raw=>{
    if(activated){
      const target=linkURL(raw);
      const intended=linkURL(activated.getAttribute("href")||activated.dataset.href||activated.dataset.url);
      if(target&&intended?.href===target.href&&policy.samePublisher(target,location)&&!policy.adURL(target)){
        activated=null;
        const anchor=document.createElement("a");
        anchor.href=target.href;
        anchor.target="_self";
        anchor.click();
      }
    }
    return null;
  };
  if(window.top!==window)return;
  let queued=false, rescan=false, work=new Set(), parents=new Set(), hidden=0;
  const observedRoots=new WeakSet();
  const parentOf=node=>node?.parentElement||node?.getRootNode?.()?.host||null;
  const insidePatch=el=>{
    for(let node=el;node?.nodeType===1;node=parentOf(node)){
      if(node.hasAttribute("data-panel-ferry-overlay"))return true;
    }
    return false;
  };
  function remove(el){
    if(!el.isConnected||policy.protectsContent(el))return;
    const modal=el.matches(overlays)||overlayPosition(getComputedStyle(el));
    el.remove();hidden++;
    if(modal&&!document.querySelector("dialog[open],[aria-modal=true],[role=dialog]")){
      // Remove only the inline scroll lock left by a confirmed advertising overlay.
      for(const root of [document.documentElement,document.body]){
        if(root?.style.overflow==="hidden")root.style.removeProperty("overflow");
        if(root?.style.overflowY==="hidden")root.style.removeProperty("overflow-y");
      }
    }
  }
  function overlay(el) {
    for(let p=el,i=0;p&&p!==document.body&&p!==document.documentElement&&i<8;p=parentOf(p),i++){
      if(!overlayPosition(getComputedStyle(p))&&!p.matches("dialog[open]"))continue;
      const content=p.shadowRoot||p;
      if(policy.protectsContent(p)||content.querySelectorAll("img").length>4||content.querySelectorAll("p").length>=9)return null;
      return p;
    }
    return null;
  }
  function clickTrap(el,url){
    if(!el.matches("a[href],iframe,[onclick]")||el.hasAttribute("aria-label")||el.hasAttribute("role"))return false;
    const style=getComputedStyle(el);
    if(!overlayPosition(style)||style.pointerEvents==="none")return false;
    const box=el.getBoundingClientRect();
    if(box.width<innerWidth*.7||box.height<innerHeight*.65)return false;
    const blank=!el.childElementCount&&!el.textContent.trim();
    const external=url&&!policy.samePublisher(url,location);
    return external&&(Number(style.opacity)<.1||blank&&el.tagName==="A")||
      blank&&el.hasAttribute("onclick")&&/window\.open\s*\(/i.test(el.getAttribute("onclick"));
  }
  function inspect(el) {
    if(!el?.isConnected||el===document.body||el===document.documentElement||el.matches(reader)||insidePatch(el))return;
    if(el.matches(slots)){remove(el);return;}
    const url=linkURL(el.getAttribute("src")||el.getAttribute("href")||el.getAttribute("data-src"));
    if(url&&policy.adURL(url)){
      remove(overlay(el)||el);
      return;
    }
    if(clickTrap(el,url)){remove(el);return;}
    if(el.tagName==="IMG"||el.tagName==="IFRAME")return;
    if(policy.promotional(el)){
      const box=overlay(el);
      if(box)remove(box);
    }
  }
  function clean(root,depth=0) {
    if(root.nodeType===1&&root.matches(candidates))inspect(root);
    if (!root.isConnected&&root!==document)return;
    for (const el of root.querySelectorAll(candidates))inspect(el);
    if(depth>=8)return;
    const tree=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT);
    let checked=0;
    for(let node=root;node&&checked<65000;node=tree.nextNode(),checked++){
      const shadow=node.shadowRoot;
      if(!shadow||observedRoots.has(shadow)||insidePatch(node))continue;
      observe(shadow);
      clean(shadow,depth+1);
    }
  }
  function scan() {
    queued=false;
    const items=work, changed=parents, full=rescan;
    work=new Set();parents=new Set();rescan=false;
    if(full){clean(document);return;}
    for (const el of changed)inspect(el);
    for (const root of items)if(!items.has(parentOf(root)))clean(root);
  }
  const observer=new MutationObserver(events=>{
    for (const event of events) {
      const target=event.type==="characterData"?event.target.parentElement:event.target;
      if(insidePatch(target))continue;
      if(event.type==="attributes"){
        if(target.matches(candidates))parents.add(target);
      }else{
        if(target?.nodeType===1&&(event.type==="characterData"||event.addedNodes.length))parents.add(target);
        for(const node of event.addedNodes)if(node.nodeType===1&&!node.matches("[data-panel-ferry-overlay]"))work.add(node);
      }
      if(work.size+parents.size>=320){rescan=true;break;}
    }
    if((rescan||work.size||parents.size)&&!queued){queued=true;setTimeout(scan,24);}
  });
  function observe(root){
    observedRoots.add(root);
    observer.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:["class","style","id","target","onclick","data-src","data-popunder","data-popup-ad","href","src","title","aria-label","data-ad-slot","data-ad-unit","data-ad-zone","data-ad-placement"]});
  }
  window.__panelFerryClean={clean:()=>clean(document),get hidden(){return hidden;}};
  observe(document);
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>clean(document),{once:true});
  else clean(document);
})();
