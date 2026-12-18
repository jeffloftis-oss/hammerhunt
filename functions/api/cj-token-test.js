export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const retailers=Object.freeze({'5357356':{name:'Rexing'}});
 const id=String(body.retailerId||'');
 if(!Object.hasOwn(retailers,id))return reply({error:'Retailer not enabled'},403);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind('cj-token-test:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const query='{ __schema { queryType { fields { name args { name type { kind name ofType { kind name } } } type { name ofType { name } } } } } }';
 const call=async q=>{const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:q});if(!res.ok)throw Error('CJ request failed');return res.json()};
 const d=await call(query),f=d.data?.__schema?.queryType?.fields?.filter(x=>['shoppingProducts','products','shoppingProductFeeds'].includes(x.name));
 if(!f?.length)return reply({error:'Schema inspection unavailable'},502);
 const types=[];for(const name of [...new Set(f.map(x=>x.type.name||x.type.ofType?.name).filter(x=>/^\w+$/.test(x||'')))]){const t=await call('{ __type(name:"'+name+'") { name fields { name type { kind name ofType { name } } } } }');types.push(t.data?.__type||null)}
 return reply({test:'CJ pagination capabilities',queries:f,returnTypes:types});
 }catch{return reply({error:'Private schema test unavailable'},502)}
}