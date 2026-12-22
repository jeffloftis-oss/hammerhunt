const RETAILERS = ['5357356','4297609','7455332','7686542','7895424','7897821','8048365','6404897','7797916','7016567','6936377','7636568','5396115'];
const AUTO = ['7455332','7686542','7897821'];
const PAGE = 24;
const normalize = s => s.toLowerCase().replace(/headlites?/g,'headlights').replace(/taillites?/g,'taillights').replace(/tonneu/g,'tonneau').replace(/chevrolet|chevy/g,'chevrolet').replace(/[^a-z0-9]/g,'');
const CATALOG = `WITH source AS (
 SELECT * FROM cj_products WHERE advertiser_id<>'7455332' OR NOT EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1)
 UNION ALL SELECT * FROM cj_refresh_products WHERE advertiser_id='7455332' AND EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1)
), display AS (
 SELECT p.advertiser_id,p.product_id,p.title,substr(p.description,1,1500) description,p.image_url,p.deleted,p.updated_at AS catalog_updated_at,
 COALESCE(CASE WHEN m.sale_price_cents>0 AND m.sale_price_cents<p.price_cents THEN m.sale_price_cents END,p.price_cents) AS price_cents,
 p.price_cents AS regular_price_cents,
 CASE WHEN m.sale_price_cents>0 AND m.sale_price_cents<p.price_cents THEN m.sale_price_cents END AS sale_price_cents,
 m.updated_at AS sale_updated_at,
 CASE WHEN m.shipping_currency='USD' AND m.shipping_price_cents>=0 AND upper(m.shipping_country) IN ('US','USA','UNITED STATES') AND coalesce(trim(m.shipping_region),'')='' AND coalesce(trim(m.shipping_postal_code),'')='' AND coalesce(trim(m.shipping_location_group),'')='' THEN m.shipping_price_cents END AS shipping_price_cents,
 m.availability AS availability
 FROM source p LEFT JOIN cj_product_metadata m ON m.advertiser_id=p.advertiser_id AND m.product_id=p.product_id AND m.currency='USD' AND m.regular_price_cents=p.price_cents AND m.updated_at BETWEEN (unixepoch()*1000-86400000) AND (unixepoch()*1000+1000)
)`;
const SKU_FIELDS = 'advertiser_id,product_id,title,description,image_url,price_cents,regular_price_cents,sale_price_cents,sale_updated_at,shipping_price_cents,availability,catalog_updated_at';
function vehicleMatch(v){
 const year=Number(v.year),make=String(v.make||'').slice(0,40),model=String(v.model||'').slice(0,60);
 if(!Number.isInteger(year)||year<1950||year>2027||!make||!model)throw Error('Invalid vehicle');
 const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 const aliases=make==='Chevrolet'?['chevrolet','chevy']:make==='Ram'?['ram','dodge']:[make.toLowerCase()];
 return row=>{
  const t=row.title,lower=t.toLowerCase();
  if(!aliases.some(a=>lower.includes(a))||!norm(t).includes(norm(model)))return false;
  const ranges=[...t.matchAll(/\b((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2})\b/g)];
  if(ranges.some(a=>year>=Number(a[1])&&year<=Number(a[2])))return true;
  const rest=t.replace(/\b(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}\b/g,'');
  return [...rest.matchAll(/\b(?:19|20)\d{2}\b/g)].some(a=>Number(a[0])===year);
 };
}
export async function onRequestPost({request,env}){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG||!env.API_LIMITS)return reply({error:'Private dashboard unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try{
  const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
  const body=JSON.parse(raw),hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
  const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
  const hour=Math.floor(Date.now()/3600000);
  const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count').bind('retailer-preview:'+hour,1,(hour+1)*3600000).first();
  if(!reserved)return reply({error:'Dashboard refresh limit reached'},429);
  if(body.id!=='all'&&!RETAILERS.includes(body.id))return reply({error:'Unknown retailer'},400);
  const vehicle=!!body.vehicle&&(body.id==='all'||AUTO.includes(body.id));
  let match=null;if(vehicle){try{match=vehicleMatch(body.vehicle)}catch{return reply({error:'Invalid vehicle'},400)}}
  const scope=body.id==='all'?(vehicle?AUTO:RETAILERS):[body.id];
  const q=normalize(String(body.q||'').trim().slice(0,150));
  const offset=Math.max(0,Math.min(50000,Math.floor(Number(body.offset)||0)));
  const order=(body.sort==='asc'||body.sort==='deals')?'price_cents IS NULL, price_cents ASC, advertiser_id, product_id':body.sort==='desc'?'price_cents IS NULL, price_cents DESC, advertiser_id, product_id':'advertiser_id,product_id';
  const deals=body.sort==='deals'||body.deals===true;
  const where=(deals?'sale_price_cents IS NOT NULL AND ':'')+"advertiser_id IN ("+scope.map(()=>'?').join(',')+") AND deleted=0 AND title<>'' AND (?='' OR instr(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(title||' '||coalesce(description,'')),'headlites','headlights'),'headlite','headlight'),'taillites','taillights'),'taillite','taillight'),'tonneu','tonneau'),'chevy','chevrolet'),' ',''),'-',''),'–',''),'—',''),'/',''),'.',''),',',''),'_',''),lower(?))>0)";
  const base=CATALOG+' SELECT ';
  const binds=[...scope,q,q];
  if(vehicle){
   const {results:all}=await env.CATALOG.prepare(base+'advertiser_id,product_id,title FROM display WHERE '+where+' ORDER BY '+order).bind(...binds).all();
   const filtered=all.filter(match),page=filtered.slice(offset,offset+PAGE);
   const items=await Promise.all(page.map(p=>env.CATALOG.prepare(base+SKU_FIELDS+' FROM display WHERE advertiser_id=? AND product_id=? AND deleted=0').bind(p.advertiser_id,p.product_id).first()));
   return reply({items:items.filter(Boolean),total:filtered.length,offset,fitment:'potential'});
  }
  const count=await env.CATALOG.prepare(base+'count(*) AS total FROM display WHERE '+where).bind(...binds).first();
  const {results:items}=await env.CATALOG.prepare(base+SKU_FIELDS+' FROM display WHERE '+where+' ORDER BY '+order+' LIMIT '+PAGE+' OFFSET ?').bind(...binds,offset).all();
  return reply({items,total:count.total,offset});
 }catch{return reply({error:'Catalog unavailable'},502)}
}
