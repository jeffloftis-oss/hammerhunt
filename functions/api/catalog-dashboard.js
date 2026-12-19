export async function onRequestPost({request,env}){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG||!env.API_LIMITS)return reply({error:'Private dashboard unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try{
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw),hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count').bind('catalog-dashboard:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Dashboard refresh limit reached'},429);
 const {results}=await env.CATALOG.prepare("SELECT s.advertiser_id,s.expected_total,s.complete,s.updated_at,COUNT(p.product_id) AS stored,SUM(CASE WHEN p.affiliate_url IS NOT NULL AND p.affiliate_url<>'' AND p.destination_url IS NOT NULL AND p.deleted=0 AND p.price_cents>0 AND p.image_url IS NOT NULL AND p.title<>'' THEN 1 ELSE 0 END) AS candidates,SUM(CASE WHEN p.product_id IS NOT NULL AND (p.affiliate_url IS NULL OR p.affiliate_url='') THEN 1 ELSE 0 END) AS missing_links FROM cj_import_state s LEFT JOIN cj_products p ON s.advertiser_id=p.advertiser_id GROUP BY s.advertiser_id").all();
 const names={'5357356':'Rexing','4297609':'Click & Grow','7227611':'Electronic Express'};
 return reply({retailers:Object.entries(names).map(([id,name])=>({name,id,stored:0,candidates:0,missing_links:0,complete:0,...results.find(r=>r.advertiser_id===id)})),checkedAt:Date.now()});
 }catch{return reply({error:'Dashboard unavailable'},502)}
}