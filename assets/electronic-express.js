'use strict';
(()=>{
const $=id=>document.getElementById(id),grid=$('products');let items=[],total=0,offset=0,hasMore=false,loaded=0,generation=0,controller,timer;
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
const el=(t,c,v)=>{const e=document.createElement(t);if(c)e.className=c;if(v!=null)e.textContent=v;return e};
const priceText=p=>p.price==null?'Check retailer for current price':money(p.price);
function link(p,label,cls){if(!p.url)return el('span',cls||'disabledLink',label&&label.startsWith('Check')?'Shopping disabled · Preview':label);const a=el('a',cls,label);a.href=p.url;a.target='_blank';a.rel='sponsored noopener noreferrer';return a}
function showDetails(p){if(expire())return;const d=$('detailDialog'),c=$('detailContent'),h=el('h2','',p.title);h.id='detailTitle';const img=el('img');img.src=p.image;img.alt=p.title;img.referrerPolicy='no-referrer';c.replaceChildren(h,img,el('div',p.price==null?'price unknown':'price',priceText(p)),el('p','',p.description.replace(/<[^>]*>/g,' ')),link(p,'Check price & availability at Electronic Express','cta'),el('p','muted','Retailer feed description. Confirm product specifications, current price and availability at Electronic Express.'));d.showModal();$('detailClose').focus()}
$('detailClose').onclick=()=>$('detailDialog').close();
$('detailDialog').addEventListener('click',e=>{if(e.target===$('detailDialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close()}});
function expire(){if(loaded&&Date.now()-loaded>=3600000){loaded=0;items=[];grid.replaceChildren();$('more').hidden=true;if($('detailDialog').open)$('detailDialog').close();$('status').textContent='Catalog expired. Reload catalog to continue.'}return !loaded}
function render(){grid.replaceChildren();for(const p of items){const c=el('article','product'),photo=link(p,null,'photoLink'),img=el('img');img.src=p.image;img.alt=p.title;img.loading='lazy';img.referrerPolicy='no-referrer';photo.append(img);const b=el('div','productbody'),h=el('h3');h.append(link(p,p.title,'titleLink'));b.append(el('div','meta','Electronic Express'),h);const details=el('button','detailButton','Product details');details.type='button';details.onclick=()=>showDetails(p);b.append(details,el('div',p.price==null?'price unknown':'price',priceText(p)),el('div','meta',p.price==null?'Availability and shipping at retailer':'Feed price · Confirm at retailer'),link(p,'Check price & availability'),el('div','meta','Commission-earning link · Opens in new tab'));c.append(photo,b);grid.append(c)}
if(!items.length){const empty=el('div','empty'),reset=el('button','cta','Show all Electronic Express products');reset.type='button';reset.onclick=clear;empty.append(el('h2','','No matching products'),el('p','','Try a different search or clear your filters.'),reset);grid.append(empty)}
$('status').textContent=items.length+' of '+total+' products · Confirm price & availability at Electronic Express';$('more').hidden=!hasMore}
async function load(reset=true){
 if(reset){generation++;controller?.abort();items=[];offset=0;total=0;hasMore=false;loaded=0;grid.replaceChildren();$('more').hidden=true;if($('detailDialog').open)$('detailDialog').close();}
 const g=generation;controller=new AbortController();$('refresh').disabled=true;$('more').disabled=true;$('unlock').hidden=true;$('status').textContent=reset?'Loading Electronic Express catalog…':'Loading more products…';
 try{const u=new URL('/api/electronic-express',location.origin);u.search=new URLSearchParams({q:$('query').value.trim(),sort:$('sort').value,offset:String(offset),limit:'24'});const r=await fetch(u,{cache:'no-cache',signal:controller.signal}),d=await r.json();if(!r.ok||!Array.isArray(d.items)||!Number.isInteger(d.total))throw Error(d.error||'Catalog unavailable');if(g!==generation)return;
 const ids=new Set(items.map(x=>x.id));items.push(...d.items.filter(x=>!ids.has(x.id)));total=d.total;offset=d.nextOffset;hasMore=d.hasMore;loaded=Date.now();
 const note=d.priced?'Recent feed prices are shown where available; confirm at retailer.':'Feed prices are not recent enough to display. Check current prices at Electronic Express.';
 $('audit').textContent=(d.shoppingEnabled?'':'Private deployment preview · Shopping disabled. ')+note;$('audit').hidden=false;render();
 }catch(e){if(g!==generation||e.name==='AbortError')return;$('status').textContent='Catalog temporarily unavailable. Select Reload catalog to retry.';$('unlock').hidden=false;}finally{if(g===generation){$('refresh').disabled=false;$('more').disabled=false;}}
}
function syncNav(){for(const b of $('shopNav').children)b.classList.toggle('active',b.dataset.term===$('query').value.trim());$('clearQuery').hidden=!$('query').value;$('collection').textContent=$('query').value.trim()?'Results for “'+$('query').value.trim()+'”':'Discover your next great find'}
function clear(){clearTimeout(timer);$('query').value='';$('sort').value='';syncNav();load()}
$('controls').onsubmit=e=>{e.preventDefault();clearTimeout(timer);syncNav();load()};
$('unlock').onsubmit=e=>{e.preventDefault();load()};
$('query').addEventListener('input',()=>{syncNav();clearTimeout(timer);generation++;controller?.abort();timer=setTimeout(()=>load(),250)});
$('sort').onchange=()=>{clearTimeout(timer);load()};$('clearQuery').onclick=()=>{clear();$('query').focus()};$('clearFilters').onclick=clear;$('refresh').onclick=clear;$('more').onclick=()=>{if(!expire()&&hasMore)load(false)};
for(const [label,term] of [['Featured',''],['TVs & video','TV'],['Appliances','appliance'],['Computers','computer'],['Audio','audio'],['Cameras','camera'],['Gaming','gaming']]){const b=el('button','',label);b.type='button';b.dataset.term=term;b.onclick=()=>{$('query').value=term;syncNav();clearTimeout(timer);load()};$('shopNav').append(b)}
const q=new URLSearchParams(location.search).get('q');if(q)$('query').value=q.slice(0,150);syncNav();grid.addEventListener('click',e=>{if(expire())e.preventDefault()},true);$('detailContent').addEventListener('click',e=>{if(expire())e.preventDefault()},true);setInterval(expire,30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)expire()});load();
})();
