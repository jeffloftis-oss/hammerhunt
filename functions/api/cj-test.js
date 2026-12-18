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
 const query='{ shoppingProducts(companyId:"8159385",partnerIds:["5357356"],limit:5,currency:"USD") { count totalCount resultList { advertiserId advertiserName title imageLink price { amount currency } salePrice { amount currency } availability shipsFromCountry linkCode(pid:"101963419") { clickUrl } } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!res.ok){const ct=res.headers.get('content-type')||'';const msg=(await res.text()).slice(0,8192);return reply({test:'Product Feed',requestorCid:'8159385',upstreamStatus:res.status,error:'CJ request failed',requestFormat:'CJ documented raw query',responseType:ct.includes('json')?'JSON':ct.includes('html')?'HTML':'Other',accessDenied:/access denied|forbidden/i.test(msg),tokenMentioned:/invalid token|expired token|invalid credentials|unauthorized/i.test(msg),edgeChallenge:/cloudflare|akamai|captcha|request blocked/i.test(msg)},502);}
 const data=await res.json();
 if(data.errors?.length)return reply({upstreamStatus:res.status,error:'GraphQL query rejected',errorCount:data.errors.length},502);
 const result=data.data?.shoppingProducts;
 if(!result||!Array.isArray(result.resultList))return reply({error:'Unexpected response'},502);
 const items=result.resultList.filter(x=>String(x.advertiserId)==='5357356').slice(0,5).map(x=>({title:x.title,advertiser:x.advertiserName,price:x.price,salePrice:x.salePrice,availability:x.availability,shipsFromCountry:x.shipsFromCountry,hasImage:typeof x.imageLink==='string'&&x.imageLink.startsWith('https://'),hasAffiliateLink:typeof x.linkCode?.clickUrl==='string'&&/^https?:\/\//.test(x.linkCode.clickUrl)}));
 return reply({test:'Product Feed',requestorCid:'8159385',upstreamStatus:res.status,count:items.length,totalCount:result.totalCount,items});
 }catch{return reply({error:'Private test failed'},502)}
}