const EE_ID='7227611', EE_SNAPSHOT='cj_electronic_express_launch_20261223', EE_REFRESH_AGE=12*60*60*1000;
const EE_HOSTS=new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);
function eeValid(x){
 try{
  if(x.deleted)return true;
  const u=new URL(x.affiliate_url),d=new URL(x.destination_url),i=new URL(x.image_url);
  return !!x.title?.trim()&&[u,d,i].every(v=>v.protocol==='https:'&&!v.username&&!v.password&&!v.port)&&EE_HOSTS.has(u.hostname)&&u.pathname==='/click-101963419-17363598'&&d.hostname==='www.electronicexpress.com'&&d.pathname.startsWith('/catalog/')&&u.searchParams.getAll('url').length===1&&u.searchParams.getAll('cjsku').length===1&&u.searchParams.get('cjsku')===x.product_id&&new URL(u.searchParams.get('url')).href===d.href;
 }catch{return false}
}
async function eeComplete(db,s){
 const stats=await db.prepare('SELECT count(*) n,count(DISTINCT product_id) unique_ids,sum(CASE WHEN deleted=0 THEN 1 ELSE 0 END) active,min(updated_at) oldest,max(updated_at) newest FROM cj_refresh_products WHERE advertiser_id=?').bind(EE_ID).first();
 const backup=await db.prepare('SELECT count(*) n,sum(CASE WHEN deleted=0 THEN 1 ELSE 0 END) active,max(updated_at) newest FROM '+EE_SNAPSHOT+' WHERE advertiser_id=?').bind(EE_ID).first();
 // Never replace a usable shelf with a partial or suspiciously truncated pass.
 if(!stats||!backup?.n||!s.complete||s.expected_total!==s.received||stats.n!==s.expected_total||stats.unique_ids!==stats.n||stats.active<Math.ceil(backup.active*0.9)||stats.newest!==s.updated_at){console.warn('EE refresh completion failed count/coverage guard');return false}
 if(stats.newest>backup.newest){
  const {results}=await db.prepare('SELECT product_id,title,image_url,destination_url,affiliate_url,deleted FROM cj_refresh_products WHERE advertiser_id=?').bind(EE_ID).all();
  if(results.length!==stats.n||!results.every(eeValid)){console.warn('EE refresh snapshot validation failed');return false}
  // Transactional copy: original launch table name stays stable for the API.
  await db.batch([db.prepare('DELETE FROM '+EE_SNAPSHOT+' WHERE advertiser_id=?').bind(EE_ID),db.prepare('INSERT INTO '+EE_SNAPSHOT+' SELECT * FROM cj_refresh_products WHERE advertiser_id=?').bind(EE_ID)]);
  console.log('EE validated snapshot refreshed '+stats.active);return 'promoted'
 }
 if(stats.newest!==backup.newest){console.warn('EE refresh snapshot is newer than stage; refusing reset');return false}
 // At this point the same completed pass is safely snapshotted. Start another
 // pass before the oldest cached price ages out, without touching other IDs.
 if(Date.now()-stats.oldest>=EE_REFRESH_AGE){
  await db.batch([db.prepare('DELETE FROM cj_refresh_products WHERE advertiser_id=?').bind(EE_ID),db.prepare('DELETE FROM cj_refresh_state WHERE advertiser_id=?').bind(EE_ID)]);
  console.log('EE next refresh queued');return 'reset'
 }
 return false
}
const normal = {fetch(){return new Response('Not found',{status:404})},async scheduled(event,env){if(!env.CJ_ACCESS_TOKEN||!env.CATALOG)return;const db=env.CATALOG;const ids=['5357356','4297609','7227611'];const day=Math.floor(Date.now()/86400000);for(const id of ids){let s=await db.prepare('SELECT * FROM cj_refresh_state WHERE advertiser_id=?').bind(id).first();if(s?.complete&&id===EE_ID){const action=await eeComplete(db,s);if(action==='reset')s=null;else if(action==='promoted')return;else continue}if(s?.complete){const last=await db.prepare('SELECT * FROM cj_refresh_promotions WHERE advertiser_id=?').bind(id).first();if(!last||last.promoted_at<s.updated_at){const v=await db.prepare('SELECT * FROM cj_refresh_validation WHERE advertiser_id=?').bind(id).first();const {results:rows}=await db.prepare('SELECT * FROM cj_refresh_products WHERE advertiser_id=?').bind(id).all();const hosts=new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);const creative=id==='5357356'?'17183529':'15287353';const valid=rows.every(x=>{try{const u=new URL(x.affiliate_url),d=new URL(x.destination_url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.has(u.hostname)&&u.pathname==='/click-101963419-'+creative&&d.protocol==='https:'&&!d.username&&!d.password&&(id==='5357356'?['rexing.com','www.rexing.com'].includes(d.hostname):d.hostname==='www.clickandgrow.com')&&new URL(u.searchParams.get('url')).href===d.href&&u.searchParams.get('cjsku')===x.product_id}catch{return false}});if(valid&&v.stored===v.expected_total&&v.stored===v.tracking_candidates&&v.stored>=v.live_stored*0.9){await db.batch([db.prepare('DELETE FROM cj_products WHERE advertiser_id=?').bind(id),db.prepare('INSERT INTO cj_products SELECT * FROM cj_refresh_products WHERE advertiser_id=?').bind(id),db.prepare('DELETE FROM cj_import_state WHERE advertiser_id=?').bind(id),db.prepare('INSERT INTO cj_import_state SELECT * FROM cj_refresh_state WHERE advertiser_id=?').bind(id),db.prepare('DELETE FROM cj_refresh_promotions WHERE advertiser_id=?').bind(id),db.prepare('INSERT INTO cj_refresh_promotions VALUES(?,?,?)').bind(id,Date.now(),v.stored)]);console.log('Promoted '+id+' '+v.stored);return}console.error('Promotion blocked '+id);continue}if(Date.now()-last.promoted_at>=86400000){await db.batch([db.prepare('DELETE FROM cj_refresh_products WHERE advertiser_id=?').bind(id),db.prepare('DELETE FROM cj_refresh_state WHERE advertiser_id=?').bind(id)]);return}continue}const token=s?.cursor;const q='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:50,currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:q});if(!r.ok)throw Error('CJ HTTP '+r.status);const d=await r.json(),p=d.data?.products,rows=p?.resultList,total=Number(p?.totalCount),next=p?.nextPage||null;const received=(s?.received||0)+(rows?.length||0);if(d.errors?.length||!Array.isArray(rows)||!Number.isSafeInteger(total)||total<=0||rows.length>50||rows.some(x=>String(x.advertiserId)!==id||!x.id)||new Set(rows.map(x=>String(x.id))).size!==rows.length||(s&&s.expected_total!==total)||received>total||(next&&(typeof next!=='string'||next===token||!rows.length||received>=total))||(!next&&received!==total))throw Error('Invalid catalog page');const safe=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};const now=Date.now();const batch=rows.map(x=>{const n=x.price?.currency==='USD'?Math.round(Number(x.price.amount)*100):null;return db.prepare('INSERT INTO cj_refresh_products VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,String(x.id),String(x.title||'').slice(0,350),String(x.description||'').slice(0,4000),safe(x.imageLink),safe(x.link),safe(x.linkCode?.clickUrl),Number.isSafeInteger(n)&&n>0?n:null,x.isDeleted===true?1:0,'unknown',now)});batch.push(db.prepare('INSERT INTO cj_refresh_state VALUES(?,?,?,?,?,?) ON CONFLICT(advertiser_id) DO UPDATE SET cursor=excluded.cursor,expected_total=excluded.expected_total,received=excluded.received,complete=excluded.complete,updated_at=excluded.updated_at').bind(id,next,total,received,next?0:1,now));await db.batch(batch);return}}};
const targeted = {fetch(){return new Response('Not found',{status:404})},async scheduled(event,env){if(!env.CJ_ACCESS_TOKEN||!env.CATALOG)return;const db=env.CATALOG;const ids=["7455332","7686542","7895424","7897821","8048365","6404897","7797916","7016567","6936377","7636568","5396115","8043073","7954971"];const day=Math.floor(Date.now()/86400000);for(const id of ids){try{if(id==='8043073'||id==='7954971'){const predecessors=ids.slice(0,ids.indexOf(id));const {n}=await db.prepare('SELECT count(*) n FROM cj_refresh_state WHERE complete=1 AND advertiser_id IN ('+predecessors.map(()=>'?').join(',')+')').bind(...predecessors).first();if(n!==predecessors.length)return;}const s=await db.prepare('SELECT * FROM cj_refresh_state WHERE advertiser_id=?').bind(id).first();if(s?.complete){continue;const last=await db.prepare('SELECT * FROM cj_refresh_promotions WHERE advertiser_id=?').bind(id).first();if(!last||last.promoted_at<s.updated_at){const v=await db.prepare('SELECT * FROM cj_refresh_validation WHERE advertiser_id=?').bind(id).first();const {results:rows}=await db.prepare('SELECT * FROM cj_refresh_products WHERE advertiser_id=?').bind(id).all();const hosts=new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);const creative=id==='5357356'?'17183529':'15287353';const valid=rows.every(x=>{try{const u=new URL(x.affiliate_url),d=new URL(x.destination_url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.has(u.hostname)&&u.pathname==='/click-101963419-'+creative&&d.protocol==='https:'&&!d.username&&!d.password&&(id==='5357356'?['rexing.com','www.rexing.com'].includes(d.hostname):d.hostname==='www.clickandgrow.com')&&new URL(u.searchParams.get('url')).href===d.href&&u.searchParams.get('cjsku')===x.product_id}catch{return false}});if(valid&&v.stored===v.expected_total&&v.stored===v.tracking_candidates&&v.stored>=v.live_stored*0.9){await db.batch([db.prepare('DELETE FROM cj_products WHERE advertiser_id=?').bind(id),db.prepare('INSERT INTO cj_products SELECT * FROM cj_refresh_products WHERE advertiser_id=?').bind(id),db.prepare('DELETE FROM cj_import_state WHERE advertiser_id=?').bind(id),db.prepare('INSERT INTO cj_import_state SELECT * FROM cj_refresh_state WHERE advertiser_id=?').bind(id),db.prepare('DELETE FROM cj_refresh_promotions WHERE advertiser_id=?').bind(id),db.prepare('INSERT INTO cj_refresh_promotions VALUES(?,?,?)').bind(id,Date.now(),v.stored)]);console.log('Promoted '+id+' '+v.stored);return}console.error('Promotion blocked '+id);continue}if(Date.now()-last.promoted_at>=86400000){await db.batch([db.prepare('DELETE FROM cj_refresh_products WHERE advertiser_id=?').bind(id),db.prepare('DELETE FROM cj_refresh_state WHERE advertiser_id=?').bind(id)]);return}continue}const token=s?.cursor;const q='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:50,currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:q});if(!r.ok)throw Error('CJ HTTP '+r.status);const d=await r.json(),p=d.data?.products,rows=p?.resultList,total=Number(p?.totalCount),next=p?.nextPage||null;const received=(s?.received||0)+(rows?.length||0);if(d.errors?.length)throw Error('GraphQL errors');if(!Array.isArray(rows))throw Error('Missing rows');if(!Number.isSafeInteger(total)||total<0||rows.length>50)throw Error('Invalid total or page size');if(rows.some(x=>String(x.advertiserId)!==id||!x.id))throw Error('Invalid advertiser or SKU');if(s&&s.expected_total!==total)throw Error('Catalog total changed');if(id==='7954971'){if(p.count==null||Number(p.count)!==rows.length||total<=0||(!s&&total!==487)||new Set(rows.map(x=>String(x.id))).size!==rows.length)throw Error('FRP unexpected total or duplicate page');const c=await db.prepare('SELECT count(*) n FROM cj_refresh_products WHERE advertiser_id=?').bind(id).first();if(c?.n!==(s?.received||0))throw Error('FRP saved count mismatch');}if(received>total||(next&&(typeof next!=='string'||next===token||!rows.length||received>=total))||(!next&&received!==total))throw Error('Invalid cursor or record count');const safe=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};const now=Date.now();const batch=[];const unique=new Map();const fields=['title','image_url','destination_url','affiliate_url','price_cents','deleted'];const approved={'7686542':['17186874','17323184']};const valid=(v,sku,dest)=>{try{const u=new URL(v),d=new URL(dest),m=u.pathname.match(/^\/click-(\d+)-(\d+)$/);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&['www.kqzyfj.com','www.tkqlhce.com','www.dpbolvw.net','www.jdoqocy.com','www.anrdoezrs.net'].includes(u.hostname)&&m?.[1]==='101963419'&&approved[id]?.includes(m[2])&&d.protocol==='https:'&&!d.username&&!d.password&&['www.kspmotor.com','kspmotor.com'].includes(d.hostname)&&u.searchParams.get('url')===dest&&u.searchParams.get('cjsku')===sku&&[...u.searchParams.keys()].length===2&&u.searchParams.has('url')&&u.searchParams.has('cjsku')}catch{return false}};const reconcile=(prior,item,sku)=>{const dif=fields.filter(f=>prior[f]!==item[f]);if(dif.length===1&&dif[0]==='affiliate_url'&&valid(prior.affiliate_url,sku,item.destination_url)&&valid(item.affiliate_url,sku,item.destination_url)){item.affiliate_url=[prior.affiliate_url,item.affiliate_url].sort()[0];console.log('Validated duplicate links '+id+' SKU '+JSON.stringify(sku.slice(0,120)));return true}return false};for(const x of rows){const n=x.price?.currency==='USD'?Math.round(Number(x.price.amount)*100):null;const sku=String(x.id);const item={title:String(x.title||'').slice(0,350),description:String(x.description||'').slice(0,4000),image_url:safe(x.imageLink),destination_url:safe(x.link),affiliate_url:safe(x.linkCode?.clickUrl),price_cents:Number.isSafeInteger(n)&&n>0?n:null,deleted:x.isDeleted===true?1:0};const prior=unique.get(sku);if(prior&&fields.some(f=>prior[f]!==item[f])){if(!reconcile(prior,item,sku))throw Error('Conflicting duplicate within page SKU '+JSON.stringify(sku.slice(0,120))+' fields '+fields.filter(f=>prior[f]!==item[f]).join(','));prior.affiliate_url=item.affiliate_url;}if(!prior||item.description.length>prior.description.length)unique.set(sku,item)}for(const [sku,item] of unique){const prior=await db.prepare('SELECT title,description,image_url,destination_url,affiliate_url,price_cents,deleted FROM cj_refresh_products WHERE advertiser_id=? AND product_id=?').bind(id,sku).first();if(prior){if(id==='7954971')throw Error('FRP duplicate across pages');if(fields.some(f=>prior[f]!==item[f])){if(!reconcile(prior,item,sku))throw Error('Conflicting duplicate across pages SKU '+JSON.stringify(sku.slice(0,120))+' fields '+fields.filter(f=>prior[f]!==item[f]).join(','));if(prior.affiliate_url!==item.affiliate_url)batch.push(db.prepare('UPDATE cj_refresh_products SET affiliate_url=?,updated_at=? WHERE advertiser_id=? AND product_id=?').bind(item.affiliate_url,now,id,sku));}if(item.description.length>String(prior.description||'').length)batch.push(db.prepare('UPDATE cj_refresh_products SET description=?,updated_at=? WHERE advertiser_id=? AND product_id=?').bind(item.description,now,id,sku));continue}batch.push(db.prepare('INSERT INTO cj_refresh_products VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,sku,item.title,item.description,item.image_url,item.destination_url,item.affiliate_url,item.price_cents,item.deleted,'unknown',now))}batch.push(db.prepare('INSERT INTO cj_refresh_state VALUES(?,?,?,?,?,?) ON CONFLICT(advertiser_id) DO UPDATE SET cursor=excluded.cursor,expected_total=excluded.expected_total,received=excluded.received,complete=excluded.complete,updated_at=excluded.updated_at').bind(id,next,total,received,next?0:1,now));await db.batch(batch);console.log("Target refresh "+id+" received "+received+"/"+total);return}catch(e){console.error("Target refresh "+id+": "+e.message);continue}}}};
// Private blocked-catalog retry rotation. Replaces at most one existing non-priority tick
// every two hours; never makes extra calls, alters public rows or resets known staging.
const BLOCKED_IDS=['7954971','6404897','7797916','7016567'];
const BLOCKED_HOSTS={
 '7954971':new Set(['frpmoto.com','www.frpmoto.com']),
 '6404897':new Set(['aiper.com','www.aiper.com','us.aiper.com']),
 '7797916':new Set(['allpowers.com','www.allpowers.com','iallpowers.com','www.iallpowers.com']),
 '7016567':new Set(['kingscamo.com','www.kingscamo.com'])
};
const RETRY_HOUR=3600000, RETRY_DAY=24*RETRY_HOUR, RETRY_MAX=10000;
const retrySafe=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u.href:null}catch{return null}};
function retryNative(raw,sku,dest){
 try{
  const u=new URL(raw);
  return retrySafe(raw)&&!u.hash&&EE_HOSTS.has(u.hostname)&&/^\/click-101963419-\d+$/.test(u.pathname)&&
   u.searchParams.getAll('url').length===1&&u.searchParams.getAll('cjsku').length===1&&
   [...u.searchParams.keys()].length===2&&u.searchParams.get('cjsku')===sku&&new URL(u.searchParams.get('url')).href===dest?u.href:null;
 }catch{return null}
}
function retryRow(id,x,now){
 const sku=String(x.id),dest=retrySafe(x.link),n=x.price?.currency==='USD'?Math.round(Number(x.price.amount)*100):null;
 if(!sku.trim()||sku.length>250||!dest||!BLOCKED_HOSTS[id].has(new URL(dest).hostname)||typeof x.title!=='string'||!x.title.trim())throw Error('identity_or_destination');
 return {advertiser_id:id,product_id:sku,title:x.title.slice(0,350),description:String(x.description||'').slice(0,4000),image_url:retrySafe(x.imageLink),destination_url:dest,affiliate_url:retryNative(x.linkCode?.clickUrl,sku,dest),price_cents:Number.isSafeInteger(n)&&n>0?n:null,deleted:x.isDeleted===true?1:0,availability:'unknown',updated_at:now};
}
const retryInsert=`INSERT INTO cj_blocked_retry_products (advertiser_id,product_id,title,description,image_url,destination_url,affiliate_url,price_cents,deleted,availability,updated_at)
 SELECT json_extract(value,'$.advertiser_id'),json_extract(value,'$.product_id'),json_extract(value,'$.title'),json_extract(value,'$.description'),json_extract(value,'$.image_url'),json_extract(value,'$.destination_url'),json_extract(value,'$.affiliate_url'),json_extract(value,'$.price_cents'),json_extract(value,'$.deleted'),json_extract(value,'$.availability'),json_extract(value,'$.updated_at') FROM json_each(?)`;
async function retryReset(db,id,now,status,reason,total=null,links=null){
 // Only the isolated scratch pass is cleared, never the main or published catalog.
 await db.batch([
  db.prepare('DELETE FROM cj_blocked_retry_products WHERE advertiser_id=?').bind(id),
  db.prepare('UPDATE cj_blocked_retry_state SET status=?,next_attempt=?,cursor=NULL,expected_total=NULL,received=0,last_total=COALESCE(?,last_total),last_links=COALESCE(?,last_links),last_result=? WHERE advertiser_id=?').bind(status,now+RETRY_DAY,total,links,reason,id)
 ]);
}
async function retryFinalize(db,id,now,s,rows,total){
 // Final page already saved. A complete pass must cover every existing staged SKU;
 // never silently remove a prior product or replace a working link with a broken one.
 const count=await db.prepare('SELECT COUNT(*) n,SUM(deleted=0) active,SUM(deleted=0 AND affiliate_url IS NOT NULL) links FROM cj_blocked_retry_products WHERE advertiser_id=?').bind(id).first();
 const old=await db.prepare('SELECT complete,received,expected_total,updated_at FROM cj_refresh_state WHERE advertiser_id=?').bind(id).first();
 const loss=await db.prepare(`SELECT COUNT(*) n FROM cj_refresh_products o LEFT JOIN cj_blocked_retry_products c ON c.advertiser_id=o.advertiser_id AND c.product_id=o.product_id
 WHERE o.advertiser_id=? AND (c.product_id IS NULL OR (o.affiliate_url IS NOT NULL AND c.affiliate_url IS NULL AND c.destination_url IS NOT o.destination_url))`).bind(id).first();
 if(!old?.complete||count.n!==total||loss.n!==0){
  await retryReset(db,id,now,'review','final_count_or_existing_sku_changed',total,count.links||0);return;
 }
 // The existing checkpoint is a lease: both stage upsert and checkpoint update
 // are gated on it still being complete at the exact observed version.
 const guard=`EXISTS(SELECT 1 FROM cj_refresh_state WHERE advertiser_id=? AND complete=1 AND updated_at=?)`;
 const upsert=`INSERT INTO cj_refresh_products (advertiser_id,product_id,title,description,image_url,destination_url,affiliate_url,price_cents,deleted,availability,updated_at)
 SELECT advertiser_id,product_id,title,description,image_url,destination_url,affiliate_url,price_cents,deleted,availability,updated_at FROM cj_blocked_retry_products
 WHERE advertiser_id=? AND ${guard}
 ON CONFLICT(advertiser_id,product_id) DO UPDATE SET title=excluded.title,description=excluded.description,image_url=excluded.image_url,destination_url=excluded.destination_url,
 affiliate_url=CASE WHEN excluded.affiliate_url IS NOT NULL THEN excluded.affiliate_url WHEN cj_refresh_products.destination_url=excluded.destination_url THEN cj_refresh_products.affiliate_url ELSE NULL END,
 price_cents=excluded.price_cents,deleted=excluded.deleted,availability=excluded.availability,updated_at=excluded.updated_at`;
 await db.batch([
  db.prepare(upsert).bind(id,id,old.updated_at),
  db.prepare('UPDATE cj_refresh_state SET cursor=NULL,expected_total=?,received=?,complete=1,updated_at=? WHERE advertiser_id=? AND complete=1 AND updated_at=?').bind(total,total,now,id,old.updated_at)
 ]);
 const saved=await db.prepare('SELECT expected_total,received,complete,updated_at FROM cj_refresh_state WHERE advertiser_id=?').bind(id).first();
 const actual=await db.prepare('SELECT COUNT(*) n,SUM(deleted=0) active,SUM(deleted=0 AND affiliate_url IS NOT NULL) links FROM cj_refresh_products WHERE advertiser_id=?').bind(id).first();
 if(saved?.updated_at!==now||saved.expected_total!==total||saved.received!==total||actual.n!==total){
  await retryReset(db,id,now,'review','checkpoint_lease_or_postcheck_failed',total,actual.links||0);return;
 }
 const status=actual.active>0&&actual.links===actual.active?'ready':'partial';
 await retryReset(db,id,now,status,status==='ready'?'all_active_native_links_present':'awaiting_native_links',total,actual.links||0);
 console.log('Blocked retry completed '+id+' '+total+' records, '+(actual.links||0)+' active native links; private only');
}
async function blockedRetry(event,env){
 const db=env.CATALOG,now=Date.now(),slot=Math.floor(event.scheduledTime/RETRY_HOUR),minute=new Date(event.scheduledTime).getUTCMinutes();
 // One existing :45 tick in even UTC hours, never the top-of-hour normal tick.
 if(minute!==45||slot%2!==0||Math.abs(now-event.scheduledTime)>300000||!env.CJ_ACCESS_TOKEN||!db)return false;
 const priorSlot=await db.prepare('SELECT last_slot FROM cj_blocked_retry_slot WHERE singleton=1').first();
 if(priorSlot?.last_slot>=slot)return true;
 const s=await db.prepare(`SELECT * FROM cj_blocked_retry_state WHERE status!='ready' AND next_attempt<=? ORDER BY last_attempt, CASE advertiser_id WHEN '7954971' THEN 0 WHEN '6404897' THEN 1 WHEN '7797916' THEN 2 ELSE 3 END LIMIT 1`).bind(now).first();
 if(!s||!BLOCKED_IDS.includes(s.advertiser_id))return false;
 const id=s.advertiser_id;
 const claim=await db.prepare('UPDATE cj_blocked_retry_slot SET last_slot=? WHERE singleton=1 AND last_slot<?').bind(slot,slot).run();
 if(claim.meta?.changes!==1)return true; // no second request or fallback on a duplicate tick
 await db.prepare('UPDATE cj_blocked_retry_state SET last_attempt=? WHERE advertiser_id=?').bind(now,id).run();
 try{
  // If a previous invocation saved the final page but stopped before finalizing,
  // complete the local validation without another network request.
  if(s.status==='finalizing'){await retryFinalize(db,id,now,s,[],s.expected_total);return true;}
  const old=await db.prepare('SELECT complete FROM cj_refresh_state WHERE advertiser_id=?').bind(id).first();
  if(!old?.complete){await retryReset(db,id,now,'review','initial_pass_not_complete');return true;}
  const token=s.cursor;
  const q='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:50,currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';
  const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:q});
  if(!r.ok){
   if(r.status===429){await db.batch([db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=MAX(next_attempt,?) WHERE status!='ready'").bind(now+6*RETRY_HOUR),db.prepare('UPDATE cj_blocked_retry_state SET last_result=? WHERE advertiser_id=?').bind('upstream_http_429',id)]);}else await db.prepare('UPDATE cj_blocked_retry_state SET next_attempt=?,last_result=? WHERE advertiser_id=?').bind(now+12*RETRY_HOUR,'upstream_http_'+r.status,id).run();return true;
  }
  const d=await r.json(),p=d.data?.products,raw=p?.resultList,total=Number(p?.totalCount),next=p?.nextPage||null;
  if(d.errors?.length||p?.totalCount==null||p?.count==null||!Array.isArray(raw)||!Number.isSafeInteger(total)||total<0||total>RETRY_MAX||raw.length>50||Number(p.count)!==raw.length||raw.some(x=>!x||String(x.advertiserId)!==id||x.id==null)||new Set(raw.map(x=>String(x.id))).size!==raw.length||s.expected_total!==null&&s.expected_total!==total){
   await retryReset(db,id,now,'review','invalid_or_changed_feed');return true;
  }
  const received=s.received+raw.length;
  if(received>total||(next&&(typeof next!=='string'||next===token||next.length>4096||!raw.length||received>=total))||(!next&&received!==total)){
   await retryReset(db,id,now,'review','invalid_pagination');return true;
  }
  if(total===0){await retryReset(db,id,now,'empty','no_products_available',0,0);return true;}
  let mapped;try{mapped=raw.map(x=>retryRow(id,x,now))}catch{await retryReset(db,id,now,'review','invalid_product_identity_or_destination');return true;}
  const existing=await db.prepare('SELECT COUNT(*) n FROM cj_blocked_retry_products WHERE advertiser_id=?').bind(id).first();
  const dup=await db.prepare('SELECT COUNT(*) n FROM cj_blocked_retry_products WHERE advertiser_id=? AND product_id IN (SELECT value FROM json_each(?))').bind(id,JSON.stringify(mapped.map(x=>x.product_id))).first();
  if(existing.n!==s.received||dup.n){await retryReset(db,id,now,'review','duplicate_or_saved_count_mismatch');return true;}
  await db.batch([
   ...Array.from({length:Math.ceil(mapped.length/10)},(_,i)=>db.prepare(retryInsert).bind(JSON.stringify(mapped.slice(i*10,i*10+10)))),
   db.prepare('UPDATE cj_blocked_retry_state SET status=?,cursor=?,expected_total=?,received=?,next_attempt=?,last_result=? WHERE advertiser_id=?').bind(next?'collecting':'finalizing',next,total,received,now+RETRY_HOUR,next?'page_saved':'last_page_saved',id)
  ]);
  if(!next)await retryFinalize(db,id,now,s,mapped,total);
  return true;
 }catch(e){
  console.warn('Blocked retry deferred '+id+'; staging retained');
  await db.prepare('UPDATE cj_blocked_retry_state SET next_attempt=?,last_result=? WHERE advertiser_id=?').bind(now+6*RETRY_HOUR,'retry_error',id).run();
  return true;
 }
}

// Abracadabra private pilot: uses only otherwise idle blocked-retry slots.
// Structural link evidence, NOT attribution, compliance clearance, verified availability or publish permission.
const ABR_ID='7889430', ABR_LIMIT=500, ABR_SCAN=1000, ABR_PAGES=20;
const ABR_HOSTS=new Set(['abracadabranyc.com','www.abracadabranyc.com']);
const ABR_IMAGES=new Set([...ABR_HOSTS,'cdn.shopify.com']);
const ABR_CATEGORIES=/\b(?:costumes?|wigs?|hats?|headbands?|eyeglasses|glasses|sunglasses|eyewear|plush(?:ies)?|stuffed animals?|collectibles?|party decorations?|bunting|balloons?|garlands?|confetti|tablecloths?|t-shirts?|shirts?|socks?|scarves?|capes?|tutus?)\b/i;
const ABR_EXCLUDE=/\b(?:fireworks?|pyrotechnic\w*|explosive\w*|sparklers?|smoke bombs?|firecrackers?|weapon\w*|guns?|firearms?|rifles?|pistols?|revolvers?|ammunition|ammo|crossbows?|bows and arrows|arrows?|knives|knife|daggers?|swords?|blades?|machetes?|axes?|hatchets?|brass knuckles|stun gun|taser|pepper spray|grenades?|bombs?|missiles?|switchblades?|chainsaws?|nunchucks?|slingshots?|airsoft|bb gun|shooting|holsters?|replica\s*(?:gun|weapon)|blood|gore|severed|violent|suicide|self.harm|fetish\w*|bondage|lingerie|sexy|erotic|explicit|porn\w*|nude|nudity|sex\s*toy\w*|genital\w*|bachelorette|adult novelt\w*|drug\w*|cannabis|marijuana|cocaine|vape\w*|tobacco|cigarette\w*|cigars?|alcohol|beer|vodka|whiskey|wine|gift\s*cards?|gift\s*certificates?|tips?|gratuity|counterfeit|knockoff|hazmat|hazardous|toxic|poison\w*|caustic|chemical\w*|flammable|lighter\w*|fuel|glow sticks?|latex allergy|contact lenses|cosmetic\w*|makeup|body paint|face paint|adhesive\w*|medical|hate|nazi|swastika|confederate|slur\w*|realistic props?)\b/i;
function abrClassify(x,now){
 const sku=String(x.id), title=typeof x.title==='string'?x.title.trim():'',description=typeof x.description==='string'?x.description.trim():'';
 const dest=retrySafe(x.link),img=retrySafe(x.imageLink),amount=Number(x.price?.amount),price=Math.round(amount*100);
 if(x.isDeleted!==false||!title||title.length>350||!description||description.length>20000||!dest||dest.length>2048||!img||img.length>2048||!/^\d{5,30}$/.test(sku)||x.price?.currency!=='USD'||!Number.isFinite(amount)||!Number.isSafeInteger(price)||price<=0||Math.abs(amount-price/100)>0.000001)return ['metadata'];
 const u=new URL(dest),image=new URL(img);
 if(u.hash||!ABR_HOSTS.has(u.hostname)||!/^\/products\/[^/]+\/?$/.test(u.pathname)||[...u.searchParams.keys()].length!==1||u.searchParams.getAll('variant').length!==1||u.searchParams.get('variant')!==sku||!ABR_IMAGES.has(image.hostname)||image.hash)return ['metadata'];
 // Screen full plain feed text and decoded slug; ambiguous/unmatched categories remain excluded.
 const content=(title+' '+description+' '+decodeURIComponent(u.pathname)).normalize('NFKC').replace(/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/gi,' ').replace(/<[^>]*>/g,' ').replace(/[_-]/g,' ');
 if(!ABR_CATEGORIES.test(title)||ABR_EXCLUDE.test(content))return ['policy'];
 const affiliate=retryNative(x.linkCode?.clickUrl,sku,dest);
 if(!affiliate||new URL(affiliate).pathname!=='/click-101963419-17278691'||affiliate.length>4096)return ['link'];
 return ['accept',{product_id:sku,advertiser_id:ABR_ID,title,description:description.slice(0,4000),image_url:img,destination_url:dest,affiliate_url:affiliate,price_cents:price,availability:'unknown',updated_at:now}];
}
const abrInsert=`INSERT INTO cj_abracadabra_pilot_products(product_id,advertiser_id,title,description,image_url,destination_url,affiliate_url,price_cents,availability,updated_at)
 SELECT json_extract(value,'$.product_id'),json_extract(value,'$.advertiser_id'),json_extract(value,'$.title'),json_extract(value,'$.description'),json_extract(value,'$.image_url'),json_extract(value,'$.destination_url'),json_extract(value,'$.affiliate_url'),json_extract(value,'$.price_cents'),json_extract(value,'$.availability'),json_extract(value,'$.updated_at') FROM json_each(?)`;
async function abrReview(db,reason){
 await db.prepare("UPDATE cj_abracadabra_pilot_state SET status='review',last_result=? WHERE singleton=1").bind(reason).run();
}
async function abrPilot(event,env){
 const db=env.CATALOG,now=Date.now(),slot=Math.floor(event.scheduledTime/RETRY_HOUR);
 if(new Date(event.scheduledTime).getUTCMinutes()!==45||slot%2!==0||Math.abs(now-event.scheduledTime)>300000||!env.CJ_ACCESS_TOKEN||!db)return false;
 const s=await db.prepare("SELECT * FROM cj_abracadabra_pilot_state WHERE singleton=1 AND status IN ('queued','collecting')").first();
 if(!s)return false;
 // Never circumvent a cooldown from the existing priority rotation.
 if(await db.prepare("SELECT 1 AS blocked FROM cj_blocked_retry_state WHERE last_result='upstream_http_429' AND next_attempt>? LIMIT 1").bind(now).first())return true;
 const claim=await db.prepare('UPDATE cj_blocked_retry_slot SET last_slot=? WHERE singleton=1 AND last_slot<?').bind(slot,slot).run();
 if(claim.meta?.changes!==1)return true;
 await db.prepare("UPDATE cj_abracadabra_pilot_state SET last_attempt=? WHERE singleton=1").bind(now).run();
 try{
  if(s.pages>=ABR_PAGES||s.scanned>=ABR_SCAN||s.accepted>=ABR_LIMIT){await abrReview(db,'bound_reached');return true;}
  const seen=await db.prepare('SELECT COUNT(*) n FROM cj_abracadabra_pilot_seen').first();
  const saved=await db.prepare('SELECT COUNT(*) n FROM cj_abracadabra_pilot_products').first();
  if(seen.n!==s.scanned||saved.n!==s.accepted||s.accepted+s.policy_skipped+s.metadata_skipped+s.link_skipped+s.cap_skipped!==s.scanned){await abrReview(db,'saved_count_mismatch');return true;}
  const token=s.cursor,limit=Math.min(50,ABR_SCAN-s.scanned);
  const q='{ products(companyId:"8159385",partnerIds:["'+ABR_ID+'"],limit:'+limit+',currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';
  const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:q});
  if(!r.ok){
   // Shared cooldown for rate limits; pilot stays paused until reviewed.
   if(r.status===429){await db.batch([db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=MAX(next_attempt,?) WHERE status!='ready'").bind(now+6*RETRY_HOUR),db.prepare("UPDATE cj_abracadabra_pilot_state SET status='review',last_result='upstream_http_429' WHERE singleton=1")]);}else await abrReview(db,'upstream_http_'+r.status);
   return true;
  }
  const data=await r.json(),p=data.data?.products,raw=p?.resultList,total=Number(p?.totalCount),next=p?.nextPage||null;
  if(data.errors?.length||p?.totalCount==null||p?.count==null||!Array.isArray(raw)||!Number.isSafeInteger(total)||total<0||total>1000000||raw.length>limit||Number(p.count)!==raw.length||
   raw.some(x=>!x||String(x.advertiserId)!==ABR_ID||x.id==null||String(x.id).length>250||!String(x.id).trim())||new Set(raw.map(x=>String(x.id))).size!==raw.length||s.expected_total!==null&&s.expected_total!==total){
   await abrReview(db,'invalid_or_changed_feed');return true;
  }
  const scanned=s.scanned+raw.length,pages=s.pages+1;
  if(scanned>total||(next&&(typeof next!=='string'||next===token||next.length>4096||!raw.length||scanned>=total))||(!next&&scanned!==total)){
   await abrReview(db,'invalid_pagination');return true;
  }
  const ids=raw.map(x=>String(x.id));
  const dup=await db.prepare('SELECT COUNT(*) n FROM cj_abracadabra_pilot_seen WHERE product_id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).first();
  if(dup.n){await abrReview(db,'duplicate_sku_across_pages');return true;}
  const rows=[],skip={policy:0,metadata:0,link:0,cap:0};
  for(const x of raw){let kind,row;try{[kind,row]=abrClassify(x,now)}catch{kind='metadata'}
   if(kind==='accept'){if(s.accepted+rows.length<ABR_LIMIT)rows.push(row);else skip.cap++;}else skip[kind]++;
  }
  const accepted=s.accepted+rows.length;
  const reason=accepted>=ABR_LIMIT?'500_candidate_cap':scanned>=ABR_SCAN||pages>=ABR_PAGES?'scan_bound_reached':!next?'feed_end':accepted===0&&skip.link>0&&pages===1?'native_link_review':null;
  await db.batch([
   db.prepare('INSERT INTO cj_abracadabra_pilot_seen(product_id) SELECT value FROM json_each(?)').bind(JSON.stringify(ids)),
   ...Array.from({length:Math.ceil(rows.length/10)},(_,i)=>db.prepare(abrInsert).bind(JSON.stringify(rows.slice(i*10,i*10+10)))),
   db.prepare('UPDATE cj_abracadabra_pilot_state SET status=?,cursor=?,expected_total=?,scanned=?,accepted=?,pages=?,policy_skipped=policy_skipped+?,metadata_skipped=metadata_skipped+?,link_skipped=link_skipped+?,cap_skipped=cap_skipped+?,last_result=? WHERE singleton=1').bind(reason?'review':'collecting',next,total,scanned,accepted,pages,skip.policy,skip.metadata,skip.link,skip.cap,reason||'page_saved')
  ]);
  return true;
 }catch(e){console.warn('Abracadabra pilot paused; saved staging retained');await abrReview(db,'pilot_error');return true;}
}

// AndaSeat: recurring bounded private refresh, anchored to the last complete private stage.
// Only claims otherwise-idle reserved retry ticks ahead of the lower-priority Abracadabra pilot.
const AS_ID='6936377', AS_MAX_AGE=12*RETRY_HOUR, AS_REQUEUE_AGE=6*RETRY_HOUR;
const AS_STATE='cj_andaseat_launch_refresh_state_v2', AS_PRODUCTS='cj_andaseat_launch_refresh_products_v2';
// Round up fractional products; the original baseline never drifts during retries.
const AS_APPROVED_VARIANTS=new Map([["AD12YDC-L-01-A-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680012859","https://www.andaseat.com/products/andaseat-classic-maroon-kaiser-3-series-ergonomic-gaming-chair?variant=41778973999163"],["AD12YDC-L-01-B-CF","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680111163","https://www.andaseat.com/products/andaseat-carbon-black-kaiser-3-series-premium-gaming-chair?variant=41778981765179"],["AD12YDC-L-01-B-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402679849019","https://www.andaseat.com/products/andaseat-elegant-black-kaiser-3-series-gaming-chair?variant=41849881231419"],["AD12YDC-L-01-E-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680045627","https://www.andaseat.com/products/andaseat-kaiser-3-series-premium-gaming-chair?variant=40547304833083"],["AD12YDC-L-01-G-PVF","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680078395","https://www.andaseat.com/products/andaseat-ash-gray-kaiser-3-series-premium-gaming-chair?variant=41765105664059"],["AD12YDC-L-01-K-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402679914555","https://www.andaseat.com/products/andaseat-bentley-brown-gray-kaiser-3-series-premium-gaming-chair?variant=41778971934779"],["AD12YDC-L-01-O-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402679980091","https://www.andaseat.com/products/andaseat-blaze-orange-kaiser-3-series-premium-gaming-chair?variant=41778937757755"],["AD12YDC-L-01-P-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402679881787","https://www.andaseat.com/products/andaseat-kaiser-3-series-premium-gaming-chair?variant=40547304767547"],["AD12YDC-L-01-W-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402679947323","https://www.andaseat.com/products/andaseat-cloudy-white-kaiser-3-series-premium-gaming-chair?variant=41778977275963"],["AD12YDC-XL-01-A-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680307771","https://www.andaseat.com/products/andaseat-classic-maroon-kaiser-3-series-ergonomic-gaming-chair?variant=41778974228539"],["AD12YDC-XL-01-B-CF","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680438843","https://www.andaseat.com/products/andaseat-carbon-black-kaiser-3-series-premium-gaming-chair?variant=41778981830715"],["AD12YDC-XL-01-E-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680340539","https://www.andaseat.com/products/andaseat-kaiser-3-series-premium-gaming-chair?variant=40547304898619"],["AD12YDC-XL-01-G-PVF","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680406075","https://www.andaseat.com/products/andaseat-ash-gray-kaiser-3-series-premium-gaming-chair?variant=41765105729595"],["AD12YDC-XL-01-K-PVC","https://www.andaseat.com/products/andaseat-kaiser-3-series-4d-armrests-gaming-chair?variant=42402680209467","https://www.andaseat.com/products/andaseat-bentley-brown-gray-kaiser-3-series-premium-gaming-chair?variant=41795895001147"]].map(([sku,oldDest,newDest])=>[sku,[oldDest,newDest]]));
const asApprovedChange=(sku,oldDest,newDest)=>{const pair=AS_APPROVED_VARIANTS.get(sku);return !!pair&&pair[0]===oldDest&&pair[1]===newDest;};
const inventoryBuffer=baseline=>Math.max(10,Math.ceil(baseline/10));
const withinInventoryBuffer=(baseline,total)=>Number.isSafeInteger(baseline)&&baseline>0&&Number.isSafeInteger(total)&&total>0&&Math.abs(total-baseline)<=inventoryBuffer(baseline);
function asStateValid(s){
 return withinInventoryBuffer(s.baseline_total,s.baseline_total)&&s.buffer===inventoryBuffer(s.baseline_total)&&
  (s.expected_total===null?s.received===0:withinInventoryBuffer(s.baseline_total,s.expected_total)&&s.received<=s.expected_total);
}
function asRow(x,now){
 const sku=String(x.id),title=typeof x.title==='string'?x.title.trim():'',description=typeof x.description==='string'?x.description.trim():'';
 const dest=retrySafe(x.link),img=retrySafe(x.imageLink),amount=Number(x.price?.amount),price=Math.round(amount*100);
 if(x.isDeleted!==false||!sku.trim()||sku.length>250||!title||!description||!dest||dest.length>2048||!img||img.length>2048||x.price?.currency!=='USD'||!Number.isFinite(amount)||!Number.isSafeInteger(price)||price<=0||Math.abs(amount-price/100)>0.000001)return null;
 const u=new URL(dest),image=new URL(img);
 if(u.hostname!=='www.andaseat.com'||u.hash||!/^\/products\/[^/]+\/?$/.test(u.pathname)||u.searchParams.getAll('variant').length!==1||!/^\d+$/.test(u.searchParams.get('variant')||'')||[...u.searchParams.keys()].length!==1||image.hostname!=='cdn.shopify.com'||image.hash)return null;
 const aff=retryNative(x.linkCode?.clickUrl,sku,dest);
 if(!aff||new URL(aff).pathname!=='/click-101963419-15730018'||aff.length>4096)return null;
 return {product_id:sku,title:title.slice(0,350),description:description.slice(0,4000),image_url:img,destination_url:dest,affiliate_url:aff,price_cents:price,updated_at:now};
}
const asInsert=`INSERT INTO ${AS_PRODUCTS}(product_id,title,description,image_url,destination_url,affiliate_url,price_cents,updated_at)
 SELECT json_extract(value,'$.product_id'),json_extract(value,'$.title'),json_extract(value,'$.description'),json_extract(value,'$.image_url'),json_extract(value,'$.destination_url'),json_extract(value,'$.affiliate_url'),json_extract(value,'$.price_cents'),json_extract(value,'$.updated_at') FROM json_each(?)`;
async function asHold(db,reason,observed=null){
 await db.prepare(`UPDATE ${AS_STATE} SET status='review',last_result=?,observed_total=COALESCE(?,observed_total) WHERE singleton=1`).bind(reason,observed).run();
}
// Store only sanitized private SKU/variant evidence. No token or affiliate URL.
function asDiagnosticUrl(raw){
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='www.andaseat.com'&&/^\/products\/[^/]+\/?$/.test(u.pathname)&&u.searchParams.getAll('variant').length===1&&/^\d+$/.test(u.searchParams.get('variant')||'')&&[...u.searchParams.keys()].length===1&&!u.hash?u.href.slice(0,2048):null}catch{return null}
}
const asDiagnosticSku=v=>typeof v==='string'&&v.length<=250?v:null;
async function asDiagnosticHold(db,s,now,reason,total,evidence){
 const safe=evidence.map(e=>({kind:e.kind,sku:asDiagnosticSku(e.sku),prior_sku:asDiagnosticSku(e.prior_sku),old_destination:asDiagnosticUrl(e.old_destination),new_destination:asDiagnosticUrl(e.new_destination)}));
 await db.batch([
  db.prepare("INSERT INTO cj_andaseat_variant_diagnostics(attempt_at,reason,observed_total,received_before,evidence_json) VALUES(?,?,?,?,?)").bind(now,reason,total,s.received,JSON.stringify(safe)),
  db.prepare(`UPDATE ${AS_STATE} SET status='review',last_result=?,observed_total=COALESCE(?,observed_total) WHERE singleton=1`).bind(reason,total)
 ]);
}
async function asRestart(db,s,total){
 // A changed total invalidates the cursor. Do not splice pages from different totals.
 // Never consume another CJ call in this tick or touch the old completed stage.
 if(s.restart_count>=2){await asHold(db,'repeated_count_drift_review',total);return;}
 await db.batch([
  db.prepare(`DELETE FROM ${AS_PRODUCTS}`),
  db.prepare(`UPDATE ${AS_STATE} SET status='queued',cursor=NULL,expected_total=NULL,received=0,first_saved=0,restart_count=restart_count+1,observed_total=?,last_result='count_changed_restart_next_slot' WHERE singleton=1`).bind(total)
 ]);
}
async function asFinalize(db,now,s){
 const total=s.expected_total,baseline=s.baseline_total;
 const summary=await db.prepare(`SELECT COUNT(*) n,COUNT(DISTINCT destination_url) urls,MIN(updated_at) oldest FROM ${AS_PRODUCTS}`).first();
 const checkpoint=await db.prepare("SELECT complete,received,expected_total,updated_at FROM cj_refresh_state WHERE advertiser_id='6936377'").first();
 const original=await db.prepare("SELECT COUNT(*) n FROM cj_refresh_products WHERE advertiser_id='6936377'").first();
 const churn=await db.prepare(`SELECT
  (SELECT COUNT(*) FROM cj_refresh_products o LEFT JOIN ${AS_PRODUCTS} c ON o.product_id=c.product_id WHERE o.advertiser_id='6936377' AND c.product_id IS NULL) lost,
  (SELECT COUNT(*) FROM ${AS_PRODUCTS} c LEFT JOIN cj_refresh_products o ON o.advertiser_id='6936377' AND o.product_id=c.product_id WHERE o.product_id IS NULL) added,
  (SELECT COUNT(*) FROM ${AS_PRODUCTS} c JOIN cj_refresh_products o ON o.advertiser_id='6936377' AND o.product_id=c.product_id WHERE o.destination_url IS NOT c.destination_url) changed`).first();
 const {results:changes}=await db.prepare(`SELECT 'changed_existing_variant' kind,c.product_id sku,o.product_id prior_sku,o.destination_url old_destination,c.destination_url new_destination,
   EXISTS(SELECT 1 FROM cj_andaseat_variant_approvals a WHERE a.baseline_checkpoint=? AND a.product_id=c.product_id AND a.old_destination=o.destination_url AND a.new_destination=c.destination_url AND a.source='authenticated_cj_portal' AND a.verified_at<=?) approved
   FROM ${AS_PRODUCTS} c JOIN cj_refresh_products o ON o.advertiser_id='6936377' AND o.product_id=c.product_id WHERE o.destination_url IS NOT c.destination_url`).bind(s.baseline_checkpoint,now).all();
 const unapproved=changes.filter(x=>!x.approved&&!asApprovedChange(x.sku,x.old_destination,x.new_destination));
 if(!asStateValid(s)||s.received!==total||s.status!=='finalizing'||summary.n!==total||summary.urls!==total||original.n!==baseline||
    churn.lost>s.buffer||churn.added>s.buffer||!summary.oldest||now-summary.oldest>AS_MAX_AGE||
    !checkpoint?.complete||checkpoint.received!==baseline||checkpoint.expected_total!==baseline||checkpoint.updated_at!==s.baseline_checkpoint){
  await asHold(db,'coverage_freshness_or_checkpoint_review');return;
 }
 // Revalidate every saved offer before promotion, not just the incoming page.
 const {results:all}=await db.prepare(`SELECT * FROM ${AS_PRODUCTS}`).all();
 if(all.length!==total||all.some(x=>!asRow({id:x.product_id,title:x.title,description:x.description,imageLink:x.image_url,link:x.destination_url,isDeleted:false,price:{currency:'USD',amount:x.price_cents/100},linkCode:{clickUrl:x.affiliate_url}},x.updated_at))){await asHold(db,'saved_link_or_metadata_review');return;}
 // Complete collection is not acceptance. Hold all changed variants together for independent review.
 // Keep the complete scratch and old stage untouched until exact portal approvals are recorded.
 if(unapproved.length){await asDiagnosticHold(db,s,now,'complete_catalog_changed_variants_review',total,unapproved);return;}
 // Atomic scoped private stage reconciliation, guarded by the old checkpoint.
 // Existing public snapshots and cj_products are never updated here.
 const guard="EXISTS(SELECT 1 FROM cj_refresh_state WHERE advertiser_id='6936377' AND complete=1 AND received=? AND expected_total=? AND updated_at=?)";
 await db.batch([
  db.prepare("DELETE FROM cj_refresh_products WHERE advertiser_id='6936377' AND NOT EXISTS(SELECT 1 FROM "+AS_PRODUCTS+" c WHERE c.product_id=cj_refresh_products.product_id) AND "+guard).bind(baseline,baseline,s.baseline_checkpoint),
  db.prepare(`INSERT INTO cj_refresh_products(advertiser_id,product_id,title,description,image_url,destination_url,affiliate_url,price_cents,deleted,availability,updated_at)
   SELECT '6936377',product_id,title,description,image_url,destination_url,affiliate_url,price_cents,0,'unknown',updated_at FROM ${AS_PRODUCTS} WHERE ${guard}
   ON CONFLICT(advertiser_id,product_id) DO UPDATE SET title=excluded.title,description=excluded.description,image_url=excluded.image_url,destination_url=excluded.destination_url,affiliate_url=excluded.affiliate_url,price_cents=excluded.price_cents,deleted=excluded.deleted,availability=excluded.availability,updated_at=excluded.updated_at
   WHERE cj_refresh_products.title IS NOT excluded.title OR cj_refresh_products.description IS NOT excluded.description OR cj_refresh_products.image_url IS NOT excluded.image_url OR cj_refresh_products.destination_url IS NOT excluded.destination_url OR cj_refresh_products.affiliate_url IS NOT excluded.affiliate_url OR cj_refresh_products.price_cents IS NOT excluded.price_cents OR cj_refresh_products.deleted IS NOT excluded.deleted OR cj_refresh_products.availability IS NOT excluded.availability OR cj_refresh_products.updated_at IS NOT excluded.updated_at`).bind(baseline,baseline,s.baseline_checkpoint),
  db.prepare("UPDATE cj_refresh_state SET cursor=NULL,complete=1,received=?,expected_total=?,updated_at=? WHERE advertiser_id='6936377' AND "+guard).bind(total,total,now,baseline,baseline,s.baseline_checkpoint),
  db.prepare(`UPDATE ${AS_STATE} SET status='ready',last_result='fresh_native_links_staged',cursor=NULL WHERE singleton=1 AND EXISTS(SELECT 1 FROM cj_refresh_state WHERE advertiser_id='6936377' AND updated_at=? AND received=? AND expected_total=? AND complete=1)`).bind(now,total,total)
 ]);
 const audit=await db.prepare("SELECT COUNT(*) n,SUM(deleted=0 AND affiliate_url IS NOT NULL AND price_cents>0 AND image_url IS NOT NULL AND updated_at>=?) valid FROM cj_refresh_products WHERE advertiser_id='6936377'").bind(now-AS_MAX_AGE).first();
 const done=await db.prepare(`SELECT status FROM ${AS_STATE} WHERE singleton=1`).first();
 if(audit.n!==total||audit.valid!==total||done?.status!=='ready'){await asHold(db,'postcheck_failed');return;}
 console.log('AndaSeat '+total+' refreshed private offers ready for validation; baseline '+baseline+', added '+churn.added+', removed '+churn.lost);
}
// A ready stage remains available during its next private collection. Only an
// already claimed reserved slot may re-anchor to its exact completed checkpoint.
// Never self-clear review, change the retry calendar, or manufacture approvals.
async function asQueueReady(db,s,now){
 const checkpoint=await db.prepare("SELECT complete,received,expected_total,updated_at FROM cj_refresh_state WHERE advertiser_id='6936377'").first();
 const summary=await db.prepare("SELECT COUNT(*) n,COUNT(DISTINCT destination_url) urls,MIN(updated_at) oldest,SUM(deleted=0) active FROM cj_refresh_products WHERE advertiser_id='6936377'").first();
 const scratch=await db.prepare(`SELECT COUNT(*) n FROM ${AS_PRODUCTS}`).first();
 const total=s.expected_total;
 if(!asStateValid(s)||s.status!=='ready'||s.received!==total||!checkpoint?.complete||checkpoint.received!==total||checkpoint.expected_total!==total||checkpoint.updated_at!==s.last_attempt||summary.n!==total||summary.active!==total||summary.urls!==total||summary.oldest!==s.first_saved||scratch.n!==total||now-summary.oldest<AS_REQUEUE_AGE){await asHold(db,'ready_baseline_checkpoint_review');return null;}
 const guard="EXISTS(SELECT 1 FROM cj_refresh_state WHERE advertiser_id='6936377' AND complete=1 AND received=? AND expected_total=? AND updated_at=?)";
 const batch=await db.batch([
  db.prepare(`UPDATE ${AS_STATE} SET status='queued',baseline_checkpoint=?,baseline_total=?,buffer=?,expected_total=NULL,observed_total=NULL,cursor=NULL,received=0,restart_count=0,first_saved=0,last_attempt=?,last_result='automatic_freshness_requeue' WHERE singleton=1 AND status='ready' AND last_attempt=? AND received=? AND ${guard}`).bind(checkpoint.updated_at,total,inventoryBuffer(total),now,s.last_attempt,total,total,total,checkpoint.updated_at),
  db.prepare(`DELETE FROM ${AS_PRODUCTS} WHERE EXISTS(SELECT 1 FROM ${AS_STATE} WHERE singleton=1 AND status='queued' AND baseline_checkpoint=? AND last_attempt=? AND last_result='automatic_freshness_requeue' AND received=0)`).bind(checkpoint.updated_at,now)
 ]);
 if(batch[0].meta?.changes!==1||batch[1].meta?.changes!==scratch.n){await asHold(db,'ready_requeue_postcheck_review');return null;}
 return db.prepare(`SELECT * FROM ${AS_STATE} WHERE singleton=1`).first();
}
async function andaseatRefresh(event,env,allowReady=true){
 const db=env.CATALOG,now=Date.now(),slot=Math.floor(event.scheduledTime/RETRY_HOUR);
 if(new Date(event.scheduledTime).getUTCMinutes()!==45||slot%2!==0||Math.abs(now-event.scheduledTime)>300000||!env.CJ_ACCESS_TOKEN||!db)return false;
 let s=await db.prepare(`SELECT * FROM ${AS_STATE} WHERE singleton=1`).first();
 if(!s)return false;
 if(s.status==='review'&&s.last_result==='upstream_http_429'&&s.last_attempt+6*RETRY_HOUR>now)return true;
 if(s.status==='ready'&&(!allowReady||!s.first_saved||now-s.first_saved<AS_REQUEUE_AGE))return false;
 if(!['queued','collecting','finalizing','ready'].includes(s.status))return false;
 if(await db.prepare("SELECT 1 AS blocked FROM cj_blocked_retry_state WHERE last_result='upstream_http_429' AND next_attempt>? LIMIT 1").bind(now).first())return true;
 const claim=await db.prepare('UPDATE cj_blocked_retry_slot SET last_slot=? WHERE singleton=1 AND last_slot<?').bind(slot,slot).run();
 if(claim.meta?.changes!==1)return true;
 try{
  if(s.status==='ready'){s=await asQueueReady(db,s,now);if(!s)return true;}
  else await db.prepare(`UPDATE ${AS_STATE} SET last_attempt=? WHERE singleton=1`).bind(now).run();
  if(s.status==='finalizing'){await asFinalize(db,now,s);return true;}
  const old=await db.prepare("SELECT complete,received,expected_total,updated_at FROM cj_refresh_state WHERE advertiser_id='6936377'").first();
  const saved=await db.prepare(`SELECT COUNT(*) n FROM ${AS_PRODUCTS}`).first();
  if(!asStateValid(s)||!old?.complete||old.received!==s.baseline_total||old.expected_total!==s.baseline_total||old.updated_at!==s.baseline_checkpoint||saved.n!==s.received||
     (s.expected_total!==null&&s.received>=s.expected_total)||(s.first_saved&&now-s.first_saved>AS_MAX_AGE)){await asHold(db,'baseline_or_saved_count_review');return true;}
  const q='{ products(companyId:"8159385",partnerIds:["'+AS_ID+'"],limit:50,currency:"USD"'+(s.cursor?',page:'+JSON.stringify(s.cursor):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';
  const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:q});
  if(!r.ok){if(r.status===429){await db.batch([db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=MAX(next_attempt,?) WHERE status!='ready'").bind(now+6*RETRY_HOUR),db.prepare(`UPDATE ${AS_STATE} SET status='review',last_result='upstream_http_429' WHERE singleton=1`)]);}else await asHold(db,'upstream_http_'+r.status);return true;}
  const d=await r.json(),p=d.data?.products,raw=p?.resultList,next=p?.nextPage||null,total=Number(p?.totalCount);
  if(d.errors?.length||p?.totalCount==null||!Number.isSafeInteger(total)||p?.count==null||!Array.isArray(raw)||raw.length>50||Number(p.count)!==raw.length||
    raw.some(x=>!x||String(x.advertiserId)!==AS_ID||x.id==null)){await asHold(db,'unexpected_total_or_page_review');return true;}
  if(new Set(raw.map(x=>String(x.id))).size!==raw.length){
   const seen=new Map(),evidence=[];for(const x of raw){const sku=String(x.id),prior=seen.get(sku);if(prior)evidence.push({kind:'duplicate_sku_within_page',sku,prior_sku:sku,old_destination:prior.link,new_destination:x.link});else seen.set(sku,x);}
   await asDiagnosticHold(db,s,now,'unexpected_total_or_page_review',total,evidence);return true;
  }
  if(!withinInventoryBuffer(s.baseline_total,total)){await asHold(db,'count_outside_buffer_review',total);return true;}
  if(s.expected_total!==null&&s.expected_total!==total){await asRestart(db,s,total);return true;}
  const received=s.received+raw.length;
  if(raw.length!==Math.min(50,total-s.received)||(next&&(typeof next!=='string'||next===s.cursor||next.length>4096||received>=total))||(!next&&received!==total)){await asHold(db,'pagination_review',total);return true;}
  const rows=raw.map(x=>asRow(x,now));
  if(rows.some(x=>!x)){await asHold(db,'missing_or_incorrect_native_link_or_metadata',total);return true;}
  if(new Set(rows.map(x=>x.destination_url)).size!==rows.length){
   const seen=new Map(),evidence=[];for(const x of rows){const prior=seen.get(x.destination_url);if(prior)evidence.push({kind:'duplicate_destination_within_page',sku:x.product_id,prior_sku:prior.product_id,old_destination:prior.destination_url,new_destination:x.destination_url});else seen.set(x.destination_url,x);}
   await asDiagnosticHold(db,s,now,'duplicate_variant_destination',total,evidence);return true;
  }
  const input=JSON.stringify(rows);
  const {results:duplicates}=await db.prepare(`SELECT CASE WHEN o.product_id=json_extract(j.value,'$.product_id') THEN 'duplicate_sku_across_pages' ELSE 'duplicate_destination_across_pages' END kind,
   json_extract(j.value,'$.product_id') sku,o.product_id prior_sku,o.destination_url old_destination,json_extract(j.value,'$.destination_url') new_destination
   FROM ${AS_PRODUCTS} o JOIN json_each(?) j ON o.product_id=json_extract(j.value,'$.product_id') OR o.destination_url=json_extract(j.value,'$.destination_url') LIMIT 100`).bind(input).all();
  // Destination drift is quarantined in the private pass, not approved here.
  // Only duplicates or structurally invalid rows stop collection; exact destination review is at finalization.
  if(duplicates.length){await asDiagnosticHold(db,s,now,'duplicate_or_changed_existing_variant',total,duplicates);return true;}
  await db.batch([
   ...Array.from({length:Math.ceil(rows.length/10)},(_,i)=>db.prepare(asInsert).bind(JSON.stringify(rows.slice(i*10,i*10+10)))),
   db.prepare(`UPDATE ${AS_STATE} SET status=?,cursor=?,expected_total=?,observed_total=?,received=?,first_saved=CASE WHEN first_saved=0 THEN ? ELSE first_saved END,last_result=? WHERE singleton=1`).bind(next?'collecting':'finalizing',next,total,total,received,now,next?'page_saved':'last_page_saved')
  ]);
  if(!next)await asFinalize(db,now,await db.prepare(`SELECT * FROM ${AS_STATE} WHERE singleton=1`).first());
  return true;
 }catch{await asHold(db,'refresh_error_review');return true;}
}

// One bounded, explicitly portal-reconciled TOPOAK intake. No public or existing
// private stage mutations. Exact approvals compensate for above-buffer catalog churn.
// Prioritize the current AndaSeat cycle; a queued TOPOAK pass can then finish
// before starting another automatic AndaSeat cycle, within the shared reserved slots.
const TO_ID='8048365', TO_STATE='cj_topoak_intake_state', TO_APPROVALS='cj_topoak_intake_approvals', TO_PRODUCTS='cj_topoak_intake_products';
const toHash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h.toString(16).padStart(8,'0')};
const toSlot=(event,now)=>new Date(event.scheduledTime).getUTCMinutes()===45&&Math.floor(event.scheduledTime/RETRY_HOUR)%2===0&&Math.abs(now-event.scheduledTime)<=300000;
function toRow(x,now){
 const sku=String(x.id), title=typeof x.title==='string'?x.title.trim():'', desc=typeof x.description==='string'?x.description.trim():'';
 const dest=retrySafe(x.link),image=retrySafe(x.imageLink),amount=Number(x.price?.amount),price=Math.round(amount*100);
 if(!sku.trim()||sku.length>250||!title||!desc||!dest||!image||dest.length>2048||image.length>2048||x.isDeleted!==false||x.price?.currency!=='USD'||!Number.isFinite(amount)||!Number.isSafeInteger(price)||price<=0||Math.abs(amount-price/100)>0.000001)return null;
 const d=new URL(dest),i=new URL(image);
 if(d.hostname!=='topoakoverland.com'||!/^\/products\/[^/]+$/.test(d.pathname)||d.search||d.hash||i.hostname!=='cdn.shopify.com'||!i.pathname.startsWith('/s/files/1/0566/5970/5954/')||i.hash)return null;
 const aff=retryNative(x.linkCode?.clickUrl,sku,dest);
 if(!aff||new URL(aff).pathname!=='/click-101963419-17351649'||aff.length>4096)return null;
 return {product_id:sku,title:title.slice(0,350),description:desc.slice(0,4000),image_url:image,destination_url:dest,affiliate_url:aff,price_cents:price,updated_at:now};
}
const toInsert=`INSERT INTO ${TO_PRODUCTS}(product_id,title,description,image_url,destination_url,affiliate_url,price_cents,updated_at)
SELECT json_extract(value,'$.product_id'),json_extract(value,'$.title'),json_extract(value,'$.description'),json_extract(value,'$.image_url'),json_extract(value,'$.destination_url'),json_extract(value,'$.affiliate_url'),json_extract(value,'$.price_cents'),json_extract(value,'$.updated_at') FROM json_each(?)`;
async function toHold(db,reason,total=null,evidence=null){
 await db.prepare(`UPDATE ${TO_STATE} SET status='review',last_result=?,observed_total=COALESCE(?,observed_total),diagnostic_json=? WHERE singleton=1`).bind(reason,total,evidence?JSON.stringify(evidence):null).run();
}
async function toApproved(db,s,now){
 const {results}=await db.prepare(`SELECT * FROM ${TO_APPROVALS}`).all();
 if(s.approved_total!==135||results.length!==s.approved_total||s.verified_at>now||now-s.verified_at>36*RETRY_HOUR)return null;
 const lines=results.map(x=>[x.product_id,new URL(x.destination_url).pathname,x.price_cents/100,'',x.image_checksum].join('|')).sort();
 if(toHash(lines.join('\n'))!==s.evidence_checksum||results.some(x=>!x.destination_url.startsWith('https://topoakoverland.com/products/')||!Number.isSafeInteger(x.price_cents)||x.price_cents<=0||!(/^[a-f0-9]{8}$/).test(x.image_checksum)))return null;
 return new Map(results.map(x=>[x.product_id,x]));
}
function toMismatch(rows,approved){
 const bad=[];
 for(const x of rows){const a=approved.get(x.product_id),fields=[];
  if(!a)fields.push('unapproved_sku');
  else {if(x.destination_url!==a.destination_url)fields.push('destination');if(x.price_cents!==a.price_cents)fields.push('price');if(toHash(x.image_url)!==a.image_checksum)fields.push('image');}
  if(fields.length)bad.push({sku:x.product_id,fields,expected_destination:a?.destination_url||null,returned_destination:x.destination_url,expected_price:a?.price_cents||null,returned_price:x.price_cents,expected_image_checksum:a?.image_checksum||null,returned_image_checksum:toHash(x.image_url)});
 }
 return bad;
}
async function toBaseline(db,s){
 const old=await db.prepare("SELECT complete,received,expected_total,updated_at FROM cj_refresh_state WHERE advertiser_id='8048365'").first();
 const count=await db.prepare("SELECT COUNT(*) n,SUM(deleted=0) active FROM cj_refresh_products WHERE advertiser_id='8048365'").first();
 return old?.complete===1&&old.received===s.baseline_total&&old.expected_total===s.baseline_total&&old.updated_at===s.baseline_checkpoint&&count.n===s.baseline_total&&count.active===s.baseline_total;
}
async function toFinalize(db,s,now,approved){
 const {results:all}=await db.prepare(`SELECT * FROM ${TO_PRODUCTS}`).all();
 if(s.status!=='finalizing'||s.received!==s.approved_total||all.length!==s.approved_total||!s.first_saved||now-s.first_saved>AS_MAX_AGE||!(await toBaseline(db,s))){await toHold(db,'complete_coverage_or_freshness_review');return;}
 const valid=all.every(x=>x.updated_at>=s.first_saved&&x.updated_at<=now&&!!toRow({id:x.product_id,title:x.title,description:x.description,imageLink:x.image_url,link:x.destination_url,isDeleted:false,price:{currency:'USD',amount:x.price_cents/100},linkCode:{clickUrl:x.affiliate_url}},x.updated_at));
 const bad=toMismatch(all,approved);
 if(!valid||bad.length){await toHold(db,'complete_catalog_evidence_review',s.approved_total,bad);return;}
 await db.prepare(`UPDATE ${TO_STATE} SET status='ready',last_result='complete_private_candidate_verified',cursor=NULL,diagnostic_json=NULL WHERE singleton=1 AND status='finalizing' AND received=approved_total`).run();
 // Independent verification and separate authorization are still required.
 console.log('TOPOAK 135 private candidate records ready; old stage and public products unchanged');
}
async function topoakRefresh(event,env){
 const db=env.CATALOG,now=Date.now(),slot=Math.floor(event.scheduledTime/RETRY_HOUR);
 if(!toSlot(event,now)||!env.CJ_ACCESS_TOKEN||!db)return false;
 let s=await db.prepare(`SELECT * FROM ${TO_STATE} WHERE singleton=1`).first();
 if(!s||!['queued','collecting','finalizing'].includes(s.status))return false;
 if(await db.prepare("SELECT 1 AS blocked FROM cj_blocked_retry_state WHERE last_result='upstream_http_429' AND next_attempt>? LIMIT 1").bind(now).first())return true;
 const claim=await db.prepare('UPDATE cj_blocked_retry_slot SET last_slot=? WHERE singleton=1 AND last_slot<?').bind(slot,slot).run();
 if(claim.meta?.changes!==1)return true;
 await db.prepare(`UPDATE ${TO_STATE} SET last_attempt=? WHERE singleton=1`).bind(now).run();
 try{
  const approved=await toApproved(db,s,now);
  const saved=await db.prepare(`SELECT COUNT(*) n FROM ${TO_PRODUCTS}`).first();
  if(!approved||!(await toBaseline(db,s))||saved.n!==s.received||s.received>s.approved_total||(s.first_saved&&now-s.first_saved>AS_MAX_AGE)){await toHold(db,'approval_baseline_or_saved_count_review');return true;}
  if(s.status==='finalizing'){await toFinalize(db,s,now,approved);return true;}
  if(s.received>=s.approved_total){await toHold(db,'unexpected_saved_count');return true;}
  const q='{ products(companyId:"8159385",partnerIds:["'+TO_ID+'"],limit:50,currency:"USD"'+(s.cursor?',page:'+JSON.stringify(s.cursor):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';
  const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:q});
  if(!r.ok){
   if(r.status===429)await db.batch([db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=MAX(next_attempt,?) WHERE status!='ready'").bind(now+6*RETRY_HOUR),db.prepare(`UPDATE ${TO_STATE} SET status='review',last_result='upstream_http_429' WHERE singleton=1`)]);
   else await toHold(db,'upstream_http_'+r.status);
   return true;
  }
  const d=await r.json(),p=d.data?.products,raw=p?.resultList,next=p?.nextPage||null,total=Number(p?.totalCount);
  if(d.errors?.length||p?.totalCount==null||total!==s.approved_total||p?.count==null||!Array.isArray(raw)||Number(p.count)!==raw.length||raw.length!==Math.min(50,total-s.received)||raw.some(x=>!x||String(x.advertiserId)!==TO_ID||x.id==null)){await toHold(db,'unexpected_total_or_page_review',Number.isSafeInteger(total)?total:null);return true;}
  const received=s.received+raw.length;
  if(next&&(typeof next!=='string'||next===s.cursor||next.length>4096||received>=total)||!next&&received!==total){await toHold(db,'pagination_review',total);return true;}
  const invalid=raw.filter(x=>!toRow(x,now)).map(x=>String(x.id).slice(0,250));
  if(invalid.length){await toHold(db,'native_link_or_metadata_review',total,invalid);return true;}
  const rows=raw.map(x=>toRow(x,now)),distinct=new Set(rows.map(x=>x.product_id));
  if(distinct.size!==rows.length){await toHold(db,'duplicate_sku_within_page',total,rows.map(x=>x.product_id));return true;}
  const {results:dups}=await db.prepare(`SELECT product_id FROM ${TO_PRODUCTS} WHERE product_id IN (SELECT json_extract(value,'$.product_id') FROM json_each(?))`).bind(JSON.stringify(rows)).all();
  if(dups.length){await toHold(db,'duplicate_sku_across_pages',total,dups);return true;}
  // Keep structurally valid rows isolated even if the portal evidence differs.
  // Compare all 135 at finalization to report every discrepancy in one review.
  await db.batch([
   ...Array.from({length:Math.ceil(rows.length/10)},(_,i)=>db.prepare(toInsert).bind(JSON.stringify(rows.slice(i*10,i*10+10)))),
   db.prepare(`UPDATE ${TO_STATE} SET status=?,cursor=?,observed_total=?,received=?,first_saved=CASE WHEN first_saved=0 THEN ? ELSE first_saved END,last_result=? WHERE singleton=1`).bind(next?'collecting':'finalizing',next,total,received,now,next?'page_saved':'last_page_saved')
  ]);
  if(!next)await toFinalize(db,await db.prepare(`SELECT * FROM ${TO_STATE} WHERE singleton=1`).first(),now,approved);
  return true;
 }catch{await toHold(db,'refresh_error_review');return true;}
}

export default {fetch:normal.fetch,async scheduled(event,env){const ids=["7455332","7686542","7895424","7897821","8048365","6404897","7797916","7016567","6936377","7636568","5396115","8043073","7954971"];const {results}=await env.CATALOG.prepare("SELECT advertiser_id FROM cj_refresh_state WHERE complete=1").all();const done=new Set(results.map(x=>x.advertiser_id));if(new Date(event.scheduledTime).getUTCMinutes()!==0&&ids.some(id=>!done.has(id)))return targeted.scheduled(event,env);if(toSlot(event,Date.now())){const cooldown=await env.CATALOG.prepare(`SELECT 1 AS blocked FROM ${TO_STATE} WHERE status='review' AND last_result='upstream_http_429' AND last_attempt>?`).bind(Date.now()-6*RETRY_HOUR).first();if(cooldown)return;}if(await blockedRetry(event,env))return;if(await andaseatRefresh(event,env,false))return;if(await topoakRefresh(event,env))return;if(await andaseatRefresh(event,env))return;if(await abrPilot(event,env))return;return normal.scheduled(event,env)}};

