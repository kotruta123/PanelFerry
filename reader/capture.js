(() => {
  "use strict";
  // Runs only in the separate source browser. Native code reads the resulting JSON string.
  const key = "__panelFerryScan";
  if(window[key]?.running)return;
  window[key] = {running : true};
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function http(base, v) {
    try {
      const u = new URL(v, base);
      return ["https:", "http:"].includes(u.protocol) && !u.username && !u.password && u.href.length <= 8192 ? u.href : "";
    } catch {
      return "";
    }
  }
  function promotionalImage(src,className,alt,id) {
    const value=[src,className,alt,id].join(" ");
    return /\b(?:logo|banner|sponsor|advert(?:isement)?|promo(?:tion)?|avatar|watermark)\b/i.test(value)||
      /\b(?:read|watch)\s+(?:manga|manhwa|webtoon|comics?)\s+online\b/i.test(value)||
      /\b(?:manga|manhwa|webtoon|comics?)\s+online\s+(?:free|for\s+free)\b/i.test(value);
  }
  function snapshot(extra) {
    const items = [], warnings = [...extra];
    let secondary=false,parts=[],previous=null;
    const targets=[];
    const emit=(item,target)=>{
      const ref=items.length;items.push({...item,ref});targets.push({type:item.type,source:item.type==="text"?item.text:item.src,...target});
    };
    let buffer = "", lastLang = "", level = 0, count = 0;
    const block = new Set("ADDRESS ARTICLE ASIDE BLOCKQUOTE CAPTION DD DIV DL DT FIGCAPTION FIGURE FOOTER H1 H2 H3 H4 H5 H6 HEADER LI MAIN NAV OL P PRE SECTION TABLE TD TH TR UL".split(" "));
    const skip = new Set("SCRIPT STYLE NOSCRIPT TEMPLATE SVG FORM INPUT TEXTAREA SELECT VIDEO AUDIO HEAD CANVAS IFRAME".split(" "));
    function flush() {
      const v = buffer.replace(/\s+/g, " ").trim();
      if(v)emit({type:"text",text:v,lang:lastLang,level,secondary},{parts});
      buffer="";parts=[];
    }
    const story=document.querySelector(".reading-content, .read-content, #chapter-images, #comic_view_area, #comic_view, #toonLayer, #sectionContWide, .wt_viewer, .viewer_img, .chapter-content, .reader-area, .comic-reader")||
      document.querySelector("article, main");
    const viewport=Math.max(1,document.documentElement.clientWidth);
    function visit(node, hint = "", heading = 0, peripheral = false) {
      if (node.nodeType === 3) {
        if (lastLang !== hint || heading !== level || secondary!==peripheral)flush();
        secondary=peripheral;
        lastLang = hint;
        level = heading;
        const original=node.nodeValue||"";
        buffer+=original;parts.push({node,original,value:original});
        return;
      }
      if (node.nodeType !== 1)return;
      const t = node.tagName;
      if (t === "CANVAS" || t === "IFRAME") {
        if (!warnings.includes("Embedded frames and canvas content are outside this reader view."))warnings.push("Embedded frames and canvas content are outside this reader view.");
      }
      if (skip.has(t) || node.hidden || node.isContentEditable || node.getAttribute("aria-hidden") === "true"||
          node.matches?.("#toonLayer .viewerGnb,[contenteditable]:not([contenteditable=false i]),[role=textbox i],[role=searchbox i]"))return;
      const style = getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden")return;
      const outside=peripheral||["NAV","FOOTER","ASIDE"].includes(t)||!!(story&&!story.contains(node)&&!node.contains(story));
      if (t === "IMG") {
        flush();
        if (node.naturalWidth && node.naturalHeight && Math.min(node.naturalWidth, node.naturalHeight) <= 2 && !node.dataset.src)return;
        const set = (node.dataset.srcset || node.srcset || "").split(",").pop().trim().split(/\s+/)[0];
        const deferred = [node.dataset.original, node.dataset.src, node.dataset.lazySrc, node.dataset.url];
        const loaded = node.complete && node.naturalWidth > 2 && node.naturalHeight > 2;
        const responsive = node.srcset || node.parentElement?.tagName === "PICTURE";
        const current = loaded && (responsive || !deferred.some(Boolean)) ? node.currentSrc : "";
        const values = [current, ...deferred, set, node.currentSrc, node.getAttribute("src")];
        let src = "";
        for (const v of values) {
          if (v && (src = http(document.baseURI, v)))break;
        }
        if (!src) return;
        const r=node.getBoundingClientRect(),root=story?.getBoundingClientRect();
        const contentWidth=root&&root.width>0?Math.min(root.width,viewport):viewport;
        const height=node.naturalHeight||Number(node.getAttribute("height"))||0;
        const width=node.naturalWidth||Number(node.getAttribute("width"))||0;
        const artSize=width>=140&&height>=190||r.width>=120&&r.height>=190;
        const marked=/(?:^|[ _-])(?:logo|banner|sponsor|advert|advertisement|avatar)(?:$|[ _-])/i.test([node.className,node.alt,node.id].join(" "));
        const promotion=promotionalImage(src,node.className,node.alt,node.id);
        const bodyArt=!outside&&artSize&&!marked&&!promotion;
        const layout=bodyArt&&r.width>0&&r.height>0&&contentWidth>0?{
          width:Math.max(.1,Math.min(1,r.width/contentWidth)),
          offset:Math.max(0,Math.min(1-r.width/contentWidth,(r.left-(root?.left||0))/contentWidth)),
          gap:previous&&r.top>=previous.bottom&&Math.abs(previous.left-r.left)<contentWidth*.14?
            Math.min(1,(r.top-previous.bottom)/contentWidth):0,
        }:null;
        if(bodyArt&&layout)previous=r;
        emit({type:"image",src,width,height,layout,secondary:outside||marked||promotion,promotion,lang:node.lang||hint,alt:(node.alt||"").slice(0,300)},{node});
        return;
      }
      if (block.has(t) || t === "BR")flush();
      for (const child of node.childNodes) {
        visit(child, node.getAttribute("lang") || hint, /^H[1-6]$/.test(t) ? 1 : heading,outside);
        if (++count > 220000)throw Error("The page is too large. Open a single chapter.");
      }
      if (block.has(t))flush();
    }
    visit(document.body, document.documentElement.lang || "");
    flush();
    window.__panelFerryAdPolicy?.transcripts?.(document,location,document.documentElement.lang,items);
    const policy=window.__panelFerryClean&&window.__panelFerryAdPolicy;
    function validNext(link){
      if(!link.getAttribute("href"))return false;
      try{
        const destination=new URL(link.href);
        if(destination.href.split("#")[0]===location.href.split("#")[0]||destination.username||destination.password)return false;
        if(!policy)return destination.origin===location.origin;
        return policy.samePublisher(destination,location)&&!policy.adURL(destination)&&!link.closest(policy.slots);
      }catch{return false;}
    }
    let next=Array.from(document.querySelectorAll("a[rel~=next],link[rel~=next]")).find(validNext);
    if (!next) {
      const labels = new Set(["next", "next chapter", "next page", "next episode", "siguiente", "capítulo siguiente", "capitulo siguiente", "siguiente capítulo", "siguiente capitulo", "página siguiente", "следующая глава", "следующая страница", "次の話", "次のページ", "次へ", "次話", "次のエピソード", "다음 화", "다음화", "다음 페이지", "다음 회차", "다음편", "下一話", "下一话", "下一章", "下一页", "下一頁"]);
      next = Array.from(document.querySelectorAll("a[href]")).find(a => labels.has((a.getAttribute("aria-label") || a.title || a.textContent ||
      "").trim().toLowerCase().replace(/^[ ›»→➜]+|[ ›»→➜]+$/g, ""))&&validNext(a));
    }
    if (items.length > 4000 || JSON.stringify(items).length > 1200000)throw Error("The page is too large. Open a single chapter.");
    if(window.__panelFerryLayout)window.__panelFerryLayout.register(targets);
    const publisherTitle=document.querySelector('meta[property="og:title"]')?.content?.trim();
    const comicTitle=document.querySelector("#toonLayer")&&publisherTitle?.slice(0,200);
    return {
      url:location.href,title:comicTitle||document.title.slice(0,200),publisherTitle:publisherTitle?.slice(0,200),lang:document.documentElement.lang||"",items,next:next?.href||"",warnings,layoutVersion:1
    };
  }
  (async() => {
    try {
      const notes = [];
      document.querySelectorAll("img[loading=lazy]").forEach(i => i.loading = "eager");
      // Static chapters already declare every panel. Only a scripted publisher
      // can insert additional rows as the viewport advances.
      if (document.scripts?.length || document.querySelector("[onscroll],[onload]")) {
        const top = window.scrollY, left = window.scrollX;
        let p = 0, prev = -1;
        try {
          await sleep(450);
          const deadline=performance.now()+4900;
          while (performance.now()<deadline) {
            const bottom = Math.max(0, document.documentElement.scrollHeight-innerHeight);
            if (p >= bottom && bottom === prev)break;
            prev = bottom;
            p = Math.min(bottom, p + Math.max(innerHeight * .86, 200));
            window.scrollTo({top:p, behavior:"instant"});
            await sleep(78);
          }
          if(p<document.documentElement.scrollHeight-innerHeight-2)
            notes.push("This long page may still have content that loads only when scrolled. A direct chapter or image link can give a more complete import.");
        } finally {
          window.scrollTo({top, left, behavior:"instant"});
          await sleep(100);
        }
      } else if (Array.from(document.images||[]).some(img=>!img.complete)) {
        await sleep(400);
      }
      window.__panelFerryClean?.clean();
      const hiddenAds=window.__panelFerryClean?.hidden||0;
      if(hiddenAds)notes.push("Filtered "+hiddenAds+" identified advertising elements.");
      window[key] = {ready : true, value : snapshot(notes)};
    } catch (e) {
      window[key] = {ready : true, error : String(e.message || "This page could not be captured.")};
    }
  })();
})();
