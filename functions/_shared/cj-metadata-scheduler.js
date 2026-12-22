// Isolated scheduler credentials and telemetry; both live in the API limits database.
const NAME='oedro-hourly';
const asHex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
export async function isSchedulerAuthorized(request,db){
 if(!db)return false;
 const match=/^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization')||'');
 if(!match)return false;
 try{
  const row=await db.prepare('SELECT token_hash, enabled FROM cj_metadata_scheduler_auth WHERE name=?').bind(NAME).first();
  if(!row?.enabled||typeof row.token_hash!=='string'||!/^[0-9a-f]{64}$/.test(row.token_hash))return false;
  const digest=asHex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(match[1]))));
  let diff=0;for(let i=0;i<64;i++)diff|=digest.charCodeAt(i)^row.token_hash.charCodeAt(i);return diff===0;
 }catch{return false}
}
export async function getSchedulerStatus(db){
 if(!db)return {authorized:false,lastAttempt:null};
 try{
  const row=await db.prepare('SELECT enabled FROM cj_metadata_scheduler_auth WHERE name=?').bind(NAME).first();
  const last=await db.prepare('SELECT last_attempt_at,last_status,last_error,last_success_at,last_offset,last_matched,last_fresh_metadata,last_next_offset FROM cj_metadata_scheduler_status WHERE name=?').bind(NAME).first();
  return {authorized:row?.enabled===1,lastAttempt:last||null,notice:'Authorization only; Cloudflare cron deployment status is checked separately.'};
 }catch{return {authorized:false,lastAttempt:null,notice:'Scheduler not configured or status unavailable.'}}
}
export async function recordSchedulerResult(db,result,now=Date.now()){
 const good=result.status===200,pass=result.backfill?.pass,clean=s=>s==null?null:String(s).slice(0,120);
 await db.prepare('INSERT INTO cj_metadata_scheduler_status (name,last_attempt_at,last_status,last_error,last_success_at,last_offset,last_matched,last_fresh_metadata,last_next_offset) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(name) DO UPDATE SET last_attempt_at=excluded.last_attempt_at,last_status=excluded.last_status,last_error=excluded.last_error,last_success_at=COALESCE(excluded.last_success_at,cj_metadata_scheduler_status.last_success_at),last_offset=COALESCE(excluded.last_offset,cj_metadata_scheduler_status.last_offset),last_matched=COALESCE(excluded.last_matched,cj_metadata_scheduler_status.last_matched),last_fresh_metadata=COALESCE(excluded.last_fresh_metadata,cj_metadata_scheduler_status.last_fresh_metadata),last_next_offset=COALESCE(excluded.last_next_offset,cj_metadata_scheduler_status.last_next_offset)').bind(NAME,now,result.status,clean(result.error),good?now:null,good?result.batch?.offset??null:null,good?result.batch?.matched??null:null,good?result.backfill?.freshMetadata??null:null,good?pass?.next_offset??null:null).run();
}
