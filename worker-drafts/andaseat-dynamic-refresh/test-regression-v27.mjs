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
// All four get a turn. FRP first page no links; later pages carry verified links.
// Existing 487 staged rows remain unchanged until full sweep. No public writes.
{
 const w=setup();mock(w,(id,start)=>id===FRP?page(id,487,start,n=>n>=50):page(id,0,0));
 await tick(w,t);assert.deepEqual(w.calls,[{id:FRP,start:0}]);assert.equal(state(w.db,FRP).received,50);assert.equal(stage(w.db,FRP).links,0);
 await tick(w,t);assert.equal(w.calls.length,1,'duplicate tick blocked');
 for(let i=1;i<=3;i++)await tick(w,t+i*7200000);
 assert.deepEqual(w.calls.map(c=>c.id),[FRP,AIP,ALL,KING]);for(const id of [AIP,ALL,KING])assert.equal(state(w.db,id).status,'empty');
 for(let i=4;i<=12;i++)await tick(w,t+i*7200000);
 assert.equal(w.calls.length,13);assert.equal(state(w.db,FRP).status,'partial');assert.equal(stage(w.db,FRP).n,487);assert.equal(stage(w.db,FRP).links,437);assert.equal(w.db.prepare('SELECT COUNT(*) n FROM cj_products').get().n,0);
 // Another full pass with no native links cannot erase previously gained verified ones.
 only(w.db,FRP);mock(w,(id,start)=>page(id,487,start,false));for(let i=13;i<23;i++)await tick(w,t+i*7200000);
 assert.equal(stage(w.db,FRP).links,437);
}
{
 const w=setup();only(w.db,AIP);mock(w,(id,start)=>page(id,52,start,true));await tick(w,t);assert.equal(stage(w.db,AIP).n,0);await tick(w,t+7200000);assert.equal(stage(w.db,AIP).n,52);assert.equal(stage(w.db,AIP).links,52);assert.equal(state(w.db,AIP).status,'ready');await tick(w,t+7200000);assert.equal(w.calls.length,2);assert.equal(w.db.prepare('SELECT COUNT(*) n FROM cj_products').get().n,0);
}
{
 const w=setup();only(w.db,FRP);mock(w,()=>new Response('limited',{status:429}));await tick(w,t);assert.equal(state(w.db,FRP).last_result,'upstream_http_429');assert.equal(state(w.db,FRP).next_attempt,t+6*3600000);assert.equal(stage(w.db,FRP).n,487);
}
{
 const w=setup();only(w.db,FRP);mock(w,(id,start)=>start===0?page(id,487,0,true):page(id,488,start,true));await tick(w,t);await tick(w,t+7200000);assert.equal(state(w.db,FRP).status,'review');assert.equal(stage(w.db,FRP).links,0);assert.equal(w.db.prepare('SELECT COUNT(*) n FROM cj_blocked_retry_products').get().n,0);
}
{
 const w=setup();only(w.db,FRP);mock(w,(id,start)=>start===0?page(id,487,0,true):page(id,487,start,true,{resultList:Array.from({length:50},(_,n)=>item(id,n,true))}));await tick(w,t);await tick(w,t+7200000);assert.equal(state(w.db,FRP).last_result,'duplicate_or_saved_count_mismatch');assert.equal(stage(w.db,FRP).links,0);
}
{
 const w=setup();only(w.db,AIP);mock(w,id=>page(id,1,0,true,{resultList:[{...item(id,0,true),link:'https://wrong-host.example/product/0'}]}));await tick(w,t);assert.equal(state(w.db,AIP).last_result,'invalid_product_identity_or_destination');assert.equal(stage(w.db,AIP).n,0);
}
{
 const w=setup();only(w.db,AIP);mock(w,id=>page(id,1,0,true,{resultList:[{...item(id,0,true),linkCode:{clickUrl:'https://www.anrdoezrs.net/click-999-123?url='+encodeURIComponent(item(id,0).link)+'&cjsku=sku0'}}]}));await tick(w,t);assert.equal(stage(w.db,AIP).n,1);assert.equal(stage(w.db,AIP).links,0);assert.equal(state(w.db,AIP).status,'partial');
}
{
 const w=setup();mock(w,(id,start)=>page(id,1,0,true));await tick(w,Date.UTC(2026,11,26,20,0));assert.equal(w.calls[0].id,EE);await tick(w,Date.UTC(2026,11,26,21,45));assert.equal(w.calls.filter(c=>[AIP,FRP,ALL,KING].includes(c.id)).length,0);
}
{
 const w=setup();w.db.prepare('UPDATE cj_refresh_state SET complete=0,received=0,expected_total=1 WHERE advertiser_id=?').run(EAST);mock(w,id=>page(id,1,0,true));await tick(w,t);assert.equal(w.calls[0].id,EAST);assert.equal(w.calls.length,1);
}
Date.now=originalNow;
console.log('PASS: 487-row multi-page sweep, four-advertiser fairness, one slot/no replay, 52-row new feed, no live mutations, verified link retention, stale/invalid link exclusion, 429 backoff, changed count, duplicate, destination guard, normal top-of-hour and targeted precedence.');

