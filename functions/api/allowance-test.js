export async function onRequestPost({request,env}){
const reply=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
try{if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
const {key}=await request.json();if(!env.EBAY_TEST_KEY||key!==env.EBAY_TEST_KEY)return reply({error:'Unauthorized'},401);
const t=await fetch('https://api.ebay.com/identity/v1/oauth2/token',{method:'POST',redirect:'manual',headers:{Authorization:'Basic '+btoa(env.EBAY_CLIENT_ID+':'+env.EBAY_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',scope:'https://api.ebay.com/oauth/api_scope'}),signal:AbortSignal.timeout(12000)});
if(!t.ok)return reply({stage:'oauth',status:t.status},502);
const {access_token}=await t.json();
const r=await fetch('https://api.ebay.com/developer/analytics/v1_beta/rate_limit/?api_context=buy&api_name=browse',{redirect:'manual',headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(12000)});
if(!r.ok)return reply({stage:'analytics',status:r.status},502);
const d=await r.json();return reply({rateLimits:d.rateLimits});
}catch{return reply({error:'Diagnostic unavailable'},503)}
}