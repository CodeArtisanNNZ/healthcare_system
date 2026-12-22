import "server-only";
import {Pool,type PoolClient} from "pg";
import {createHash} from "node:crypto";
import {PilotStore,type PilotSql,type PilotTransactions} from "./store";

const allowedHosts=new Set([
 "ep-delicate-rain-bi76bf45-pooler.c-5.ap-southeast-1.aws.neon.tech",
 "ep-delicate-rain-bi76bf45.c-5.ap-southeast-1.aws.neon.tech"
]);
export function dedicatedPilotConnection(env:Record<string,string|undefined>):string{
 if(env.HCC_BRAIN_HOSTED_PILOT!=="1")throw Error("Hosted pilot disabled");
 const raw=env.HCC_BRAIN_PILOT_DATABASE_URL;
 if(!raw)throw Error("Hosted pilot unavailable");
 try{
  const url=new URL(raw);
  if(!["postgresql:","postgres:"].includes(url.protocol)||!allowedHosts.has(url.hostname)||
   url.pathname!=="/hcc_brain_pilot"||decodeURIComponent(url.username)!=="brain_pilot_runtime"||
   !url.password||(url.port&&url.port!=="5432")||url.hash||
   !["require","verify-full"].includes(url.searchParams.get("sslmode")??""))throw Error();
  if([...url.searchParams.keys()].some(k=>!["sslmode","channel_binding"].includes(k)))throw Error();
  if(url.searchParams.getAll("sslmode").length!==1||url.searchParams.getAll("channel_binding").length>1)throw Error();
  if(url.searchParams.has("channel_binding")&&!["require","prefer"].includes(url.searchParams.get("channel_binding")??""))throw Error();
  // pg's connection-string parser can override explicit TLS config if sslmode
  // is present. Remove all accepted options and explicitly enforce TLS validation.
  url.search="";return url.toString();
 }catch{throw Error("Hosted pilot connection does not match dedicated database");}
}
function queryAdapter(client:Pick<PoolClient,"query">):PilotSql{
 return {query:async<T=Record<string,unknown>>(sql:string,params?:unknown[])=>{
  const result=await client.query(sql,params);return {rows:result.rows as T[]};
 }};
}
/** Real pg interactive transactions use one checked-out connection, never HTTP
 * statements or independently autocommitted queries. Runtime is private, narrow-role. */
export function createPilotTransactions(connectionString:string):{db:PilotTransactions;close:()=>Promise<void>}{
 // Revalidate by using the same dedicated guard, even direct test callers.
 const url=dedicatedPilotConnection({HCC_BRAIN_HOSTED_PILOT:"1",HCC_BRAIN_PILOT_DATABASE_URL:connectionString});
 const pool=new Pool({
  connectionString:url,ssl:{rejectUnauthorized:true},enableChannelBinding:true,max:2,min:0,
  idleTimeoutMillis:10000,connectionTimeoutMillis:8000,statement_timeout:10000,
  query_timeout:12000,application_name:"hcc_brain_admin_pilot"
 });
 pool.on("error",()=>{/* No raw connection/certificate/SQL errors in logs. */});
 const db:PilotTransactions={
  ...queryAdapter(pool),
  transaction:async<T>(fn:(tx:PilotSql)=>Promise<T>)=>{
   const client=await pool.connect();let failure=false;
   try{
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '4s'");
    await client.query("SET LOCAL statement_timeout = '10s'");
    const result=await fn(queryAdapter(client));
    await client.query("COMMIT");return result;
   }catch(e){
    try{await client.query("ROLLBACK");}catch{failure=true;}
    throw e;
   }finally{client.release(failure);}
  }
 };
 return {db,close:()=>pool.end()};
}
type PoolEntry={digest:string;db:PilotTransactions};
const globalPool=globalThis as typeof globalThis&{__hccBrainPilotPool?:PoolEntry};
/** Called only after verified server owner authentication. No setup, migration or
 * seeding performed here; the runtime role cannot alter schema. */
export function getPilotStore(ownerId:string):PilotStore{
 const original=process.env.HCC_BRAIN_PILOT_DATABASE_URL;
 const validated=dedicatedPilotConnection(process.env);
 const digest=createHash("sha256").update(validated).digest("hex");
 if(globalPool.__hccBrainPilotPool&&globalPool.__hccBrainPilotPool.digest!==digest)throw Error("Hosted pilot config changed; restart required");
 if(!globalPool.__hccBrainPilotPool)globalPool.__hccBrainPilotPool={digest,db:createPilotTransactions(original!).db};
 return new PilotStore(globalPool.__hccBrainPilotPool.db,{ownerId});
}

