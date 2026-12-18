export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const retailers=Object.freeze({'5357356':{name:'Rexing'}});
 const id=String(body.retailerId||'');
 if(!Object.hasOwn(retailers,id))return reply({error:'Retailer not enabled'},403);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<5 RETURNING count').bind('cj-pagination:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const limit=50,seen=new Set(),pages=[];let offset=0,total=null,duplicates=0,missingIds=0,changedTotal=false;
 for(let i=0;i<5;i++){
 const query='{ shoppingProducts(companyId:"8159385",partnerIds:["'+id+'"],limit:'+limit+',offset:'+offset+',currency:"USD") { count totalCount resultList { id advertiserId } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!res.ok)return reply({error:'CJ page request failed',offset,upstreamStatus:res.status,pages},502);
 const d=await res.json(),p=d.data?.shoppingProducts;
 if(d.errors?.length||!Array.isArray(p?.resultList)||!Number.isSafeInteger(Number(p.totalCount))||p.totalCount==null)return reply({error:'CJ pagination query rejected',offset,pages},502);
 const n=p.resultList.length,t=Number(p.totalCount);if(total!==null&&total!==t)changedTotal=true;total=t;
 if(n>limit||p.resultList.some(x=>String(x.advertiserId)!==id))return reply({error:'Unexpected page response',offset,pages},502);
 let repeated=0;for(const x of p.resultList){if(x.id==null||String(x.id)===''){missingIds++;continue}const k=String(x.id);if(seen.has(k)){duplicates++;repeated++}else seen.add(k)}
 pages.push({offset,received:n,duplicates:repeated,total});
 offset+=n;if(!n||offset>=total)break;
 }
 const baselineQuery='{ shoppingProducts(companyId:"8159385",partnerIds:["'+id+'"],limit:250,offset:0,currency:"USD") { count totalCount resultList { id advertiserId } } }';
 const baselineRes=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:baselineQuery});
 if(!baselineRes.ok)return reply({error:'Baseline request failed',upstreamStatus:baselineRes.status,pages},502);
 const bd=await baselineRes.json(),bp=bd.data?.shoppingProducts;
 if(bd.errors?.length||!Array.isArray(bp?.resultList)||bp.resultList.some(x=>String(x.advertiserId)!==id||x.id==null||String(x.id)===''))return reply({error:'Invalid baseline response',pages},502);
 const baseline=new Set(bp.resultList.map(x=>String(x.id)));
 const comparison={baselineReceived:bp.resultList.length,baselineTotal:bp.totalCount,baselineUnique:baseline.size,baselineDuplicates:bp.resultList.length-baseline.size,baselineComplete:bp.resultList.length===Number(bp.totalCount),missingFromPages:[...baseline].filter(k=>!seen.has(k)).length,extraInPages:[...seen].filter(k=>!baseline.has(k)).length};
 return reply({comparison,test:'CJ pagination comparison',retailer:retailers[id].name,pageSize:limit,pages,totalProducts:total,received:offset,uniqueProducts:seen.size,duplicates,missingIds,changedTotal,complete:offset===total&&seen.size===total&&!duplicates&&!missingIds&&!changedTotal,nextOffset:offset<total?offset:null});
 }catch{return reply({error:'Private pagination test unavailable'},502)}
}