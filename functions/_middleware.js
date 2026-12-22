// Canonical shopping UI for the private Pages preview only. Public routes remain untouched.
const collections={
 '/':'all','/index':'all','/rexing':'5357356','/clickandgrow':'4297609',
 '/oedro':'7455332','/ksp':'7686542','/nilight':'7897821','/aurzen':'7895424',
 '/topoak':'8048365','/aiper':'6404897','/allpowers':'7797916','/kingscamo':'7016567',
 '/andaseat':'6936377','/coofandy':'7636568','/eastwood':'5396115'
};
export async function onRequest({request,env,next}){
 const url=new URL(request.url),path=url.pathname.replace(/\.html$/,'').replace(/\/$/,'')||'/';
 if(env.PUBLIC_STORE==='false'&&url.hostname.endsWith('.hammerhunt-v2.pages.dev')&&['GET','HEAD'].includes(request.method)&&Object.hasOwn(collections,path)){
  const dest=new URL('/retailer-preview',url);dest.searchParams.set('retailer',collections[path]);
  if(url.searchParams.get('sort')==='deals')dest.searchParams.set('sort','deals');
  return new Response(null,{status:302,headers:{Location:dest.href,'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 }
 return next();
}
