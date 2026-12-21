export async function onRequestGet({request,env}){
 const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.CATALOG)return reply({error:'Preview unavailable'},503);
 const u=new URL(request.url),ids={nilight:'7897821',oedro:'7455332',aurzen:'7895424',topoak:'8048365'},key=u.searchParams.get('retailer');
 if(!Object.hasOwn(ids,key))return reply({error:'Unknown retailer'},400);
 const id=ids[key],q=(u.searchParams.get('q')||'').trim().slice(0,100).toLowerCase(),sort=u.searchParams.get('sort'),offset=Number(u.searchParams.get('offset')||0);
 if(!Number.isSafeInteger(offset)||offset<0||offset>10000)return reply({error:'Invalid offset'},400);
 try{const db=env.CATALOG,state=await db.prepare('SELECT * FROM cj_import_state WHERE advertiser_id=?').bind(id).first();if(!state?.complete)return reply({error:'Incomplete catalog'},503);
 const stored=await db.prepare('SELECT COUNT(*) AS n FROM cj_products WHERE advertiser_id=?').bind(id).first();if(stored.n!==state.expected_total)return reply({error:'Count mismatch'},503);
 const where="advertiser_id=? AND deleted=0 AND title<>'' AND image_url LIKE 'https://%' AND price_cents>0 AND instr(lower(title||' '||coalesce(description,'')),?)>0";
 const count=await db.prepare('SELECT COUNT(*) AS n FROM cj_products WHERE '+where).bind(id,q).first();
 const order=sort==='asc'?'price_cents ASC,title,product_id':sort==='desc'?'price_cents DESC,title,product_id':'title,product_id';
 const {results}=await db.prepare('SELECT title,description,image_url,price_cents FROM cj_products WHERE '+where+' ORDER BY '+order+' LIMIT 24 OFFSET ?').bind(id,q,offset).all();
 return reply({items:results.map(x=>({title:x.title,description:x.description||'',image:x.image_url,price:x.price_cents/100})),total:count.n,stored:stored.n,catalogUpdatedAt:state.updated_at,shoppingEnabled:false});
 }catch{return reply({error:'Catalog unavailable'},502)}
}