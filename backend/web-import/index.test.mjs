import assert from "node:assert/strict";
import {test} from "node:test";
import {importRequest} from "./index.mjs";

const app="https://kotruta123.github.io";
const endpoint="https://panelferry-web-import.test";
const env={READER_ORIGINS:app};
const publisher="https://www.peppercarrot.com/en/webcomic/chapter.html";
const chapter=(url=publisher,origin=app)=>new Request(endpoint+"/v1/source?url="+encodeURIComponent(url),{headers:{Origin:origin}});
const image=(url,page=publisher)=>new Request(endpoint+"/v1/image?"+new URLSearchParams({url,page}),{headers:{Origin:app}});
const response=(text,type="text/html")=>new Response(text,{headers:{"Content-Type":type}});

test("only explicit reader origins and publisher destinations can make upstream requests",async()=>{
  const unexpected=()=>assert.fail("Unsupported route contacted an upstream server");
  for(const url of ["https://example.org/a","http://www.peppercarrot.com/","https://127.0.0.1/a",
    "https://www.peppercarrot.com:444/a","https://www.peppercarrot.com.example.org/a",
    "https://cdn01.invalid.example/online/6083/15/1.jpg",
    "https://www.peppercarrot.com./a","https://reader@www.peppercarrot.com/a",
    "https://comic.naver.com/api/unrelated"]) {
    assert.ok([400,403].includes((await importRequest(chapter(url),env,unexpected)).status),url);
  }
  assert.equal((await importRequest(chapter(publisher,"https://other.github.io"),env,unexpected)).status,403);
  assert.equal((await importRequest(image("https://imgs.xkcd.com/other.png"),env,unexpected)).status,403);
  assert.equal((await importRequest(image("https://comic.naver.com/api/unrelated","https://comic.naver.com/webtoon/list"),env,unexpected)).status,403);
});

test("source text stays JSON and permission is rechecked after redirects",async()=>{
  const calls=[];
  const r=await importRequest(chapter(),env,async(url,options)=>{
    assert.equal(options.redirect,"manual");assert.equal(options.credentials,"omit");
    calls.push(url);
    if(calls.length===1)return new Response(null,{status:302,headers:{Location:"chapter-2.html"}});
    return response("<article><p>Readable text</p><script>doNotRun()</script></article>");
  });
  assert.deepEqual(calls,[publisher,"https://www.peppercarrot.com/en/webcomic/chapter-2.html"]);
  assert.equal(r.headers.get("access-control-allow-origin"),app);
  assert.match(r.headers.get("content-type"),/^application\/json/);
  assert.match(r.headers.get("x-content-type-options"),/nosniff/);
  assert.match((await r.json()).body,/<p>Readable text<\/p>/);
  let requests=0;
  const blocked=await importRequest(chapter(),env,async()=>{
    requests++; return new Response(null,{status:302,headers:{location:"https://elsewhere.example.com/"}});
  });
  assert.equal(blocked.status,403);assert.equal(requests,1);
});

test("approved image responses carry only the expected media type and bounded stream",async()=>{
  const png="https://imgs.xkcd.com/comics/example.png";
  const ok=await importRequest(image(png,"https://xkcd.com/1234/"),env,async(url,options)=>{
    assert.equal(url,png);assert.equal(options.headers.get("Referer"),"https://xkcd.com/");
    return response(new Uint8Array([137,80,78,71]),"image/png");
  });
  assert.equal(ok.headers.get("content-type"),"image/png");
  assert.equal(ok.headers.get("set-cookie"),null);
  assert.deepEqual(new Uint8Array(await ok.arrayBuffer()),new Uint8Array([137,80,78,71]));
  const mislabeled=await importRequest(image(png,"https://xkcd.com/1234/"),env,async()=>response("<script>"));
  assert.equal(mislabeled.status,415);
  const svg=await importRequest(image(png,"https://xkcd.com/1234/"),env,async()=>response("<svg/>","image/svg+xml"));
  assert.equal(svg.status,415);
  const largeBody=await importRequest(chapter(),env,async()=>response("a".repeat(1200001)));
  assert.equal(largeBody.status,413);
});

test("MangaDNA and MangaForFree chapters have separate media routes",async()=>{
  const dna="https://mangadna.com/manga/example/chapter-6";
  const mff="https://mangaforfree.com/manga/example/chapter-64-raw/";
  const dnaOnline="https://cdn01.mangadna.com/online/12/6/1-123.jpg";
  const dnaArchive="https://cdn33.mangadna.com/chapters/12/6/1-123.jpg";
  const mffMedia="https://mangaforfree.com/wp-content/uploads/WP-manga/data/manga_12ab/012abc/001.webp";
  const calls=[];
  const redirected=await importRequest(chapter(dna.replace("://","://www.")),env,async url=>{
    calls.push(url);
    return url===dna?response("<main>Chapter content</main>"):new Response(null,{status:301,headers:{location:dna}});
  });
  assert.deepEqual(calls,[dna.replace("://","://www."),dna]);
  assert.equal((await redirected.json()).url,dna);
  const html=await importRequest(chapter(mff),env,async url=>{
    assert.equal(url,mff);
    return response("<main>Chapter content</main>");
  });
  assert.equal(html.status,200);

  for(const [url,page,type] of [
    [dnaOnline,dna,"image/jpeg"],[dnaArchive,dna,"image/jpeg"],
    [mffMedia,mff,"image/webp"],[mffMedia.replace("://","://www."),mff,"image/webp"]
  ]){
    const result=await importRequest(image(url,page),env,async (source,options)=>{
      assert.equal(source,url);
      assert.equal(options.headers.get("Referer"),new URL(page).origin+"/");
      assert.equal(options.credentials,"omit");
      return response(new Uint8Array([1]),type);
    });
    assert.equal(result.status,200);
    assert.equal(result.headers.get("content-type"),type);
    assert.equal((await result.arrayBuffer()).byteLength,1);
  }

  const unexpected=()=>assert.fail("Unapproved chapter or media route reached an upstream server");
  for(const request of [
    chapter("https://mangadna.com/manga/example/"),
    chapter("https://mangaforfree.com/wp-admin/index.php"),
    image(dnaOnline.replace("cdn01","cdn02"),dna),
    image(dnaOnline.replace("/online/","/chapters/"),dna),
    image(dnaOnline.replace("/online/12/6/","/online/%2e%2e%2f"),dna),
    image(mffMedia.replace("/WP-manga/data",""),mff),
    image(dnaOnline,mff),
    image(mffMedia,dna)
  ])assert.equal((await importRequest(request,env,unexpected)).status,403);

  const crossPublisher=await importRequest(image(dnaOnline,dna),env,async source=>{
    assert.equal(source,dnaOnline);
    return new Response(null,{status:302,headers:{location:mffMedia}});
  });
  assert.equal(crossPublisher.status,403);
});
