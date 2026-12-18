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
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind('cj-discovery:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const url=new URL('https://advertiser-lookup.api.cj.com/v2/advertiser-lookup');
 url.searchParams.set('requestor-cid','8159385');
 url.searchParams.set('advertiser-ids','joined');
 url.searchParams.set('records-per-page','100');
 const page=Number(body.page||1);if(!Number.isInteger(page)||page<1||page>100)return reply({error:'Invalid page'},400);
 url.searchParams.set('page-number',String(page));
 const res=await fetch(url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),Accept:'application/xml'}});
 if(!res.ok)return reply({test:'Joined advertisers',upstreamStatus:res.status,error:'CJ lookup failed'},502);
 const xml=await res.text();
 if(xml.length>5000000)return reply({error:'Response too large'},502);
 const decode=s=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:amp|lt|gt|quot|apos);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[x]));
 const field=(s,k)=>decode((s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))||[])[1]||'').trim();
 const items=[];
 for(const m of xml.matchAll(/<advertiser(?:\s[^>]*)?>([\s\S]*?)<\/advertiser>/gi)){const x=m[1],id=field(x,'advertiser-id'),name=field(x,'advertiser-name'),relationship=field(x,'relationship-status');if(!/^\d{1,15}$/.test(id)||!name)continue;items.push({id,name:name.slice(0,200),relationship:relationship.slice(0,80)})}
 const total=(xml.match(/\btotal-matched\s*=\s*["'](\d+)["']/i)||[])[1];
 if(!items.length&&!/\btotal-matched\s*=\s*["']0["']/i.test(xml))return reply({test:'Joined advertisers',upstreamStatus:res.status,error:'Unrecognized advertiser response format'},502);
 return reply({test:'Joined advertisers',upstreamStatus:res.status,page,count:items.length,total:total===undefined?null:Number(total),advertisers:items});
 }catch{return reply({error:'Private discovery failed'},502)}
}