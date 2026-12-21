const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'};
export async function onRequestGet({env}) {
 if(env.PUBLIC_STORE!=='false')return new Response('Not found',{status:404});
 return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Private CJ link probe</title><body style="font:16px system-ui;max-width:760px;margin:40px auto"><h1>Private CJ native link probe</h1><form><select id="retailer"><option value="7897821">Nilight</option><option value="7455332">OEDRO</option><option value="7895424">Aurzen</option><option value="8048365">TOPOAK</option></select> <input id="key" type="password" required placeholder="Preview password" autocomplete="off"> <button>Test 50 products</button></form><pre id="out" style="white-space:pre-wrap"></pre><script>document.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=document.querySelector('button');b.disabled=true;try{const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:document.getElementById('key').value,retailerId:document.getElementById('retailer').value})});document.getElementById('out').textContent=JSON.stringify(await r.json(),null,2)}catch{document.getElementById('out').textContent='Request failed'}finally{b.disabled=false}}</script></body>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
export async function onRequestPost({request,env}){
 const reply=(x,status=200)=>Response.json(x,{status,headers});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private probe unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try{
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw),hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const configs={'7897821':['17271032','www.nilight.com'],'7455332':['17047386','www.oedro.com'],'7895424':['17290425','aurzenselling.myshopify.com'],'8048365':['17351649','topoakoverland.com']};
 const id=String(body.retailerId||'');if(!Object.hasOwn(configs,id))return reply({error:'Retailer not enabled'},403);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<120 RETURNING count').bind('cj-import:'+hour,1,(hour+1)*3600000).first();if(!reserved)return reply({error:'Test limit reached'},429);
 const query='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:50,currency:"USD") { totalCount resultList { id advertiserId link linkCode(pid:"101963419"){clickUrl} } } }';
 const r=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!r.ok)return reply({error:'CJ request failed',upstreamStatus:r.status},502);
 const d=await r.json(),p=d.data?.products,rows=p?.resultList;
 if(d.errors?.length||!Array.isArray(rows)||rows.length>50)return reply({error:'CJ query returned errors',errorCount:d.errors?.length||0},502);
 const hosts=new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);
 const [creative,host]=configs[id];let present=0,valid=0,skuMatches=0;
 for(const x of rows){if(!x.linkCode?.clickUrl)continue;present++;try{const u=new URL(x.linkCode.clickUrl),dest=new URL(x.link);if(String(x.advertiserId)===id&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&hosts.has(u.hostname)&&u.pathname==='/click-101963419-'+creative&&dest.protocol==='https:'&&!dest.username&&!dest.password&&dest.hostname===host&&new URL(u.searchParams.get('url')).href===dest.href){valid++;if(u.searchParams.get('cjsku')===String(x.id))skuMatches++}}catch{}}
 return reply({advertiserId:id,total:p.totalCount,received:rows.length,nativeLinksPresent:present,matchingCreativeAndDestination:valid,matchingSku:skuMatches,catalogWrites:0});
 }catch{return reply({error:'Probe failed'},502)}
}