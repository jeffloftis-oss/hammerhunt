import {getBackfillStatus,runOneBatch} from '../_shared/cj-metadata-backfill.js';
import {getSchedulerStatus} from '../_shared/cj-metadata-scheduler.js';
export async function onRequestPost({request,env}){
 const reply=(d,s=200)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG)return reply({error:'Private metadata backfill unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try{const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);const b=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(b.key||'')),z=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^z[i];if(diff)return reply({error:'Incorrect preview password'},401);
 if(b.action==='status')return reply({...await getBackfillStatus(env.CATALOG),scheduler:await getSchedulerStatus(env.API_LIMITS)});
 if(b.action!=='run')return reply({error:'Select a valid action'},400);
 if(b.confirm!==true)return reply({error:'Explicit confirmation required to use one CJ request'},400);
 const result=await runOneBatch(env,{allowSecondTest:true});return reply(result,result.status);
 }catch{return reply({error:'Metadata operation failed; check checkpoint before any retry'},502)}
}
