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

export default {fetch:normal.fetch,async scheduled(event,env){const ids=["7455332","7686542","7895424","7897821","8048365","6404897","7797916","7016567","6936377","7636568","5396115","8043073","7954971"];const {results}=await env.CATALOG.prepare("SELECT advertiser_id FROM cj_refresh_state WHERE complete=1").all();const done=new Set(results.map(x=>x.advertiser_id));if(new Date(event.scheduledTime).getUTCMinutes()!==0&&ids.some(id=>!done.has(id)))return targeted.scheduled(event,env);if(await blockedRetry(event,env))return;return normal.scheduled(event,env)}};