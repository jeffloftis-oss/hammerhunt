const names={'7954971':'FRP Moto','7455332':'OEDRO','7227611':'Electronic Express','5357356':'Rexing','4297609':'Click & Grow','5396115':'Eastwood','8043073':'GRABO','7636568':'Coofandy','7897821':'Nilight','7686542':'KSP Performance','6936377':'AndaSeat','7895424':'Aurzen','8048365':'TOPOAK','6404897':'Aiper','7797916':'ALLPOWERS','7016567':'Kings Camo'};
export async function onRequestPost({request,env}){
 const reply=(d,s=200)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex,nofollow','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CATALOG||!env.API_LIMITS)return reply({error:'Private inspection unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site'||(request.headers.get('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin))return reply({error:'Forbidden'},403);
 try{const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);if(typeof body?.key!=='string')return reply({error:'Password required'},401);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));const a=await hash(body.key),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const h=Math.floor(Date.now()/3600000);const allowed=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count').bind('pfc-report:'+h,1,(h+1)*3600000).first();if(!allowed)return reply({error:'Report refresh limit reached'},429);
 const {results}=await env.CATALOG.prepare('SELECT advertiser_id,last_attempt,audited_at,status,report_json FROM pfc_inspection_reports').all();return reply({checkedAt:Date.now(),retailers:Object.entries(names).map(([id,name])=>{const x=results.find(r=>r.advertiser_id===id);return {id,name,status:x?.status||'pending',lastAttempt:x?.last_attempt||null,auditedAt:x?.audited_at||null,report:x?.report_json?JSON.parse(x.report_json):null}})});
 }catch{return reply({error:'Inspection report unavailable'},502)}
}
