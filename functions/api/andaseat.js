const ADVERTISER='6936377';
const SNAPSHOT='cj_andaseat_launch_20261231';
const HOSTS=new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);
const COLS='product_id,title,image_url,destination_url,affiliate_url,price_cents,updated_at';
const PREVIEW=`SELECT ${COLS} FROM cj_refresh_products
 WHERE advertiser_id='${ADVERTISER}' AND deleted=0 AND EXISTS(
 SELECT 1 FROM cj_refresh_state s WHERE s.advertiser_id='${ADVERTISER}' AND s.complete=1
 AND s.received=s.expected_total AND s.received>0 AND s.received<=1000
 AND s.received=(SELECT count(*) FROM cj_refresh_products WHERE advertiser_id='${ADVERTISER}' AND deleted=0))
 ORDER BY product_id LIMIT 1001`;
// Only explicitly approved snapshot identities are public. After a newer
// complete private refresh, withhold removed or changed destinations until
// reviewed. Never publish replacements, partial scratch, or new SKUs here.
const PUBLIC=`SELECT ${COLS.split(',').map(c=>'b.'+c).join(',')} FROM ${SNAPSHOT} b
 WHERE b.advertiser_id='${ADVERTISER}' AND b.deleted=0 AND (
 NOT EXISTS(SELECT 1 FROM cj_refresh_state r WHERE r.advertiser_id='${ADVERTISER}'
   AND r.complete=1 AND r.updated_at>b.launch_checkpoint
   AND r.received=r.expected_total AND r.received>0
   AND r.received=(SELECT count(*) FROM cj_refresh_products WHERE advertiser_id='${ADVERTISER}' AND deleted=0))
 OR EXISTS(SELECT 1 FROM cj_refresh_products s WHERE s.advertiser_id=b.advertiser_id
   AND s.product_id=b.product_id AND s.deleted=0 AND s.destination_url=b.destination_url))
 ORDER BY b.product_id LIMIT 1001`;
function https(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash?u:null}catch{return null}
}
function decodeTitle(s){
 const named={amp:'&',quot:'"',apos:"'",nbsp:' ',lt:'<',gt:'>'};
 return String(s).replace(/&(?:#(x[0-9a-f]+|[0-9]+)|([a-z]+));/gi,(m,n,name)=>{
  if(name)return named[name.toLowerCase()]??m;
  const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);
  return Number.isInteger(code)&&code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):m;
 });
}
export function mapProduct(x,publish){
 const u=https(x.affiliate_url),d=https(x.destination_url),i=https(x.image_url);
 const title=decodeTitle(x.title??'').trim(),sku=x.product_id;
 if(typeof sku!=='string'||!sku.trim()||sku.length>250||!title||/[\$€£]|\b(?:sale|discount|in stock|out of stock|pre.?order|ships?|free shipping|limited time|deal)\b/i.test(title)
 ||!u||!d||!i||!HOSTS.has(u.hostname)||u.pathname!=='/click-101963419-15730018'
 ||u.searchParams.getAll('url').length!==1||u.searchParams.getAll('cjsku').length!==1||[...u.searchParams.keys()].length!==2
 ||u.searchParams.get('cjsku')!==sku||u.searchParams.get('url')!==x.destination_url
 ||d.hostname!=='www.andaseat.com'||!/^\/products\/[^/]+\/?$/.test(d.pathname)
 ||d.searchParams.getAll('variant').length!==1||!/^\d+$/.test(d.searchParams.get('variant')||'')||[...d.searchParams.keys()].length!==1
 ||i.hostname!=='cdn.shopify.com'||!i.pathname.startsWith('/s/files/1/0581/8872/6331/')
 ||!Number.isSafeInteger(x.price_cents)||x.price_cents<=0)return null;
 // Intentionally never expose feed prices, sale prices, stock, shipping promises,
 // or merchant descriptions that can contain promotions or stale availability.
 return {id:sku,title,image:i.href,url:publish?u.href:null,price:null,salePrice:null,
  description:'Product SKU: '+sku+'. Confirm product specifications at AndaSeat.',
  availability:'unknown',usa:false,catalogUpdatedAt:x.updated_at};
}
export async function onRequestGet({request,env}){
 const publish=env.PUBLIC_STORE==='true';
 const reply=(data,status=200)=>Response.json(data,{status,headers:{
  'Cache-Control':status===200&&publish?'public, max-age=120':'no-store','X-Content-Type-Options':'nosniff',
  ...(!publish?{'X-Robots-Tag':'noindex, nofollow'}:{})}});
 if(!env.CATALOG||(!publish&&env.PUBLIC_STORE!=='false'))return reply({error:'Catalog unavailable'},503);
 try{
  const params=new URL(request.url).searchParams,q=(params.get('q')||'').trim().slice(0,150).toLowerCase(),sort=params.get('sort')||'';
  const input=(name,def,max)=>{const r=params.get(name);return r===null?def:/^\d+$/.test(r)?Math.min(max,Number(r)):NaN};
  const offset=input('offset',0,20000),limit=input('limit',24,48);
  if(!Number.isInteger(offset)||!Number.isInteger(limit)||limit<1||!['','asc','desc','name'].includes(sort))return reply({error:'Invalid catalog request'},400);
  const {results:rows}=await env.CATALOG.prepare(publish?PUBLIC:PREVIEW).all();
  if(!rows.length||rows.length>1000)return reply({error:'AndaSeat catalog awaiting validated release'},503);
  const all=rows.map(x=>mapProduct(x,publish));
  if(all.some(p=>!p)||new Set(all.map(p=>p.id)).size!==all.length)return reply({error:'AndaSeat catalog awaiting review'},503);
  const filtered=all.filter(p=>!q||[p.title,p.id,'AndaSeat'].join(' ').toLowerCase().includes(q));
  if(sort==='name')filtered.sort((a,b)=>a.title.localeCompare(b.title)||a.id.localeCompare(b.id));
  else{
   const dept=p=>/chair/i.test(p.title)?0:/desk|table/i.test(p.title)?1:/monitor arm/i.test(p.title)?2:3;
   const groups=[[],[],[],[]];for(const p of filtered)groups[dept(p)].push(p);
   filtered.length=0;for(let i=0;i<Math.max(...groups.map(g=>g.length));i++)for(const g of groups)if(g[i])filtered.push(g[i]);
  }
  const items=filtered.slice(offset,offset+limit),nextOffset=offset+items.length;
  return reply({items,total:filtered.length,priced:0,offset,nextOffset,hasMore:nextOffset<filtered.length,
    loadedAt:Date.now(),catalogUpdatedAt:Math.max(...rows.map(r=>r.updated_at)),shoppingEnabled:publish});
 }catch{return reply({error:'AndaSeat catalog temporarily unavailable'},502)}
}
