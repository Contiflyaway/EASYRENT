const $ = id => document.getElementById(id);
const modes = { tube: 'Tube', rail: 'National Rail', bus: 'Bus', elizabeth: 'Elizabeth line', overground: 'Overground', dlr: 'DLR', tram: 'Tram' };
const palette = { stop: '#193e5f', rental: '#a74124', agent: '#70499b', park: '#21815d' };
const labels = { rentals: 'listings', agent: 'estate agents', park: 'named parks' };
const money = new Intl.NumberFormat('en-GB', {style:'currency',currency:'GBP',maximumFractionDigits:0});
const ukTime = date => new Date(date).toLocaleTimeString('en-GB', {hour:'2-digit', minute:'2-digit', timeZone:'Europe/London'});
const ukDate = date => new Date(date).toLocaleString('en-GB', {dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'});
const store = {};
const errors = {};
let stops = [], matching = [], stop, view = 'rentals', limit = 12, recipient = '';
let map, pins, network, arrivalRequest, refreshing = false;
let lastRadius = 0;
let markersToShow = [];

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function link(label, href) {
  let url;
  try { url = new URL(href); } catch { return el('span', label); }
  if (!['http:', 'https:'].includes(url.protocol)) return el('span', label);
  const a = el('a', label);
  a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
function distance(lat, lon, toLat, toLon) {
  const rad = Math.PI / 180;
  const a = Math.sin((toLat-lat)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(toLat*rad)*Math.sin((toLon-lon)*rad/2)**2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}
function stopLabel(s) {
  return [s.name, s.indicator, s.locality && s.locality !== s.name ? s.locality : '', s.modes.map(m => modes[m]).join(' / ')].filter(Boolean).join(' · ');
}
function filterStops() {
  const q = $('query').value.trim().toLowerCase(), mode = $('mode').value, zone = +$('zone').value;
  matching = stops.filter(s => (!mode || s.modes.includes(mode)) && (!zone || s.zones.includes(zone)) && s.search.includes(q));
  if (q) matching.sort((a,b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || Number(a.modes.includes('bus')) - Number(b.modes.includes('bus')));
  const options = matching.slice(0,80);
  if (stop && matching.includes(stop) && !options.includes(stop)) options.push(stop);
  $('stop').replaceChildren(...options.map(s=>new Option(stopLabel(s),s.id)));
  if (stop && options.includes(stop) && !q) $('stop').value = stop.id;
  $('stop').disabled = !matching.length;
  $('stop-status').textContent = matching.length ? matching.length.toLocaleString('en-GB') + ' matching stops' + (matching.length > 80 ? ' · Type a name to narrow the list.' : '.') : 'No stops match these filters.';
}
function selectStop(id, setHash=true) {
  stop = stops.find(s=>s.id===id);
  if (!stop) return;
  if (setHash) {
    const url = new URL(location.href); url.searchParams.set('stop', id);
    history.replaceState(null,'',url);
  }
  if (![...$('stop').options].some(o=>o.value===id)) $('stop').append(new Option(stopLabel(stop),id));
  $('stop').value = id;
  $('area').textContent = stop.name;
  $('area-meta').textContent = [stop.modes.map(m=>modes[m]).join(' / '),stop.zones.length ? 'Zone '+stop.zones.join('/') : '',stop.indicator,stop.locality].filter(Boolean).join(' · ');
  $('map-link').href = 'https://www.openstreetmap.org/?mlat='+stop.lat+'&mlon='+stop.lon+'#map=16/'+stop.lat+'/'+stop.lon;
  limit = 12; lastRadius = 0; renderResults(); refreshArrivals();
}
function initMap() {
  if (!window.L) { $('map').append(el('p','The interactive map could not load. Use Open map below.','map-fallback')); return; }
  map = L.map('map',{scrollWheelZoom:false,preferCanvas:true}).setView([51.50,-0.12],11);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
  network = L.layerGroup().addTo(map); pins = L.layerGroup().addTo(map);
  map.on('moveend', drawStops);
}
function dot(layer, lat, lon, kind, name, action, size=6) {
  const pin = L.circleMarker([lat,lon],{radius:size,color:'#fff',weight:1.4,fillColor:palette[kind],fillOpacity:0.95}).addTo(layer);
  pin.bindTooltip(el('span',name));
  if (action) pin.on('click', action);
  return pin;
}
function drawStops() {
  if (!map) return;
  network.clearLayers();
  const bounds = map.getBounds(), zoom = map.getZoom();
  if (zoom < 10) return;
  for (const s of stops) {
    if (s === stop || (s.modes.includes('bus') && zoom < 15) || !bounds.contains([s.lat,s.lon])) continue;
    dot(network,s.lat,s.lon,'stop',s.name,()=>selectStop(s.id),3.5);
  }
}
function renderMap() {
  if (!map || !stop) return;
  pins.clearLayers();
  const km = +$('radius').value;
  const circle = L.circle([stop.lat,stop.lon],{radius:km*1000,color:palette.stop,weight:1,dashArray:'4 6',fillOpacity:0.035,interactive:false}).addTo(pins);
  for (const row of markersToShow) {
    if (!Number.isFinite(row.distance) || row.distance > km) continue;
    dot(pins,row.lat,row.lon,row.kind,row.name,null).bindPopup(link(row.name,row.url));
  }
  dot(pins,stop.lat,stop.lon,'stop',stop.name,null,9);
  if (lastRadius !== km) { lastRadius = km; map.fitBounds(circle.getBounds(), {padding:[8,8], maxZoom:16,animate:false}); }
  drawStops();
}
function rentalRows() {
  return (store.rentals?.listings || []).map(r => ({...r, kind:'rental', name:r.title}));
}
function resultCard(row) {
  const card = el('article',null,'card');
  card.append(el('h3',row.name));
  if (row.kind === 'rental') {
    card.append(el('div',row.rentPcm != null ? money.format(row.rentPcm)+' / month' : 'Price on source', 'price'));
    card.append(el('p',[row.source, row.bedrooms == null ? '' : row.bedrooms===0?'Studio':row.bedrooms+' bed',row.address].filter(Boolean).join(' · ')));
  }
  if (Number.isFinite(row.distance)) card.append(el('small',row.distance.toFixed(2)+' km in a straight line'+(row.locationPrecision === 'postcode' ? ' · postcode location' : '')));
  const actions = el('div',null,'links');
  actions.append(link(row.kind==='rental'?'View original listing ↗':'Open map record ↗',row.url));
  if (row.website) actions.append(link('Website ↗',row.website));
  if (row.kind==='agent') {
    const draft = el('button','Draft enquiry'); draft.onclick=()=>openDraft(row.name); actions.append(draft);
  }
  card.append(actions); return card;
}
function renderResults() {
  if (!stop) return;
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
  const rentals = view === 'rentals', source = rentals ? store.rentals : store.places;
  const staleRental = rentals && source && Date.now()-Date.parse(source.fetchedAt)>48*3600000;
  const all = rentals && $('scope').value === 'all', km = +$('radius').value;
  const budget = $('budget').value, beds = $('beds').value;
  $('rental-filters').hidden = !rentals;
  let rows = rentals ? rentalRows() : (source?.places || []).filter(p=>p.kind===view);
  rows = rows.map(row=>({...row,distance:Number.isFinite(row.lat)&&Number.isFinite(row.lon)?distance(stop.lat,stop.lon,row.lat,row.lon):Infinity}));
  rows = rows.filter(r=>(all || r.distance <= km) && (!rentals || (
    (!budget || r.rentPcm != null && r.rentPcm <= +budget) &&
    (beds === '' || r.bedrooms != null && (beds === '3' ? r.bedrooms >= 3 : r.bedrooms === +beds))
  ))).sort((a,b)=>a.distance-b.distance || a.name.localeCompare(b.name));
  if (staleRental) rows = [];
  const msg = !source ? (errors[rentals?'rentals':'places']?'The source is unavailable.':'Loading source data…') :
    staleRental ? 'The listing feed is over 48 hours old. Open a rental platform below to check availability.' :
    rows.length ? rows.length.toLocaleString('en-GB')+' '+labels[view]+(all?' across the supplied feed.':' within '+km+' km.') :
    rentals ? 'No supplied listings match these filters. Try a wider area or a rental platform below.' : 'No mapped '+labels[view]+' within '+km+' km.';
  $('result-status').textContent = msg;
  $('coverage').textContent = rentals ? (source?.coverage || 'Availability and terms are confirmed by each listing publisher.') : view==='agent' ? 'Mapped estate agency offices. Check each office for its lettings service.' : 'Distances are measured to the mapped park location.';
  $('cards').replaceChildren(...rows.slice(0,limit).map(resultCard));
  $('more').hidden = rows.length<=limit;
  markersToShow = rows.filter(r=>r.distance<=km).slice(0,300);
  renderMap();
}
async function refreshArrivals() {
  arrivalRequest?.abort(); if (!stop || document.hidden) return;
  const controller = new AbortController(); arrivalRequest = controller;
  const panel = $('departures'); panel.textContent = 'Checking TfL…';
  try {
    const response = await fetch('https://api.tfl.gov.uk/StopPoint/'+encodeURIComponent(stop.id)+'/Arrivals',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]),cache:'no-store'});
    if (!response.ok) throw Error('Unavailable');
    const result = await response.json(), now = Date.now();
    const valid = result.filter(r=>Date.parse(r.expectedArrival)>=now && (!r.timeToLive || Date.parse(r.timeToLive)>now)).sort((a,b)=>Date.parse(a.expectedArrival)-Date.parse(b.expectedArrival)).slice(0,4);
    if (controller.signal.aborted) return;
    panel.replaceChildren(...valid.map(r=>{const row=el('div',null,'departure');row.append(el('span',[r.lineName,r.destinationName||r.towards].filter(Boolean).join(' → ')),el('time',ukTime(r.expectedArrival)));return row;}));
    if (!valid.length) panel.append(el('p','TfL has no current predictions for this stop.'));
    panel.append(el('small','TfL · checked '+ukTime(now)+' London time','muted'));
  } catch { if (!controller.signal.aborted) panel.textContent='TfL predictions are currently unavailable for this stop.'; }
}
function renderBenchmark() {
  const market = store.market;
  if (!market) { $('benchmark').textContent = 'Borough rent data is unavailable.';return; }
  const current = $('borough').value;
  $('borough').replaceChildren(new Option('Select a London borough',''),...market.boroughs.map(b=>new Option(b.name,b.code)));
  $('borough').disabled=false; $('borough').value=current;
  const b=market.boroughs.find(b=>b.code===current);
  $('benchmark').replaceChildren(...(b ? [el('strong',money.format(b.rent)+' / month'),el('p',b.name+' · '+market.period,'muted')] : [el('p','Reference month · '+market.period,'muted')]));
}
function sourceStatus() {
  const refs = [['rentals','Rental listings',store.rentals?.sourceUrl],['places','Parks & agents','https://www.openstreetmap.org/copyright'],['market','ONS rents',store.market?.sourceUrl],['transport','Stop directory','https://naptan.api.dft.gov.uk/']];
  $('source-status').replaceChildren(...refs.map(([id,name,url])=>{
    const node=el('span');node.append(url?link(name,url):el('span',name));
    const ts = store[id]?.fetchedAt;
    node.append(document.createTextNode(' · '+(ts?ukDate(ts)+' UK time':'awaiting data')+(errors[id]?' · refresh unavailable':'')));return node;
  }));
}
function draftMessage() {
  const amount=$('enquiry-budget').value, move=$('move').value, needs=$('features').value.trim();
  $('message').value=(recipient?'Hello '+recipient+' team,':'Hello,')+'\n\nI’m looking for a home near '+(stop?.name||'a London station')+'.'+(amount?' My monthly budget is '+money.format(+amount)+'.':'')+(move?' I’d like to move in on '+move+'.':'')+(needs?' My must-haves are '+needs+'.':'')+'\n\nDo you have any suitable rentals coming up? Could you confirm the total monthly cost, which bills are included and whether a guarantor is required?\n\nThank you.';
  $('copy-status').textContent='';
}
function openDraft(name) { recipient=name; $('recipient').textContent=name || stop?.name || 'London'; $('enquiry-budget').value=$('budget').value;draftMessage();$('enquiry').showModal(); }

async function readSnapshot(id) {
  try {
    const response=await fetch('./data/'+id+'.json',{cache:'no-cache',signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw Error('HTTP '+response.status);
    const data=await response.json();
    const field={transport:'stops',market:'boroughs',places:'places',rentals:'listings'}[id];
    if (!Array.isArray(data[field]) || !Number.isFinite(Date.parse(data.fetchedAt))) throw Error('Invalid snapshot');
    store[id]=data; delete errors[id];
  } catch { errors[id]=true; }
}
async function refresh(initial=false) {
  if (refreshing) return;
  refreshing=true;
  try {
    await Promise.all(['transport','market','places','rentals'].map(readSnapshot));
    if (store.transport) {
      stops=store.transport.stops.map(([id,name,locality,lat,lon,modes,zones,indicator])=>({id,name,locality,lat,lon,modes,zones,indicator,search:[name,locality,indicator].join(' ').toLowerCase()}));
      const chosen=stops.find(s=>s.id===(stop?.id||new URLSearchParams(location.search).get('stop'))) || stops.find(s=>s.id==='940GZZLUBXN') || stops[0];
      const changed=stop?.id!==chosen?.id;
      stop=chosen; filterStops();
      if (initial || changed) selectStop(chosen.id,false); else renderResults();
    } else { $('stop-status').textContent='The stop directory could not load. Refresh the page to try again.'; }
    renderBenchmark(); sourceStatus();
  } finally {refreshing=false;}
}
for (const id of ['query','zone','mode']) $(id).addEventListener(id==='query'?'input':'change',filterStops);
$('stop-form').onsubmit=e=>{e.preventDefault();if($('stop').value)selectStop($('stop').value);};
$('stop').onchange=()=>selectStop($('stop').value);
for (const id of ['radius','budget','beds','scope']) $(id).addEventListener(id==='budget'?'input':'change',()=>{limit=12;renderResults();});
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;limit=12;renderResults();});
$('more').onclick=()=>{limit+=24;renderResults();}; $('borough').onchange=renderBenchmark;
$('enquire').onclick=()=>openDraft(''); $('draft-form').onsubmit=e=>{e.preventDefault();draftMessage();};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('message').value);$('copy-status').textContent='Copied';}catch{$('message').select();$('copy-status').textContent='Message selected. Use your device’s copy command.';}};
initMap(); refresh(true);
setInterval(()=>{if(!document.hidden)refreshArrivals();},60000);
setInterval(()=>{if(!document.hidden)refresh();},300000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){refresh();refreshArrivals();}});
