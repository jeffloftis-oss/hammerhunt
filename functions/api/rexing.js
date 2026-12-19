export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count').bind('cj-stored-catalog:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const state=await env.CATALOG.prepare("SELECT * FROM cj_import_state WHERE advertiser_id=?").bind("5357356").first();
 if(!state?.complete)return reply({error:"Catalog import incomplete"},503);
 const {results:rows}=await env.CATALOG.prepare("SELECT * FROM cj_products WHERE advertiser_id=? ORDER BY title,product_id").bind("5357356").all();
 if(rows.length!==state.expected_total)return reply({error:"Catalog count mismatch"},503);
 const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
 const items=[];for(const x of rows){const image=https(x.image_url),url=https(x.affiliate_url);if(x.deleted||!image||!url||!https(x.destination_url)||!x.title||!Number.isSafeInteger(x.price_cents)||x.price_cents<=0)continue;items.push({title:x.title,description:x.description||'',image,url,price:x.price_cents/100,salePrice:null,usa:false,availability:'unknown'});}
 return reply({items,received:rows.length,eligibleProducts:items.length,source:'stored catalog',catalogUpdatedAt:state.updated_at,loadedAt:Date.now()});
 }catch{return reply({error:'Stored catalog unavailable'},502)}
}