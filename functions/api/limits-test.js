export async function onRequestPost({request,env}){
const reply=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);
try{const {key}=await request.json();if(!env.EBAY_TEST_KEY||typeof key!=='string'||key!==env.EBAY_TEST_KEY)return reply({error:'Unauthorized'},401);
const id='test:'+crypto.randomUUID(),expires=Date.now()+60000;
const reserve=(n,max)=>env.API_LIMITS.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=count+excluded.count WHERE count+excluded.count<=? RETURNING count').bind(id,n,expires,max).first();
try{const a=await reserve(19,20),b=await reserve(1,20),c=await reserve(1,20);await env.API_LIMITS.prepare('DELETE FROM limits WHERE key=?').bind(id).run();const d=await reserve(4496,4500),e=await reserve(4,4500),f=await reserve(1,4500);return reply({visitorLimit:a?.count===19&&b?.count===20&&!c,dailyLimit:d?.count===4496&&e?.count===4500&&!f,ebayCalls:0});}finally{await env.API_LIMITS.prepare('DELETE FROM limits WHERE key=?').bind(id).run()}
}catch{return reply({error:'Test unavailable'},503)}
}