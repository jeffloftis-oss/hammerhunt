import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {onRequestPost as catalog} from '../functions/api/retailer-preview.js';
import {onRequest} from '../functions/_middleware.js';
import {makeQuery,parsePage,verifiedMetadata,getBackfillStatus,runOneBatch} from '../functions/_shared/cj-metadata-backfill.js';
function d1(){
 const db=new DatabaseSync(':memory:');
 return {db,prepare(sql){const st=db.prepare(sql);return {bind(...args){return {first:async()=>st.get(...args)||null,all:async()=>({results:st.all(...args)}),run:async()=>st.run(...args)}},first:async()=>st.get()||null,all:async()=>({results:st.all()}),run:async()=>st.run()}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const st of stmts)results.push(await st.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}}
}
const db=d1(),limits=d1();
db.db.exec(`CREATE TABLE cj_products (advertiser_id TEXT NOT NULL, product_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, image_url TEXT, destination_url TEXT, affiliate_url TEXT, price_cents INTEGER, deleted INTEGER NOT NULL DEFAULT 0, availability TEXT NOT NULL DEFAULT 'unknown', updated_at INTEGER NOT NULL, PRIMARY KEY(advertiser_id,product_id));
CREATE TABLE cj_refresh_products AS SELECT * FROM cj_products WHERE 0;
CREATE TABLE cj_refresh_state (advertiser_id TEXT PRIMARY KEY,cursor TEXT,expected_total INTEGER,received INTEGER NOT NULL DEFAULT 0,complete INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL);
CREATE TABLE cj_product_metadata (advertiser_id TEXT NOT NULL,product_id TEXT NOT NULL,regular_price_cents INTEGER CHECK(regular_price_cents>0),sale_price_cents INTEGER CHECK(sale_price_cents>0 AND sale_price_cents<regular_price_cents),currency TEXT,availability TEXT,color TEXT,size TEXT,item_group_id TEXT,is_bundle TEXT,multipack TEXT,shipping_price_cents INTEGER,shipping_currency TEXT,shipping_country TEXT,shipping_region TEXT,shipping_postal_code TEXT,shipping_service TEXT,shipping_location_group TEXT,minimum_handling_time TEXT,maximum_handling_time TEXT,minimum_transit_time TEXT,maximum_transit_time TEXT,updated_at INTEGER NOT NULL,PRIMARY KEY(advertiser_id,product_id));`);
limits.db.exec('CREATE TABLE limits(key TEXT PRIMARY KEY,count INTEGER,expires INTEGER)');
const now=Date.now();
const add=(id,sku,title,price,table='cj_products')=>db.db.prepare('INSERT INTO '+table+' VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,sku,title,'Description','https://example.com/image.jpg','https://example.com/product','https://example.com/affiliate',price,0,'unknown',now);
add('7455332','old','Old OEDRO',1000);add('7455332','sku1','2016-2022 Honda HR-V floor mats',29999,'cj_refresh_products');add('7455332','sku2','Ford F-150 2020-2023 mats',10000,'cj_refresh_products');add('7455332','sku3','Ford F-150 2020-2023 mirror',11000,'cj_refresh_products');add('7455332','stale','Ford F-150 2020-2023 lights',12000,'cj_refresh_products');add('5357356','r1','Rexing dash camera',20000);add('4297609','c1','Click and Grow planter',19900);
db.db.prepare('INSERT INTO cj_refresh_state VALUES(?,?,?,?,?,?)').run('7455332',null,4,4,1,now);
const insert=db.db.prepare('INSERT INTO cj_product_metadata(advertiser_id,product_id,regular_price_cents,sale_price_cents,currency,availability,shipping_price_cents,shipping_currency,shipping_country,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
insert.run('7455332','sku1',29999,10999,'USD','in stock',0,'USD','US',now);
insert.run('7455332','sku2',10000,null,'USD','out of stock',500,'USD','US',now);
insert.run('7455332','stale',12000,7000,'USD','in stock',0,'USD','US',now-86405000);
const env={PUBLIC_STORE:'false',EBAY_TEST_KEY:'test',CATALOG:db,API_LIMITS:limits,CJ_ACCESS_TOKEN:'mock'};
async function search(body){const result=await catalog({env,request:new Request('https://test.example/api/retailer-preview',{method:'POST',body:JSON.stringify({key:'test',id:'all',...body})})});const data=await result.json();assert.equal(result.status,200,JSON.stringify(data));return data}
let d=await search({sort:'deals'});assert.equal(d.total,1);assert.equal(d.items[0].price_cents,10999);assert.equal(d.items[0].shipping_price_cents,0);
d=await search({id:'7455332',sort:'asc'});assert.equal(d.total,4);assert.equal(d.items[0].product_id,'sku2');assert.equal(d.items[0].shipping_price_cents,500);assert.equal(d.items.find(x=>x.product_id==='stale').sale_price_cents,null);
d=await search({id:'5357356'});assert.equal(d.total,1);assert.equal(d.items[0].title,'Rexing dash camera');
d=await search({id:'4297609'});assert.equal(d.total,1);
d=await search({vehicle:{year:2021,make:'Ford',model:'F-150'}});assert.equal(d.total,3);
d=await search({vehicle:{year:2021,make:'Honda',model:'HR-V'},sort:'deals'});assert.equal(d.total,1);
const next=()=>new Response('original');assert.equal((await onRequest({request:new Request('https://abc.hammerhunt-v2.pages.dev/oedro'),env,next})).headers.get('Location'),'https://abc.hammerhunt-v2.pages.dev/retailer-preview?retailer=7455332');assert.equal(await (await onRequest({request:new Request('https://hammerhunt.com/oedro'),env,next})).text(),'original');assert.equal(await (await onRequest({request:new Request('https://abc.hammerhunt-v2.pages.dev/ebay'),env,next})).text(),'original');assert.equal(await (await onRequest({request:new Request('https://abc.hammerhunt-v2.pages.dev/'),env:{...env,PUBLIC_STORE:'true'},next})).text(),'original');
assert.match(makeQuery(50),/shoppingProducts.*offset:50/);
const row={id:'sku3',advertiserId:'7455332',price:{amount:'110',currency:'USD'},salePrice:{amount:'90',currency:'USD'},shipping:null,availability:'in stock'};
assert.equal(verifiedMetadata(row,11000).shipping,null);assert.equal(verifiedMetadata(row,12000),null);assert.equal(verifiedMetadata({...row,salePrice:{amount:'120',currency:'USD'}},11000),null);
assert.throws(()=>parsePage({data:{shoppingProducts:{totalCount:6,resultList:[{...row,advertiserId:'other'}]}}},0,null));
const page=parsePage({data:{shoppingProducts:{totalCount:2,resultList:[row,row]}}},0,null);assert.equal(page.duplicates,1);assert.equal(page.rows.length,1);
let status=await getBackfillStatus(db,now);assert.equal(status.catalogCount,4);assert.equal(status.freshMetadata,2);assert.equal(status.fullFreshCoverage,false);
let calls=0;const mock=async(url,options)=>{calls++;assert.match(options.body,/shoppingProducts/);return Response.json({data:{shoppingProducts:{totalCount:2,resultList:[row,{...row,id:'missing'}]}}})};
const before=db.db.prepare('SELECT * FROM cj_refresh_products ORDER BY product_id').all();
const result=await runOneBatch(env,{now,fetcher:mock});assert.equal(result.status,200,JSON.stringify(result));assert.equal(result.batch.matched,1);assert.equal(result.batch.skipped,1);assert.equal(result.backfill.freshMetadata,3);assert.equal(result.backfill.fullFreshCoverage,false);assert.deepEqual(db.db.prepare('SELECT * FROM cj_refresh_products ORDER BY product_id').all(),before);assert.equal(calls,1);
assert.equal((await runOneBatch(env,{now,fetcher:mock})).status,409);assert.equal(calls,1);
console.log('PASS: shared catalog filters, sale freshness, vehicle matching, shipping, preview-only routes, mock metadata matching/coverage/checkpoint, and importer isolation. No live CJ calls.');
