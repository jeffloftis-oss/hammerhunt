import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {parsePage,runOneBatch} from '../functions/_shared/cj-metadata-backfill.js';
import {onRequestPost as scheduled} from '../functions/api/cj-metadata-scheduled.js';
import {onRequestPost as operator} from '../functions/api/cj-metadata-backfill.js';

const offset=750, expected=1110;
const row={id:'sku',advertiserId:'7455332',price:{amount:'299.99',currency:'USD'},salePrice:{amount:'119.99',currency:'USD'}};
const page=(totalCount,resultList)=>({data:{shoppingProducts:{totalCount,resultList}}});
function explain(data,code){
 assert.throws(()=>parsePage(data,offset,expected),e=>{
  assert.match(e.message,new RegExp('^CJ '+code+' '));
  assert.match(e.message,/offset=750 expected=1110/);
  assert.match(e.message,/checkpoint kept/);
  assert.ok(e.message.length<=120);
  assert.ok(!e.message.includes('SECRET_RESPONSE_TEXT'));
  return true;
 });
}
explain({errors:[{message:'SECRET_RESPONSE_TEXT'}],...page(expected,[row])},'GRAPHQL_ERRORS');
explain({},'MISSING_PAGE');
explain({data:{shoppingProducts:{totalCount:expected,resultList:'SECRET_RESPONSE_TEXT'}}},'INVALID_RESULT_LIST');
explain(page(null,[row]),'MISSING_TOTAL');
explain(page('SECRET_RESPONSE_TEXT',[row]),'INVALID_TOTAL');
explain(page(-1,[row]),'INVALID_TOTAL');
explain(page(expected,Array(51).fill(row)),'OVERSIZED_PAGE');
explain(page(1109,[row]),'TOTAL_CHANGED');
explain(page(expected,[]),'PREMATURE_EMPTY_PAGE');
explain(page(expected,[null]),'INVALID_PRODUCT_IDENTITY');
explain(page(expected,[{...row,advertiserId:'other'}]),'INVALID_PRODUCT_IDENTITY');
assert.throws(()=>parsePage(page(751,[row,row]),750,751),/OUT_OF_BOUNDS/);
const valid=parsePage(page(expected,[row,row]),offset,expected);
assert.equal(valid.received,2);
assert.equal(valid.rows.length,1);
assert.equal(valid.duplicates,1);
assert.equal(valid.finished,false);

function d1(){
 const db=new DatabaseSync(':memory:');
 return {db,prepare(sql){const st=db.prepare(sql);return {bind(...args){return {first:async()=>st.get(...args)||null,all:async()=>({results:st.all(...args)}),run:async()=>st.run(...args)}},first:async()=>st.get()||null,all:async()=>({results:st.all()}),run:async()=>st.run()}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const st of stmts)results.push(await st.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
}
const catalog=d1(),limits=d1(),now=Date.now();
catalog.db.exec(`
 CREATE TABLE cj_products(advertiser_id TEXT,product_id TEXT,price_cents INTEGER,deleted INTEGER);
 CREATE TABLE cj_refresh_products AS SELECT * FROM cj_products WHERE 0;
 INSERT INTO cj_refresh_products VALUES('7455332','sku',29999,0);
 CREATE TABLE cj_refresh_state(advertiser_id TEXT,complete INTEGER);
 INSERT INTO cj_refresh_state VALUES('7455332',1);
 CREATE TABLE cj_product_metadata(advertiser_id TEXT NOT NULL,product_id TEXT NOT NULL,regular_price_cents INTEGER,sale_price_cents INTEGER,currency TEXT,availability TEXT,color TEXT,size TEXT,item_group_id TEXT,is_bundle TEXT,multipack TEXT,shipping_price_cents INTEGER,shipping_currency TEXT,shipping_country TEXT,shipping_region TEXT,shipping_postal_code TEXT,shipping_service TEXT,shipping_location_group TEXT,minimum_handling_time TEXT,maximum_handling_time TEXT,minimum_transit_time TEXT,maximum_transit_time TEXT,updated_at INTEGER,PRIMARY KEY(advertiser_id,product_id));
 CREATE TABLE cj_metadata_backfill_state(advertiser_id TEXT PRIMARY KEY,run_started_at INTEGER NOT NULL,next_offset INTEGER NOT NULL,expected_total INTEGER,received INTEGER NOT NULL,matched INTEGER NOT NULL,skipped INTEGER NOT NULL,pass_finished INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);
`);
catalog.db.prepare("INSERT INTO cj_metadata_backfill_state VALUES('7455332',?,750,1110,750,750,0,0,?)").run(now-7200000,now-3600000);
catalog.db.prepare("INSERT INTO cj_product_metadata(advertiser_id,product_id,regular_price_cents,sale_price_cents,currency,updated_at) VALUES('7455332','sku',29999,11999,'USD',?)").run(now-3600000);
limits.db.exec(`CREATE TABLE limits(key TEXT PRIMARY KEY,count INTEGER,expires INTEGER);
 CREATE TABLE cj_metadata_scheduler_auth(name TEXT PRIMARY KEY,token_hash TEXT,enabled INTEGER);
 CREATE TABLE cj_metadata_scheduler_status(name TEXT PRIMARY KEY,last_attempt_at INTEGER,last_status INTEGER,last_error TEXT,last_success_at INTEGER,last_offset INTEGER,last_matched INTEGER,last_fresh_metadata INTEGER,last_next_offset INTEGER);`);
const serviceToken='a'.repeat(64);
const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serviceToken))),n=>n.toString(16).padStart(2,'0')).join('');
limits.db.prepare("INSERT INTO cj_metadata_scheduler_auth VALUES('oedro-hourly',?,1)").run(hash);
limits.db.prepare("INSERT INTO cj_metadata_scheduler_status VALUES('oedro-hourly',?,200,NULL,?,700,50,481,750)").run(now-3600000,now-3600000);
const env={CATALOG:catalog,API_LIMITS:limits,CJ_ACCESS_TOKEN:'mock-not-live',PUBLIC_STORE:'false',EBAY_TEST_KEY:'unit-test-password'};
const snapshot=()=>['cj_products','cj_refresh_products','cj_refresh_state','cj_product_metadata','cj_metadata_backfill_state'].map(t=>catalog.db.prepare('SELECT * FROM '+t).all());
const before=snapshot();
const originalFetch=globalThis.fetch;
let calls=0;
globalThis.fetch=async(url,options)=>{
 calls++;
 assert.match(options.body,/offset:750/);
 assert.equal(url,'https://ads.api.cj.com/query');
 return Response.json(page(1109,[row]));
};
try{
 const request=token=>new Request('https://preview.invalid/api/cj-metadata-scheduled',{method:'POST',headers:{Authorization:'Bearer '+token}});
 assert.equal((await scheduled({request:request('b'.repeat(64)),env})).status,401);
 assert.equal(calls,0);
 let result=await scheduled({request:request(serviceToken),env});
 assert.equal(result.status,502);
 let body=await result.json();
 assert.match(body.error,/TOTAL_CHANGED offset=750 expected=1110 actual=1109 rows=1/);
 assert.equal(calls,1);
 assert.deepEqual(snapshot(),before);
 const ledger=limits.db.prepare("SELECT * FROM cj_metadata_scheduler_status WHERE name='oedro-hourly'").get();
 assert.equal(ledger.last_status,502);
 assert.match(ledger.last_error,/TOTAL_CHANGED.*actual=1109/);
 assert.equal(ledger.last_next_offset,750);
 assert.equal(ledger.last_offset,700);
 assert.equal(ledger.last_success_at,now-3600000);
 const counts=limits.db.prepare('SELECT key,count FROM limits ORDER BY key').all();
 assert.equal(counts.length,2);
 assert.ok(counts.every(r=>r.count===1));
 // The operator status path displays the sanitized ledger without doing a feed call.
 result=await operator({env,request:new Request('https://preview.invalid/api/cj-metadata-backfill',{method:'POST',body:JSON.stringify({key:'unit-test-password',action:'status'})})});
 assert.equal(result.status,200);
 body=await result.json();
 assert.equal(body.pass.next_offset,750);
 assert.match(body.scheduler.lastAttempt.last_error,/TOTAL_CHANGED/);
 assert.equal(calls,1);
 // No automatic retry or repeat manual call after this failed attempt.
 assert.equal((await scheduled({request:request(serviceToken),env})).status,429);
 assert.equal((await runOneBatch(env,{now,allowSecondTest:true})).status,429);
 assert.equal(calls,1);
 assert.deepEqual(snapshot(),before);
 // Each error is tested with a separate future hourly slot, never a live request.
 for(const [index,code,mock] of [
  [1,'UPSTREAM_HTTP',async()=>new Response('SECRET_RESPONSE_TEXT',{status:400})],
  [2,'INVALID_JSON',async()=>new Response('SECRET_RESPONSE_TEXT')],
  [3,'REQUEST_FAILED',async()=>{throw Error('SECRET_RESPONSE_TEXT')}],
  [4,'GRAPHQL_ERRORS',async()=>Response.json({errors:[{message:'SECRET_RESPONSE_TEXT'}]})],
 ]) {
  let hits=0;
  const r=await runOneBatch(env,{now:now+index*3600000,fetcher:async()=>{hits++;return await mock()}});
  assert.equal(r.status,502);
  assert.match(r.error,new RegExp('^CJ '+code+' '));
  assert.ok(!r.error.includes('SECRET_RESPONSE_TEXT'));
  assert.equal(hits,1);
  assert.deepEqual(snapshot(),before);
 }
}finally{globalThis.fetch=originalFetch}
console.log('PASS: classified page failures, safe numeric diagnostics, auth and no-call status, retained checkpoint and importer data, one/hour caps, no retries or raw error leakage. All CJ responses mocked.');
