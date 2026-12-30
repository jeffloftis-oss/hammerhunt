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
const ABR='7889430';
function abrSetup(){const w=setup();w.db.prepare("UPDATE cj_abracadabra_pilot_state SET status='queued'").run();w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=?").run(t+10*86400000);return w}
function abrItem(n,overrides={}){
 const sku=String(50000000000000+n),dest='https://abracadabranyc.com/products/party-hat-'+n+'?variant='+sku;
 return {advertiserId:ABR,id:sku,title:'Party Hat '+n,description:'Colorful party hat for celebrations.',imageLink:'https://cdn.shopify.com/s/files/a.jpg',link:dest,isDeleted:false,price:{currency:'USD',amount:10},linkCode:{clickUrl:'https://www.kqzyfj.com/click-101963419-17278691?url='+encodeURIComponent(dest)+'&cjsku='+sku},...overrides};
}
function ap(start,total=28423,f=abrItem){const count=Math.min(total-start,50);return new Response(JSON.stringify({data:{products:{count,totalCount:total,nextPage:start+count<total?'cursor'+(start+count):null,resultList:Array.from({length:count},(_,j)=>f(start+j))}}}),{status:200})}
const ps=w=>w.db.prepare('SELECT * FROM cj_abracadabra_pilot_state').get();
const count=w=>w.db.prepare('SELECT COUNT(*) n FROM cj_abracadabra_pilot_products').get().n;
{
 const w=abrSetup();mock(w,(id,start)=>ap(start));for(let n=0;n<10;n++)await tick(w,t+n*7200000);
 assert.equal(ps(w).accepted,500);assert.equal(ps(w).scanned,500);assert.equal(ps(w).last_result,'500_candidate_cap');assert.equal(count(w),500);
 await tick(w,t+9*7200000);assert.equal(w.calls.length,10,'duplicate cannot call again');
 assert.equal(w.db.prepare("SELECT COUNT(*) n FROM cj_refresh_products WHERE advertiser_id=?").get(ABR).n,0);
 assert.equal(w.db.prepare("SELECT COUNT(*) n FROM cj_products").get().n,0);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,28423,n=>abrItem(n,{title:n===0?'Party Hat':n%3===0?'Toy sword':n%3===1?'Unclassified item':'Party wig',...(n%3===2?{isDeleted:true}:{})})));
 for(let n=0;n<20;n++)await tick(w,t+n*7200000);
 assert.equal(ps(w).scanned,1000);assert.equal(count(w),1);assert.equal(ps(w).last_result,'scan_bound_reached');
 assert.equal(ps(w).accepted+ps(w).policy_skipped+ps(w).metadata_skipped+ps(w).link_skipped+ps(w).cap_skipped,1000);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,50,n=>abrItem(n,{linkCode:null})));
 await tick(w,t);assert.equal(ps(w).last_result,'feed_end');assert.equal(ps(w).link_skipped,50);assert.equal(count(w),0);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,28423,n=>abrItem(n,{linkCode:{clickUrl:'https://www.kqzyfj.com/click-101963419-999?url='+encodeURIComponent(abrItem(n).link)+'&cjsku='+abrItem(n).id}})));
 await tick(w,t);assert.equal(ps(w).last_result,'native_link_review');assert.equal(count(w),0);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,28423,n=>abrItem(n,{title:'Party hat',description:'Includes fireworks and realistic gun.'})));await tick(w,t);assert.equal(ps(w).policy_skipped,50);assert.equal(count(w),0);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,28423,n=>abrItem(n%50)));await tick(w,t);await tick(w,t+7200000);assert.equal(count(w),50);assert.equal(ps(w).last_result,'duplicate_sku_across_pages');
}
{
 const w=abrSetup();mock(w,()=>new Response('limited',{status:429}));await tick(w,t);assert.equal(ps(w).last_result,'upstream_http_429');assert.equal(count(w),0);assert.equal(ps(w).status,'review');
}
{
 const w=abrSetup();w.db.prepare("UPDATE cj_blocked_retry_state SET next_attempt=0 WHERE advertiser_id=?").run(FRP);mock(w,(id,start)=>id===FRP?page(id,487,start,true):ap(start));await tick(w,t);assert.equal(w.calls[0].id,FRP);assert.equal(count(w),0);await tick(w,t);assert.equal(w.calls.length,1);
}
{
 const w=abrSetup();w.db.prepare("UPDATE cj_blocked_retry_state SET last_result='upstream_http_429',next_attempt=? WHERE advertiser_id=?").run(t+3600000,FRP);mock(w,()=>{throw Error('unexpected hit')});await tick(w,t);assert.equal(w.calls.length,0);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,28423,n=>abrItem(n,{link:'https://abracadabranyc.com/products/hat?variant=60000000000000'})));await tick(w,t);assert.equal(ps(w).metadata_skipped,50);assert.equal(count(w),0);
}
{
 const w=abrSetup();mock(w,(id,start)=>ap(start,start===0?28423:28424));await tick(w,t);await tick(w,t+7200000);assert.equal(ps(w).last_result,'invalid_or_changed_feed');assert.equal(count(w),50);
}
Date.now=originalNow;
console.log('PASS: 500 candidate cap, 1000 scan cap, filtered catalog, missing/wrong native links, exact variant, duplicate and total drift stop, previous checkpoint retained, 429/no cooldown bypass, FRP priority, no public or main stage writes.');

