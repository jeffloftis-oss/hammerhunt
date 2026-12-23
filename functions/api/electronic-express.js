const ADVERTISER = '7227611';
const SNAPSHOT = 'cj_electronic_express_launch_20261223';
const HOSTS = new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);
const DAY = 86400000;

// Approved Electronic Express only; a validated snapshot keeps the public shelf stable.
// The last fully validated public snapshot owns product identity, links and
// descriptions. Overlay price only from a newer exact-SKU/exact-destination
// feed row. Deleted SKUs disappear immediately; new SKUs wait for promotion.
const SOURCE = `WITH source AS (
 SELECT b.product_id,b.title,b.description,b.image_url,b.destination_url,b.affiliate_url,
 CASE WHEN s.updated_at>b.updated_at AND s.destination_url=b.destination_url THEN s.price_cents ELSE b.price_cents END AS price_cents,
 CASE WHEN s.updated_at>b.updated_at AND s.destination_url=b.destination_url THEN s.updated_at ELSE b.updated_at END AS updated_at,
 b.availability,b.deleted
 FROM ${SNAPSHOT} b LEFT JOIN cj_refresh_products s
 ON s.advertiser_id=b.advertiser_id AND s.product_id=b.product_id
 WHERE b.advertiser_id='7227611' AND (s.deleted IS NULL OR s.deleted=0 OR s.updated_at<=b.updated_at)
), display AS (
 SELECT product_id,title,substr(description,1,1500) description,image_url,destination_url,affiliate_url,
 updated_at,availability,
 CASE WHEN price_cents>0 AND updated_at BETWEEN ? AND ? THEN price_cents END AS fresh_price
 FROM source WHERE deleted=0 AND length(trim(title))>0
 AND image_url LIKE 'https://%' AND destination_url LIKE 'https://www.electronicexpress.com/catalog/%'
 AND affiliate_url LIKE 'https://%/click-101963419-17363598?%'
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
 if(!u||!d||!i||!HOSTS.has(u.hostname)||u.pathname!=='/click-101963419-17363598'||d.hostname!=='www.electronicexpress.com'||!d.pathname.startsWith('/catalog/')||u.searchParams.getAll('url').length!==1||u.searchParams.getAll('cjsku').length!==1||u.searchParams.get('cjsku')!==x.product_id||https(u.searchParams.get('url'))?.href!==d.href||!x.title?.trim())return null;
 const price=Number.isSafeInteger(x.fresh_price)&&x.fresh_price>0?x.fresh_price/100:null;
 // Feed descriptions can contain time-sensitive price claims. Hide those
 // rather than repeat an old deal or claim unverified stock.
 const description=String(x.description||'');
 return {id:x.product_id,title:decodeTitle(x.title),image:i.href,url:publish?u.href:null,price,salePrice:null,description:/\$|\b(?:price|discount|sale ends|in stock|out of stock|limited time|free shipping)\b/i.test(description)?'':description,availability:'unknown',usa:false,catalogUpdatedAt:x.updated_at};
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
  const now=Date.now();
  const where=" WHERE (?='' OR instr(lower(title||' '||coalesce(description,'')||' '||product_id||' Electronic Express'),?)>0)";
  // Interleave the first products of common departments, instead of showing
  // dozens of accessories with neighboring SKUs on the opening shelf.
  const department=`CASE WHEN lower(title) LIKE '%microwave%' OR lower(title) LIKE '%refrigerator%' OR lower(title) LIKE '%dishwasher%' OR lower(title) LIKE '%washer%' OR lower(title) LIKE '%oven%' THEN 1
   WHEN lower(title) LIKE '% tv%' OR lower(title) LIKE '%television%' OR lower(title) LIKE '%oled%' THEN 2
   WHEN lower(title) LIKE '%laptop%' OR lower(title) LIKE '%notebook%' OR lower(title) LIKE '%desktop computer%' THEN 3
   WHEN lower(title) LIKE '%speaker%' OR lower(title) LIKE '%soundbar%' OR lower(title) LIKE '%headphone%' THEN 4
   WHEN lower(title) LIKE '%camera%' OR lower(title) LIKE '%camcorder%' THEN 5
   WHEN lower(title) LIKE '%gaming%' OR lower(title) LIKE '%console%' THEN 6
   ELSE 7 END`;
  const featured=`row_number() OVER (PARTITION BY ${department} ORDER BY product_id), ${department}, product_id`;
  const order=sort==='asc'?'fresh_price IS NULL, fresh_price ASC, product_id':sort==='desc'?'fresh_price IS NULL, fresh_price DESC, product_id':sort==='name'?'title COLLATE NOCASE, product_id':featured;
  const bindings=[now-DAY,now,q,q];
  const [count,page]=await env.CATALOG.batch([
   env.CATALOG.prepare(SOURCE+' SELECT count(*) total, sum(CASE WHEN fresh_price IS NOT NULL THEN 1 ELSE 0 END) priced, max(updated_at) updated FROM display'+where).bind(...bindings),
   env.CATALOG.prepare(SOURCE+' SELECT * FROM display'+where+' ORDER BY '+order+' LIMIT ? OFFSET ?').bind(...bindings,limit,offset)
  ]);
  const stats=count.results[0],rows=page.results,items=rows.map(x=>mapProduct(x,publish)).filter(Boolean);
  return reply({items,total:stats.total,priced:stats.priced||0,offset,nextOffset:offset+rows.length,hasMore:offset+rows.length<stats.total,loadedAt:now,catalogUpdatedAt:stats.updated,shoppingEnabled:publish});
 }catch{return reply({error:'Electronic Express catalog temporarily unavailable'},502)}
}
