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
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<10 RETURNING count').bind('cj-catalog:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const seen=new Set(),tokens=new Set(),rows=[];let token=null,total=null,pages=0;
 for(let i=0;i<5;i++){
 const query='{ products(companyId:"8159385",partnerIds:["5357356"],limit:50,currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description imageLink price { amount currency } salePrice { amount currency } salePriceEffectiveDateStart salePriceEffectiveDateEnd availability isDeleted shipsFromCountry linkCode(pid:"101963419") { clickUrl } } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!res.ok){let details='';try{const err=await res.json();details=(err.errors||[]).map(e=>String(e.message||'').replace(/https?:\/\/\S+/g,'[URL]').replace(/Bearer\s+\S+/gi,'[redacted]').slice(0,200)).slice(0,4).join('; ')}catch{}return reply({error:'CJ HTTP '+res.status+' page '+(i+1)+(details?' — '+details:''),upstreamStatus:res.status},502);}
 const d=await res.json(),p=d.data?.products;
 if(d.errors?.length||!Array.isArray(p?.resultList)||p.totalCount==null||!Number.isSafeInteger(Number(p.totalCount))||Number(p.totalCount)<0||!Object.hasOwn(p,'nextPage'))return reply({error:'CJ cursor catalog query rejected on page '+(i+1)+(d.errors?.length?' — '+d.errors.map(e=>String(e.message||'').replace(/https?:\/\/\S+/g,'[URL]').replace(/Bearer\s+\S+/gi,'[redacted]').slice(0,200)).slice(0,4).join('; '):'')},502);
 if(total!==null&&total!==Number(p.totalCount))return reply({error:'Catalog total changed; retry'},502);
 total=Number(p.totalCount);pages++;
 for(const x of p.resultList){if(String(x.advertiserId)!=='5357356'||x.id==null||!String(x.id)||seen.has(String(x.id)))return reply({error:'Unexpected or duplicate product identity'},502);seen.add(String(x.id));rows.push(x)}
 token=p.nextPage||null;if(!token)break;
 if(typeof token!=='string'||token.length>8192||tokens.has(token))return reply({error:'Invalid or repeated page token'},502);tokens.add(token);
 }
 if(token||rows.length!==total||seen.size!==total)return reply({error:'Incomplete catalog; no products returned',totalCount:total,received:rows.length,pages},502);
 const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
 const money=p=>p?.currency==='USD'&&/^\d+(?:\.\d{1,2})?$/.test(String(p.amount))&&Number(p.amount)>0?Number(p.amount):null;
 const items=[];
 for(const x of rows){if(String(x.advertiserId)!=='5357356'||x.isDeleted===true||String(x.availability).toLowerCase().replace(/_/g,' ')!=='in stock')continue;
 const image=https(x.imageLink),url=https(x.linkCode?.clickUrl),price=money(x.price),sale=money(x.salePrice);
 if(!image||!url||price===null||typeof x.title!=='string'||!x.title.trim())continue;
 const now=Date.now(),start=x.salePriceEffectiveDateStart,end=x.salePriceEffectiveDateEnd;
 const active=(!start||Date.parse(start)<=now)&&(!end||Date.parse(end)>now);
 items.push({title:x.title.slice(0,350),description:String(x.description||'').slice(0,1000),image,url,price,salePrice:active&&sale!==null&&sale<price?sale:null,usa:x.shipsFromCountry==='US'});
 }
 return reply({items,totalCount:total,received:rows.length,uniqueProducts:seen.size,eligibleProducts:items.length,filteredProducts:rows.length-items.length,pages,complete:true,loadedAt:Date.now()});
 }catch{return reply({error:'Private catalog unavailable'},502)}
}