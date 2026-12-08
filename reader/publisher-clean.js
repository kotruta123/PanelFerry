/* The original website remains scrollable while its advertising overlays are removed. */
(() => {
  "use strict";
  if (window.__panelFerryClean) return;
  const adSlots=[
    "ins.adsbygoogle","[data-ad-slot]","[data-ad-client]","[data-ad-format]","[data-google-query-id]",
    "[data-ad-zone]","[data-ad-unit]","[data-ad-placement]","[data-advertisement]","[data-ez-name^=ad_]",
    "[id^=google_ads_]","[id^=div-gpt-ad]","[aria-label='Advertisement' i]",
    "[class~='ad-banner']","[class~='ad-overlay']","[id^=ad-overlay]","[class~='ad-container']",
    "[class~='sponsored-banner']","[id^=inpage-push]","[class~='exo-native-widget']",
    "iframe[title*='advertisement' i]","iframe[title='advertising' i]",
    "[id^=adnxs-]","[id^=ad-slot-]","[id^=ad-container-]","[class~='ad-placeholder']",
  ].join(",");
  const candidates="iframe,aside,[role=dialog],[aria-modal=true],[style],[id*='popup' i],[class*='popup' i]," +
    "[id*='toast' i],[class*='toast' i],[class*='push' i],[class*='notif' i],a";
  const adText=/\b(?:join\s+instacams|cam\s+to\s+cam\s+now|create\s+your\s+ai\s+girl|your\s+ai\s+slut\s+is\s+waiting|fit\s+hotties\s+gets\s+crazy)\b/i;
  const guardHosts=/(?:^|\.)(?:adnxs\.com|adsco\.re|adsterra\.com|ad-maven\.com|clickadu\.com|doubleclick\.net|exoclick\.com|exosrv\.com|googleadservices\.com|googlesyndication\.com|instacams\.com|juicyads\.com|mgid\.com|onclicka\.com|popads\.net|popcash\.net|propellerads\.com|trafficjunky\.net|trafficstars\.com)$/i;
  let queued=false, work=new Set(), parents=new Set();
  function isAdURL(value,frame){
    try{
      const u=new URL(value,document.baseURI);
      return guardHosts.test(u.hostname)||frame&&/^\/(?:ads|adserver|adverts|advertisement)(?:\/|$)/i.test(u.pathname);
    }catch{return false;}
  }
  function overlay(el) {
    for (let p=el,i=0;p&&p!==document.body&&i<6;p=p.parentElement,i++) {
      const style=getComputedStyle(p);
      if (style.position==="fixed"||style.position==="sticky"||
          style.position==="absolute"&&Number(style.zIndex)>=10) {
        // The whole comic reader or page must never be mistaken for an ad container.
        if (p.querySelectorAll("img").length<=4&&p.querySelectorAll("p").length<9)return p;
        return null;
      }
    }
    return null;
  }
  function inspect(el) {
    if (!el.isConnected||el===document.body||el===document.documentElement||el.matches("article,main")||el.closest("[data-panel-ferry-overlay]")) return;
    if (el.matches(adSlots)) { el.remove(); return; }
    const link=el.getAttribute("src")||el.getAttribute("href")||el.getAttribute("data-src");
    if (link&&isAdURL(link,el.tagName==="IFRAME")) {
      (overlay(el)||el).remove(); return;
    }
    const label=el.getAttribute("aria-label")||el.getAttribute("title")||"";
    if ((el.textContent.length<=800&&adText.test(el.textContent))||adText.test(label)) {
      const box=overlay(el);
      if (box) box.remove();
    }
  }
  function clean(root) {
    if (root.nodeType===1&&(root.matches(adSlots)||root.matches(candidates)))inspect(root);
    if (!root.isConnected&&root!==document)return;
    for (const el of root.querySelectorAll(adSlots+","+candidates))inspect(el);
  }
  function scan() {
    queued=false;
    const items=work, changed=parents;
    work=new Set();parents=new Set();
    for (const el of changed)inspect(el);
    for (const root of items)if(!items.has(root.parentElement))clean(root);
  }
  function start() {
    if(!document.documentElement)return;
    clean(document);
    document.addEventListener("click",event=>{
      if(!event.isTrusted)return;
      const a=event.target.closest?.("a[target='_blank']");
      if(a?.origin===location.origin)a.target="_self";
    },true);
    const observer=new MutationObserver(events=>{
      for (const event of events) {
        if(event.type==="attributes"){
          if(parents.size<160&&event.target.matches(adSlots+","+candidates)&&!event.target.closest("[data-panel-ferry-overlay]"))
            parents.add(event.target);
          continue;
        }
        if (event.target.nodeType===1&&parents.size<160&&event.addedNodes.length)parents.add(event.target);
        for (const node of event.addedNodes)if(node.nodeType===1&&work.size<160)work.add(node);
      }
      if((work.size||parents.size)&&!queued){queued=true;setTimeout(scan,120);}
    });
    observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,
      attributeFilter:["class","style","href","src","title","aria-label","data-ad-slot","data-ad-unit","data-ad-zone","data-ad-placement"]});
  }
  window.__panelFerryClean={clean:()=>clean(document)};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});
  else start();
})();
