import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './candidate-v27.mjs';
const FRP='7954971',AIP='6404897',ALL='7797916',KING='7016567',EE='7227611',EAST='5396115';
const ids=['5357356','4297609','7455332','7686542','7895424','7897821','8048365',AIP,ALL,KING,'6936377','7636568',EAST,'8043073',FRP,EE];
const hosts={[FRP]:'www.frpmoto.com',[AIP]:'aiper.com',[ALL]:'iallpowers.com',[KING]:'www.kingscamo.com',[EE]:'www.electronicexpress.com',[EAST]:'www.eastwood.com'};
const cols='advertiser_id TEXT,product_id TEXT,title TEXT,description TEXT,image_url TEXT,destination_url TEXT,affiliate_url TEXT,price_cents INTEGER,deleted INTEGER,availability TEXT,updated_at INTEGER';
let now=Date.UTC(2026,11,26,20,45);const originalNow=Date.now;Date.now=()=>now;
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE cj_refresh_products('+cols+',PRIMARY KEY(advertiser_id,product_id)); CREATE TABLE cj_products('+cols+',PRIMARY KEY(advertiser_id,product_id)); CREATE TABLE cj_electronic_express_launch_20261223('+cols+'); CREATE TABLE cj_refresh_state(advertiser_id TEXT PRIMARY KEY,cursor TEXT,expected_total INTEGER,received INTEGER,complete INTEGER,updated_at INTEGER); CREATE TABLE cj_refresh_promotions(advertiser_id TEXT PRIMARY KEY,promoted_at INTEGER,product_count INTEGER); CREATE TABLE cj_import_state(advertiser_id TEXT PRIMARY KEY,cursor TEXT,expected_total INTEGER,received INTEGER,complete INTEGER,updated_at INTEGER)');
 db.exec(readFileSync(new URL('./test-migration.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('./topoak-intake-migration.sql',import.meta.url),'utf8'));
 db.prepare("UPDATE cj_abracadabra_pilot_state SET status='review'").run();
 for(const id of ids){const total=id===FRP?487:id===EE?1:0;const complete=id===EE?0:1;db.prepare('INSERT INTO cj_refresh_state VALUES(?,?,?,?,?,?)').run(id,null,total,id===EE?0:total,complete,now-86400000);if(id==='5357356'||id==='4297609')db.prepare('INSERT INTO cj_refresh_promotions VALUES(?,?,?)').run(id,now,0)}
 for(let n=0;n<487;n++){const x=item(FRP,n,false);db.prepare('INSERT INTO cj_refresh_products VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(FRP,x.id,x.title,x.description,x.imageLink,x.link,null,1000,0,'unknown',now-86400000)}
 const CATALOG={prepare(sql){const wrap=args=>({first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:db.prepare(sql).run(...args)}),exec:()=>({meta:db.prepare(sql).run(...args)})});return {...wrap([]),bind(...args){return wrap(args)}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.exec());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 return {db,env:{CATALOG,CJ_ACCESS_TOKEN:'fake'},calls:[]};
}
function item(id,n,link=true){
 let dest='https://'+(hosts[id]||'www.example.com')+'/product/'+n,sku='sku'+n;
 return {advertiserId:id,id:sku,title:'Product '+n,description:'Description',imageLink:'https://example.com/img',link:dest,isDeleted:false,price:{currency:'USD',amount:10},linkCode:{clickUrl:link?'https://www.anrdoezrs.net/click-101963419-12345?url='+encodeURIComponent(dest)+'&cjsku='+sku:null}};
}
const page=(id,total,start,link=true,extra={})=>{const n=Math.min(50,total-start);return new Response(JSON.stringify({data:{products:{count:n,totalCount:total,nextPage:start+n<total?'cursor'+(start+n):null,resultList:Array.from({length:n},(_,j)=>item(id,start+j,typeof link==='function'?link(start+j):link)),...extra}}}),{status:200})};
const state=(db,id)=>db.prepare('SELECT * FROM cj_blocked_retry_state WHERE advertiser_id=?').get(id);
const stage=(db,id)=>db.prepare('SELECT COUNT(*) n,COALESCE(SUM(affiliate_url IS NOT NULL),0) links FROM cj_refresh_products WHERE advertiser_id=?').get(id);
const only=(db,id)=>db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=CASE WHEN advertiser_id=? THEN 0 ELSE ? END").run(id,now+100*86400000);
const tick=async(w,when)=>{now=when;await worker.scheduled({scheduledTime:when},w.env)};
const t=Date.UTC(2026,11,26,20,45);
function mock(w,fn){globalThis.fetch=async (_,req)=>{const id=req.body.match(/partnerIds:\["(\d+)"\]/)[1],start=Number(req.body.match(/page:"cursor(\d+)"/)?.[1]||0);w.calls.push({id,start});return fn(id,start,req)}}
const TO='8048365',AS='6936377';
const toHash=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h.toString(16).padStart(8,'0')};
// Reuse the authenticated catalog shape without committing private portal data.
const items=Array.from({length:135},(_,i)=>{
 const sku='TEST-SKU-'+i,dest='https://topoakoverland.com/products/test-item-'+(i%46),price=10+i/100;
 const img='https://cdn.shopify.com/s/files/1/0566/5970/5954/files/test'+i+'.jpg?v=1730000000';
 return {id:sku,advertiserId:TO,title:'Camping product '+i,description:'Description '+i,link:dest,imageLink:img,price:{currency:'USD',amount:price},isDeleted:false,linkCode:{clickUrl:'https://www.kqzyfj.com/click-101963419-17351649?url='+encodeURIComponent(dest)+'&cjsku='+encodeURIComponent(sku)}};
});
const approved=items.map(x=>[x.id,x.link,Math.round(x.price.amount*100),toHash(x.imageLink)]);
const sum=toHash(approved.map(([sku,dest,price,img])=>[sku,new URL(dest).pathname,price/100,'',img].join('|')).sort().join('\n'));
const ss=w=>w.db.prepare('SELECT * FROM cj_topoak_intake_state').get();
const scratch=w=>w.db.prepare('SELECT count(*) n FROM cj_topoak_intake_products').get().n;
const old=w=>w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(TO);
const pub=w=>w.db.prepare("SELECT * FROM cj_products ORDER BY advertiser_id,product_id").all();
const snapshots=w=>w.db.prepare('SELECT * FROM cj_electronic_express_launch_20261223').all();
function toSetup(){
 const w=setup();
 w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=?").run(t+10*86400000);
 w.db.prepare("UPDATE cj_refresh_state SET received=103,expected_total=103,complete=1,updated_at=? WHERE advertiser_id=?").run(t-86400000,TO);
 for(let i=0;i<103;i++)w.db.prepare("INSERT INTO cj_refresh_products VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(TO,'old-'+i,'old','d',null,'https://topoakoverland.com/products/old-'+i,null,1000,0,'unknown',t-86400000);
 for(const id of ['5357356','4297609','7455332','7227611'])w.db.prepare("INSERT INTO cj_products VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(id,'live','live','d','https://example.com/i','https://example.com/p','https://example.com/a',100,0,'unknown',t-86400000);
 w.db.prepare("INSERT INTO cj_electronic_express_launch_20261223 VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(EE,'snapshot','live','d','https://example.com/i','https://example.com/p','https://example.com/a',100,0,'unknown',t-86400000);
 for(const x of approved)w.db.prepare('INSERT INTO cj_topoak_intake_approvals VALUES(?,?,?,?)').run(...x);
 w.db.prepare("INSERT INTO cj_topoak_intake_state(singleton,status,baseline_checkpoint,baseline_total,approved_total,evidence_checksum,verified_at,last_result) VALUES(1,'queued',?,103,135,?,?,'portal_reconciled_queued')").run(t-86400000,sum,t-1000);
 return w;
}
function tp(start,total=135,fn=x=>x){
 const rows=items.slice(start,Math.min(start+50,total)).map(x=>fn(structuredClone(x)));
 return new Response(JSON.stringify({data:{products:{count:rows.length,totalCount:total,nextPage:start+rows.length<total?'cursor'+(start+rows.length):null,resultList:rows}}}),{status:200});
}
{
 const w=toSetup(),old0=old(w),pub0=pub(w),snap0=snapshots(w);
 mock(w,(id,start)=>{assert.equal(id,TO);return tp(start)});
 await tick(w,t);assert.equal(ss(w).received,50);assert.equal(scratch(w),50);
 await tick(w,t);assert.equal(w.calls.length,1);
 await tick(w,t+7200000);assert.equal(ss(w).received,100);
 await tick(w,t+14400000);assert.equal(ss(w).status,'ready');assert.equal(scratch(w),135);
 assert.deepEqual(w.calls.map(x=>x.start),[0,50,100]);assert.deepEqual(old(w),old0);assert.deepEqual(pub(w),pub0);assert.deepEqual(snapshots(w),snap0);
 assert.equal(w.db.prepare('SELECT count(DISTINCT destination_url) n FROM cj_topoak_intake_products').get().n,46);
}
{
 const w=toSetup();mock(w,(id,start)=>tp(start,134));await tick(w,t);assert.equal(ss(w).last_result,'unexpected_total_or_page_review');assert.equal(scratch(w),0);
}
{
 const w=toSetup();mock(w,(id,start)=>tp(start,135,x=>{x.linkCode.clickUrl=x.linkCode.clickUrl.replace('17351649','9999');return x}));await tick(w,t);assert.equal(ss(w).last_result,'native_link_or_metadata_review');assert.equal(scratch(w),0);
}
{
 const w=toSetup();mock(w,(id,start)=>tp(start,135,x=>{if(x.id===items[0].id){x.link='https://topoakoverland.com/products/unapproved';x.linkCode.clickUrl='https://www.kqzyfj.com/click-101963419-17351649?url='+encodeURIComponent(x.link)+'&cjsku='+encodeURIComponent(x.id)}if(x.id===items[70].id)x.price.amount+=1;if(x.id===items[134].id)x.imageLink+='&changed=1';return x}));
 await tick(w,t);await tick(w,t+7200000);await tick(w,t+14400000);
 assert.equal(scratch(w),135);assert.equal(ss(w).status,'review');assert.equal(ss(w).last_result,'complete_catalog_evidence_review');assert.equal(JSON.parse(ss(w).diagnostic_json).length,3);assert.equal(old(w).length,103);
}
{
 const w=toSetup();mock(w,(id,start)=>tp(start,135,x=>start===50&&x.id===items[50].id?structuredClone(items[0]):x));await tick(w,t);await tick(w,t+7200000);assert.equal(ss(w).last_result,'duplicate_sku_across_pages');assert.equal(scratch(w),50);
}
{
 const w=toSetup();w.db.prepare("UPDATE cj_topoak_intake_approvals SET price_cents=price_cents+100 WHERE product_id=?").run(items[0].id);mock(w,()=>{throw Error('must not call')});await tick(w,t);assert.equal(w.calls.length,0);assert.equal(ss(w).last_result,'approval_baseline_or_saved_count_review');
}
{
 const w=toSetup();w.db.prepare("UPDATE cj_refresh_state SET updated_at=updated_at+1 WHERE advertiser_id=?").run(TO);mock(w,()=>{throw Error('must not call')});await tick(w,t);assert.equal(w.calls.length,0);assert.equal(ss(w).status,'review');
}
{
 const w=toSetup();mock(w,()=>new Response('limit',{status:429}));await tick(w,t);assert.equal(ss(w).last_result,'upstream_http_429');await tick(w,t+7200000);assert.equal(w.calls.length,1);assert.equal(scratch(w),0);
}
{
 const w=toSetup();w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=0 WHERE advertiser_id=?").run(AIP);mock(w,(id,start)=>{assert.equal(id,AIP);return page(AIP,0,0)});await tick(w,t);assert.equal(w.calls[0].id,AIP);assert.equal(ss(w).status,'queued');
}
{
 const w=toSetup();w.db.prepare("INSERT OR REPLACE INTO cj_andaseat_launch_refresh_state_v2(singleton,status,baseline_checkpoint,baseline_total,buffer,last_attempt) VALUES(1,'queued',?,137,14,0)").run(t-86400000);
 w.db.prepare("UPDATE cj_refresh_state SET received=137,expected_total=137,complete=1,updated_at=? WHERE advertiser_id=?").run(t-86400000,AS);
 mock(w,(id,start)=>{assert.equal(id,AS);return new Response('limit',{status:429})});await tick(w,t);assert.equal(w.calls[0].id,AS);assert.equal(ss(w).status,'queued');assert.equal(scratch(w),0);
}
{
 const w=toSetup();w.db.prepare("INSERT OR REPLACE INTO cj_andaseat_launch_refresh_state_v2(singleton,status,baseline_checkpoint,baseline_total,buffer,first_saved,last_attempt,expected_total,received) VALUES(1,'ready',?,137,14,?,?,137,137)").run(t-86400000,t-7*3600000,t-3*3600000);
 mock(w,(id,start)=>{assert.equal(id,TO);return tp(start)});await tick(w,t);assert.equal(w.calls[0].id,TO);assert.equal(ss(w).received,50);
}
{
 const w=toSetup();mock(w,(id,start)=>tp(start));await tick(w,t);await tick(w,t+7200000);await tick(w,t+14*3600000);assert.equal(ss(w).status,'review');assert.equal(w.calls.length,2,'stale scratch refused before CJ call');
}
console.log('TOPOAK: full 135, 46 shared destinations, complete discrepancy reporting, exact link, duplicates, approval/checkpoint, stale, shared cooldown and priorities passed');
Date.now=originalNow;
