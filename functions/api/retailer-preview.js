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
 if(!ids.includes(body.id))return reply({error:'Unknown retailer'},400);
 const q=String(body.q||'').trim().slice(0,150),offset=Math.max(0,Math.min(50000,Math.floor(Number(body.offset)||0))),order=body.sort==='asc'?'price_cents ASC, product_id':body.sort==='desc'?'price_cents DESC, product_id':'product_id';
 const where="advertiser_id=? AND deleted=0 AND title<>'' AND (?='' OR instr(lower(title||' '||coalesce(description,'')),lower(?))>0)";
 const count=await env.CATALOG.prepare("SELECT count(*) AS total FROM cj_products WHERE "+where).bind(body.id,q,q).first();
 const {results}=await env.CATALOG.prepare("SELECT product_id,title,substr(description,1,1500) description,image_url,price_cents FROM cj_products WHERE "+where+" ORDER BY "+order+" LIMIT 24 OFFSET ?").bind(body.id,q,q,offset).all();
 return reply({items:results,total:count.total,offset});
 }catch{return reply({error:'Catalog unavailable'},502)}
}