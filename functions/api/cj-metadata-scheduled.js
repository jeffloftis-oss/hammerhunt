import {runOneBatch} from '../_shared/cj-metadata-backfill.js';
import {isSchedulerAuthorized,recordSchedulerResult} from '../_shared/cj-metadata-scheduler.js';
export async function onRequestPost({request,env}){
 const reply=(d,s)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.CJ_ACCESS_TOKEN||!env.CATALOG||!env.API_LIMITS)return reply({error:'Unavailable'},503);
 if(!await isSchedulerAuthorized(request,env.API_LIMITS))return reply({error:'Unauthorized'},401);
 let result;
 try{
  // Scheduled invocations NEVER set allowSecondTest; the one/hour and shared two/hour guards remain.
  result=await runOneBatch(env);
 }catch{result={status:502,error:'Metadata operation failed; no automatic retry'};}
 try{await recordSchedulerResult(env.API_LIMITS,result)}catch{console.error('Scheduler telemetry write failed; check checkpoint');}
 return reply({status:result.status,batch:result.batch??null,freshMetadata:result.backfill?.freshMetadata??null,nextOffset:result.backfill?.pass?.next_offset??null,error:result.error??null},result.status);
}
