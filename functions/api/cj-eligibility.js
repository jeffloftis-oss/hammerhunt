export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const retailers={"5357356":"Rexing","4297609":"Click & Grow","7227611":"Electronic Express"};const id=String(body.retailerId||"");if(!Object.hasOwn(retailers,id))return reply({error:"Retailer not enabled"},403);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<10 RETURNING count').bind('cj-catalog:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const query='{ shoppingProducts(companyId:"8159385",partnerIds:["'+id+'"],limit:250,currency:"USD") { count totalCount resultList { advertiserId id title description link imageLink price { amount currency } salePrice { amount currency } salePriceEffectiveDateStart salePriceEffectiveDateEnd availability isDeleted shipsFromCountry linkCode(pid:"101963419") { clickUrl } } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!res.ok)return reply({error:'CJ catalog unavailable',upstreamStatus:res.status},502);
 const d=await res.json(),result=d.data?.shoppingProducts;
 if(d.errors?.length||!Array.isArray(result?.resultList)||result.totalCount==null||!Number.isSafeInteger(Number(result.totalCount))||(id==="7227611"?result.resultList.length!==Math.min(250,Number(result.totalCount)):Number(result.totalCount)!==result.resultList.length)||result.resultList.some(x=>String(x.advertiserId)!==id))return reply({error:'CJ catalog query rejected'},502);
 const linkDiagnostic=result.resultList.slice(0,5).map(x=>{const v=x.linkCode?.clickUrl;let protocol=null,host=null,parseable=false,credentials=false;try{const u=new URL(v);protocol=u.protocol;host=u.hostname;parseable=true;credentials=!!(u.username||u.password)}catch{}return {id:String(x.id),linkCodePresent:x.linkCode!=null,clickUrlType:typeof v,clickUrlNull:v==null,clickUrlLength:typeof v==="string"?v.length:0,protocol,host,parseable,credentials}});
 const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
 const testDestinations=[];const destinationAudit={present:0,validClickAndGrow:0,missing:0,invalidOrOtherHost:0,samples:[]};
 if(id==='4297609')for(const x of result.resultList){if(!x.link){destinationAudit.missing++;continue}destinationAudit.present++;try{const u=new URL(x.link);if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.clickandgrow.com','clickandgrow.com'].includes(u.hostname)||!u.pathname.startsWith('/products/'))throw Error();destinationAudit.validClickAndGrow++;if(testDestinations.length<5)testDestinations.push({title:String(x.title||'').slice(0,350),url:u.href});if(destinationAudit.samples.length<5)destinationAudit.samples.push({id:String(x.id),host:u.hostname,path:u.pathname,variantMatchesId:u.searchParams.get('variant')===String(x.id)});}catch{destinationAudit.invalidOrOtherHost++;}}
 const money=p=>p?.currency==='USD'&&/^\d+(?:\.\d{1,2})?$/.test(String(p.amount))&&Number(p.amount)>0?Number(p.amount):null;
 const metadataAudit={validImage:0,validAffiliateUrl:0,validDestination:0,validPrice:0,validSalePrice:0,validTitle:0,hasDescription:0,inStock:0};for(const x of result.resultList){if(https(x.imageLink))metadataAudit.validImage++;if(https(x.linkCode?.clickUrl))metadataAudit.validAffiliateUrl++;if(https(x.link))metadataAudit.validDestination++;if(money(x.price)!==null)metadataAudit.validPrice++;if(money(x.salePrice)!==null)metadataAudit.validSalePrice++;if(typeof x.title==="string"&&x.title.trim())metadataAudit.validTitle++;if(String(x.description||"").trim())metadataAudit.hasDescription++;if(String(x.availability).toLowerCase().replace(/_/g," ")==="in stock")metadataAudit.inStock++;}
 const seen=new Set(),items=[],excluded={duplicate:0,deleted:0,notInStock:0,invalidImage:0,invalidAffiliateUrl:0,invalidPrice:0,invalidTitle:0};
 for(const x of result.resultList){if(x.id==null||String(x.id)==="")return reply({error:"Missing product identity"},502);if(seen.has(String(x.id))){excluded.duplicate++;continue}seen.add(String(x.id));if(x.isDeleted===true){excluded.deleted++;continue} if(String(x.availability).toLowerCase().replace(/_/g,' ')!=='in stock'){excluded.notInStock++;continue}
 const image=https(x.imageLink),url=https(x.linkCode?.clickUrl),price=money(x.price),sale=money(x.salePrice);
 if(!image){excluded.invalidImage++;continue} if(!url){excluded.invalidAffiliateUrl++;continue} if(price===null){excluded.invalidPrice++;continue} if(typeof x.title!=='string'||!x.title.trim()){excluded.invalidTitle++;continue}
 const now=Date.now(),start=x.salePriceEffectiveDateStart,end=x.salePriceEffectiveDateEnd;
 const active=(!start||Date.parse(start)<=now)&&(!end||Date.parse(end)>now);
 items.push({title:x.title.slice(0,350),description:String(x.description||'').slice(0,1000),image,url,price,salePrice:active&&sale!==null&&sale<price?sale:null,usa:x.shipsFromCountry==='US'});
 }
 return reply({metadataAudit,testDestinations,destinationAudit,linkDiagnostic,advertiserId:id,advertiser:retailers[id],missingDescription:items.filter(x=>!x.description.trim()).length,shipsFromUS:items.filter(x=>x.usa).length,uniqueProducts:seen.size,totalCount:result.totalCount,received:result.resultList.length,completeCount:Number(result.totalCount)===result.resultList.length,sampleLimit:250,eligibleProducts:items.length,excluded,loadedAt:Date.now()});
 }catch{return reply({error:'Private catalog unavailable'},502)}
}