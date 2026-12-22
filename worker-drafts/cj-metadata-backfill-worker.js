// Prepared for separate deployment only AFTER successful manual bounded test.
// Do not add this to the existing catalog-refresh Worker.
// Bind CATALOG, API_LIMITS and independently set CJ_ACCESS_TOKEN as a secret.
// Set a one-hour cron and METADATA_BACKFILL_ENABLED=true only after approval/testing.
import {runOneBatch} from '../functions/_shared/cj-metadata-backfill.js';
export default {
 fetch(){return new Response('Not found',{status:404})},
 async scheduled(event,env){
  if(env.METADATA_BACKFILL_ENABLED!=='true')return;
  try{const r=await runOneBatch(env);console.log('Metadata backfill',JSON.stringify({status:r.status,batch:r.batch,coverage:r.backfill?.freshMetadata,error:r.error}));}catch{console.error('Metadata backfill failed; no retry')}
 }
};
