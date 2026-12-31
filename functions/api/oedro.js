import {parseVehicle,vehicleTitleMatch} from '../../vehicle-search.js';
const ADVERTISER = '7455332';
const SNAPSHOT = 'cj_oedro_launch_20261224';
const HOSTS = new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);
const DAY = 86400000;

// Approved OEDRO only; a validated snapshot keeps the public shelf stable.
// Use approved snapshot identities and only fresh exact-SKU, exact-regular-price metadata. Unverified prices remain null.
const SOURCE = `WITH display AS (
 SELECT b.product_id,b.title,substr(b.description,1,1500) description,b.image_url,b.destination_url,b.affiliate_url,
 m.updated_at, b.availability,
 CASE WHEN m.updated_at BETWEEN ? AND ? AND m.regular_price_cents=b.price_cents AND m.currency='USD' AND m.regular_price_cents>0 THEN m.regular_price_cents END AS fresh_price,
 CASE WHEN m.updated_at BETWEEN ? AND ? AND m.regular_price_cents=b.price_cents AND m.currency='USD' AND m.sale_price_cents>0 AND m.sale_price_cents<m.regular_price_cents THEN m.sale_price_cents END AS fresh_sale
 FROM ${SNAPSHOT} b
 LEFT JOIN cj_product_metadata m ON m.advertiser_id=b.advertiser_id AND m.product_id=b.product_id
 LEFT JOIN cj_refresh_products s ON s.advertiser_id=b.advertiser_id AND s.product_id=b.product_id
 WHERE b.advertiser_id='7455332' AND b.deleted=0 AND NOT(COALESCE(s.deleted,0)=1 AND s.updated_at>b.updated_at)
 AND length(trim(b.title))>0 AND b.image_url LIKE 'https://%' AND b.destination_url LIKE 'https://www.oedro.com/%'
 AND b.affiliate_url LIKE 'https://%/click-101963419-17047386?%'
)`;
function https(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port?u:null}catch{return null}
}
function decodeTitle(s){
 const named={amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>'};
 return String(s).replace(/&(?:#(x[0-9a-f]+|[0-9]+)|([a-z]+));/gi,(match,n,name)=>{
  if(name)return named[name.toLowerCase()]??match;
  const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);
  return Number.isInteger(code)&&code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):match;
 });
}
export function mapProduct(x,publish){
 const u=https(x.affiliate_url),d=https(x.destination_url),i=https(x.image_url);
 if(!u||!d||!i||!HOSTS.has(u.hostname)||u.pathname!=='/click-101963419-17047386'||d.hostname!=='www.oedro.com'||u.hash||u.searchParams.getAll('url').length!==1||u.searchParams.getAll('cjsku').length!==1||u.searchParams.get('cjsku')!==x.product_id||https(u.searchParams.get('url'))?.href!==d.href||!x.title?.trim())return null;
 const price=Number.isSafeInteger(x.fresh_price)&&x.fresh_price>0?x.fresh_price/100:null;
 // Feed descriptions can contain time-sensitive price claims. Hide those
 // rather than repeat an old deal or claim unverified stock.
 const description=String(x.description||'');
 return {id:x.product_id,title:decodeTitle(x.title),image:i.href,url:publish?u.href:null,price,salePrice:price!==null&&Number.isSafeInteger(x.fresh_sale)&&x.fresh_sale>0&&x.fresh_sale<x.fresh_price?x.fresh_sale/100:null,description:/\$|\b(?:price|discount|sale ends|in stock|out of stock|limited time|free shipping)\b/i.test(description)?'':description,availability:'unknown',usa:false,catalogUpdatedAt:x.updated_at};
}
export async function onRequestGet({request,env}){
 const publish=env.PUBLIC_STORE==='true';
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':status===200&&publish?'public, max-age=120':'no-store','X-Content-Type-Options':'nosniff',...(!publish?{'X-Robots-Tag':'noindex, nofollow'}:{})}});
 if(!env.CATALOG||(!publish&&env.PUBLIC_STORE!=='false'))return reply({error:'Catalog unavailable'},503);
 try{
  const params=new URL(request.url).searchParams,q=(params.get('q')||'').trim().slice(0,150).toLowerCase(),sort=params.get('sort')||'';
  const input=(name,def,max)=>{const raw=params.get(name);if(raw===null)return def;if(!/^\d+$/.test(raw))return NaN;return Math.min(max,Number(raw))};
  const offset=input('offset',0,20000),limit=input('limit',24,48);
  if(!Number.isInteger(offset)||!Number.isInteger(limit)||limit<1||!['','asc','desc','name'].includes(sort))return reply({error:'Invalid catalog request'},400);
  let vehicle;try{vehicle=parseVehicle(params)}catch{return reply({error:'Invalid vehicle selection'},400)}
  const now=Date.now();
  const where=" WHERE (?='' OR instr(lower(title||' '||coalesce(description,'')||' '||product_id||' OEDRO'),?)>0)";
  // Interleave the first products of common departments, instead of showing
  // dozens of accessories with neighboring SKUs on the opening shelf.
  const department=`CASE WHEN lower(title) LIKE '%floor mat%' THEN 1 WHEN lower(title) LIKE '%tonneau%' THEN 2 WHEN lower(title) LIKE '%bumper%' THEN 3 WHEN lower(title) LIKE '%running board%' THEN 4 WHEN lower(title) LIKE '%storage%' THEN 5 WHEN lower(title) LIKE '%light%' THEN 6 ELSE 7 END`;
  const featured=`fresh_price IS NULL, row_number() OVER (PARTITION BY ${department} ORDER BY product_id), ${department}, product_id`;
  const order=sort==='asc'?'fresh_price IS NULL, coalesce(fresh_sale,fresh_price) ASC, product_id':sort==='desc'?'fresh_price IS NULL, coalesce(fresh_sale,fresh_price) DESC, product_id':sort==='name'?'title COLLATE NOCASE, product_id':featured;
  const bindings=[now-DAY,now,now-DAY,now,q,q];
  if(vehicle){
   const result=await env.CATALOG.prepare(SOURCE+' SELECT * FROM display'+where+' ORDER BY '+order).bind(...bindings).all();
   const candidates=result.results.filter(row=>vehicleTitleMatch(decodeTitle(row.title),vehicle)).map(row=>mapProduct(row,publish)).filter(Boolean);
   const items=candidates.slice(offset,offset+limit);
   return reply({items,total:candidates.length,priced:candidates.filter(p=>p.price!==null).length,offset,nextOffset:offset+items.length,hasMore:offset+items.length<candidates.length,loadedAt:now,catalogUpdatedAt:candidates.reduce((n,p)=>Math.max(n,p.catalogUpdatedAt||0),0)||null,shoppingEnabled:publish,vehicle,fitment:'title_candidates_only'});
  }
  const [count,page]=await env.CATALOG.batch([
   env.CATALOG.prepare(SOURCE+' SELECT count(*) total, sum(CASE WHEN fresh_price IS NOT NULL THEN 1 ELSE 0 END) priced, max(updated_at) updated FROM display'+where).bind(...bindings),
   env.CATALOG.prepare(SOURCE+' SELECT * FROM display'+where+' ORDER BY '+order+' LIMIT ? OFFSET ?').bind(...bindings,limit,offset)
  ]);
  const stats=count.results[0],rows=page.results,items=rows.map(x=>mapProduct(x,publish)).filter(Boolean);
  return reply({items,total:stats.total,priced:stats.priced||0,offset,nextOffset:offset+rows.length,hasMore:offset+rows.length<stats.total,loadedAt:now,catalogUpdatedAt:stats.updated,shoppingEnabled:publish});
 }catch{return reply({error:'OEDRO catalog temporarily unavailable'},502)}
}
