export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind('cj-test:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const url=new URL('https://advertiser-lookup.api.cj.com/v2/advertiser-lookup');
 url.searchParams.set('requestor-cid','8159385');
 url.searchParams.set('advertiser-ids','5357356');
 const res=await fetch(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),Accept:'application/xml'}});
 const ct=res.headers.get('content-type')||'';
 const msg=(await res.text()).slice(0,65536);
 return reply({test:'Advertiser Lookup',requestorCid:'8159385',upstreamStatus:res.status,responseType:ct.includes('xml')?'XML':ct.includes('json')?'JSON':ct.includes('html')?'HTML':'Other',companyIdMentioned:/requestor.cid|company.id|company cid|requestor cid/i.test(msg),missingParameter:/missing|required|must specify/i.test(msg),invalidParameter:/invalid|malformed|not valid/i.test(msg),membershipError:/not a member|membership|not authorized|not permitted/i.test(msg),advertiserIdMentioned:/advertiser.ids|advertiser id/i.test(msg),errorCode:(msg.match(/<(?:error-code|errorCode|code)>\s*(\d{1,6})\s*<\//i)||[])[1]||null,rexingFound:/rexing/i.test(msg)&&/5357356/.test(msg),tokenMentioned:/invalid token|expired token|invalid credentials|unauthorized/i.test(msg),accessDenied:/access denied|forbidden/i.test(msg)},res.ok?200:502);
 }catch{return reply({error:'Private test failed'},502)}
}