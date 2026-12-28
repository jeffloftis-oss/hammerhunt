import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './candidate.mjs';
const FRP='7954971',AIP='6404897',ALL='7797916',KING='7016567',EE='7227611',EAST='5396115';
const ids=['5357356','4297609','7455332','7686542','7895424','7897821','8048365',AIP,ALL,KING,'6936377','7636568',EAST,'8043073',FRP,EE];
const hosts={[FRP]:'www.frpmoto.com',[AIP]:'aiper.com',[ALL]:'iallpowers.com',[KING]:'www.kingscamo.com',[EE]:'www.electronicexpress.com',[EAST]:'www.eastwood.com'};
const cols='advertiser_id TEXT,product_id TEXT,title TEXT,description TEXT,image_url TEXT,destination_url TEXT,affiliate_url TEXT,price_cents INTEGER,deleted INTEGER,availability TEXT,updated_at INTEGER';
let now=Date.UTC(2026,11,26,20,45);const originalNow=Date.now;Date.now=()=>now;
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE cj_refresh_products('+cols+',PRIMARY KEY(advertiser_id,product_id)); CREATE TABLE cj_products('+cols+',PRIMARY KEY(advertiser_id,product_id)); CREATE TABLE cj_electronic_express_launch_20261223('+cols+'); CREATE TABLE cj_refresh_state(advertiser_id TEXT PRIMARY KEY,cursor TEXT,expected_total INTEGER,received INTEGER,complete INTEGER,updated_at INTEGER); CREATE TABLE cj_refresh_promotions(advertiser_id TEXT PRIMARY KEY,promoted_at INTEGER,product_count INTEGER); CREATE TABLE cj_import_state(advertiser_id TEXT PRIMARY KEY,cursor TEXT,expected_total INTEGER,received INTEGER,complete INTEGER,updated_at INTEGER)');
 db.exec(readFileSync(new URL('./test-migration.sql',import.meta.url),'utf8'));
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
const AS='6936377',count=w=>w.db.prepare("SELECT COUNT(*) n FROM cj_andaseat_launch_refresh_products").get().n;
function asItem(n,overrides={}){
 const sku='CHAIR-'+n,dest='https://www.andaseat.com/products/chair-'+n+'?variant='+String(40000000000000+n);
 return {advertiserId:AS,id:sku,title:'Chair '+n,description:'Gaming chair',imageLink:'https://cdn.shopify.com/s/files/a.jpg',link:dest,isDeleted:false,price:{currency:'USD',amount:199.99},linkCode:{clickUrl:'https://www.kqzyfj.com/click-101963419-15730018?url='+encodeURIComponent(dest)+'&cjsku='+sku},...overrides};
}
function asSetup(){
 const w=setup();w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=?").run(t+10*86400000);
 w.db.prepare("UPDATE cj_abracadabra_pilot_state SET status='queued'").run();
 w.db.prepare("UPDATE cj_refresh_state SET received=138,expected_total=138,complete=1,updated_at=? WHERE advertiser_id=?").run(t-7*86400000,AS);
 for(let n=0;n<138;n++){let x=asItem(n);w.db.prepare('INSERT INTO cj_refresh_products VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(AS,x.id,x.title,x.description,x.imageLink,x.link,x.linkCode.clickUrl,10999,0,'unknown',t-7*86400000)}
 w.db.exec(readFileSync(new URL('./migration.sql',import.meta.url),'utf8'));
 return w;
}
const stateAS=w=>w.db.prepare("SELECT * FROM cj_andaseat_launch_refresh_state").get();
const stageAS=w=>w.db.prepare("SELECT COUNT(*) n,MIN(updated_at) oldest,SUM(price_cents=19999) fresh FROM cj_refresh_products WHERE advertiser_id=?").get(AS);
function asPage(start,total=138,f=asItem){let n=Math.min(50,total-start);return new Response(JSON.stringify({data:{products:{count:n,totalCount:total,nextPage:start+n<total?'cursor'+(start+n):null,resultList:Array.from({length:n},(_,i)=>f(start+i))}}}),{status:200})}
{
 const w=asSetup();
 mock(w,(id,start)=>{assert.equal(id,AS);return asPage(start)});
 await tick(w,t);assert.equal(stateAS(w).received,50);assert.equal(stageAS(w).fresh,0);assert.equal(count(w),50);
 await tick(w,t);assert.equal(w.calls.length,1);
 await tick(w,t+7200000);assert.equal(stateAS(w).received,100);assert.equal(stageAS(w).fresh,0);
 await tick(w,t+14400000);assert.equal(stateAS(w).status,'ready');assert.equal(count(w),138);assert.equal(stageAS(w).fresh,138);assert.equal(stageAS(w).oldest,t);
 assert.equal(w.db.prepare("SELECT COUNT(*) n FROM cj_products WHERE advertiser_id=?").get(AS).n,0);
 assert.equal(w.db.prepare("SELECT accepted FROM cj_abracadabra_pilot_state").get().accepted,0);
 assert.deepEqual(w.calls.map(x=>x.start),[0,50,100]);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,139));await tick(w,t);assert.equal(stateAS(w).status,'review');assert.equal(stageAS(w).fresh,0);assert.equal(count(w),0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>asItem(n,{linkCode:null})));await tick(w,t);assert.equal(stateAS(w).last_result,'missing_or_incorrect_native_link_or_metadata');assert.equal(stageAS(w).fresh,0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>{const x=asItem(n);x.linkCode.clickUrl=x.linkCode.clickUrl.replace('15730018','99999');return x}));await tick(w,t);assert.equal(stateAS(w).status,'review');assert.equal(count(w),0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>{const x=asItem(n);const old=x.link;x.link=x.link.replace('400000000000','500000000000');x.linkCode.clickUrl=x.linkCode.clickUrl.replace(encodeURIComponent(old),encodeURIComponent(x.link));return x}));await tick(w,t);assert.equal(stateAS(w).last_result,'duplicate_or_changed_existing_variant');assert.equal(stageAS(w).fresh,0);
}
{
 const w=asSetup();mock(w,(id,start)=>asPage(start,138,n=>asItem(n%50)));await tick(w,t);await tick(w,t+7200000);assert.equal(stateAS(w).status,'review');assert.equal(stageAS(w).fresh,0);assert.equal(count(w),50);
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
Date.now=originalNow;
console.log('PASS: 138-row 3-page private complete refresh, exact links and variant matching, no main writes before full coverage, no public writes, one shared slot, errors pause, 429 cooldown, delayed pass review, blocked work priority.');
