import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {SignJWT, generateKeyPair, exportPKCS8} from "jose";
import {Membership, identity, membership} from "./index.mjs";
import {digest, interpret, packageName, Play} from "./play.mjs";
import {addMonths} from "./ledger.mjs";

const origin = "https://kotruta123.github.io";
const app = "https://appassets.androidplatform.net";
const owner = "admin@example.invalid";
const base = "https://example.invalid/v1/";
const reader = await digest("reader");
const alice = {reader, verified:true, admin:false, login:Date.now()};
const bob = {...alice, reader:await digest("bob")};
const admin = {...alice, reader:await digest("admin"), admin:true};
const receipt = "purchase_test_token";

function fixture(t, config={}) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const storage = {
    sql:{exec(sql, ...params) {
      if (sql.includes(";")) return db.exec(sql);
      const rows = db.prepare(sql).all(...params);
      return {toArray:() => rows};
    }},
    transactionSync(fn) {
      db.exec("BEGIN");
      try {
        const value = fn();
        db.exec("COMMIT");
        return value;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
  const ledger = new Membership({storage}, config);
  const env = {
    CORS_ORIGINS:[origin,app,"panelferry://app","null"].join(","), REDEMPTION_ORIGINS:[origin,app].join(","),
    MEMBERSHIP:{idFromName:v=>v, get:() => ({fetch:(url, req) => ledger.fetch(new Request(url, req))})}
  };
  async function send(user, input, status=200, site=origin) {
    const req = new Request(base + "membership", {
      method:"POST", headers:{origin:site, "content-type":"application/json"}, body:JSON.stringify(input)
    });
    const res = await membership(req, env, () => user);
    const out = await res.json();
    assert.equal(res.status, status, JSON.stringify(out));
    assert.match(res.headers.get("cache-control"), /no-store/);
    return out;
  }
  return {db, ledger, env, send};
}

function purchase(overrides={}) {
  return {
    subscriptionState:"SUBSCRIPTION_STATE_ACTIVE",
    lineItems:[{productId:"panel_ferry_plus_monthly", offerDetails:{basePlanId:"monthly"},
      autoRenewingPlan:{autoRenewEnabled:true}, expiryTime:new Date(Date.now()+86_400_000).toISOString()}],
    acknowledgementState:"ACKNOWLEDGEMENT_STATE_PENDING",
    externalAccountIdentifiers:{obfuscatedExternalAccountId:reader},
    ...overrides
  };
}

function playFixture(t) {
  const f = fixture(t);
  const receipts = new Map([[receipt, purchase()]]);
  const data = {lookup:0,ack:0};
  const play = new Play({});
  play.secret = crypto.getRandomValues(new Uint8Array(32));
  play.account = {};
  play.lookup = async token => {
    data.lookup++;
    return receipts.has(token) ? interpret(receipts.get(token), Date.now()) : null;
  };
  play.acknowledge = async token => {
    data.ack++;
    if (data.fail) throw Error("offline");
    receipts.get(token).acknowledgementState = "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED";
  };
  f.ledger.play = play;
  return {...f, receipts, data};
}

test("Firebase signature, project, verified email and configured owner are required for administrative privileges", async () => {
  const {publicKey, privateKey} = await generateKeyPair("RS256");
  const env = {FIREBASE_PROJECT:"test", ADMIN_EMAIL:owner, TESTER_EMAILS:"tester@example.invalid"};
  async function auth(overrides, project="test", config=env) {
    const token = await new SignJWT({email:owner, email_verified:true, auth_time:Math.floor(Date.now()/1000), ...overrides})
      .setSubject("reader").setAudience(project).setIssuer("https://securetoken.google.com/" + project)
      .setIssuedAt().setExpirationTime("1h").setProtectedHeader({alg:"RS256"}).sign(privateKey);
    return identity(new Request(base,{headers:{authorization:"Bearer " + token}}), config, publicKey);
  }
  assert.equal((await auth()).admin, true);
  assert.equal((await auth({email:"tester@example.invalid"})).tester, true);
  assert.equal((await auth({email:"tester@example.invalid", email_verified:false})).tester, false);
  assert.equal((await auth({email:"reader@example.invalid", admin:true})).admin, false);
  assert.equal((await auth({email_verified:false})).admin, false);
  assert.equal((await auth({}, "test", {FIREBASE_PROJECT:"test"})).admin, false);
  assert.equal(await auth({}, "wrong"), null);
  assert.equal(await auth({firebase:{tenant:"other"}}), null);
  assert.equal(await auth({auth_time:0}), null);
});

test("CORS, login, owner-only actions and request validation", async t => {
  const {send, env} = fixture(t);
  const res = await membership(new Request(base+"membership",{method:"OPTIONS",headers:{origin:app}}),env);
  assert.equal(res.status,204);
  assert.equal(res.headers.get("access-control-allow-origin"),app);
  await send(null,{op:"status"},401);
  await send(alice,{op:"status"},403,"https://other.invalid");
  await send(alice,{op:"check",chapter:"chapter"},400);
  await send(alice,{op:"admin",admin:true},403);
  await send(alice,{op:"create",months:1},403);
  await send(admin,{op:"create",months:2},400);
  await send(admin,{op:"create",months:1,requestId:"short"},400);
  await send({...alice,verified:false},{op:"redeem",code:"A"},403);
  for (const ios of ["null","panelferry://app"]) {
    await send(alice,{op:"status"},200,ios);
    await send(alice,{op:"redeem",code:"A"},403,ios);
  }
  await send(alice,{op:"notification",token:receipt},400);
  await send(alice,{op:"claim",chapter:"x".repeat(9000)},400);
  await send(alice,{op:"verify",token:receipt},503);
  assert.equal((await send(alice,{op:"status",plus:true})).billingReady,false);
  assert.equal((await send(admin,{op:"status"})).source,"admin");
});

test("Only a verified owner can pin a UID and neither a stale email nor a replacement UID inherits the role",async t=>{
  const {send,db,ledger}=fixture(t);
  const alternate={...alice,admin:true};
  assert.equal((await send({...alternate,verified:false},{op:"status"})).admin,false);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM owner").get().n,0);
  const plan=await send(admin,{op:"status"});
  assert.ok(plan.admin&&plan.deletionProtected);
  assert.equal(db.prepare("SELECT reader FROM owner").get().reader,admin.reader);
  const stale={...admin,admin:false,verified:false};
  const inactive=await send(stale,{op:"status"});
  assert.equal(inactive.admin,false);
  assert.equal(inactive.deletionProtected,true);
  for(const user of [admin,stale]){
    for(const op of ["protectDeletion","delete"])assert.equal((await send(user,{op},403)).code,"ADMIN_PROTECTED");
  }
  const replacement=await send(alternate,{op:"status"});
  assert.equal(replacement.admin,false);
  await send(alternate,{op:"admin"},403);
  await send(alternate,{op:"create",months:3},403);
  await send(alternate,{op:"block",accountId:admin.reader,reason:"spam"},403);
  const reopened=new Membership({storage:ledger.storage},{});
  assert.equal((await reopened.execute(alternate,{op:"status"})).admin,false);
  assert.equal((await reopened.execute(admin,{op:"status"})).admin,true);
});

test("An explicit UID hash only pins its verified match, including after server-side recovery",async t=>{
  const {send,db,ledger}=fixture(t,{ADMIN_UID_SHA256:admin.reader});
  const mismatch={...alice,admin:true};
  assert.equal((await send(mismatch,{op:"status"})).admin,false);
  assert.equal((await send({...admin,admin:false},{op:"status"})).deletionProtected,true);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM owner").get().n,0);
  assert.equal((await send(admin,{op:"status"})).admin,true);
  const broken=new Membership({storage:ledger.storage},{ADMIN_UID_SHA256:"invalid"});
  assert.equal((await broken.execute(admin,{op:"status"})).admin,false);
  const recovery=new Membership({storage:ledger.storage},{ADMIN_UID_SHA256:alice.reader});
  assert.equal((await recovery.execute(alice,{op:"status"})).admin,false);
  assert.equal((await recovery.execute(mismatch,{op:"status"})).admin,true);
  assert.equal(db.prepare("SELECT reader FROM owner").get().reader,alice.reader);
  const reopened=new Membership({storage:ledger.storage},{});
  assert.equal((await reopened.execute(admin,{op:"status"})).admin,false);
});

test("Moderation accepts existing reader digests and controlled reasons, hides account data and rejects self-blocks",async t=>{
  const {send}=fixture(t);
  await send(alice,{op:"status"});
  const block={op:"block",accountId:reader,reason:"rights"};
  for(const action of [{op:"readers"},block,{op:"unblock",accountId:reader}])await send(bob,action,403);
  await send(admin,{op:"readers",query:"example.invalid"},400);
  await send(admin,{op:"readers",query:"*"},400);
  await send(admin,{op:"readers",blockedOnly:"yes"},400);
  await send(admin,{...block,accountId:reader.slice(0,12)},400);
  await send(admin,{...block,reason:"free text"},400);
  await send(admin,{...block,accountId:bob.reader},404);
  assert.equal((await send(admin,{...block,accountId:admin.reader},403)).code,"ADMIN_PROTECTED");
  const result=await send(admin,{op:"readers",query:"  "+reader.slice(0,16).toUpperCase()+"  "});
  assert.equal(result.readers.length,1);
  const row=result.readers[0];
  assert.deepEqual(row,{accountId:reader,lastSeenAt:row.lastSeenAt,blocked:false,reason:"",blockedAt:0,admin:false});
  assert.ok(row.lastSeenAt>0&&row.lastSeenAt%900000===0);
  assert.equal((await send(admin,{op:"readers",query:admin.reader})).readers[0].admin,true);
  const moderation=await send(admin,{...block,blockedOnly:true});
  assert.equal(moderation.readers.length,1);
  const restricted=moderation.readers[0];
  assert.equal(restricted.reason,"rights");
  assert.ok(restricted.blocked&&restricted.blockedAt);
  assert.equal((await send(admin,{op:"admin"})).stats.blockedReaders,1);
  assert.equal((await send(admin,{...block,blockedOnly:true})).readers[0].blockedAt,restricted.blockedAt);
  await send(admin,{op:"unblock",accountId:reader});
  assert.deepEqual((await send(admin,{op:"unblock",accountId:reader,blockedOnly:true})).readers,[]);
  assert.equal((await send(admin,{op:"admin"})).stats.blockedReaders,0);
});

test("Restrictions survive cleanup and restarts, stop ongoing chapters, billing and codes, and allow deletion",async t=>{
  const {send,db,ledger,data}=playFixture(t);
  const chapter=await digest("existing");
  await send(alice,{op:"claim",chapter});
  await send(alice,{op:"verify",token:receipt});
  const {code}=await send(admin,{op:"create",months:1});
  const block={op:"block",accountId:reader,reason:"abuse"};
  await send(admin,block);
  const status=await send(alice,{op:"status"});
  assert.equal(status.source,"google");
  assert.equal(status.reason,"abuse");
  assert.ok(status.blocked&&status.renewing);
  assert.equal(status.allowed,false);
  assert.equal(status.plus,false);
  assert.equal(status.billingReady,false);
  assert.equal(status.remaining,0);
  for(const action of [{op:"claim",chapter},{op:"check",chapter},{op:"verify",token:receipt},{op:"redeem",code}]){
    assert.equal((await send(alice,action,403)).code,"BLOCKED");
  }
  assert.equal(data.lookup,1);
  assert.equal((await send(admin,{op:"admin"})).stats.availableCodes,1);
  const reopened=new Membership({storage:ledger.storage},{});
  assert.equal((await reopened.execute(alice,{op:"status"})).blocked,true);
  await send(admin,{op:"unblock",accountId:reader});
  assert.equal((await send(alice,{op:"check",chapter})).allowed,true);
  await send(admin,block);
  ledger.clean(Date.now()+91*86400000);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM readers").get().n,1);
  for(const op of ["protectDeletion","delete"])assert.equal((await send({...alice,login:0},{op},403)).code,"RECENT_LOGIN");
  for(let i=0;i<2;i++){
    assert.deepEqual(await send(alice,{op:"protectDeletion"}),{canDelete:true,accountId:reader});
    assert.deepEqual(await send(alice,{op:"delete"}),{deleted:true});
  }
  await send(alice,{op:"status"},401);
  assert.deepEqual((await send(admin,{op:"readers",query:reader})).readers,[]);
});

test("A block during a purchase lookup prevents storing or acknowledging the in-flight purchase",async t=>{
  const {send,ledger,db,data}=playFixture(t);
  const started=Promise.withResolvers(),resume=Promise.withResolvers();
  ledger.play.lookup=async()=>{
    started.resolve();
    await resume.promise;
    return interpret(purchase(),Date.now());
  };
  const pending=send(alice,{op:"verify",token:receipt},403);
  await started.promise;
  await send(admin,{op:"block",accountId:reader,reason:"fraud"});
  resume.resolve();
  assert.equal((await pending).code,"BLOCKED");
  assert.equal(data.ack,0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM subscriptions").get().n,0);
});

test("concurrent unique chapter claims cap at two, retries and authorizations remain idempotent", async t => {
  const {send} = fixture(t);
  const quota = await send(alice,{op:"status"});
  assert.equal(quota.remaining,2);
  assert.equal(quota.limit,2);
  const chapters = await Promise.all(["a","b","c","d"].map(digest));
  const outcomes = await Promise.all(chapters.map(chapter => send(alice, {op:"claim", chapter})));
  assert.equal(outcomes.filter(x=>x.allowed).length,2);
  for (const [i,chapter] of chapters.entries()) {
    assert.equal((await send(alice,{op:"check",chapter})).allowed, outcomes[i].allowed);
    assert.equal((await send(alice,{op:"claim",chapter})).allowed, outcomes[i].allowed);
    assert.equal((await send(admin,{op:"check",chapter})).allowed,true);
    assert.equal((await send(admin,{op:"claim",chapter})).allowed,true);
  }
  const guest = {...bob,verified:false};
  assert.equal((await send(guest,{op:"claim",chapter:chapters[2]})).remaining,1);
  const report = await send(admin,{op:"admin"});
  assert.equal(report.stats.chaptersToday,7);
  assert.equal(report.stats.readersToday,3);
});

test("one tester invite grants verified accounts cross-device access until rotation, with no gifts or admin rights", async t => {
  const code = "PF-T-12345678-ABCDEF00-12345678-ABCDEF00";
  const invite = await digest(code.replaceAll("-", ""));
  const {send,db,ledger} = fixture(t,{TESTER_INVITE_SHA256:invite});
  const redeem = {op:"redeem",code:code.toLowerCase()};
  await send({...alice,verified:false},redeem,403);
  await send(alice,redeem,403,"null");
  await send(alice,{...redeem,code:code+"a"},400);
  assert.equal((await send(alice,{op:"status",tester:true})).tester,false);
  for (const user of [alice,bob,alice]) {
    const plan = await send(user,redeem,200,app);
    assert.ok(plan.tester && plan.plus && !plan.admin && !plan.renewing);
    assert.equal(plan.source,"tester");
    assert.ok(!JSON.stringify(plan).includes(invite));
    await send(user,{op:"admin"},403);
    for (const i of [1,2,3]) {
      const chapter=await digest("test"+i);
      assert.equal((await send(user,{op:"claim",chapter})).allowed,true);
      assert.equal((await send(user,{op:"check",chapter})).tester,true);
    }
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM testers").get().n,2);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM gifts").get().n,0);
  assert.equal((await send({...alice,verified:false},{op:"status"})).tester,false);
  await send(admin,{op:"block",accountId:reader,reason:"abuse"});
  await send(alice,redeem,403);
  await send(alice,{op:"check",chapter:await digest("test1")},403);
  await send(alice,{op:"delete"});
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM testers").get().n,1);
  ledger.invite = await digest("replacement");
  assert.equal((await send(bob,{op:"status"})).source,"free");
  await send(bob,redeem,400);
  assert.equal((await send(bob,{op:"claim",chapter:await digest("test4")})).allowed,false);
  assert.equal((await send({...bob,tester:true},{op:"status"})).source,"tester");
  await fixture(t).send(bob,redeem,400);
});

test("configured testers receive unlimited reservations without a subscription", async t => {
  const {send} = fixture(t);
  const tester = {...alice, reader:await digest("tester"), tester:true};
  const status = await send(tester,{op:"status"});
  assert.equal(status.tester,true);
  assert.equal(status.plus,true);
  assert.equal(status.source,"tester");
  for (const name of ["one","two","three","four"]) {
    assert.equal((await send(tester,{op:"claim",chapter:await digest(name)})).allowed,true);
  }
});

test("day boundary is UTC and permits only a short finishing window on existing cloud checks", async t => {
  const {ledger} = fixture(t);
  const start = Date.UTC(2026,1,1);
  const chapter = await digest("a");
  assert.equal(ledger.daily(reader,false,start-1,{op:"claim",chapter}).remaining,1);
  assert.equal(ledger.daily(reader,false,start,{op:"status"}).remaining,2);
  assert.equal(ledger.daily(reader,false,start,{op:"check",chapter}).allowed,true);
  assert.equal(ledger.daily(reader,false,start+7_200_000,{op:"check",chapter}).allowed,false);
});

test("gift is single-use, hashed at rest, retryable by the same reader and extendable in calendar months", async t => {
  const {send,db} = fixture(t);
  const request = {op:"create",months:1,requestId:crypto.randomUUID()};
  const result = await send(admin, request);
  const {code} = result;
  assert.match(code, /^PF(-[A-Z2-9]{5}){5}$/);
  assert.equal(result.stats.availableCodes,1);
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM codes").all()).includes(code.replaceAll("-","")));
  assert.ok(!JSON.stringify((await send(admin,{op:"admin"}))).includes(code));
  await send(admin,request,409);
  const receive = {op:"redeem",code:code.toLowerCase()};
  const first = await send(alice,receive,200,app);
  assert.equal(first.source,"gift");
  assert.equal((await send(alice,receive)).expiresAt,first.expiresAt);
  await send(bob,receive,400);
  await send(admin,{op:"revoke",id:result.codes[0].id},409);
  const second = await send(admin,{op:"create",months:3});
  const longer = await send(alice,{op:"redeem",code:second.code});
  assert.equal(longer.expiresAt,addMonths(first.expiresAt,3));
  const third = await send(admin,{op:"create",months:6});
  const after = await send(admin,{op:"revoke",id:third.codes[0].id});
  assert.equal(after.stats.availableCodes,0);
  assert.equal(after.stats.redeemedCodes,2);
  await send(bob,{op:"redeem",code:third.code},400);
  assert.equal(addMonths(Date.UTC(2028,0,31,1),1),Date.UTC(2028,1,29,1));
  assert.equal(addMonths(Date.UTC(2027,7,31),6),Date.UTC(2028,1,29));
  assert.equal(addMonths(Date.UTC(2026,0,31),3),Date.UTC(2026,3,30));
});

test("attempts are limited and account deletion removes entitlements and blocks stale tokens", async t=>{
  const {send,db} = fixture(t);
  for(let n=0;n<20;n++)await send(alice,{op:"redeem",code:"X"},400);
  await send(alice,{op:"redeem",code:"X"},429);
  await send({...alice,login:0},{op:"delete"},403);
  await send(alice,{op:"claim",chapter:await digest("1")});
  assert.deepEqual(await send(alice,{op:"delete"}),{deleted:true});
  await send(alice,{op:"status"},401);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM chapters").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM attempts").get().n,0);
});

test("publisher states, purchase identity, monthly product, expiry and cancellation",()=>{
  for(const name of ["ACTIVE","IN_GRACE_PERIOD","CANCELED"]) {
    const item = interpret(purchase({subscriptionState:"SUBSCRIPTION_STATE_"+name}),Date.now());
    assert.equal(item.active,true);
    assert.equal(item.renewing,name!=="CANCELED");
  }
  for(const name of ["PENDING","ON_HOLD","PAUSED","EXPIRED","PENDING_PURCHASE_CANCELED"]) {
    assert.equal(interpret(purchase({subscriptionState:"SUBSCRIPTION_STATE_"+name}),Date.now()).active,false);
  }
  assert.throws(()=>interpret(purchase({lineItems:[]}),Date.now()));
  assert.throws(()=>interpret(purchase({externalAccountIdentifiers:null}),Date.now()));
  assert.equal(interpret(purchase(),Date.now()+172_800_000).active,false);
});

test("Play restore verifies, acknowledges once, encrypts token, isolates users and respects refunds", async t=>{
  const {send,db,receipts,data} = playFixture(t);
  const verify = {op:"verify",token:receipt};
  await send(bob,verify,403);
  assert.equal(data.ack,0);
  assert.equal((await send(alice,{op:"status"})).plus,false);
  const [a,b] = await Promise.all([send(alice,verify),send(alice,verify)]);
  assert.equal(a.source,"google");
  assert.equal(b.renewing,true);
  assert.equal(data.ack,1);
  assert.ok(!JSON.stringify(db.prepare("SELECT * FROM subscriptions").all()).includes(receipt));
  const before = data.lookup;
  await send(alice,{op:"check",chapter:await digest("anything")});
  assert.equal(data.lookup,before);
  await send(bob,verify,403);
  assert.equal((await send(bob,{op:"status"})).plus,false);
  const {code} = await send(admin,{op:"create",months:1});
  await send(alice,{op:"redeem",code},409);
  receipts.get(receipt).subscriptionState="SUBSCRIPTION_STATE_EXPIRED";
  await send(alice,verify,409);
  assert.equal((await send(alice,{op:"status"})).plus,false);
  assert.equal((await send(alice,{op:"redeem",code})).source,"gift");
});

test("Play pending, acknowledgement interruption, replacement and cancellation",async t=>{
  const {send,receipts,data} = playFixture(t);
  const verify = {op:"verify",token:receipt};
  receipts.get(receipt).subscriptionState = "SUBSCRIPTION_STATE_PENDING";
  assert.equal((await send(alice,verify,409)).code,"PURCHASE_PENDING");
  assert.equal(data.ack,0);
  receipts.get(receipt).subscriptionState = "SUBSCRIPTION_STATE_ACTIVE";
  data.fail=true;
  await send(alice,verify,503);
  await send(alice,{op:"status"},503);
  data.fail=false;
  assert.equal((await send(alice,{op:"status"})).plus,true);
  const linked = "replacement_token";
  receipts.set(linked,purchase({linkedPurchaseToken:receipt,subscriptionState:"SUBSCRIPTION_STATE_CANCELED"}));
  const plan = await send(alice,{op:"verify",token:linked});
  assert.equal(plan.renewing,false);
  await send(alice,verify,409);
  const {code} = await send(admin,{op:"create",months:6});
  assert.equal((await send(alice,{op:"redeem",code})).expiresAt,addMonths(plan.expiresAt,6));
});

test("Pub/Sub invalidates cached Play responses only after authenticated notification and publisher lookup",async t=>{
  const {env, send, receipts} = playFixture(t);
  await send(alice,{op:"verify",token:receipt});
  const data = btoa(JSON.stringify({packageName,subscriptionNotification:{purchaseToken:receipt}}));
  const request = ()=> new Request(base+"google-play-notifications",{method:"POST",
    headers:{"content-type":"application/json"},body:JSON.stringify({message:{data}})});
  assert.equal((await membership(request(),env)).status,403);
  receipts.delete(receipt);
  assert.equal((await membership(request(),env,identity,()=>true)).status,200);
  assert.equal((await send(alice,{op:"status"})).source,"free");
  receipts.set(receipt,purchase());
  assert.equal((await membership(request(),env,identity,()=>true)).status,200);
  assert.equal((await send(alice,{op:"status"})).source,"free");
});

test("OAuth assertion and Play REST flow use account-bound Google endpoints",async t=>{
  const {privateKey} = await generateKeyPair("RS256",{extractable:true});
  const service = {type:"service_account",client_email:"test@service.gserviceaccount.com",private_key:await exportPKCS8(privateKey)};
  const play = new Play({PLAY_TOKEN_KEY:"a".repeat(64),PLAY_SERVICE_ACCOUNT:JSON.stringify(service)});
  assert.equal(play.ready,true);
  const log = [];
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    log.push(url);
    if(url==="https://oauth2.googleapis.com/token"){
      assert.equal(options.body.get("assertion").split(".").length,3);
      return Response.json({access_token:"test-only",expires_in:3600});
    }
    assert.equal(options.headers.authorization,"Bearer test-only");
    if (url.endsWith(":acknowledge"))return new Response(null,{status:204});
    return Response.json(purchase());
  });
  const result = await play.lookup(receipt);
  await play.acknowledge(receipt,result);
  assert.equal(log.length,3);
  assert.ok(log[1].endsWith("/studio.panelferry.reader/purchases/subscriptionsv2/tokens/"+receipt));
  assert.ok(log[2].endsWith("/purchases/subscriptions/panel_ferry_plus_monthly/tokens/"+receipt+":acknowledge"));
});
