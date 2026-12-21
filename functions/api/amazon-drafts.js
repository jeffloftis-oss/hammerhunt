export async function onRequestPost({request,env}){
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG||!env.API_LIMITS)return reply({error:'Private draft storage unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try{
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count').bind('amazon-drafts:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Hourly request limit reached'},429);
 const raw=await request.text();if(raw.length>150000)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw),hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const categories=['Trucking accessories','Tools & equipment','Electronics','Automotive accessories','Home & garden','Refrigerators & appliances'];
 if(body.action==='save'){
 if(!Array.isArray(body.items)||body.items.length>100||body.items.some(x=>!x||typeof x.asin!=='string'||!/^[A-Z0-9]{10}$/.test(x.asin)||typeof x.title!=='string'||x.title.length>200||!categories.includes(x.category)||typeof x.description!=='string'||x.description.length>1000)||new Set(body.items.map(x=>x.asin)).size!==body.items.length)return reply({error:'Invalid drafts; maximum 100 per save, title 200 and description 1000 characters'},400);
 if(body.items.length)await env.CATALOG.batch(body.items.map(x=>env.CATALOG.prepare('INSERT INTO amazon_drafts(asin,title,category,description,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(asin) DO UPDATE SET title=excluded.title,category=excluded.category,description=excluded.description,updated_at=excluded.updated_at').bind(x.asin,x.title,x.category,x.description,Date.now())));
 }else if(body.action!=='load')return reply({error:'Unsupported action'},400);
 const {results}=await env.CATALOG.prepare('SELECT asin,title,category,description FROM amazon_drafts ORDER BY asin LIMIT 1001').all();
 if(results.length>1000)return reply({error:'Draft list exceeds current display limit'},409);
 return reply({items:results});
 }catch{return reply({error:'Draft storage request failed'},502)}
}