import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {runOneBatch,getBackfillStatus,parsePage} from '../functions/_shared/cj-metadata-backfill.js';
const id='7455332',now=Date.UTC(2026,11,23,19,17),hour=3600000;
function d1(){
 const db=new DatabaseSync(':memory:');
 return {db,prepare(sql){const st=db.prepare(sql);return {bind(...args){return {first:async()=>st.get(...args)||null,all:async()=>({results:st.all(...args)}),run:async()=>st.run(...args)}},first:async()=>st.get()||null,all:async()=>({results:st.all()}),run:async()=>st.run()}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const st of stmts)results.push(await st.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
}
function setup(seed=true){
 const CATALOG=d1(),API_LIMITS=d1(),c=CATALOG.db,l=API_LIMITS.db;
 c.exec(`CREATE TABLE cj_products(advertiser_id TEXT,product_id TEXT,price_cents INTEGER,deleted INTEGER);
 CREATE TABLE cj_refresh_products AS SELECT * FROM cj_products WHERE 0;
 CREATE TABLE cj_refresh_state(advertiser_id TEXT,complete INTEGER);
 INSERT INTO cj_refresh_state VALUES('7455332',1);
 CREATE TABLE cj_product_metadata(advertiser_id TEXT NOT NULL,product_id TEXT NOT NULL,regular_price_cents INTEGER,sale_price_cents INTEGER,currency TEXT,availability TEXT,color TEXT,size TEXT,item_group_id TEXT,is_bundle TEXT,multipack TEXT,shipping_price_cents INTEGER,shipping_currency TEXT,shipping_country TEXT,shipping_region TEXT,shipping_postal_code TEXT,shipping_service TEXT,shipping_location_group TEXT,minimum_handling_time TEXT,maximum_handling_time TEXT,minimum_transit_time TEXT,maximum_transit_time TEXT,updated_at INTEGER,PRIMARY KEY(advertiser_id,product_id));
 CREATE TABLE cj_metadata_backfill_state(advertiser_id TEXT PRIMARY KEY,run_started_at INTEGER NOT NULL,next_offset INTEGER NOT NULL,expected_total INTEGER,received INTEGER NOT NULL,matched INTEGER NOT NULL,skipped INTEGER NOT NULL,pass_finished INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);`);
 for(let i=0;i<1114;i++){c.prepare('INSERT INTO cj_products VALUES(?,?,29999,0)').run(id,'SKU'+i);if(i<1110)c.prepare('INSERT INTO cj_refresh_products VALUES(?,?,29999,0)').run(id,'SKU'+i)}
 for(let i=0;i<481;i++)c.prepare("INSERT INTO cj_product_metadata(advertiser_id,product_id,regular_price_cents,sale_price_cents,currency,updated_at) VALUES(?,?,29999,11999,'USD',?)").run(id,'SKU'+i,now-hour*2);
 c.prepare("INSERT INTO cj_metadata_backfill_state VALUES(?,?,750,1110,750,750,0,0,?)").run(id,now-hour*17,now-hour*10);
 l.exec("CREATE TABLE limits(key TEXT PRIMARY KEY,count INTEGER,expires INTEGER); CREATE TABLE cj_metadata_scheduler_status(name TEXT PRIMARY KEY,last_attempt_at INTEGER,last_status INTEGER,last_error TEXT)");
 if(seed)l.prepare("INSERT INTO cj_metadata_scheduler_status VALUES('oedro-hourly',?,502,?)").run(now-hour,'CJ TOTAL_CHANGED offset=750 expected=1110 actual=1114 rows=50; checkpoint kept');
 return {env:{CATALOG,API_LIMITS,CJ_ACCESS_TOKEN:'mock'},c,l};
}
const row=(sku,advertiserId=id,regular='299.99')=>({id:sku,advertiserId,price:{amount:regular,currency:'USD'},salePrice:{amount:'119.99',currency:'USD'}});
const page=(total,rows)=>Response.json({data:{shoppingProducts:{totalCount:total,resultList:rows}}});
const a=setup();
const state=()=>a.c.prepare('SELECT * FROM cj_metadata_backfill_state').get();
const metadata=()=>a.c.prepare('SELECT * FROM cj_product_metadata ORDER BY product_id').all();
const tables=()=>['cj_products','cj_refresh_products','cj_refresh_state'].map(t=>a.c.prepare('SELECT * FROM '+t).all());
const before=state(),saved=metadata(),catalogBefore=tables();
let hits=0;
async function call(time,offset,response){
 return runOneBatch(a.env,{now:time,fetcher:async(_,req)=>{hits++;assert.match(req.body,new RegExp('offset:'+offset+'(?:,|\\))'));return response()}});
}
// Old ledger causes the very first eligible batch to attempt offset zero, not 750;
// failure must not clear data or change checkpoint. Persist recovery across a new ledger error.
let r=await call(now,0,()=>new Response('transient',{status:503}));assert.equal(r.status,502);
assert.deepEqual(state(),before);assert.deepEqual(metadata(),saved);
assert.equal((await getBackfillStatus(a.env.CATALOG,now)).recovery.observed_total,1114);
a.l.prepare("UPDATE cj_metadata_scheduler_status SET last_attempt_at=?,last_error='CJ UPSTREAM_HTTP'").run(now);
r=await call(now,0,()=>{throw Error('not allowed')});assert.equal(r.status,429);assert.equal(hits,1);
r=await call(now+hour,0,()=>page(5000,[row('SKU0')]));assert.equal(r.status,502);assert.match(r.error,/RECOVERY_TOTAL_UNSAFE/);assert.deepEqual(state(),before);
r=await call(now+hour*2,0,()=>page(1114,[row('not-in-catalog')]));assert.equal(r.status,502);assert.match(r.error,/RECOVERY_NO_VERIFIED_MATCH/);assert.deepEqual(metadata(),saved);
r=await call(now+hour*3,0,()=>page(1114,[...Array.from({length:49},(_,i)=>row('SKU'+(480+i))),row('SKU1111')]));assert.equal(r.status,200);assert.equal(r.batch.matched,49);assert.equal(r.batch.skipped,1);assert.deepEqual(r.batch.countRecovery,{priorOffset:750,priorTotal:1110,newTotal:1114,priorMetadataPreserved:true});
assert.equal(state().next_offset,50);assert.equal(state().expected_total,1114);assert.equal(state().received,50);assert.equal(state().matched,49);assert.equal(metadata().length,529);assert.equal(a.c.prepare("SELECT updated_at FROM cj_product_metadata WHERE product_id='SKU0'").get().updated_at,now-2*hour);assert.deepEqual(tables(),catalogBefore);
const history=a.c.prepare('SELECT * FROM cj_metadata_backfill_recovery').get();assert.equal(history.old_offset,750);assert.equal(history.old_received,750);assert.equal(history.restarted_at,now+3*hour);assert.equal(history.new_total,1114);
r=await call(now+4*hour,50,()=>page(1114,[...Array.from({length:49},(_,i)=>row('SKU'+(528+i))),row('SKU528')]));assert.equal(r.status,200);assert.equal(r.batch.duplicatesWithinPage,1);assert.equal(state().next_offset,100);assert.equal(r.backfill.fullFreshCoverage,false);assert.equal(r.backfill.recovery,null);
// A future valid new mismatch discovered by either manual or scheduled code creates its
// own marker, but a malformed identity, zero or a grossly different count does not.
r=await call(now+5*hour,100,()=>page(1118,[row('SKU1','wrong')]));assert.equal(r.status,502);assert.match(r.error,/INVALID_PRODUCT_IDENTITY/);assert.equal((await getBackfillStatus(a.env.CATALOG,now+5*hour)).recovery,null);
r=await call(now+6*hour,100,()=>page(10000,[row('SKU1')]));assert.equal(r.status,502);assert.equal((await getBackfillStatus(a.env.CATALOG,now+6*hour)).recovery,null);
r=await call(now+7*hour,100,()=>page(1118,[row('SKU1')]));assert.equal(r.status,502);assert.match(r.error,/TOTAL_CHANGED/);assert.equal((await getBackfillStatus(a.env.CATALOG,now+7*hour)).recovery.observed_total,1118);assert.equal(state().next_offset,100);
assert.equal(hits,8);
console.log('PASS: current 1110→1114 ledger, bounded recovery persisted through transient failure, unsafe totals/unknown IDs rejected, old 481 records and all importer data retained, exact-price matching, 50-row restart and resume, duplicate reporting and count drift re-armed. Mock CJ only.');
