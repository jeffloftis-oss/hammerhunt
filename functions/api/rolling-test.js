export async function onRequestPost({request,env}){
const reply=(d,status=200)=>Response.json(d,{status,headers:{'Cache-Control':'no-store'}});
try{if(request.headers.get('Sec-Fetch-Site')==='cross-site')return reply({error:'Forbidden'},403);const {key}=await request.json();if(!env.EBAY_TEST_KEY||key!==env.EBAY_TEST_KEY||env.PUBLIC_STORE==='true')return reply({error:'Unauthorized'},401);
const db=env.API_LIMITS,now=Date.now(),prefix='test-roll:'+crypto.randomUUID()+':',pattern=prefix+'%';
const insert=(k,n,exp)=>db.prepare('INSERT INTO limits(key,count,expires) VALUES(?,?,?)').bind(prefix+k,n,exp).run();
const reserve=(n)=>db.prepare("INSERT INTO limits(key,count,expires) SELECT ?,?,? WHERE (SELECT COALESCE(SUM(count),0) FROM limits WHERE key LIKE ? AND expires>?) + ? <= 4500 ON CONFLICT(key) DO UPDATE SET count=count+excluded.count RETURNING count").bind(prefix+'current',n,now+3600000,pattern,now,n).first();
try{await insert('older',4495,now+3600000);await insert('expired',5000,now-1);const first=await reserve(4);const second=await reserve(1);const blocked=await reserve(1);return reply({featuredReservation:first?.count===4,exactBoundary:second?.count===5,excessBlocked:!blocked,expiredExcluded:!!first,ebayCalls:0});}finally{await db.prepare('DELETE FROM limits WHERE key LIKE ?').bind(pattern).run()}
}catch{return reply({error:'Diagnostic unavailable'},503)}
}