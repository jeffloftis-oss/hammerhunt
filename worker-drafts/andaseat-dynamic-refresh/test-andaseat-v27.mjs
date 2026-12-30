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
const AS='6936377',count=w=>w.db.prepare("SELECT COUNT(*) n FROM cj_andaseat_launch_refresh_products_v2").get().n;
function asItem(n,overrides={}){
 const sku='CHAIR-'+n,dest='https://www.andaseat.com/products/chair-'+n+'?variant='+String(40000000000000+n);
 return {advertiserId:AS,id:sku,title:'Chair '+n,description:'Gaming chair',imageLink:'https://cdn.shopify.com/s/files/a.jpg',link:dest,isDeleted:false,price:{currency:'USD',amount:199.99},linkCode:{clickUrl:'https://www.kqzyfj.com/click-101963419-15730018?url='+encodeURIComponent(dest)+'&cjsku='+sku},...overrides};
}
function asSetup(baseline=138){
 const w=setup();w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=?").run(t+10*86400000);
 w.db.prepare("UPDATE cj_abracadabra_pilot_state SET status='queued'").run();
 w.db.prepare("UPDATE cj_refresh_state SET received=?,expected_total=?,complete=1,updated_at=? WHERE advertiser_id=?").run(baseline,baseline,t-7*86400000,AS);
 for(let n=0;n<baseline;n++){let x=asItem(n);w.db.prepare('INSERT INTO cj_refresh_products VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(AS,x.id,x.title,x.description,x.imageLink,x.link,x.linkCode.clickUrl,10999,0,'unknown',t-7*86400000)}
 w.db.prepare("INSERT INTO cj_andaseat_launch_refresh_state(singleton,status,baseline_checkpoint,last_result,last_attempt) VALUES(1,'review',?,'unexpected_total_or_page_review',?)").run(t-7*86400000,t-7200000);
 w.db.exec(readFileSync(new URL('./migration.sql',import.meta.url),'utf8'));
 w.db.exec(readFileSync(new URL('./variant-approvals-migration.sql',import.meta.url),'utf8'));
 assert.equal(stateAS(w).baseline_total,baseline);assert.equal(stateAS(w).buffer,Math.max(10,Math.ceil(baseline/10)));
 return w;
}
const stateAS=w=>w.db.prepare("SELECT * FROM cj_andaseat_launch_refresh_state_v2").get();
const stageAS=w=>w.db.prepare("SELECT COUNT(*) n,MIN(updated_at) oldest,SUM(price_cents=19999) fresh FROM cj_refresh_products WHERE advertiser_id=?").get(AS);
function asPage(start,total=138,f=asItem){let n=Math.min(50,total-start);return new Response(JSON.stringify({data:{products:{count:n,totalCount:total,nextPage:start+n<total?'cursor'+(start+n):null,resultList:Array.from({length:n},(_,i)=>f(start+i))}}}),{status:200})}
{
 const w=asSetup();
 const live=w.db.prepare('INSERT INTO cj_products VALUES(?,?,?,?,?,?,?,?,?,?,?)');
 for(const id of ['5357356','4297609','7227611','7455332',AS])live.run(id,'sentinel','Live','d','https://example.com/i','https://example.com/d','https://example.com/affiliate',99,0,'unknown',t-1234);
 const publicBefore=w.db.prepare('SELECT * FROM cj_products ORDER BY advertiser_id').all();
 mock(w,(id,start)=>{assert.equal(id,AS);return asPage(start)});
 await tick(w,t);assert.equal(stateAS(w).received,50);assert.equal(stageAS(w).fresh,0);assert.equal(count(w),50);
 await tick(w,t);assert.equal(w.calls.length,1);
 await tick(w,t+7200000);assert.equal(stateAS(w).received,100);assert.equal(stageAS(w).fresh,0);
 await tick(w,t+14400000);assert.equal(stateAS(w).status,'ready');assert.equal(count(w),138);assert.equal(stageAS(w).fresh,138);assert.equal(stageAS(w).oldest,t);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_products ORDER BY advertiser_id").all(),publicBefore);
 assert.equal(w.db.prepare("SELECT accepted FROM cj_abracadabra_pilot_state").get().accepted,0);
 assert.deepEqual(w.calls.map(x=>x.start),[0,50,100]);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,153));await tick(w,t);assert.equal(stateAS(w).status,'review');assert.equal(stateAS(w).last_result,'count_outside_buffer_review');assert.equal(stateAS(w).observed_total,153);assert.equal(stageAS(w).fresh,0);assert.equal(count(w),0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>asItem(n,{linkCode:null})));await tick(w,t);assert.equal(stateAS(w).last_result,'missing_or_incorrect_native_link_or_metadata');assert.equal(stageAS(w).fresh,0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>{const x=asItem(n);x.linkCode.clickUrl=x.linkCode.clickUrl.replace('15730018','99999');return x}));await tick(w,t);assert.equal(stateAS(w).status,'review');assert.equal(count(w),0);
}
// All three pages, including changed variants, remain quarantined until exact independent approvals.
function changed(n){const x=asItem(n);const old=x.link;x.link=x.link.replace(/variant=\d+$/,'variant='+String(50000000000000+n));x.linkCode.clickUrl=x.linkCode.clickUrl.replace(encodeURIComponent(old),encodeURIComponent(x.link));return x}
{
 const w=asSetup();
 mock(w,(id,start)=>asPage(start,137,changed));
 const before=w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(AS);
 const liveBefore=w.db.prepare("SELECT * FROM cj_products").all();
 await tick(w,t);assert.equal(stateAS(w).status,'collecting');assert.equal(count(w),50);
 await tick(w,t+7200000);assert.equal(stateAS(w).status,'collecting');assert.equal(count(w),100);
 await tick(w,t+14400000);assert.equal(stateAS(w).status,'review');assert.equal(stateAS(w).last_result,'complete_catalog_changed_variants_review');assert.equal(stateAS(w).received,137);assert.equal(count(w),137);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(AS),before);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_products").all(),liveBefore);
 const d=w.db.prepare("SELECT * FROM cj_andaseat_variant_diagnostics").get();const evidence=JSON.parse(d.evidence_json);
 assert.equal(evidence.length,137,'do not truncate complete review evidence');assert.equal(evidence[0].kind,'changed_existing_variant');assert.equal(evidence[0].sku,'CHAIR-0');assert.notEqual(evidence[0].old_destination,evidence[0].new_destination);assert.equal(Object.keys(evidence[0]).length,5);
 assert.equal(w.db.prepare('SELECT COUNT(*) n FROM cj_andaseat_variant_approvals').get().n,0,'worker must not self-approve');
 const approve=w.db.prepare("INSERT INTO cj_andaseat_variant_approvals VALUES(?,?,?,?,?,?)");
 for(const e of evidence.slice(0,-1))approve.run(stateAS(w).baseline_checkpoint,e.sku,e.old_destination,e.new_destination,'authenticated_cj_portal',t+14400000);
 const last=evidence.at(-1);
 // Incorrect old checkpoint, old destination, or new destination never grants approval.
 approve.run(stateAS(w).baseline_checkpoint-1,last.sku,last.old_destination,last.new_destination,'authenticated_cj_portal',t+14400000);
 approve.run(stateAS(w).baseline_checkpoint,last.sku,last.old_destination,last.new_destination+'0','authenticated_cj_portal',t+14400000);
 w.db.prepare("UPDATE cj_andaseat_launch_refresh_state_v2 SET status='finalizing'").run();
 await tick(w,t+21600000);assert.equal(stateAS(w).last_result,'complete_catalog_changed_variants_review');assert.equal(w.calls.length,3,'finalize uses no CJ request');assert.equal(stageAS(w).n,138);assert.equal(stageAS(w).fresh,0);
 const latest=JSON.parse(w.db.prepare("SELECT evidence_json FROM cj_andaseat_variant_diagnostics ORDER BY attempt_at DESC LIMIT 1").get().evidence_json);assert.equal(latest.length,1);assert.equal(latest[0].sku,last.sku);
 approve.run(stateAS(w).baseline_checkpoint,last.sku,last.old_destination,last.new_destination,'authenticated_cj_portal',t+21600000);
 w.db.prepare("UPDATE cj_andaseat_launch_refresh_state_v2 SET status='finalizing'").run();
 await tick(w,t+28800000);assert.equal(stateAS(w).status,'ready');assert.equal(stageAS(w).n,137);assert.equal(stageAS(w).fresh,137);assert.equal(w.calls.length,3);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_products").all(),liveBefore);
}
{
 // A changed variant never masks a bad native link later in the sweep.
 const w=asSetup();mock(w,(id,start)=>asPage(start,137,n=>n===100?{...changed(n),linkCode:null}:changed(n)));
 await tick(w,t);await tick(w,t+7200000);await tick(w,t+14400000);
 assert.equal(stateAS(w).last_result,'missing_or_incorrect_native_link_or_metadata');assert.equal(count(w),100);assert.equal(stageAS(w).fresh,0);
}
{
 // Even after review/approvals, expired data must not promote.
 const w=asSetup();mock(w,(id,start)=>asPage(start,137,changed));
 for(let i=0;i<3;i++)await tick(w,t+i*7200000);
 w.db.prepare("UPDATE cj_andaseat_launch_refresh_state_v2 SET status='finalizing'").run();
 await tick(w,t+14*3600000);assert.equal(stateAS(w).last_result,'coverage_freshness_or_checkpoint_review');assert.equal(stageAS(w).n,138);assert.equal(stageAS(w).fresh,0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>asItem(n%50)));await tick(w,t);await tick(w,t+7200000);assert.equal(stateAS(w).status,'review');assert.equal(stageAS(w).fresh,0);assert.equal(count(w),50);const d=w.db.prepare("SELECT * FROM cj_andaseat_variant_diagnostics").get();assert.equal(JSON.parse(d.evidence_json)[0].kind,'duplicate_sku_across_pages');
}
{
 const w=asSetup();mock(w,()=>new Response('limited',{status:429}));await tick(w,t);assert.equal(stateAS(w).last_result,'upstream_http_429');await tick(w,t+7200000);assert.equal(w.calls.length,1);assert.equal(stageAS(w).fresh,0);
}
{
 const w=asSetup();w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=0 WHERE advertiser_id=?").run(FRP);mock(w,(id,start)=>{assert.equal(id,FRP);return page(FRP,487,start,true)});await tick(w,t);assert.equal(stateAS(w).received,0);assert.equal(count(w),0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start));await tick(w,t);await tick(w,t+14*3600000);assert.equal(stateAS(w).last_result,'baseline_or_saved_count_review');assert.equal(w.calls.length,1);assert.equal(stageAS(w).fresh,0);
}

// Both limits inclusive: accept real inventory additions/removals, not partial passes.
for(const [baseline,total] of [[138,124],[138,139],[138,152],[50,40],[50,60]]){
 const w=asSetup(baseline);
 mock(w,(id,start)=>asPage(start,total));
 const steps=Math.ceil(total/50);
 for(let i=0;i<steps;i++){await tick(w,t+i*7200000);if(i<steps-1){assert.equal(stageAS(w).n,baseline);assert.equal(stageAS(w).fresh,0)}}
 assert.equal(stateAS(w).status,'ready',JSON.stringify(stateAS(w)));assert.equal(stageAS(w).n,total);assert.equal(stageAS(w).fresh,total);
 assert.equal(w.db.prepare("SELECT expected_total FROM cj_refresh_state WHERE advertiser_id=?").get(AS).expected_total,total);
 assert.equal(w.calls.length,steps);
}
for(const [baseline,total] of [[138,123],[50,39],[50,61],[50,0]]){
 const w=asSetup(baseline);mock(w,(id,start)=>asPage(start,total));await tick(w,t);assert.equal(stateAS(w).status,'review');assert.equal(stateAS(w).last_result,'count_outside_buffer_review');assert.equal(stageAS(w).n,baseline);
}
// A drift during collection restarts only on a later reserved tick; no page splicing.
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,w.calls.length===1?138:142));await tick(w,t);await tick(w,t+7200000);
 assert.equal(stateAS(w).status,'queued');assert.equal(stateAS(w).restart_count,1);assert.equal(count(w),0);assert.equal(stageAS(w).n,138);assert.equal(w.calls.length,2);
 await tick(w,t+7200000);assert.equal(w.calls.length,2);
 for(let i=2;i<5;i++)await tick(w,t+i*7200000);
 assert.equal(stateAS(w).status,'ready');assert.equal(stageAS(w).n,142);assert.deepEqual(w.calls.map(x=>x.start),[0,50,0,50,100]);
}
// Gross churn despite identical net count must not replace the stage.
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>asItem(n+15)));
 for(let i=0;i<3;i++)await tick(w,t+i*7200000);
 assert.equal(stateAS(w).status,'review');assert.equal(stageAS(w).fresh,0);assert.equal(stageAS(w).n,138);
}
// An out-of-buffer mid-pass total preserves scratch and stage; no immediate retry.
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,start?160:138));await tick(w,t);await tick(w,t+7200000);assert.equal(stateAS(w).last_result,'count_outside_buffer_review');assert.equal(count(w),50);assert.equal(stageAS(w).fresh,0);assert.equal(w.calls.length,2);
}
// DB constraint prevents drift outside the same worker bounds.
{
 const w=asSetup();assert.throws(()=>w.db.prepare("UPDATE cj_andaseat_launch_refresh_state_v2 SET expected_total=153").run(),/CHECK/);assert.throws(()=>w.db.prepare("UPDATE cj_andaseat_launch_refresh_state_v2 SET buffer=10").run(),/CHECK/);
 assert.equal(w.db.prepare("SELECT last_result FROM cj_andaseat_launch_refresh_state").get().last_result,'unexpected_total_or_page_review');
}
// Within-page duplicate SKU and duplicate destinations report exact identities without saving any products.
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>asItem(n%25)));await tick(w,t);
 const d=w.db.prepare("SELECT * FROM cj_andaseat_variant_diagnostics").get();assert.equal(JSON.parse(d.evidence_json)[0].kind,'duplicate_sku_within_page');assert.equal(count(w),0);assert.equal(stateAS(w).status,'review');
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>{const x=asItem(n);if(n===1){const old=x.link;x.link=asItem(0).link;x.linkCode.clickUrl=x.linkCode.clickUrl.replace(encodeURIComponent(old),encodeURIComponent(x.link));}return x}));await tick(w,t);
 const d=w.db.prepare("SELECT * FROM cj_andaseat_variant_diagnostics").get();assert.equal(JSON.parse(d.evidence_json)[0].kind,'duplicate_destination_within_page');assert.equal(count(w),0);assert.equal(stateAS(w).status,'review');assert.equal(stageAS(w).n,138);
}
// Ready auto-requeues at six hours using the same claimed slot; no public data,
 // prior complete checkpoint or stage changes until the entire new pass passes.
{
 const w=asSetup();mock(w,(id,start)=>{assert.equal(id,AS);return asPage(start,137)});
 const before=w.db.prepare("SELECT * FROM cj_products").all();
 for(let i=0;i<3;i++)await tick(w,t+i*7200000);
 const completed=stateAS(w);assert.equal(completed.status,'ready');assert.equal(completed.received,137);
 const stageBefore=w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(AS);
 const cp=w.db.prepare("SELECT * FROM cj_refresh_state WHERE advertiser_id=?").get(AS);
 // At 5h no ready-state refresh; this is not a reserved minute anyway.
 // Replaying the previous reserved slot must not consume another request.
 await tick(w,t+4*3600000);assert.equal(w.calls.length,3);
 await tick(w,t+6*3600000);assert.equal(w.calls.length,4);assert.equal(stateAS(w).status,'collecting');assert.equal(stateAS(w).baseline_checkpoint,cp.updated_at);assert.equal(stateAS(w).baseline_total,137);assert.equal(stateAS(w).buffer,14);assert.equal(stateAS(w).received,50);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(AS),stageBefore);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_refresh_state WHERE advertiser_id=?").get(AS),cp);
 await tick(w,t+6*3600000);assert.equal(w.calls.length,4);
 await tick(w,t+8*3600000);await tick(w,t+10*3600000);
 assert.equal(stateAS(w).status,'ready');assert.equal(stageAS(w).n,137);assert.equal(stageAS(w).oldest,t+6*3600000);assert.deepEqual(w.calls.map(x=>x.start),[0,50,100,0,50,100]);
 assert.deepEqual(w.db.prepare("SELECT * FROM cj_products").all(),before);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,137));
 for(let i=0;i<3;i++)await tick(w,t+i*7200000);
 // A corrupt or externally modified checkpoint stops without deleting scratch.
 w.db.prepare("UPDATE cj_refresh_state SET updated_at=updated_at+1 WHERE advertiser_id=?").run(AS);
 await tick(w,t+6*3600000);assert.equal(w.calls.length,3);assert.equal(stateAS(w).last_result,'ready_baseline_checkpoint_review');assert.equal(count(w),137);assert.equal(stageAS(w).n,137);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,137));
 for(let i=0;i<3;i++)await tick(w,t+i*7200000);
 // Higher-priority blocked retry owns the next reserved slot; no extra CJ call.
 w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=0 WHERE advertiser_id=?").run(FRP);
 mock(w,(id,start)=>{assert.equal(id,FRP);return page(FRP,487,start,true)});
 await tick(w,t+6*3600000);assert.equal(w.calls.length,4);assert.equal(stateAS(w).status,'ready');assert.equal(count(w),137);
}
{
 // A new unapproved variant in a subsequent automatic pass still holds.
 const w=asSetup();mock(w,(id,start)=>asPage(start,137));
 for(let i=0;i<3;i++)await tick(w,t+i*7200000);
 const stageBefore=w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(AS);
 mock(w,(id,start)=>asPage(start,137,n=>n===0?changed(n):asItem(n)));
 for(let i=3;i<6;i++)await tick(w,t+i*7200000);
 assert.equal(stateAS(w).status,'review');assert.equal(stateAS(w).last_result,'complete_catalog_changed_variants_review');assert.deepEqual(w.db.prepare("SELECT * FROM cj_refresh_products WHERE advertiser_id=? ORDER BY product_id").all(AS),stageBefore);
 const countBefore=w.calls.length;
 // review does not requeue itself.
 w.db.prepare("UPDATE cj_abracadabra_pilot_state SET status='review'").run();
 // Mock other existing cron work, not an AndaSeat retry.
 globalThis.fetch=async()=>{throw Error('other work disabled in test')};
 try{await tick(w,t+12*3600000)}catch{}
 assert.equal(w.calls.length,countBefore);assert.equal(stateAS(w).status,'review');
}
Date.now=originalNow;
console.log('PASS: dynamic positive count within max(ceil(10%),10), both boundary directions and 10-product minimum, mid-pass restart, churn, DB constraints, exact links and variants, no stage writes before complete, public unchanged, shared slot / 429 / delay / priority safeguards.');

