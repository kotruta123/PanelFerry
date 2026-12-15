import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {chrome,openChromium} from "./chromium.mjs";

// Exercise the installed web app's notification target with and without a reader window.
const scope="https://reader.example/app/",events={},opened=[],windows=[];
const worker={
  registration:{scope},addEventListener:(name,fn)=>events[name]=fn,
  clients:{matchAll:async()=>windows,openWindow:url=>opened.push(url)}
};
runInNewContext(readFileSync(new URL("../web/offline-worker.js",import.meta.url),"utf8"),
  {self:worker,version:"fixture",assets:[],URL});
function notificationClick(action){
  return new Promise(resolve=>events.notificationclick({notification:{data:{action},close(){}},waitUntil:resolve}));
}
await notificationClick("updates");
await notificationClick();
assert.deepEqual(opened,[scope+"#updates",scope]);
windows.push({url:scope+"other.html"},{url:scope+"index.html",focus:async()=>opened.push("focus"),postMessage:data=>opened.push(data.type)});
await notificationClick("updates");
assert.deepEqual(opened.slice(2),["focus","ferry-updates"]);

if(!chrome){
  console.log("Set CHROME_PATH to run the chapter follow regression.");
  process.exit(0);
}

const reader=new URL("../reader/",import.meta.url);
const scripts=["publisher-policy","web-bridge","reading-data","sources","catalog","releases","library"]
  .map(file=>readFileSync(new URL(file+".js",reader),"utf8")).join("\n");
const browser=await openChromium(new URL("sources.js",reader).href);
try{
  await browser.until("document.readyState==='complete' && location.pathname.endsWith('/sources.js')");
  await browser.evaluate(scripts);
  const {evaluate}=browser;
  await evaluate(String.raw`
    const docs=new Map(),requests=[],sync=[],updates=[];
    const FerryDevice={call:async(kind,{op,url})=>{
      if(kind!=="catalog"||op!=="fetch")throw Error("Unexpected request");
      requests.push(url);
      return {url,body:docs.get(url)};
    }};
    const FerryAccount={queue:(key,on)=>sync.push([key,on])};
    const cat=FerryCatalog;
    cat.onUpdate((t,rows)=>updates.push([t.title,rows.map(r=>r.name)]));
    const naver={url:"https://comic.naver.com/webtoon/detail?titleId=821597&no=123&week=mon",publisherTitle:"괴력 난신 - 123화. 인생(？) 역전"};
    const naverId="https://comic.naver.com/webtoon/list?titleId=821597";
    const article="https://comic.naver.com/api/article/list?titleId=821597&page=1";
    function episodes(...numbers){
      docs.set(article,JSON.stringify({titleId:821597,articleList:numbers.map(no=>({no,subtitle:no+"화",charge:no===130}))}));
    }
    episodes(130,123,122);
  `);
  assert.equal(await evaluate("cat.canFollow({url:naver.url,local:true})||cat.canFollow({url:'https://localhost/a'})||cat.canFollow({url:'panelferry:sample'})"),false);
  assert.equal(await evaluate("cat.toggleWebsite(naver)"),true);
  assert.equal(await evaluate("cat.title(naverId).title"),"괴력 난신");
  assert.deepEqual(await evaluate("cat.cached(cat.title(naverId)).then(c=>c.rows.map(r=>r.number))"),[123,122]);
  assert.deepEqual(await evaluate("updates"),[]);
  assert.deepEqual(await evaluate("sync"),[]);
  assert.deepEqual(await evaluate("episodes(130,125,124,123); Promise.all([cat.updateFollowed(true),cat.updateFollowed(true)])"),[0,0]);
  assert.deepEqual(await evaluate("updates"),[["괴력 난신",["125화","124화"]]]);
  assert.equal(await evaluate("requests.length"),2);
  assert.equal(await evaluate("cat.isFollowing({url:'https://m.comic.naver.com/webtoon/detail?titleId=821597&no=124'})"),true);
  await evaluate("cat.markWebsite({url:'https://comic.naver.com/webtoon/detail?titleId=821597&no=124'})");
  assert.equal(await evaluate("cat.state.follows[naverId].news.length"),1);
  assert.equal(await evaluate("FerryLibrary.context(naverId,naver.url).then(c=>c.chapter)"),"123화");
  await evaluate("episodes(124,123,122); cat.updateFollowed(true)");
  await evaluate("episodes(125,124,123); cat.updateFollowed(true)");
  assert.equal(await evaluate("updates.length"),1);
  assert.equal(await evaluate("docs.delete(article); cat.updateFollowed(true)"),1);
  assert.equal(await evaluate("cat.cached(cat.title(naverId)).then(c=>c.rows.length)"),4);
  await evaluate("episodes(128,127,126); cat.updateFollowed(true)");
  assert.deepEqual(await evaluate("updates[1]"),["괴력 난신",["128화","127화","126화"]]);
  await evaluate(String.raw`
    document.body.innerHTML="<main></main>";
    FerryLibrary.updates();
    FerryLibrary.show(document.querySelector("main"),{});
  `);
  await browser.until("document.querySelector('.catalog-badge')?.textContent==='4 new'");
  await evaluate("document.querySelector('.catalog-title').click()");
  await browser.until("document.querySelector('.catalog-chapter strong')?.textContent==='128화'");
  await evaluate(`
    const search=document.querySelector("#catalogChapterSearch");
    search.value="126";
    search.dispatchEvent(new Event("input",{bubbles:true}));
  `);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.catalog-chapter'),b=>[b.querySelector('strong').textContent,b.dataset.key])"),
    [["126화","2"]],"Chapter filtering keeps the publisher’s original row index.");
  await evaluate("document.querySelector('[data-lib=mark]').click()");
  assert.equal(await evaluate("FerryLibrary.totalNews()"),3);
  assert.equal(await evaluate("!!cat.state.read[cat.chapterURL(naver.url.replace('no=123','no=126'))]"),true);
  assert.equal(await evaluate("cat.toggleWebsite(naver)"),false);
  assert.equal(await evaluate("cat.isFollowing(naver)"),false);

  await evaluate(String.raw`
    const list="https://www.webtoons.com/en/fantasy/tower-of-god/list?title_no=95";
    const viewer="https://m.webtoons.com/en/fantasy/tower-of-god/ep-4/viewer?title_no=95&episode_no=4";
    docs.set(list,'<a href="'+viewer+'"><span class="subj">Episode 4</span></a>');
    cat.toggleWebsite({url:viewer});
  `);
  assert.deepEqual(await evaluate("sync"),[["follow:https://www.webtoons.com/en/fantasy/tower-of-god/list?title_no=95",true]]);
  assert.equal(await evaluate("cat.isFollowing({url:list})"),true);
  await evaluate("cat.toggleWebsite({url:list})");

  await evaluate(String.raw`
    const story="https://comic.example/manga/story",chapter=story+"/chapter-4";
    function chapters(...numbers){
      const options=numbers.map(n=>'<option data-c="chapter-'+n+'">Chapter '+n+'</option>').join("");
      docs.set(chapter,'<h1>Story - Chapter 4</h1><a href="/manga/other/chapter-8">Chapter 8</a>'+
        '<a href="https://ads.example/manga/story/chapter-9">Chapter 9</a><select>'+options+'</select>');
    }
    chapters(2,3,4);
    cat.toggleWebsite({url:chapter});
  `);
  assert.equal(await evaluate("cat.isFollowing({url:story+'/chapter-2'})"),true);
  assert.equal(await evaluate("cat.title(story).title"),"Story");
  assert.deepEqual(await evaluate("cat.cached(cat.title(story)).then(c=>c.rows.map(r=>r.number))"),[4,3,2]);
  await evaluate("chapters(5,4,3); cat.updateFollowed(true)");
  assert.deepEqual(await evaluate("updates[2]"),["Story",["Chapter 5"]]);
  assert.equal(await evaluate("JSON.parse(localStorage.FerryCatalog22).follows[story].news[0]"),"https://comic.example/manga/story/chapter-5");

  await evaluate(String.raw`
    const feed="https://other.example/atom.xml",series="https://other.example/read";
    docs.set(series,'<link rel="alternate" type="application/atom+xml" href="/atom.xml">');
    function atom(...numbers){
      const entries=numbers.map(n=>'<entry><title>Capítulo '+n+'</title><link href="/page/'+n+'"/></entry>').join("");
      docs.set(feed,'<feed xmlns="http://www.w3.org/2005/Atom"><title>Historia</title>'+entries+'</feed>');
    }
    atom(2,1);
    cat.addFeed(series);
  `);
  assert.equal(await evaluate("cat.isFollowing({url:series})"),true);
  assert.equal(await evaluate("cat.isFollowing({url:'https://other.example/page/1'})"),true);
  await evaluate("atom(3,2,1); cat.updateFollowed(true)");
  assert.deepEqual(await evaluate("updates[3]"),["Historia",["Capítulo 3"]]);
  assert.equal(await evaluate("cat.addFeed(feed).then(t=>t.id)"),"https://other.example/atom.xml");
  assert.equal(await evaluate("Object.keys(cat.state.follows).length"),2);
  assert.equal(await evaluate("sync.length"),2);
  await evaluate("cat.addFeed(feed,{url:'https://old.example/chapter/1'})");
  assert.equal(await evaluate("cat.isFollowing({url:'https://old.example/chapter/1'})"),true);
  await evaluate(String.raw`
    const book="https://comic.example/manga/second",read=book+"/chapter-4/";
    docs.set(read,'<a href="../chapter-3/">Previous</a><a href="../chapter-5/">Next</a>');
    docs.set(book,'<h1>Segundo</h1><a href="/manga/second/chapter-7/">Capítulo 7</a>');
    cat.toggleWebsite({url:read});
  `);
  assert.equal(await evaluate("cat.title(book).url"),"https://comic.example/manga/second");
  assert.equal(await evaluate("cat.cached(cat.title(book)).then(c=>c.rows[0].name)"),"Capítulo 7");
  await evaluate("cat.toggleWebsite({url:read})");
  await evaluate(String.raw`
    const comic="https://comic.example/manga/moon";
    docs.set(comic,'<h1>月</h1><a href="/manga/moon/第2话">第2话</a><a href="/manga/moon/第3话">第3话</a>');
    cat.addFeed(comic);
  `);
  assert.equal(await evaluate("cat.isFollowing({url:comic+'/第1话'})"),true);
  assert.deepEqual(await evaluate("cat.cached(cat.title(comic)).then(c=>c.rows.map(r=>r.name))"),["第3话","第2话"]);
  await evaluate("cat.toggleWebsite({url:comic})");
  assert.match(await evaluate("docs.set('https://none.example/','<p>Title</p>'); cat.addFeed('https://none.example/').catch(e=>e.message)"),/No chapter list/);
  assert.equal(await evaluate("Object.keys(cat.state.follows).length"),2);
  console.log("Saved website follows, chapter notifications, library updates and account sync boundaries passed.");
}finally{
  await browser.close();
}
