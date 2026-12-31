// Shared storefront and read-only catalog vehicle candidate matching.
export const vehicles = Object.freeze({
  Chevrolet:['Silverado','Colorado','Tahoe','Suburban','Equinox','Traverse','Malibu','Blazer'],
  Ford:['F-150','F-250','F-350','F-450','Ranger','Bronco','Bronco Sport','Explorer','Escape','Expedition','Edge','Maverick','Transit'],
  GMC:['Sierra','Canyon','Yukon','Acadia','Terrain'],
  Honda:['Ridgeline','Pilot','CR-V','Civic','Accord','Odyssey','Passport','HR-V'],
  Jeep:['Wrangler','Gladiator','Grand Cherokee','Cherokee','Compass','Renegade'],
  Nissan:['Titan','Frontier','Rogue','Pathfinder','Altima','Armada'],
  Ram:['1500','2500','3500'],
  Toyota:['Tacoma','Tundra','4Runner','Highlander','RAV4','Camry','Corolla','Sequoia','Sienna'],
  Dodge:['Ram 1500','Ram 2500','Ram 3500','Durango','Charger'],
  Hyundai:['Santa Fe','Tucson','Palisade','Sonata','Elantra','Santa Cruz'],
  Kia:['Telluride','Sorento','Sportage','Carnival'],
  Subaru:['Outback','Forester','Crosstrek'],
  Tesla:['Model 3','Model Y'],
  Mazda:['CX-5','CX-50','CX-9','CX-90'],
  Lexus:['RX','GX','NX']
});
const yearMax=()=>new Date().getUTCFullYear()+1;
export function parseVehicle(params){
 const year=params.get('year'),make=params.get('make'),model=params.get('model');
 if(year===null&&make===null&&model===null)return null;
 if(!/^\d{4}$/.test(year||'')||Number(year)<1990||Number(year)>yearMax()||!Object.hasOwn(vehicles,make)||!vehicles[make].includes(model)||['year','make','model'].some(k=>params.getAll(k).length!==1))throw Error('Invalid vehicle');
 return {year:Number(year),make,model};
}
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function phrase(s){
 const parts=s.split(/[ -]+/).map(escape);
 return new RegExp('(?:^|[^a-z0-9])'+parts.join('[ -]*')+'(?=$|[^a-z0-9])','i');
}
export function vehicleTitleMatch(title, v){
 const t=String(title||'').replace(/&(?:ndash|mdash|#8211|#8212);/gi,'-').replace(/[–—]/g,'-');
 // Never promote ambiguous exclusions, missing explicit year evidence, or a different model.
 if(/\b(?:not (?:fit|for|compatible)|does not fit|except|excluding|incompatible)\b/i.test(t))return false;
 const make=v.make==='Chevrolet'?/(?:^|[^a-z0-9])(?:chevrolet|chevy)(?=$|[^a-z0-9])/i:phrase(v.make);
 const model=phrase(v.model);
 if(!make.test(t)||!model.test(t))return false;
 if(v.model==='Cherokee'&&/grand[ -]+cherokee/i.test(t)&&!/(?:^|[^a-z0-9])jeep[ -]+cherokee/i.test(t))return false;
 if(v.model==='Bronco'&&/bronco[ -]+sport/i.test(t)&&!/(?:^|[^a-z0-9])bronco(?![ -]+sport)(?=$|[^a-z0-9])/i.test(t))return false;
 const ranges=[...t.matchAll(/(?<![a-z0-9])((?:19[9]\d|20[0-3]\d))(?:\s*(?:-|to|through)\s*((?:19[9]\d|20[0-3]\d)))?(?![a-z0-9])/gi)];
 if(!ranges.length)return false;
 const contains=r=>Number(r[1])<=v.year&&v.year<=Number(r[2]||r[1])&&Number(r[2]||r[1])-Number(r[1])<=40;
 // A single range can describe any explicitly named model; with multiple ranges
 // only take a model in the immediately following segment, not another model's range.
 if(ranges.length===1)return contains(ranges[0]);
 return ranges.some((r,i)=>contains(r)&&model.test(t.slice(r.index+r[0].length,ranges[i+1]?.index??t.length)));
}
export function mountVehicleSearch(root,onChange){
 root.className='hhVehicle';
 root.innerHTML='<form class="vehicleForm" aria-label="Shop by vehicle"><div class="vehicleHeading"><strong>Shop by vehicle</strong><span>OEDRO automotive accessories</span></div><div class="vehicleFields"><label>Year<select name="year" required></select></label><label>Make<select name="make" required></select></label><label>Model<select name="model" required disabled></select></label></div><div class="vehicleActions"><button type="submit" class="vehicleApply">Find possible matches</button><button type="button" class="vehicleClear" hidden>Clear vehicle</button></div><p class="vehicleNote">Matches are based on listed product titles, not verified fitment. Confirm trim, cab, bed and exact compatibility at the retailer.</p><p class="vehicleActive" aria-live="polite" hidden></p></form>';
 const form=root.querySelector('form'),year=form.elements.year,make=form.elements.make,model=form.elements.model,clear=root.querySelector('.vehicleClear'),active=root.querySelector('.vehicleActive');
 let selected=null;
 const options=(control,label,values)=>control.replaceChildren(new Option(label,''),...values.map(v=>new Option(v,v)));
 options(year,'Select year',Array.from({length:yearMax()-1989},(_,i)=>String(yearMax()-i)));
 options(make,'Select make',Object.keys(vehicles).sort());
 options(model,'Select model',[]);
 make.addEventListener('change',()=>{options(model,'Select model',vehicles[make.value]||[]);model.disabled=!make.value});
 const update=()=>{clear.hidden=!selected;active.hidden=!selected;active.textContent=selected?'Selected: '+[selected.year,selected.make,selected.model].join(' ')+' · Possible matches only':''};
 function reset(notify=true){selected=null;form.reset();options(model,'Select model',[]);model.disabled=true;update();if(notify)onChange(null)}
 form.addEventListener('submit',e=>{e.preventDefault();if(!form.reportValidity())return;selected=parseVehicle(new URLSearchParams(new FormData(form)));update();onChange(selected)});
 clear.addEventListener('click',()=>reset());
 return {value:()=>selected,clear:reset,params(params){if(selected)for(const [k,v] of Object.entries(selected))params.set(k,String(v));return params}};
}
