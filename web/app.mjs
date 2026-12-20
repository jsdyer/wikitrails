import {coordinates,distanceText,validateConfig,normalizePages,nearbyUrl,searchUrl,readSaved,browse,itinerary} from './model.mjs?v=walk';
const $=s=>document.querySelector(s),key='coolcode:wikitrails:saved';
const state={config:null,center:null,results:[],saved:[],request:0,search:0,page:0,visible:[],pending:false,map:null,markers:new Map()};
try{state.saved=readSaved(localStorage.getItem(key));}catch{}
function el(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function status(text,error=false){$('#status').textContent=text;$('#status').classList.toggle('error',error);}
async function request(url){const response=await fetch(url,{signal:AbortSignal.timeout(25000),referrerPolicy:'no-referrer'});if(!response.ok)throw new Error(`Wikipedia returned ${response.status}. Try again shortly.`);const data=await response.json();if(data.error)throw new Error(data.error.info||'Wikipedia could not complete this request.');return data;}

function jump(node) {
  node.focus({preventScroll:true});
  node.scrollIntoView({block:'start'});
}

function persist(){
  try {localStorage.setItem(key,JSON.stringify(state.saved));}
  catch {status('Browser storage is unavailable. Export this list before closing the tab.',true);}
  renderSaved();
  for(const card of document.querySelectorAll('.card')){
    const saved=state.saved.some(item=>String(item.id)===card.dataset.id);
    const button=card.querySelector('.save');
    button.textContent=saved?'Saved':'Save place';
    button.disabled=saved;
  }
}

function save(item,card) {
  if(state.saved.some(p=>p.id===item.id))return;
  if(state.saved.length>=200){
    status('Your list contains 200 places. Export or remove some before adding more.',true);
    $('#status').scrollIntoView({block:'center'});
    return;
  }
  state.saved.push({...item});
  persist();
  card.focus({preventScroll:true});
}

function editStop(i,action) {
  let target=i;
  if(action==='Remove')state.saved.splice(i,1);
  else {
    target=i+(action==='Earlier'?-1:1);
    [state.saved[target],state.saved[i]]=[state.saved[i],state.saved[target]];
  }
  persist();
  const list=$('#saved-list');
  const row=list.children[Math.min(target,state.saved.length-1)];
  const button=row?.querySelector('[data-action="'+action+'"]:enabled');
  (button||row?.querySelector('a')||$('#walk')).focus();
}

function link(text,url) {
  const a=el('a',text);
  a.href=url;
  a.target='_blank';
  a.rel='noopener noreferrer';
  return a;
}

function renderSaved(){
  const list=$('#saved-list'),n=state.saved.length;
  list.replaceChildren();
  $('#jump-count').textContent=$('#saved-count').textContent=n;
  $('#clear').disabled=$('#export').disabled=!n;
  const {legs,total}=itinerary(state.saved);
  $('#total').hidden=n<2;
  $('#total').textContent=distanceText(total)+' in straight lines between stops. Walking distance may differ.';
  for(const [i,p] of state.saved.entries()){
    const li=el('li');
    li.append(link(p.title,p.url));
    if(i)li.append(el('p',distanceText(legs[i-1])+' from the previous stop','muted'));
    const actions=el('div',undefined,'saved-actions');
    for(const action of ['Earlier','Later','Remove']){
      const button=el('button',action,'quiet');
      button.disabled=(action==='Earlier'&&i===0)||(action==='Later'&&i===n-1);
      button.dataset.action=action;
      button.setAttribute('aria-label',action+': '+p.title);
      button.onclick=()=>editStop(i,action);
      actions.append(button);
    }
    li.append(actions);
    list.append(li);
  }
  $('#empty-walk').hidden=n>0;
}

const pageSize=8;
function revealStory(p) {
  const index=state.visible.findIndex(row=>row.id===p.id);
  if(index<0)return;
  state.page=Math.floor(index/pageSize);
  state.selected=p.id;
  renderPage();
  jump($('.card.selected'));
}

function showMap(p) {
  if(!state.map)return;
  state.selected=p.id;
  state.map.setView([p.lat,p.lon],16);
  state.markers.get(p.id)?.openPopup();
  document.querySelectorAll('.card').forEach(c=>c.classList.toggle('selected',c.dataset.id===String(p.id)));
  jump($('#atlas'));
}

function renderPage(){
  const start=state.page*pageSize;
  const rows=state.visible.slice(start,start+pageSize);
  const n=state.visible.length, pages=Math.ceil(n/pageSize);
  $('#pages').hidden=pages<2;
  $('#previous').disabled=state.page===0;
  $('#next').disabled=state.page>=pages-1;
  $('#page-number').textContent='Page '+(state.page+1)+' of '+pages;
  $('#range').textContent=n?'Showing '+(start+1)+'–'+(start+rows.length)+' of '+n:'';
  const results=$('#results');
  results.replaceChildren();
  for(const p of rows) {
    const card=el('article',undefined,'card');
    card.tabIndex=-1;
    card.dataset.id=p.id;
    card.classList.toggle('selected',p.id===state.selected);
    if(p.image){
      const img=el('img');
      img.src=p.image;img.alt='';img.className='card-image';img.loading='lazy';img.referrerPolicy='no-referrer';
      card.append(img);
    }
    card.append(el('h3',p.title),el('div',distanceText(p.distance)+' from your starting point','meta'),el('p',p.extract));
    const actions=el('div',undefined,'actions');
    const show=el('button','Show on map','secondary');
    show.disabled=!state.map;
    show.onclick=()=>showMap(p);
    const saved=state.saved.some(x=>x.id===p.id);
    const add=el('button',saved?'Saved':'Save place','save');
    add.disabled=saved;
    add.onclick=()=>save(p,card);
    const pictures='https://coolcode.ca/commonslens/?'+new URLSearchParams({lat:p.lat,lon:p.lon});
    actions.append(show,add,link('Read article',p.url),link('Pictures of this place',pictures));
    if(p.revision)actions.append(link('Source revision',p.url+'&oldid='+p.revision));
    card.append(actions);
    results.append(card);
  }
  if(!n && state.results.length) {
    const clear=el('button','Clear filter','secondary');
    clear.onclick=()=>{$('#filter').value='';renderResults();$('#filter').focus();};
    results.append(el('p','No places match that filter.','empty'),clear);
  } else if(!n){
    results.append(el('p',state.failed?'Articles unavailable. Try “Refresh articles” or check your saved list.':'No geotagged articles found in this area. Try a larger radius or another starting point.','empty'));
  }
}

function renderResults(){
  if(state.pending)return;
  state.page=0;
  state.visible=browse(state.results,$('#filter').value,$('#order').value);
  const n=state.visible.length;
  $('#count').textContent=state.failed?'Unavailable':n+(n===1?' place':' places');
  renderPage();
  renderMarkers(state.visible);
}

function turn(step){
  state.page+=step;
  renderPage();
  jump($('#range'));
}
$('#previous').onclick=()=>turn(-1);
$('#next').onclick=()=>turn(1);
$('#order').onchange=renderResults;

function initMap(){if(!globalThis.L){status('The map library could not load. Article lists remain available.',true);return;}state.map=L.map('map',{scrollWheelZoom:false}).setView([44.6476,-63.5727],14);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(state.map);}

function renderMarkers(rows){
  if(!state.map)return;
  for(const marker of state.markers.values())marker.remove();
  state.markers.clear();
  for(const p of rows){
    const label=el('div',p.title);
    const read=el('button','Read story');
    read.onclick=()=>revealStory(p);
    label.append(read);
    const marker=L.circleMarker([p.lat,p.lon],{radius:7,color:'#fff',weight:2,fillColor:'#1d4584',fillOpacity:1})
      .addTo(state.map).bindPopup(label);
    state.markers.set(p.id,marker);
  }
  if(state.center){
    state.centerMarker?.remove();
    state.centerMarker=L.circleMarker([state.center.lat,state.center.lon],{radius:10,color:'#b54c25',fillColor:'#fd8a54',fillOpacity:1})
      .addTo(state.map).bindPopup('Your starting point');
    // An exact match at the origin should still be a selectable article.
    state.centerMarker.bringToBack();
  }
}

async function explore(center,label){
  const id=++state.request;
  state.center=coordinates(center.lat,center.lon);
  state.results=[];
  state.selected=null;
  state.pending=true;
  state.failed=false;
  state.search++;
  $('#place-options').replaceChildren();
  $('#results').replaceChildren(el('p','Loading nearby articles…','empty'));
  $('#count').textContent='…';
  $('#pages').hidden=true;
  $('#range').textContent='';
  renderMarkers([]);
  const radius=Number($('#radius').value);
  state.map?.setView([state.center.lat,state.center.lon],radius>3000?12:14);
  state.label=label||'Selected coordinates';
  const presetIndex=state.config.presets.findIndex(p=>p.lat===state.center.lat&&p.lon===state.center.lon);
  $('#preset').value=presetIndex<0?'':String(presetIndex);
  for(const b of document.querySelectorAll('#presets button'))b.setAttribute('aria-pressed',String(b.dataset.index===String(presetIndex)));
  $('#lat').value=state.center.lat;
  $('#lon').value=state.center.lon;
  $('#results-heading').textContent='Around '+state.label;
  status('Finding nearby articles around '+state.label+'…');
  $('#refresh').disabled=true;
  try{
    const data=await request(nearbyUrl(state.center,radius,state.config.result_limit,state.config.language));
    if(id!==state.request)return;
    state.results=normalizePages(data,state.center,state.config.language);
    status(state.results.length+' geotagged articles found · Retrieved '+new Date().toLocaleString()+' · Up to '+state.config.result_limit+' nearby results.');
  }catch(e){
    if(id!==state.request)return;
    state.failed=true;
    status('Could not load articles. '+e.message+' Your saved list is still available.',true);
  }finally{
    if(id===state.request){
      state.pending=false;
      $('#refresh').disabled=false;
      renderResults();
    }
  }
}

$('#place-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const q=$('#place').value.trim();
  if(!q||!state.config)return;
  const id=++state.search;
  status('Finding matching places…');
  const holder=$('#place-options');
  holder.replaceChildren();
  try{
    const payload=await request(searchUrl(q,state.config.language));
    if(id!==state.search)return;
    const pages=payload.query?.pages;
    const places=normalizePages(payload,{lat:0,lon:0},state.config.language);
    // A place search has relevance ranks, no geographic origin.
    const ranks=new Map(Object.values(pages||{}).map(p=>[p.pageid,p.index]));
    places.sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity));
    if(!places.length){
      const message='No matching article with coordinates. Try a nearby landmark or enter coordinates.';
      holder.append(el('p',message,'muted'));
      status(message,true);
      return;
    }
    status('Choose a starting point from the matches.');
    for(const p of places){
      const b=el('button',p.title);
      b.type='button';
      b.onclick=()=>explore(p,p.title);
      holder.append(b);
    }
  }catch(e){if(id===state.search)status(e.message,true);}
});
$('#coordinates-form').addEventListener('submit',e=>{e.preventDefault();try{explore(coordinates($('#lat').value,$('#lon').value),'selected coordinates');}catch(e){status(e.message,true);}});
$('#radius').onchange=()=>state.center&&explore(state.center,state.label);$('#refresh').onclick=()=>state.center&&explore(state.center,state.label);$('#filter').oninput=renderResults;
$('#locate').onclick=()=>{if(!navigator.geolocation){status('Location access is unavailable. Search for a place or enter coordinates.',true);return;}status('Waiting for location permission…');navigator.geolocation.getCurrentPosition(p=>explore({lat:p.coords.latitude,lon:p.coords.longitude},'your location'),()=>status('Location could not be obtained. Search for a place or enter coordinates instead.',true),{enableHighAccuracy:false,timeout:15000,maximumAge:60000});};
$('#clear').onclick=()=>{if(confirm('Clear your saved walking list from this browser?')){state.saved=[];persist();}};
$('#export').onclick=()=>{const blob=new Blob([JSON.stringify({application:'Wiki Trails',exported_at:new Date().toISOString(),places:state.saved},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='wikitrails-walking-list.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
async function init(){renderSaved();try{state.config=validateConfig(await(await fetch('./config.json')).json());const radius=String(state.config.default_radius_m);if(!Array.from($('#radius').options).some(o=>o.value===radius))$('#radius').add(new Option(`${radius} m`,radius));$('#radius').value=radius;const groups=new Map();for(const [i,p] of state.config.presets.entries()){const group=p.group||'Other places';if(!groups.has(group)){const g=el('optgroup');g.label=group;groups.set(group,g);$('#preset').append(g);}groups.get(group).append(new Option(p.name,String(i)));if(p.quick===true||(p.quick===undefined&&i<3)){const b=el('button',p.name);b.dataset.index=String(i);b.onclick=()=>explore(p,p.name);$('#presets').append(b);}}$('#preset').onchange=()=>{if($('#preset').value==='')return;const p=state.config.presets[Number($('#preset').value)];if(p)explore(p,p.name);};initMap();await explore(state.config.presets[0],state.config.presets[0].name);}catch(e){status(`Could not initialize this page: ${e.message}`,true);}}
init();
