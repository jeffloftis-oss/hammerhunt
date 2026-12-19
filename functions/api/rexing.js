export async function onRequestGet({env}){const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':status===200?'public, max-age=300':'no-store','X-Content-Type-Options':'nosniff'}});if(!env.CATALOG)return reply({error:'Catalog unavailable'},503);try{
 const state=await env.CATALOG.prepare("SELECT * FROM cj_import_state WHERE advertiser_id=?").bind("5357356").first();
 if(!state?.complete)return reply({error:"Catalog import incomplete"},503);
 const {results:rows}=await env.CATALOG.prepare("SELECT * FROM cj_products WHERE advertiser_id=? ORDER BY title,product_id").bind("5357356").all();
 if(rows.length!==state.expected_total)return reply({error:"Catalog count mismatch"},503);
 const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
 const items=[];for(const x of rows){const image=https(x.image_url),url=https(x.affiliate_url);if(x.deleted||!image||!url||!https(x.destination_url)||!x.title||!Number.isSafeInteger(x.price_cents)||x.price_cents<=0)continue;items.push({title:x.title,description:x.description||'',image,url,price:x.price_cents/100,salePrice:null,usa:false,availability:'unknown'});}
 return reply({items,received:rows.length,eligibleProducts:items.length,source:'stored catalog',catalogUpdatedAt:state.updated_at,loadedAt:Date.now()});
 }catch{return reply({error:'Stored catalog unavailable'},502)}
}