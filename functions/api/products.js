let auth=null,pending=null;
async function getToken(env){
 if(auth&&auth.id===env.EBAY_CLIENT_ID&&auth.until>Date.now())return auth;
 if(pending)return pending;
 pending=(async()=>{const res=await fetch('https://api.ebay.com/identity/v1/oauth2/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Basic '+btoa(env.EBAY_CLIENT_ID+':'+env.EBAY_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',scope:'https://api.ebay.com/oauth/api_scope'})});if(!res.ok)throw Error('Authentication unavailable');const t=await res.json();if(!t.access_token)throw Error('Missing token');return auth={id:env.EBAY_CLIENT_ID,access_token:t.access_token,until:Date.now()+Math.max(0,Number(t.expires_in||0)-120)*1000};})();try{return await pending}finally{pending=null}
}
export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 const publicStore=env.PUBLIC_STORE==='true'; const rateSecret=publicStore?env.RATE_LIMIT_SECRET:env.EBAY_TEST_KEY;
 if(!rateSecret||(publicStore&&rateSecret.length<32)||!env.EBAY_CLIENT_ID||!env.EBAY_CLIENT_SECRET)return reply({error:'Preview credentials are not configured.'},503);
 let stage='request';try {
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Invalid request format.'},415);const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large.'},413);const body=JSON.parse(raw);if(!publicStore){const key=String(body.key||'');const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));const a=await hash(key),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password.'},401);}
 const q=String(body.q||'').trim();if(!q||q.length>100)return reply({error:'Enter a search of 1–100 characters.'},400);
 const zip=typeof body.zip==='string'?body.zip:'';if(zip&&!/^\d{5}$/.test(zip))return reply({error:'Enter a five-digit US ZIP code.'},400);
 const condition=typeof body.condition==='string'?body.condition:'';if(!['','NEW','USED','REFURBISHED'].includes(condition))return reply({error:'Invalid condition.'},400);
 const amount=v=>v==null||v===''?null:Number(v);const min=amount(body.minPrice),max=amount(body.maxPrice);if([min,max].some(v=>v!==null&&(!Number.isFinite(v)||v<0||v>1000000))||(min!==null&&max!==null&&min>max))return reply({error:'Enter a valid price range.'},400);
 const ceiling=q==='__budget__'?Math.min(max??50,50):max;if(min!==null&&ceiling!==null&&min>ceiling)return reply({items:[],hasMore:false});
 const filters=(body.freeShipping===true?',maxDeliveryCost:0':'')+(condition?',conditions:{'+condition+'}':'')+(min!==null||ceiling!==null?',price:['+(min??'')+'..'+(ceiling??'')+'],priceCurrency:USD':'');
 stage='limits';
 if(!env.API_LIMITS)return reply({error:'Usage protection temporarily unavailable.'},503);
 const now=Date.now(),minute=Math.floor(now/60000);
 const ip=request.headers.get('CF-Connecting-IP')||'unknown';
 const digest=await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',new TextEncoder().encode(rateSecret),{name:'HMAC',hash:'SHA-256'},false,['sign']),new TextEncoder().encode(ip+':'+minute));
 const visitor='v:'+minute+':'+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
 const reserve=async(k,n,max,expires)=>env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+excluded.count WHERE count+excluded.count<=? RETURNING count').bind(k,n,expires,max).first();
 if(!await reserve(visitor,1,20,(minute+1)*60000))return reply({error:'Too many searches. Please wait a minute.'},429);
 // Atomic rolling budget: retain hourly buckets for 25 hours to cover every 24-hour interval.
 const hour=Math.floor(now/3600000),cost=q==='__featured__'?4:1;
 const budget=await env.API_LIMITS.prepare("INSERT INTO limits(key,count,expires) SELECT ?,?,? WHERE (SELECT COALESCE(SUM(count),0) FROM limits WHERE (key LIKE 'browse-hour:%' OR key LIKE 'day:%') AND expires>?) + ? <= 4500 ON CONFLICT(key) DO UPDATE SET count=count+excluded.count RETURNING count").bind('browse-hour:'+hour,cost,(hour+25)*3600000,now,cost).first();
 if(!budget)return reply({error:'Product search allowance reached. Please try again later.'},429);
 await env.API_LIMITS.prepare('DELETE FROM limits WHERE expires < ?').bind(now).run();
 stage='oauth';const t=await getToken(env);const page=Math.max(0,Math.min(4,Math.floor(Number(body.page)||0)));const terms=q==='__featured__'?['cordless power tools','automotive diagnostic scanner','dash camera','garden tools']: [q];const safe=(s,domains)=>{try{const u=new URL(s);return u.protocol==='https:'&&domains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))?u.href:null}catch{return null}};const batches=await Promise.all(terms.map(async term=>{const params=new URLSearchParams({q:term==='__budget__'?'tools accessories':term,limit:terms.length>1?'6':'24',offset:String(page*(terms.length>1?6:24)),filter:'buyingOptions:{FIXED_PRICE}'+(body.usaOnly===true?',itemLocationCountry:US':'')+filters+(zip?',deliveryCountry:US,deliveryPostalCode:'+zip:'')});
 stage='browse';const res=await fetch('https://api.ebay.com/buy/browse/v1/item_summary/search?'+params,{redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+t.access_token,'X-EBAY-C-MARKETPLACE-ID':'EBAY_US','X-EBAY-C-ENDUSERCTX':'affiliateCampaignId=5339284542'+(zip?',contextualLocation='+encodeURIComponent('country=US,zip='+zip):''),Accept:'application/json'}});
 if(res.status===401)auth=null;if(res.status===429)throw Error('rate_limit');if(!res.ok)throw Error('Retailer search unavailable');
 stage='response';const data=await res.json();
 const items=(data.itemSummaries||[]).map(x=>({title:x.title,image:safe(x.image?.imageUrl,['ebayimg.com']),price:x.price?.value,currency:x.price?.currency,condition:x.condition,usa:x.itemLocation?.country==='US',url:safe(x.itemAffiliateWebUrl,['ebay.com']),shipping:zip&&x.shippingOptions?.[0]?.shippingCost?.currency==='USD'&&x.shippingOptions[0].shippingCost.value!=null&&String(x.shippingOptions[0].shippingCost.value).trim()!==''&&Number.isFinite(Number(x.shippingOptions[0].shippingCost.value))&&Number(x.shippingOptions[0].shippingCost.value)>=0?Number(x.shippingOptions[0].shippingCost.value):null})).filter(x=>(body.usaOnly!==true||x.usa)&&x.url&&x.title&&x.image&&x.currency==='USD'&&Number.isFinite(Number(x.price))&&x.price!=null);
 return items;}));const items=[];for(let i=0;i<24;i++)for(const batch of batches)if(batch[i]&&!items.some(x=>x.url===batch[i].url))items.push(batch[i]);return reply({items,hasMore:page<4&&items.length>0});
 }catch(e){return e.message==='rate_limit'?reply({error:'Retailer is busy. Please try again later.'},429):reply({error:'Products are temporarily unavailable. Please try again shortly.'},503)}
}