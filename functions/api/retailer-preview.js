export async function onRequestPost({request,env}){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG||!env.API_LIMITS)return reply({error:'Private dashboard unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try{
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw),hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count').bind('retailer-preview:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Dashboard refresh limit reached'},429);
 const ids=['7455332','7686542','7895424','7897821','8048365','6404897','7797916','7016567','6936377','7636568','5396115'];
 if(body.id!=='all'&&!ids.includes(body.id))return reply({error:'Unknown retailer'},400);
 const normalize=s=>s.toLowerCase().replace(/headlites?/g,'headlights').replace(/taillites?/g,'taillights').replace(/tonneu/g,'tonneau').replace(/chevrolet|chevy/g,'chevrolet').replace(/[^a-z0-9]/g,'');
 const q=normalize(String(body.q||'').trim().slice(0,150)),offset=Math.max(0,Math.min(50000,Math.floor(Number(body.offset)||0))),order=body.sort==='asc'?'price_cents ASC, advertiser_id, product_id':body.sort==='desc'?'price_cents DESC, advertiser_id, product_id':'advertiser_id, product_id';
 const scope=body.id==='all'?(body.vehicle?ids.filter(x=>['7455332','7686542','7897821'].includes(x)):ids):[body.id];
 const where="advertiser_id IN ("+scope.map(()=>'?').join(',')+") AND deleted=0 AND title<>'' AND (?='' OR instr(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(lower(title||' '||coalesce(description,'')),'headlites','headlights'),'headlite','headlight'),'taillites','taillights'),'taillite','taillight'),'tonneu','tonneau'),'chevy','chevrolet'),' ',''),'-',''),'–',''),'—',''),'/',''),'.',''),',',''),'_',''),lower(?))>0)";
 const v=body.vehicle;
 if(v&&(body.id==='all'||['7455332','7686542','7897821'].includes(body.id))){
 const year=Number(v.year),make=String(v.make||'').slice(0,40),model=String(v.model||'').slice(0,60);
 if(!Number.isInteger(year)||year<1950||year>2027||!make||!model)return reply({error:'Invalid vehicle'},400);
 const {results:all}=await env.CATALOG.prepare("SELECT advertiser_id,product_id,title FROM (SELECT * FROM cj_products WHERE advertiser_id<>'7455332' OR NOT EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1) UNION ALL SELECT * FROM cj_refresh_products WHERE advertiser_id='7455332' AND EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1)) WHERE "+where+" ORDER BY "+order).bind(...scope,q,q).all();
 const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 const aliases=make==='Chevrolet'?['chevrolet','chevy']:make==='Ram'?['ram','dodge']: [make.toLowerCase()];
 const match=x=>{const t=x.title,lower=t.toLowerCase(),m=norm(model);if(!aliases.some(a=>lower.includes(a))||!norm(t).includes(m))return false;
 const ranges=[...t.matchAll(/\b((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2})\b/g)];if(ranges.some(a=>year>=Number(a[1])&&year<=Number(a[2])))return true;
 const rest=t.replace(/\b(?:19|20)\d{2}\s*[-–—]\s*(?:19|20)\d{2}\b/g,'');return [...rest.matchAll(/\b(?:19|20)\d{2}\b/g)].some(a=>Number(a[0])===year)};

 const filtered=all.filter(match),page=filtered.slice(offset,offset+24);
 const items=await Promise.all(page.map(p=>env.CATALOG.prepare("SELECT advertiser_id,product_id,title,substr(description,1,1500) description,image_url,price_cents FROM (SELECT * FROM cj_products WHERE advertiser_id<>'7455332' OR NOT EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1) UNION ALL SELECT * FROM cj_refresh_products WHERE advertiser_id='7455332' AND EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1)) WHERE advertiser_id=? AND product_id=?").bind(p.advertiser_id,p.product_id).first()));
 return reply({items,total:filtered.length,offset,fitment:'potential'});
 }
 const count=await env.CATALOG.prepare("SELECT count(*) AS total FROM (SELECT * FROM cj_products WHERE advertiser_id<>'7455332' OR NOT EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1) UNION ALL SELECT * FROM cj_refresh_products WHERE advertiser_id='7455332' AND EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1)) WHERE "+where).bind(...scope,q,q).first();
 const {results}=await env.CATALOG.prepare("SELECT advertiser_id,product_id,title,substr(description,1,1500) description,image_url,price_cents FROM (SELECT * FROM cj_products WHERE advertiser_id<>'7455332' OR NOT EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1) UNION ALL SELECT * FROM cj_refresh_products WHERE advertiser_id='7455332' AND EXISTS (SELECT 1 FROM cj_refresh_state WHERE advertiser_id='7455332' AND complete=1)) WHERE "+where+" ORDER BY "+order+" LIMIT 24 OFFSET ?").bind(...scope,q,q,offset).all();
 return reply({items:results,total:count.total,offset});
 }catch{return reply({error:'Catalog unavailable'},502)}
}