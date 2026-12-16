// Each verified reader gets a separate SQLite object. The index never has to
// fetch the (much larger) compressed bodies. No user-supplied owner or URL.
export const chapterLimit=768*1024;
const retention=90*86400000,accountLimit=5*1024*1024;
const digest=/^[a-f0-9]{64}$/;
const validId=value=>typeof value==="string"&&digest.test(value);
const failure=(status,code)=>Response.json({code},{status});

export async function chapterRequest(request,reader,env,headers,read){
  const reply=(status,code)=>Response.json({code},{status,headers});
  const body=await read(request,chapterLimit+4096);
  if(!body||!["put","get","list","remove","close"].includes(body.op))return reply(400,"INVALID");
  if(body.op==="close"){
    // Same recent-login and protected-account check as account removal.
    const r=await env.READER_ACCESS.fetch("https://access.internal/v1/membership",{
      method:"POST",headers:{authorization:request.headers.get("authorization"),"content-type":"application/json"},
      body:JSON.stringify({op:"protectDeletion"})
    });
    if(!r.ok||!(await r.json()).canDelete)return reply(403,"LOGIN_REQUIRED");
  }
  const store=env.AI_QUOTA.get(env.AI_QUOTA.idFromName("chapters-v1:"+reader));
  const result=await store.fetch("https://shelf.internal/chapters",{method:"POST",body:JSON.stringify(body)});
  return new Response(result.body,{status:result.status,headers:{...headers,"content-type":"application/json"}});
}

export function shelfOp(storage,request,now=Date.now()){
  const {op,id,expected,title,target,content}=request;
  const sql=storage.sql;
  const first=(...args)=>sql.exec(...args).toArray()[0];
  const summary="id,title,target,revision,updated";
  sql.exec("CREATE TABLE IF NOT EXISTS shelf (id TEXT PRIMARY KEY, title TEXT NOT NULL, target TEXT NOT NULL, revision TEXT NOT NULL, updated INTEGER NOT NULL, size INTEGER NOT NULL, content TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS shelf_usage (id INTEGER PRIMARY KEY, day INTEGER, writes INTEGER, closed INTEGER)");
  return storage.transactionSync(()=>{
    const usage=first("SELECT * FROM shelf_usage WHERE id=1");
    if(op==="close"){
      sql.exec("DELETE FROM shelf");
      sql.exec("INSERT OR REPLACE INTO shelf_usage VALUES (1,0,0,1)");
      return Response.json({closed:true});
    }
    if(usage?.closed)return failure(410,"CLOSED");
    const cutoff=now-retention;
    if(op==="list"){
      const chapters=sql.exec("SELECT "+summary+" FROM shelf WHERE updated>? ORDER BY updated DESC LIMIT 50",cutoff).toArray();
      return Response.json({chapters});
    }
    if(!validId(id))return failure(400,"INVALID");
    if(op==="get"){
      const row=first("SELECT "+summary+",content FROM shelf WHERE id=? AND updated>?",id,cutoff);
      return row?Response.json(row):failure(404,"NOT_FOUND");
    }
    const prior=first("SELECT revision,size FROM shelf WHERE id=? AND updated>?",id,cutoff);
    if((prior?.revision??"")!==expected)return failure(409,"CONFLICT");
    if(op==="remove"){
      sql.exec("DELETE FROM shelf WHERE id=?",id);
      return Response.json({removed:true});
    }
    if(op!=="put"||typeof title!=="string"||!title.trim()||title.length>200||typeof target!=="string"||
       !/^[a-z]{2,3}(?:-[A-Za-z]{4})?$/.test(target)||typeof content!=="string"||
       !content.startsWith("H4sI")||content.length>chapterLimit||content.length%4||!/^[a-zA-Z0-9+/]+={0,2}$/.test(content))
      return failure(400,"INVALID");
    const day=Math.floor(now/86400000),writes=usage?.day===day?usage.writes:0;
    if(writes>=150)return failure(429,"LIMIT");
    sql.exec("DELETE FROM shelf WHERE updated<=?",cutoff);
    const {size,count}=first("SELECT coalesce(sum(size),0) AS size,count(*) AS count FROM shelf");
    if(!prior&&count>=50||size-(prior?.size||0)+content.length>accountLimit)return failure(413,"FULL");
    const revision=crypto.randomUUID();
    sql.exec("INSERT OR REPLACE INTO shelf VALUES (?,?,?,?,?,?,?)",id,title,target,revision,now,content.length,content);
    sql.exec("INSERT OR REPLACE INTO shelf_usage VALUES (1,?,?,0)",day,writes+1);
    return Response.json({id,title,target,revision,updated:now});
  });
}

export async function expireShelf(storage){
  storage.sql.exec("DELETE FROM shelf WHERE updated<=?",Date.now()-retention);
  const oldest=storage.sql.exec("SELECT min(updated) AS oldest FROM shelf").toArray()[0].oldest;
  if(oldest!==null)await storage.setAlarm(oldest+retention);
}

export async function serveShelf(storage,request){
  const input=await request.json();
  const result=shelfOp(storage,input);
  if(input.op==="put"&&result.ok&&await storage.getAlarm()===null)await storage.setAlarm(Date.now()+retention);
  return result;
}
