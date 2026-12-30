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
