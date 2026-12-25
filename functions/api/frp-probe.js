const CID = '7954971';
const PID = '101963419';
const LIMIT = 5;
const CJ_HOSTS = new Set(['www.tkqlhce.com','www.kqzyfj.com','www.jdoqocy.com','www.anrdoezrs.net','www.dpbolvw.net']);
const QUERY = '{ products(companyId:"8159385",partnerIds:["7954971"],limit:5,currency:"USD"){ count totalCount nextPage resultList { id advertiserId title description link imageLink isDeleted price { amount currency } linkCode(pid:"101963419"){clickUrl} } } }';
const url = value => {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u : null; } catch { return null; }
};
const clean = (value,max=350) => String(value ?? '').slice(0,max);
function sample(row) {
  const sku = clean(row.id,200), destination = url(row.link), image = url(row.imageLink);
  const native = url(row.linkCode?.clickUrl);
  const creative = native && CJ_HOSTS.has(native.hostname) && !native.hash && native.pathname.match(/^\/click-101963419-(\d+)$/);
  const target = native && native.searchParams.getAll('url').length === 1 && url(native.searchParams.get('url'));
  const nativeSku = native && native.searchParams.getAll('cjsku').length === 1 ? native.searchParams.get('cjsku') : null;
  const price = Number(row.price?.amount);
  return {
    sku, title:clean(row.title), advertiserId:clean(row.advertiserId,20),
    price: Number.isFinite(price) && price > 0 ? price : null,
    currency:clean(row.price?.currency,10), deleted:row.isDeleted===true,
    destination:destination?.href??null, destinationHost:destination?.hostname??null,
    imageAvailable:!!image, descriptionAvailable:!!clean(row.description).trim(),
    nativeLink:native?.href??null, creative:creative?creative[1]:null,
    destinationMatches:!!destination&&!!target&&destination.href===target.href,
    skuMatches:!!sku&&nativeSku===sku,
    candidate:!!sku&&String(row.advertiserId)===CID&&!!creative&&!!destination&&!!target&&destination.href===target.href&&nativeSku===sku,
    availability:'unknown'
  };
}
export async function onRequestPost({request,env}) {
  const reply=(d,s=200)=>Response.json(d,{status:s,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow'}});
  if(env.PUBLIC_STORE!=='false'||!env.EBAY_TEST_KEY||!env.CJ_ACCESS_TOKEN||!env.API_LIMITS)return reply({error:'Private test unavailable'},503);
  if(request.headers.get('Sec-Fetch-Site')==='cross-site'||(request.headers.get('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin))return reply({error:'Forbidden'},403);
  let body;
  try {const raw=await request.text();if(raw.length>4096)return reply({error:'Request too large'},413);body=JSON.parse(raw);}catch{return reply({error:'Invalid request'},400)}
  if(!body||typeof body.key!=='string')return reply({error:'Preview password required'},401);
  try {
    const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
    const a=await hash(body.key),b=await hash(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
    if(diff)return reply({error:'Incorrect preview password'},401);
    // Reserve atomically against the shared identifiers/backfill bucket and other
    // known diagnostic buckets. Backfill already reserves identifiers; don't count it twice.
    const h=Math.floor(Date.now()/3600000), key='cj-identifiers:'+h, expiry=(h+1)*3600000;
    const others=['cj-discovery:'+h,'cj-catalog:'+h,'cj-qualification:'+h];
    // Leave a shared diagnostic slot available for the hourly OEDRO :17 run.
    // One operator-authorized extra diagnostic in this exact UTC hour, after the scheduled OEDRO run.
    // The atomic shared counter makes this a single extra attempt and expires it automatically.
    const oneTimeExtra = h === 499490 && new Date().getUTCMinutes() >= 20;
    const cap=oneTimeExtra?3:(new Date().getUTCMinutes()<20?1:2);
    const reserve=await env.API_LIMITS.prepare(
      'INSERT INTO limits(key,count,expires) SELECT ?,1,? WHERE (SELECT COALESCE(SUM(count),0) FROM limits WHERE key IN (?,?,?,?)) < ? ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count+(SELECT COALESCE(SUM(count),0) FROM limits WHERE key IN (?,?,?)) < ? RETURNING count'
    ).bind(key,expiry,key,...others,cap,...others,cap).first();
    if(!reserve)return reply({error:'Diagnostic allowance reserved for OEDRO or exhausted; do not retry this hour',retryAfter:new Date(expiry).toISOString()},429);
    const res=await fetch('https://ads.api.cj.com/query',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+env.CJ_ACCESS_TOKEN.trim(),'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},body:QUERY});
    if(!res.ok)return reply({test:'FRP Moto product feed (read only)',advertiserId:CID,upstreamStatus:res.status,error:'CJ request failed'},502);
    const raw=await res.text();
    if(raw.length>5000000)return reply({error:'CJ response too large',upstreamStatus:res.status},502);
    const d=JSON.parse(raw);
    if(d.errors?.length)return reply({test:'FRP Moto product feed (read only)',advertiserId:CID,upstreamStatus:res.status,error:'CJ GraphQL query returned errors',errorCount:d.errors.length},502);
    const p=d.data?.products, rows=p?.resultList;
    if(!Array.isArray(rows)||rows.length>LIMIT||p.totalCount==null||!Number.isSafeInteger(Number(p.totalCount))||Number(p.totalCount)<rows.length||p.count==null||Number(p.count)!==rows.length||rows.some(x=>!x||String(x.advertiserId)!==CID||x.id==null||!String(x.id).trim()))return reply({test:'FRP Moto product feed (read only)',upstreamStatus:res.status,error:'Unexpected CJ response structure or advertiser'},502);
    const samples=rows.map(sample);
    return reply({test:'FRP Moto product feed (read only)',upstreamStatus:res.status,advertiserId:CID,totalCount:Number(p.totalCount),received:rows.length,uniqueSkus:new Set(samples.map(x=>x.sku)).size,hasNextPage:!!p.nextPage,nativeLinks:samples.filter(x=>x.nativeLink).length,structuralLinkCandidates:samples.filter(x=>x.candidate).length,priceRecords:samples.filter(x=>x.price!==null&&x.currency==='USD').length,rows:samples,notice:'Sample only: links have not been clicked or approved for publication. No catalog writes; availability unknown.'});
  } catch { return reply({error:'Private FRP Moto diagnostic failed'},502); }
}
