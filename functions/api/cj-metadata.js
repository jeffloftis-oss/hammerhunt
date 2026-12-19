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
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<20 RETURNING count').bind('cj-metadata:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const metadata={title:0,description:0,image:0,destination:0,price:0,affiliate:0,inStock:0};const https=v=>{try{return new URL(v).protocol==='https:'}catch{return false}};const seen=new Set(),tokens=new Set(),pages=[];let token=null,total=null,received=0,duplicates=0,changedTotal=false;
 for(let i=0;i<1;i++){
 const query='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:50,currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink availability isDeleted } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!res.ok){let details=[];try{const e=await res.json();details=(Array.isArray(e.errors)?e.errors:[]).slice(0,10).map(x=>String(x.message||'').replace(/Bearer\s+\S+/gi,'[redacted]').split(env.CJ_ACCESS_TOKEN.trim()).join('[redacted]').slice(0,500));}catch{}return reply({error:'CJ cursor request failed',upstreamStatus:res.status,pages,details},502);}
 const d=await res.json(),p=d.data?.products;
 if(d.errors?.length||!Array.isArray(p?.resultList)||p.totalCount==null||!Number.isSafeInteger(Number(p.totalCount)))return reply({error:'Products query rejected',pages,details:(d.errors||[]).map(x=>String(x.message||'').slice(0,300)).slice(0,3)},502);
 if(p.resultList.some(x=>String(x.advertiserId)!==id||x.id==null||String(x.id)===''))return reply({error:'Unexpected product identity',pages},502);
 if(total!==null&&total!==Number(p.totalCount))changedTotal=true;total=Number(p.totalCount);
 let repeated=0;for(const x of p.resultList){const k=String(x.id);if(seen.has(k)){duplicates++;repeated++}else seen.add(k)}
 for(const x of p.resultList){if(x.title)metadata.title++;if(x.description)metadata.description++;if(https(x.imageLink))metadata.image++;if(https(x.link))metadata.destination++;if(x.price?.currency==='USD'&&Number(x.price.amount)>0)metadata.price++;if(https(x.linkCode?.clickUrl))metadata.affiliate++;if(String(x.availability).toLowerCase().replace(/_/g,' ')==='in stock')metadata.inStock++;}received+=p.resultList.length;token=p.nextPage||null;
 pages.push({page:i+1,received:p.resultList.length,duplicates:repeated,hasNextPage:!!token});
 if(!token)break;if(typeof token!=='string'||token.length>8192||tokens.has(token))return reply({error:'Invalid or repeated page token',pages},502);tokens.add(token);
 }
 return reply({test:'CJ cursor basic metadata probe',metadata:{title:metadata.title,description:metadata.description,image:metadata.image,destination:metadata.destination,inStock:metadata.inStock},advertiserId:id,advertiser:retailers[id].name,totalProducts:total,received,uniqueProducts:seen.size,duplicates,changedTotal,hasNextPage:!!token,complete:!token&&received===total&&seen.size===total&&!changedTotal,pages});
 }catch{return reply({error:'Private cursor test unavailable'},502)}
}