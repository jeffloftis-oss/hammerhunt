const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export async function onRequest({request,env}){
if(request.method==='GET')return new Response('<!doctype html><meta charset="utf-8"><title>Private eBay test</title><form method="post"><label>Temporary test key <input type="password" name="key" required autocomplete="off"></label><button>Run catalog test</button></form>',{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
const reply=(data,status=200)=>Response.json(data,{status,headers});
if(request.method!=='POST')return reply({error:'Method not allowed'},405);
if(!env.EBAY_TEST_KEY||!env.EBAY_ACCOUNT_SID||!env.EBAY_AUTH_TOKEN)return reply({error:'Missing server configuration'},503);
const origin=request.headers.get('Origin');if(origin&&origin!=='null'&&origin!==new URL(request.url).origin)return reply({error:'Forbidden'},403);if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
let key;try{key=(await request.formData()).get('key')}catch{return reply({error:'Invalid request'},400)}
const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const a=await digest(String(key)),b=await digest(env.EBAY_TEST_KEY);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];if(diff)return reply({error:'Unauthorized'},401);
try{const r=await fetch('https://api.partner.ebay.com/Mediapartners/'+encodeURIComponent(env.EBAY_ACCOUNT_SID)+'/Catalogs',{headers:{Authorization:'Basic '+btoa(env.EBAY_ACCOUNT_SID+':'+env.EBAY_AUTH_TOKEN),Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});let data;try{data=await r.json()}catch{};const list=Array.isArray(data)?data:Array.isArray(data?.Catalogs)?data.Catalogs:Array.isArray(data?.catalogs)?data.catalogs:null;return reply({ebayStatus:r.status,success:r.ok,catalogsOnPage:list?.length??null,responseFields:r.ok&&data&&typeof data==='object'&&!Array.isArray(data)?Object.keys(data).filter(k=>/^[a-zA-Z_]{1,40}$/.test(k)).slice(0,20):[]});}catch(e){return reply({stage:'upstream',passwordAccepted:true,error:'Upstream request failed',errorType:e?.name==='TimeoutError'?'TimeoutError':e?.name==='AbortError'?'AbortError':e?.name==='TypeError'?'TypeError':'OtherError'})}
}
// Redeploy with rotated diagnostic key.
