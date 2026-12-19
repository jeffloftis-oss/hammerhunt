export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const retailers=Object.freeze({'5357356':{name:'Rexing'},'4297609':{name:'Click & Grow'},'7227611':{name:'Electronic Express'}});
 const id=String(body.retailerId||'');
 if(!Object.hasOwn(retailers,id))return reply({error:'Retailer not enabled'},403);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind('cj-field-probe:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const fields=['title','description','link','imageLink','availability','isDeleted','price { amount currency }','linkCode(pid:"101963419") { clickUrl }'];const results=[];
 for(const field of fields){try{
 const query='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:1,currency:"USD") { count resultList { id advertiserId '+field+' } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(5000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 let d=null;try{d=await res.json()}catch{}const rows=d?.data?.products?.resultList;const accepted=res.ok&&!d?.errors?.length&&Array.isArray(rows)&&rows.length===1&&String(rows[0].advertiserId)===id;
 const key=field.split(/[ (]/)[0];results.push({field,status:res.status,accepted,valuePresent:accepted&&rows[0][key]!=null});if(res.status===429||res.status===401||res.status===403)break;
 }catch{results.push({field,accepted:false,error:'Request unavailable'});break;}}
 return reply({test:'CJ individual field probe',advertiser:retailers[id].name,results});
 }catch{return reply({error:'Private cursor test unavailable'},502)}
}