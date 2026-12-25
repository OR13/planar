let battle,defending=false,startedAt=0,lastFrame=0,accumulator=0;
const stores=new Map();
const paintOrbit=orbitRenderer($('#orbit'));
function resetBattle(name) {
  battle=newDefense(randomStream(name+' / Void'));
  stores.clear();
  startedAt=performance.now();
  accumulator=0;
  $('#loss').hidden=true;
  $('aside').inert=false;
  $('#map').inert=false;
  $('#play').classList.remove('ended');
  switchScene(false);
}
function switchScene(on) {
  if(drag || !battle.integrity) return;
  defending=on;
  $('#hint').textContent='';
  $('#play').classList.toggle('defending',on);
  $('#play').classList.remove('open');
  $('#inventory').setAttribute('aria-expanded','false');
  $('#inventory').textContent=on?'Fleet':'Yield';
  $('.sideTitle h2').textContent=on?'Shipyard':'Resources';
  $('aside').setAttribute('aria-label',on?'Shipyard':'Captured resources');
  $('#resume').textContent=on?'Return to orbit →':'Return to map →';
  if(on) {
    $('#map').blur();
    refreshPlans();
    paintOrbit(battle);
  }
  updateHUD();
}
function syncStores(products) {
  for(const slot of stores.values()) slot.rate=0;
  for(const item of products) {
    if(!stores.has(item.key)) stores.set(item.key,{plan:blueprint(item),amount:0,share:.25});
    const slot=stores.get(item.key);
    Object.assign(slot,item,{plan:blueprint(item)});
  }
  if(defending) {refreshPlans();updateHUD();}
}
function refreshPlans() {
  $('#plans').replaceChildren();
  for(const slot of stores.values()) {
    const section=document.createElement('section');
    section.className='item';
    const plan=slot.plan;
    section.innerHTML=`<div><strong>${plan.name}</strong><span>${slot.ingredients.map(icon).join('')}</span></div>
      <p>${plan.roles.map(i=>threats[i]).join(' + ')} · ×${plan.power.toFixed(2)} power</p>
      <div class="row">To ships<select aria-label="${plan.name} production to ships">${[0,.25,.5,.75,1].map(n=>`<option value="${n}">${100*n}%</option>`).join('')}</select></div>
      <div class="row"><span class="stored"></span><button>Launch</button></div>`;
    const select=section.querySelector('select');
    select.value=String(slot.share);
    select.onchange=()=>{credit();slot.share=+select.value;inventory();};
    slot.button=section.querySelector('button');
    slot.label=section.querySelector('.stored');
    slot.button.onclick=()=>{
      credit();
      if(slot.amount>=plan.cost && launch(battle,plan)) {
        slot.amount-=plan.cost;
        updateHUD();
      }
    };
    $('#plans').append(section);
  }
  if(!stores.size) $('#plans').innerHTML='<p>Close a loop around color on the graph to unlock a ship design.</p>';
}
function fleetControls() {
  $('#fleet').innerHTML=`<div class="row"><strong>Fleet <span id="slots"></span></strong><button id="scout">Scout · 6</button></div>
    <span id="reserve"></span><div class="hulls"></div><p id="intel"></p><h3>Build ships</h3><p>3,000 units per ship. The rest of your production makes path.</p>`;
  $('#scout').onclick=()=>{
    credit();
    if(white>=6 && launch(battle,blueprint())) {white-=6;showWhite();showRisk();updateHUD();}
  };
  $('.hulls').onclick=e=>{
    if(e.target.dataset.slot===undefined) return;
    battle.ships=battle.ships.filter(ship=>ship.slot!==+e.target.dataset.slot);
    updateHUD();
  };
}
function writeLabel(id,value) {
  const el=$(id);
  if(el.textContent!==value) el.textContent=value;
}
function updateHUD() {
  const s=battle, next=s.upcoming;
  const countdown=s.started?'Wave '+(s.wave+1)+' in '+Math.ceil(s.next-s.time)+'s':'Build to begin';
  const health='Core '+s.integrity+'/12';
  writeLabel('#scene',defending?'↘ Graph · Zoom into the black hole':'◎ Defense   '+health+'\n'+countdown+' · '+threats[next]+' / '+counters[next]);
  if(!defending) return;
  writeLabel('#forecast',health+' · '+s.kills+' stopped\n'+(s.wave?'Wave '+s.wave+' / '+threats[s.focus]+' · ':'')+countdown);
  writeLabel('#slots',s.ships.length+'/8');
  writeLabel('#intel','Next wave · '+threats[next]+' · Seek '+counters[next]+'.');
  writeLabel('#reserve','Resource 00 · '+white.toFixed(1));
  const full=s.ships.length>=8;
  $('#scout').disabled=white<6||full;
  const rows=s.ships.map(b=>`<div class="row"><span>${b.name} · ${b.hp}/${b.max} HP</span><button data-slot="${b.slot}">Retire</button></div>`).join('');
  const list=$('.hulls');
  if(list.dataset.rows!==rows) {list.innerHTML=rows;list.dataset.rows=rows;}
  for(const slot of stores.values()) {
    slot.button.disabled=slot.amount<slot.plan.cost||full;
    const label=Math.floor(slot.amount).toLocaleString()+' · +'+(slot.rate*slot.share).toFixed(1)+'/s';
    if(slot.label.textContent!==label) slot.label.textContent=label;
    slot.label.classList.toggle('match',slot.plan.roles.includes(next));
  }
}
function lose() {
  drag=null;
  paused=true;
  $('#map').blur();
  $('#map').inert=true;
  $('aside').inert=true;
  $('#play').classList.add('ended');
  $('#play').classList.remove('open');
  $('#loss').hidden=false;
  $('#again').focus();
  $('#loss p').textContent='Wave '+battle.wave+' · '+Math.floor(battle.time)+'s survived · '+battle.kills+' stopped';
  $('#undo').disabled=true;
}
function runBattle(now) {
  const dt=Math.max(0,(now-startedAt)/1000);
  startedAt=now;
  if(paused||!battle.integrity||(!defending&&!battle.started)) return;
  accumulator+=Math.min(dt,1);
  while(accumulator>=1/30) {
    advanceDefense(battle,1/30);
    accumulator-=1/30;
  }
  if(!battle.integrity) lose();
  else if(defending && now-lastFrame>=30) {paintOrbit(battle);lastFrame=now;}
}
$('#scene').onclick=()=>switchScene(!defending);
$('#orbit').onwheel=e=>{
  e.preventDefault();
  if(e.deltaY<0) switchScene(false);
};
$('#orbit').onclick=e=>{
  const r=e.target.getBoundingClientRect();
  if(Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)<Math.max(32,Math.min(r.width,r.height)*.105)) switchScene(false);
};
// A second finger cancels the draft before the pinch changes the camera.
let pinch=0;
const playField=$('main');
function span(touches) {
  const [a,b]=touches;
  return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
}
playField.addEventListener('touchstart',e=>{
  if(e.touches.length!==2||!battle.integrity) return;
  drag=null;
  preview();
  pinch=span(e.touches);
},{passive:true});
playField.addEventListener('touchmove',e=>{
  if(!pinch||e.touches.length!==2) return;
  e.preventDefault();
  const next=span(e.touches);
  if(defending) {
    if(next>pinch*1.12) {switchScene(false);pinch=0;}
  } else {
    zoom(next/pinch);
    pinch=defending?0:next;
  }
},{passive:false});
playField.addEventListener('touchend',()=>{pinch=0;});
playField.addEventListener('touchcancel',()=>{pinch=0;});
$('#again').onclick=()=>$('#reset').click();
$('#fresh').onclick=()=>$('#newSeed').click();
fleetControls();
setInterval(()=>runBattle(performance.now()),1000/30);

load(new URL(location.href).searchParams.get('seed')||'Terra');
if(!cells) load('Terra');
startSound();
