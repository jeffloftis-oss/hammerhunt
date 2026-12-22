export async function onRequestPost({request,env}) {
 const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS||!env.CATALOG)return reply({error:'Private test unavailable'},503);
 if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
 try {
 const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);
 const body=JSON.parse(raw);
 const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 const a=await hash(String(body.key||'')),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Incorrect preview password'},401);
 const retailers=Object.freeze({'5357356':{name:'Rexing'},'4297609':{name:'Click & Grow'},'7227611':{name:'Electronic Express'},'7897821':{name:'Nilight'},'7455332':{name:'OEDRO'},'7797916':{name:'ALLPOWERS'},'6404897':{name:'Aiper'},'7895424':{name:'Aurzen'},'7686542':{name:'KSP Performance'},'7016567':{name:'Kings Camo'},'8048365':{name:'TOPOAK Overland'},'5396115':{name:'Eastwood'},'7636568':{name:'Coofandy'},'6936377':{name:'AndaSeat'}});
 const id=String(body.retailerId||'');
 if(!Object.hasOwn(retailers,id))return reply({error:'Retailer not enabled'},403);
 const hour=Math.floor(Date.now()/3600000);
 const reserved=await env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<120 RETURNING count').bind('cj-import:'+hour,1,(hour+1)*3600000).first();
 if(!reserved)return reply({error:'Test limit reached'},429);
 const db=env.CATALOG;
 const state=await db.prepare('SELECT * FROM cj_import_state WHERE advertiser_id=?').bind(id).first();
 if(state?.complete)return reply({advertiser:retailers[id].name,complete:true,stored:id==='7686542'?(await db.prepare('SELECT COUNT(*) AS n FROM cj_products WHERE advertiser_id=?').bind(id).first()).n:state.received,received:state.received});
 const token=state?.cursor||null;
 const query='{ products(companyId:"8159385",partnerIds:["'+id+'"],limit:50,currency:"USD"'+(token?',page:'+JSON.stringify(token):'')+') { count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419") { clickUrl } } } }';
 const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:query});
 if(!res.ok)return reply({error:'CJ request failed',upstreamStatus:res.status},502);
 const d=await res.json(),p=d.data?.products,total=Number(p?.totalCount),rows=p?.resultList,next=p?.nextPage||null;
 const issues=[];
 if(d.errors?.length)issues.push('GraphQL errors');
 if(!Array.isArray(rows))issues.push('Missing result list');
 if(!Number.isSafeInteger(total)||total<0)issues.push('Invalid total');
 if(Array.isArray(rows)){if(rows.length>50)issues.push('Oversized page');if(rows.some(x=>String(x.advertiserId)!==id))issues.push('Advertiser mismatch');if(rows.some(x=>x.id==null||!String(x.id)))issues.push('Missing product ID');if(new Set(rows.map(x=>String(x.id))).size!==rows.length)issues.push('Duplicate product IDs');}
 if(next&&(typeof next!=='string'||next.length>8192||next===token||!rows?.length))issues.push('Invalid next cursor');
 if(state&&state.expected_total!==total)issues.push('Catalog total changed');
 const duplicateDetails=[];
 if(id==='7686542'&&Array.isArray(rows)){const groups=new Map();for(const x of rows){const k=String(x.id);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}for(const [sku,g] of groups){if(g.length<2)continue;const signature=x=>JSON.stringify([x.title,x.description,x.link,x.imageLink,x.price?.amount,x.price?.currency,x.isDeleted,x.linkCode?.clickUrl]);duplicateDetails.push({sku,occurrences:g.length,identical:new Set(g.map(signature)).size===1,titles:[...new Set(g.map(x=>String(x.title||'').slice(0,160)))],distinctDestinations:new Set(g.map(x=>x.link)).size,distinctPrices:new Set(g.map(x=>x.price?.amount)).size,differingFields:['title','description','link','imageLink','price','isDeleted','linkCode'].filter(f=>new Set(g.map(x=>JSON.stringify(x[f]??null))).size>1)})}}
 if(id==='7686542'&&issues.length===1&&issues[0]==='Duplicate product IDs'&&duplicateDetails.every(x=>x.identical||x.differingFields.every(f=>f==='description')))issues.length=0;
 if(issues.length)return reply({duplicateDetails,error:'Invalid or changed catalog page; no writes',issues,total:Number.isFinite(total)?total:null,previousTotal:state?.expected_total??null,received:Array.isArray(rows)?rows.length:null,previousReceived:state?.received??0,graphqlErrors:(d.errors||[]).slice(0,3).map(e=>String(e.message||'').slice(0,250).replace(/Bearer\s+\S+/gi,'[redacted]')),hasNext:!!next},409);
 const received=(state?.received||0)+rows.length;if(received>total||(!next&&received!==total)||(next&&received>=total))return reply({error:'Inconsistent catalog count; no writes'},409);
 const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
 const now=Date.now();const statements=[];
 const uniqueRows=id==='7686542'?[...new Map([...rows].sort((a,b)=>String(a.description||'').length-String(b.description||'').length).map(x=>[String(x.id),x])).values()]:rows;
 for(const x of uniqueRows){const cents=x.price?.currency==='USD'&&/^\d+(?:\.\d{1,2})?$/.test(String(x.price.amount))?Math.round(Number(x.price.amount)*100):null;
 if(id==='7686542'){const prior=await db.prepare('SELECT title,description,image_url,destination_url,affiliate_url,price_cents,deleted FROM cj_products WHERE advertiser_id=? AND product_id=?').bind(id,String(x.id)).first();if(prior){const incoming=[String(x.title||'').slice(0,350),String(x.description||'').slice(0,4000),https(x.imageLink),https(x.link),https(x.linkCode?.clickUrl),Number.isSafeInteger(cents)&&cents>0?cents:null,x.isDeleted===true?1:0];const fields=['title','description','image_url','destination_url','affiliate_url','price_cents','deleted'];const differences=fields.filter((f,i)=>prior[f]!==incoming[i]);if(differences.some(f=>f!=='description'))return reply({error:'Conflicting SKU across batches; no writes',sku:String(x.id),differingFields:differences},409);continue}}
 statements.push(db.prepare('INSERT INTO cj_products(advertiser_id,product_id,title,description,image_url,destination_url,affiliate_url,price_cents,deleted,availability,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(id,String(x.id),String(x.title||'').slice(0,350),String(x.description||'').slice(0,4000),https(x.imageLink),https(x.link),https(x.linkCode?.clickUrl),Number.isSafeInteger(cents)&&cents>0?cents:null,x.isDeleted===true?1:0,'unknown',now));}
 statements.push(db.prepare('INSERT INTO cj_import_state(advertiser_id,cursor,expected_total,received,complete,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(advertiser_id) DO UPDATE SET cursor=excluded.cursor,expected_total=excluded.expected_total,received=excluded.received,complete=excluded.complete,updated_at=excluded.updated_at').bind(id,next,total,received,next?0:1,now));
 await db.batch(statements);
 const counts=await db.prepare("SELECT COUNT(*) AS stored, SUM(CASE WHEN affiliate_url IS NOT NULL AND deleted=0 AND price_cents>0 AND image_url IS NOT NULL AND title<>'' THEN 1 ELSE 0 END) AS tracking_candidates FROM cj_products WHERE advertiser_id=?").bind(id).first();
 return reply({advertiser:retailers[id].name,total,importedThisBatch:statements.length-1,received,duplicateRecords:received-counts.stored,stored:counts.stored,trackingCandidates:counts.tracking_candidates||0,complete:!next,availability:'unknown',published:0});
 }catch{return reply({error:'Import failed; check saved progress before retrying'},502)}
}