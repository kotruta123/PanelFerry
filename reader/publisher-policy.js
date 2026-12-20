/* Shared by the inert HTML importer and the separate mobile publisher views. */
(() => {
  "use strict";
  if(window.__panelFerryAdPolicy)return;
  const story=".reading-content,.read-content,#chapter-images,#comic_view_area,#comic_view,#toonLayer,"+
    "#sectionContWide,.wt_viewer,.viewer_img,.chapter-content,.reader-area,.comic-reader";
  const reader=story+",article,main,[data-panel-ferry-overlay]";
  const slots=[
    "ins.adsbygoogle","[data-ad-slot]","[data-ad-client]","[data-ad-format]","[data-google-query-id]",
    "[data-ad-zone]","[data-ad-unit]","[data-ad-placement]","[data-advertisement]","[data-ez-name^=ad_]",
    "[id^=google_ads_]","[id^=div-gpt-ad]","[aria-label='Advertisement' i]","[aria-label='Реклама' i]",
    ".ad-banner",".ad-overlay",".ad-container",".ad-slot",".ad-wrapper",".ad-popup",".popup-ad",
    ".adsbygoogle",".ads-container",".advertisement",".advertising-banner",".sponsored-banner",
    ".sticky-ad",".floating-ad",".interstitial-ad",".ad-placeholder",".exo-native-widget",
    "[id^=ad-overlay]","[id^=inpage-push]","[id^=adnxs-]","[id^=ad-slot-]","[id^=ad-container-]",
    "[id^=popunder-]","[data-popunder]","[data-popup-ad]","[id^=popup-ad-]",
    "iframe[title*='advertisement' i]","iframe[title='advertising' i]"
  ].join(",");
  const overlays="dialog,[role=dialog],[aria-modal=true],[class*='toast' i],[id*='toast' i],"+
    "[class*='popup' i],[id*='popup' i],[class*='modal' i],[class*='overlay' i],"+
    "[class*='push' i],[id*='push' i],[class*='notif' i],[style*='fixed' i]";
  const protectedContent=reader+",nav,form,[role=navigation],[role=menu],.viewerGnb,.chapter-nav,"+
    "[id*='consent' i],[class*='consent' i],[id*='cookie' i],[class*='cookie' i],[id^='onetrust-']";
  const adText=/\b(?:join\s+instacams|cam\s+to\s+cam\s+now|create\s+your\s+ai\s+girl|your\s+ai\s+slut\s+is\s+waiting|fit\s+hotties\s+gets\s+crazy|sponsored\s+(?:ad|content)|advertisement|claim\s+your\s+(?:free\s+)?bonus|play\s+(?:online\s+)?casino|hot\s+singles\s+near\s+you|allow\s+(?:push\s+)?notifications\s+to\s+continue)\b|^(?:реклама|рекламное\s+объявление|publicidad|広告|광고|广告|廣告)(?:$|[\s:·×])/iu;
  const adHosts=/(?:^|\.)(?:adnxs\.com|adsco\.re|adsterra\.com|ad-maven\.com|clickadu\.com|doubleclick\.net|exoclick\.com|exosrv\.com|googleadservices\.com|googlesyndication\.com|instacams\.com|juicyads\.com|mgid\.com|onclicka\.com|popads\.net|popcash\.net|propellerads\.com|trafficjunky\.net|trafficstars\.com)$/i;
  const adPath=/^\/(?:ads|adserver|adverts|advertisement|adclick|popunder|popcash)(?:\/|\.php$|$)/i;
  function adURL(url){
    return adHosts.test(url.hostname.replace(/\.$/,"")) || adPath.test(url.pathname);
  }
  function protectsContent(el){
    return el.matches(protectedContent)||el.querySelector(protectedContent)||el.shadowRoot?.querySelector(protectedContent);
  }
  function promotional(el){
    const label=el.getAttribute("aria-label")||el.getAttribute("title")||"";
    if(adText.test(label))return true;
    const text=el.textContent||"";
    if(text.length>900)return false;
    const copy=el.childElementCount?Array.from(el.childNodes,node=>node.textContent).join(" "):text;
    return adText.test(copy.trim())&&!/(?:cookies?|privacy choices|age verification|условия использования)/iu.test(copy);
  }
  function samePublisher(a,b){
    const site=url=>url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./,"");
    return a.protocol===b.protocol&&a.port===b.port&&site(a)===site(b);
  }
  // Older xkcd pages provide speaker-labelled dialogue as plain text.
  // Bind it to the one canonical comic image. Never import the hidden
  // description, title text, or unlabelled prose as speech.
  function comicDialogue(root,page,lang,items){
    const english=value=>!value||/^en(?:[-_]|$)/i.test(value);
    if(page.protocol!=="https:"||page.port||page.username||page.password||
      !/^\/\d+\/?$/.test(page.pathname)||!english(lang))return;
    const transcripts=root.querySelectorAll("#transcript"),images=root.querySelectorAll("#comic img");
    if(transcripts.length!==1||images.length!==1||root.querySelectorAll("#comic").length!==1)return;
    const block=transcripts[0],image=images[0];
    if(block.tagName!=="DIV"||block.childElementCount||block.closest("form,aside,nav,footer,[contenteditable],[role=textbox]")||
      !english(block.closest("[lang]")?.lang)||!english(image.closest("[lang]")?.lang))return;
    const raw=block.textContent;
    if(!raw||raw.length>16384)return;
    let src;
    try{src=new URL(image.getAttribute("src"),page);}catch{return;}
    if(src.origin!=="https://imgs.xkcd.com"||src.username||src.password||!/^\/comics\/[^/]+\.(?:png|jpe?g|gif)$/i.test(src.pathname))return;
    const versions=new Set([src.href]);
    for(const option of (image.getAttribute("srcset")||"").split(",")){
      const match=/^(\S+)\s+2x$/i.exec(option.trim());
      if(!match)continue;
      try{
        const high=new URL(match[1],page);
        if(high.href===src.href.replace(/(\.[a-z]+)$/i,"_2x$1"))versions.add(high.href);
      }catch{}
    }
    const matching=items.filter(it=>it.type==="image"&&versions.has(it.src)&&english(it.lang)&&english(it.artLang));
    if(matching.length!==1)return;
    const lines=[];
    // Remove whole multi-line notes before splitting, including speaker-like
    // strings inside them. Reject broken markup and oversized entries.
    const body=raw.replace(/\[\[[\s\S]*?\]\]|\{\{[\s\S]*?\}\}/gu,"\n")
      // Some early transcripts contain UTF-8 punctuation decoded as Latin-1.
      .replace(/\u00e2\u0080([\u0090-\u009f])/gu,(_,c)=>String.fromCharCode(0x2000+c.charCodeAt(0)-0x80));
    if(/\[\[|\]\]|\{\{|\}\}/u.test(body))return;
    for(const row of body.split(/\r?\n/u)){
      const pair=/^([A-Z][\w .'’-]{0,38}):\s+(.{1,512})$/u.exec(row.trim());
      if(!pair||/^(?:title|alt[- ]?text|caption|description|scene|credits?|transcript|note|url|source|panel\b.*)$/iu.test(pair[1]))continue;
      const text=pair[2].trim();
      if(!/\p{L}/u.test(text)||/https?:\/\/|[<>{}]/iu.test(text))continue;
      lines.push({text,sound:/^(?:sfx|sounds?|sound effects?)$/iu.test(pair[1])});
      if(lines.length===48)break;
    }
    if(lines.length)matching[0].transcript=lines;
  }
  // The publisher's accessible edition is page-indexed, not image-indexed:
  // covers, empty pages and the credits panel must not shift later dialogue.
  function transcripts(root,page,lang,items){
    if(/^(?:www\.)?xkcd\.com$/.test(page.hostname))return comicDialogue(root,page,lang,items);
    const approved=url=>url.protocol==="https:"&&!url.port&&!url.username&&!url.password&&
      /^(?:www\.)?peppercarrot\.com$/.test(url.hostname);
    if(!approved(page))return;
    const route=/^\/([a-z]{2})\/webcomic\/(ep(\d{2,3})_[a-zA-Z0-9_-]+)\.html$/.exec(page.pathname);
    if(!route)return;
    const [,edition,chapter,number]=route;
    const labels={en:"Transcript",es:"Transcripción",fr:"Transcription",de:"Transkription",it:"Trascrizione",
      pt:"Transcript",ru:"Транскрипция",ja:"トランスクリプト",cn:"文字稿",kr:"Transcript"};
    const expected=({cn:"zh",kr:"ko"})[edition]||edition;
    const matches=value=>!value||[expected,edition].includes(value.toLowerCase().split(/[-_]/)[0]);
    if(!labels[edition]||!matches(lang))return;
    const summaries=root.querySelectorAll("details > summary.webcomic-details");
    if(summaries.length!==1||summaries[0].textContent.trim()!==labels[edition])return;
    const details=summaries[0].parentElement;
    if(!matches(details.closest("[lang]")?.lang)||details.closest("aside,footer,nav,[hidden],[aria-hidden=true]"))return;
    const editable="form,textarea,select,[contenteditable]:not([contenteditable=false i]),[role=textbox i],[role=searchbox i]";
    if(details.closest(editable)||details.querySelector(editable))return;
    const credits=/^(?:credits?|créditos?|crédits|crediti|impressum|title|titre|titel|título|titolo|титры|авторы|クレジット|制作人员|制作人員|크레딧)$/iu;
    const sound=/^(?:sounds?|sound effects?|sfx|sonidos?|sons?|som|suono|geräusch|звук|効果音|音效|효과음|소리)$/iu;
    const pages=new Map();
    for(const heading of details.children){
      if(heading.tagName!=="H2"||!matches(heading.lang)||heading.matches("[hidden],[aria-hidden=true]"))continue;
      const label=heading.textContent.trim();
      if(!/^(?:(?:Page|Página|Seite|Страница)\s+\d{1,2}|第\s*\d{1,2}\s*页|\d{1,2}\s*(?:ページ|페이지))$/iu.test(label))continue;
      const index=Number(label.match(/\d+/)[0]);
      if(!index)continue;
      if(pages.has(index))return;
      const list=heading.nextElementSibling;
      if(!list||list.tagName!=="DL"||list.childElementCount>128||!matches(list.lang)||list.matches("[hidden],[aria-hidden=true]"))continue;
      const lines=[];
      let role="",length=0;
      for(const row of list.children){
        if(row.tagName==="DT"){
          role=row.textContent.trim().replace(/[:：]$/u,"");
          if(!matches(row.lang)||row.matches("[hidden],[aria-hidden=true]")||credits.test(role)||role.length>80)role="";
        }else if(role&&row.tagName==="DD"&&matches(row.lang)){
          if(row.querySelector(":not(b,strong,em,i,br),[hidden],[aria-hidden=true]")||row.matches("[hidden],[aria-hidden=true]"))continue;
          const text=Array.from(row.childNodes,n=>n.nodeName==="BR"?" ":n.nodeType===8?"":n.textContent).join("").replace(/\s+/gu," ").trim();
          if(!text||text.length>512)continue;
          length+=text.length;
          if(lines.length===48||length>8192)break;
          lines.push({text,sound:sound.test(role)});
        }
      }
      if(lines.length)pages.set(index,lines);
    }
    if(!pages.size)return;
    let remaining=48000;
    for(const item of items){
      if(item.type!=="image"||!item.src||!matches(item.lang)||!matches(item.artLang))continue;
      let src;
      try{src=new URL(item.src,page);}catch{continue;}
      const file=/^\/0_sources\/([^/]+)\/(?:low|hi|high)-res\/([a-z]{2})_Pepper-and-Carrot_by-David-Revoy_E(\d{2,3})P(\d{2})\.jpg$/.exec(src.pathname);
      if(!approved(src)||!file||file[1]!==chapter||file[2]!==edition||file[3]!==number)continue;
      const lines=pages.get(Number(file[4]));
      if(lines){
        remaining-=JSON.stringify(lines).length;
        if(remaining<0)break;
        item.transcript=lines;
      }
    }
  }
  window.__panelFerryAdPolicy=Object.freeze({story,reader,slots,overlays,adURL,protectsContent,promotional,samePublisher,transcripts});
})();
