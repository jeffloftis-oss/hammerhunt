// Separate scheduled Worker. No public handler beyond 404; no CJ credentials in this Worker.
// Pin METADATA_SERVICE_URL to a verified immutable private Pages deployment.
// METADATA_SERVICE_TOKEN is a dedicated Worker secret; never log it.
export async function callScheduledMetadata(env,fetcher=fetch){
 if(env.METADATA_BACKFILL_ENABLED!=='true')return {status:'disabled'};
 const url=new URL(env.METADATA_SERVICE_URL||'');
 if(url.protocol!=='https:'||!url.hostname.endsWith('.hammerhunt-v2.pages.dev')||url.pathname!=='/api/cj-metadata-scheduled'||url.username||url.password||url.search||url.hash||!/^[0-9a-f]{64}$/.test(env.METADATA_SERVICE_TOKEN||''))throw Error('Invalid private metadata service configuration');
 const r=await fetcher(url.href,{method:'POST',redirect:'error',signal:AbortSignal.timeout(50000),headers:{Authorization:'Bearer '+env.METADATA_SERVICE_TOKEN,Accept:'application/json','Content-Type':'application/json'},body:'{}'});
 const d=await r.json().catch(()=>({}));
 return {status:r.status,batch:d.batch?{offset:d.batch.offset,received:d.batch.received,matched:d.batch.matched,skipped:d.batch.skipped}:null,freshMetadata:d.freshMetadata??null,nextOffset:d.nextOffset??null,error:typeof d.error==='string'?d.error.slice(0,120):null};
}
export default {
 fetch(){return new Response('Not found',{status:404})},
 async scheduled(event,env){
  try{const r=await callScheduledMetadata(env);console.log('OEDRO metadata scheduler',JSON.stringify(r))}
  catch{console.error('OEDRO metadata scheduler failed; no retry until next cron')}
 }
};
