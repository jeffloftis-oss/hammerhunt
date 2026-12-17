export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 if(!env.EBAY_TEST_KEY||!env.EBAY_CLIENT_ID||!env.EBAY_CLIENT_SECRET)return reply({error:'Preview credentials are not configured.'},503);
 let stage='request';try {
 const body=await request.json();const key=String(body.key||'');const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));const a=await hash(key),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password.'},401);
 const q=String(body.q||'').trim();if(!q||q.length>100)return reply({error:'Enter a search of 1–100 characters.'},400);
 stage='oauth';const token=await fetch('https://api.ebay.com/identity/v1/oauth2/token',{method:'POST',redirect:'manual',headers:{Authorization:'Basic '+btoa(env.EBAY_CLIENT_ID+':'+env.EBAY_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',scope:'https://api.ebay.com/oauth/api_scope'})});
 if(!token.ok)return reply({error:'Retailer authentication unavailable.',status:token.status},502);
 const t=await token.json();const page=Math.max(0,Math.min(4,Math.floor(Number(body.page)||0)));const terms=q==='__featured__'?['cordless power tools','automotive diagnostic scanner','dash camera','garden tools']: [q];const safe=(s,domains)=>{try{const u=new URL(s);return u.protocol==='https:'&&domains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))?u.href:null}catch{return null}};const batches=await Promise.all(terms.map(async term=>{const params=new URLSearchParams({q:term==='__budget__'?'tools accessories':term,limit:terms.length>1?'6':'24',offset:String(page*(terms.length>1?6:24)),filter:'buyingOptions:{FIXED_PRICE}'+(term==='__budget__'?',price:[0..50],priceCurrency:USD':'')});
 stage='browse';const res=await fetch('https://api.ebay.com/buy/browse/v1/item_summary/search?'+params,{redirect:'manual',headers:{Authorization:'Bearer '+t.access_token,'X-EBAY-C-MARKETPLACE-ID':'EBAY_US','X-EBAY-C-ENDUSERCTX':'affiliateCampaignId=5339284542',Accept:'application/json'}});
 if(!res.ok)throw Error('Retailer search unavailable');
 stage='response';const data=await res.json();
 const items=(data.itemSummaries||[]).map(x=>({title:x.title,image:safe(x.image?.imageUrl,['ebayimg.com']),price:x.price?.value,currency:x.price?.currency,condition:x.condition,url:safe(x.itemAffiliateWebUrl,['ebay.com']),shipping:x.shippingOptions?.[0]?.shippingCost?.value})).filter(x=>x.url&&x.title&&x.image&&x.currency==='USD'&&Number.isFinite(Number(x.price))&&x.price!=null);
 return items;}));const items=[];for(let i=0;i<24;i++)for(const batch of batches)if(batch[i]&&!items.some(x=>x.url===batch[i].url))items.push(batch[i]);return reply({items,hasMore:page<4&&items.length>0});
 }catch{return reply({error:'Unable to load products at stage: '+stage},502)}
}