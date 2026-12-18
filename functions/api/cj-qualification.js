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
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind('cj-qualification:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const url=new URL('https://advertiser-lookup.api.cj.com/v2/advertiser-lookup');
 url.searchParams.set('requestor-cid','8159385');
 url.searchParams.set('advertiser-ids','joined');
 url.searchParams.set('records-per-page','5');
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
 const joined=items.filter(x=>x.relationship.toLowerCase()==='joined');
 const results=[];
 for(const retailer of joined.slice(0,5)){
 const query='{ shoppingProducts(companyId:"8159385",partnerIds:["'+retailer.id+'"],limit:10,currency:"USD") { count totalCount resultList { advertiserId title imageLink price { amount currency } availability isDeleted linkCode(pid:"101963419") { clickUrl } } } }';
 try{
 const feed=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!feed.ok){results.push({...retailer,status:'Feed request failed',upstreamStatus:feed.status});continue}
 const d=await feed.json(),p=d.data?.shoppingProducts;
 if(d.errors?.length||!Array.isArray(p?.resultList)){results.push({...retailer,status:'Feed query rejected'});continue}
 const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password}catch{return false}};
 const valid=p.resultList.filter(x=>String(x.advertiserId)===retailer.id&&x.isDeleted!==true&&String(x.availability).toLowerCase().replace(/_/g,' ')==='in stock'&&typeof x.title==='string'&&x.title.trim()&&https(x.imageLink)&&https(x.linkCode?.clickUrl)&&x.price?.currency==='USD'&&/^\d+(?:\.\d{1,2})?$/.test(String(x.price.amount))&&Number(x.price.amount)>0);
 results.push({...retailer,totalProducts:p.totalCount,sampled:p.resultList.length,eligibleSample:valid.length,status:valid.length?'Usable sample - terms review required':p.totalCount===0?'No catalog products':'No eligible products in sample',enabled:retailer.id==='5357356'});
 }catch{results.push({...retailer,status:'Feed unavailable'})}
 }
 return reply({test:'CJ catalog qualification',page,joinedOnPage:joined.length,checked:results.length,remainingOnPage:Math.max(0,joined.length-results.length),totalJoined:total===undefined?null:Number(total),retailers:results});
 }catch{return reply({error:'Private discovery failed'},502)}
}