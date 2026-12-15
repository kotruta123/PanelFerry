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
  window.__panelFerryAdPolicy=Object.freeze({story,reader,slots,overlays,adURL,protectsContent,promotional,samePublisher});
})();
