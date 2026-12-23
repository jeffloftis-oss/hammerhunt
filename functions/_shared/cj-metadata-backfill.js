// Deliberately isolated from cj_products, cj_refresh_products and their importer state.
// OEDRO first. Offset-based shoppingProducts returns occasional duplicates, so a pass
// is not complete coverage unless every active catalog ID has verified fresh metadata.
const ADVERTISER='7455332',LIMIT=50,DAY=86400000;
const sourceSQL=`SELECT product_id,price_cents FROM cj_products WHERE advertiser_id=? AND deleted=0 AND NOT EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id=? AND complete=1)
 UNION ALL SELECT product_id,price_cents FROM cj_refresh_products WHERE advertiser_id=? AND deleted=0 AND EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id=? AND complete=1)`;
const stateDDL=`CREATE TABLE IF NOT EXISTS cj_metadata_backfill_state(
 advertiser_id TEXT PRIMARY KEY,run_started_at INTEGER NOT NULL,next_offset INTEGER NOT NULL,
 expected_total INTEGER,received INTEGER NOT NULL,matched INTEGER NOT NULL,skipped INTEGER NOT NULL,
 pass_finished INTEGER NOT NULL DEFAULT 0,updated_at INTEGER NOT NULL
)`;
const clean=v=>v==null||String(v).trim()===''?null:String(v).slice(0,240);
function cents(p,zero=false){if(p?.currency!=='USD'||p.amount==null||!/^\d+(?:\.\d{1,2})?$/.test(String(p.amount)))return null;const n=Math.round(Number(p.amount)*100);return Number.isSafeInteger(n)&&n>=(zero?0:1)?n:null}
export function makeQuery(offset){if(!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid offset');return '{ shoppingProducts(companyId:"8159385",partnerIds:["'+ADVERTISER+'"],limit:'+LIMIT+',offset:'+offset+',currency:"USD"){ count totalCount resultList { id advertiserId title price { amount currency } salePrice { amount currency } availability color size itemGroupId isBundle multipack shipping { price { amount currency } service country region postalCode locationGroupName minimumHandlingTime maximumHandlingTime minimumTransitTime maximumTransitTime } } } }'}
// Keep diagnostics strictly bounded: no raw GraphQL messages, response bodies,
// product data, headers or tokens. The status ledger stores 120 characters.
class MetadataPageError extends Error {}
const diagnosticNumber=v=>Number.isSafeInteger(v)&&v>=0?String(v):'?';
function pageError(code,offset,expected,fields={}){
 const detail=Object.entries(fields).map(([key,value])=>key+'='+diagnosticNumber(value)).join(' ');
 return new MetadataPageError(('CJ '+code+' offset='+diagnosticNumber(offset)+' expected='+diagnosticNumber(expected)+(detail?' '+detail:'')+'; checkpoint kept').slice(0,120));
}
export function parsePage(data,offset,expected){
 const p=data?.data?.shoppingProducts,rows=p?.resultList,total=Number(p?.totalCount);
 if(data?.errors?.length)throw pageError('GRAPHQL_ERRORS',offset,expected,{errors:data.errors.length});
 if(!p||typeof p!=='object')throw pageError('MISSING_PAGE',offset,expected);
 if(!Array.isArray(rows))throw pageError('INVALID_RESULT_LIST',offset,expected);
 if(p.totalCount==null)throw pageError('MISSING_TOTAL',offset,expected,{rows:rows.length});
 if(!Number.isSafeInteger(total)||total<0)throw pageError('INVALID_TOTAL',offset,expected,{rows:rows.length});
 if(rows.length>LIMIT)throw pageError('OVERSIZED_PAGE',offset,expected,{rows:rows.length,total});
 if(expected!=null&&expected!==total)throw pageError('TOTAL_CHANGED',offset,expected,{actual:total,rows:rows.length});
 if(offset+rows.length>total)throw pageError('OUT_OF_BOUNDS',offset,expected,{total,rows:rows.length});
 if(!rows.length&&offset<total)throw pageError('PREMATURE_EMPTY_PAGE',offset,expected,{total,rows:0});
 if(rows.some(p=>!p||typeof p!=='object'||String(p.advertiserId)!==ADVERTISER||p.id==null||!String(p.id).trim()||String(p.id).length>240))throw pageError('INVALID_PRODUCT_IDENTITY',offset,expected,{rows:rows.length});
 const unique=new Map(),conflicts=new Set();
 for(const row of rows){const id=String(row.id);if(unique.has(id)&&JSON.stringify(unique.get(id))!==JSON.stringify(row)){conflicts.add(id);continue}unique.set(id,row)}
 for(const id of conflicts)unique.delete(id);
 return {rows:[...unique.values()],received:rows.length,total,duplicates:rows.length-unique.size,finished:offset+rows.length===total};
}
export function verifiedMetadata(row,regularInCatalog){
 const regular=cents(row.price),sale=cents(row.salePrice);
 if(regular===null||regular!==regularInCatalog||(row.salePrice!=null&&(sale===null||sale>=regular)))return null;
 // Only one explicit, unambiguous shipping object is stored. Missing/ambiguous means unknown.
 const sh=row.shipping&&typeof row.shipping==='object'&&!Array.isArray(row.shipping)?row.shipping:null;
 const shipping=cents(sh?.price,true);
 return {regular,sale,availability:clean(row.availability),color:clean(row.color),size:clean(row.size),group:clean(row.itemGroupId),bundle:clean(row.isBundle),multipack:clean(row.multipack),shipping,shippingCurrency:shipping===null?null:'USD',shippingFields:['country','region','postalCode','service','locationGroupName','minimumHandlingTime','maximumHandlingTime','minimumTransitTime','maximumTransitTime'].map(k=>clean(sh?.[k]))};
}
const UPSERT=`INSERT INTO cj_product_metadata (advertiser_id,product_id,regular_price_cents,sale_price_cents,currency,availability,color,size,item_group_id,is_bundle,multipack,shipping_price_cents,shipping_currency,shipping_country,shipping_region,shipping_postal_code,shipping_service,shipping_location_group,minimum_handling_time,maximum_handling_time,minimum_transit_time,maximum_transit_time,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(advertiser_id,product_id) DO UPDATE SET regular_price_cents=excluded.regular_price_cents,sale_price_cents=excluded.sale_price_cents,currency=excluded.currency,availability=excluded.availability,color=excluded.color,size=excluded.size,item_group_id=excluded.item_group_id,is_bundle=excluded.is_bundle,multipack=excluded.multipack,shipping_price_cents=excluded.shipping_price_cents,shipping_currency=excluded.shipping_currency,shipping_country=excluded.shipping_country,shipping_region=excluded.shipping_region,shipping_postal_code=excluded.shipping_postal_code,shipping_service=excluded.shipping_service,shipping_location_group=excluded.shipping_location_group,minimum_handling_time=excluded.minimum_handling_time,maximum_handling_time=excluded.maximum_handling_time,minimum_transit_time=excluded.minimum_transit_time,maximum_transit_time=excluded.maximum_transit_time,updated_at=excluded.updated_at WHERE excluded.updated_at>=cj_product_metadata.updated_at`;
async function slot(db,key,max,hour){return db.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<? RETURNING count').bind(key+':'+hour,1,(hour+1)*3600000,max).first()}
async function readState(db){const exists=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='cj_metadata_backfill_state'").first();return exists?db.prepare('SELECT * FROM cj_metadata_backfill_state WHERE advertiser_id=?').bind(ADVERTISER).first():null}
export async function getBackfillStatus(db,now=Date.now()){
 const state=await readState(db);
 const coverage=await db.prepare(`WITH source AS (${sourceSQL}) SELECT count(*) AS catalog_count, sum(CASE WHEN m.updated_at>=? AND m.updated_at<=? AND m.regular_price_cents=p.price_cents AND m.currency='USD' THEN 1 ELSE 0 END) AS fresh_metadata, sum(CASE WHEN m.updated_at>=? AND m.updated_at<=? AND m.regular_price_cents=p.price_cents AND m.currency='USD' AND m.sale_price_cents>0 AND m.sale_price_cents<p.price_cents THEN 1 ELSE 0 END) AS fresh_deals FROM source p LEFT JOIN cj_product_metadata m ON m.advertiser_id=? AND m.product_id=p.product_id`).bind(ADVERTISER,ADVERTISER,ADVERTISER,ADVERTISER,now-DAY,now+1000,now-DAY,now+1000,ADVERTISER).first();
 const catalogCount=Number(coverage.catalog_count)||0,fresh=Number(coverage.fresh_metadata)||0;
 return {retailer:'OEDRO',catalogCount,freshMetadata:fresh,freshDeals:Number(coverage.fresh_deals)||0,fullFreshCoverage:catalogCount>0&&fresh===catalogCount,pass:state,notice:'Pass finished does not mean complete catalog coverage; duplicate pages and unmatched product prices can leave gaps.'};
}
export async function runOneBatch(env,{now=Date.now(),fetcher=fetch,allowSecondTest=false}={}){
 if(!env.CATALOG||!env.API_LIMITS||!env.CJ_ACCESS_TOKEN)return {status:503,error:'Metadata backfill unavailable'};
 const db=env.CATALOG,prior=await readState(db);
 if(prior?.pass_finished&&now-prior.updated_at<3600000)return {status:409,error:'Pass ended; wait at least one hour before rescanning',backfill:await getBackfillStatus(db,now)};
 const hour=Math.floor(now/3600000);
 // The normal/scheduled cap stays at one per hour. Enable a single second manual
 // test only after a successful first 50-product batch in the same hour. Its
 // checkpoint must exist before the second test can reserve its slot.
 const secondTest=allowSecondTest===true&&prior&&!prior.pass_finished&&prior.next_offset===LIMIT&&prior.received===LIMIT&&prior.matched===LIMIT&&Math.floor(prior.updated_at/3600000)===hour;
 const max=secondTest?2:1;
 // A failed request consumes its slot; both paths share the two-CJ-request budget.
 if(!await slot(env.API_LIMITS,'cj-metadata-backfill',max,hour))return {status:429,error:'Backfill request limit reached; wait for next hour'};
 if(!await slot(env.API_LIMITS,'cj-identifiers',2,hour))return {status:429,error:'CJ diagnostic window already used; wait for next hour'};
 const restart=!prior||prior.pass_finished,offset=restart?0:prior.next_offset,started=restart?now:prior.run_started_at,expected=restart?null:prior.expected_total;
 let response;try{response=await fetcher('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:makeQuery(offset)})}catch{return {status:502,error:pageError('REQUEST_FAILED',offset,expected).message}}
 if(!response.ok)return {status:502,error:pageError('UPSTREAM_HTTP',offset,expected,{status:response.status}).message,upstreamStatus:response.status};
 let payload;try{payload=await response.json()}catch{return {status:502,error:pageError('INVALID_JSON',offset,expected).message}}
 let page;try{page=parsePage(payload,offset,expected)}catch(e){return {status:502,error:e instanceof MetadataPageError?e.message:pageError('PAGE_VALIDATION_FAILED',offset,expected).message}}
 const ids=page.rows.map(row=>String(row.id));
 const catalog=new Map();
 if(ids.length){const q=`WITH source AS (${sourceSQL}) SELECT * FROM source WHERE product_id IN (${ids.map(()=>'?').join(',')})`;const {results}=await db.prepare(q).bind(ADVERTISER,ADVERTISER,ADVERTISER,ADVERTISER,...ids).all();for(const r of results)catalog.set(r.product_id,r.price_cents)}
 const writes=[];let matched=0;
 for(const row of page.rows){const id=String(row.id),v=verifiedMetadata(row,catalog.get(id));if(!v)continue;matched++;writes.push(db.prepare(UPSERT).bind(ADVERTISER,id,v.regular,v.sale,'USD',v.availability,v.color,v.size,v.group,v.bundle,v.multipack,v.shipping,v.shippingCurrency,...v.shippingFields,now))}
 // Lazily create only the new metadata checkpoint table. Catalog and import tables are read-only.
 await db.prepare(stateDDL).run();
 writes.push(db.prepare(`INSERT INTO cj_metadata_backfill_state VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(advertiser_id) DO UPDATE SET run_started_at=excluded.run_started_at,next_offset=excluded.next_offset,expected_total=excluded.expected_total,received=excluded.received,matched=excluded.matched,skipped=excluded.skipped,pass_finished=excluded.pass_finished,updated_at=excluded.updated_at`).bind(ADVERTISER,started,offset+page.received,page.total,(restart?0:prior.received)+page.received,(restart?0:prior.matched)+matched,(restart?0:prior.skipped)+page.received-matched,page.finished?1:0,now));
 await db.batch(writes);
 return {status:200,batch:{offset,received:page.received,matched,skipped:page.received-matched,duplicatesWithinPage:page.duplicates,metadataOnly:true},backfill:await getBackfillStatus(db,now)};
}
