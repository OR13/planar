const $ = selector => document.querySelector(selector);
const map = $('#map'), input = $('#seed');
let cells, owned, links, selected, seed, scale, cx, cy, drag;
const home = 82;
const menu=$('dialog');
let context, sound, enabled=false, suspendTimer;
function updateScore() {
  if(sound) sound.update(scoreGraph(cells,links));
}
function mix() {
  if(!sound) return;
  const audible=enabled && !document.hidden;
  clearTimeout(suspendTimer);
  sound.mode(audible,menu.open,+$('#volume').value/100);
  if(audible) context.resume().catch(audioError);
  else suspendTimer=setTimeout(()=>context.suspend(),250);
}
function audioError() {
  enabled=false;
  $('#audioStatus').textContent='Audio unavailable. Check browser sound permissions.';
  showSound();
}
function showSound() {
  for(const el of [$('#sound'),$('#listen')]) el.setAttribute('aria-pressed',String(enabled));
  $('#listen').textContent=enabled?'Sound on':'Sound off';
}
function toggleSound() {
  try {
    if(!sound) {
      context=new AudioContext();
      sound=makeAudio(context);
      sound.tune($('#key').value);
      updateScore();
    }
    enabled=!enabled;
    showSound();
    mix();
  } catch { audioError(); }
}
$('#listen').onclick=$('#sound').onclick=toggleSound;
$('#key').onchange=e=>sound?.tune(e.target.value);
$('#volume').oninput=mix;
document.addEventListener('visibilitychange',mix);
const dark = matchMedia('(prefers-color-scheme:dark)');

function cluster(c) {
  const color = c.home ? '#000' : `hsl(${c.hue} 80% ${dark.matches?65:44}%)`;
  const poly = c.poly.map(p=>p.join(',')).join(' ');
  const rand = randomStream(seed+'#'+c.id);
  const angle = c.sides===4 ? Math.PI/4 : -Math.PI/2;
  const points = Array.from({length:c.sides},(_,k)=>{
    const a=angle+2*Math.PI*k/c.sides;
    return [Math.cos(a),Math.sin(a)];
  });
  let pattern='';
  // A jittered triangular lattice, inset so every polygon is complete.
  if (!c.home) for(let j=-10;j<=10;j++) for(let i=-9;i<=9;i++) {
    const x=c.x+17*(i+(j%2)*.5)+2*rand()-1, y=c.y+15*j+2*rand()-1;
    const r=(c.sides===3?7.6:6.5)*(.65+.35*rand());
    if (Math.hypot(x-c.x,y-c.y)<10) continue;
    if (!c.poly.every(([a,b],k)=>{
      const [u,v]=c.poly[(k+1)%c.poly.length];
      return (u-a)*(y-b)-(v-b)*(x-a)>(r+1)*Math.hypot(u-a,v-b);
    })) continue;
    pattern+='M'+points.map(([a,b])=>[(x+a*r).toFixed(2),(y+b*r).toFixed(2)]).join('L')+'Z';
  }
  return `<g data-id="${c.id}" role="button" aria-label="Cell ${c.id+1}, ${describe(c)}">
    <polygon class="zone" points="${poly}" fill="${color}" fill-opacity="${c.home?1:.085}" stroke="var(--line)" stroke-width="1"/>
    <path pointer-events="none" fill="${color}" d="${pattern}"/></g>`;
}

function describe(c) {
  return c.home?'Origin':`${c.hue}° · ${c.sides} sides · ${c.tier} · ${(100*c.chance).toPrecision(2)}%`;
}
function terrain() {
  $('#terrain').innerHTML=cells.map(cluster).join('');
  render();
}
function load(name) {
  try { cells=generate(name); }
  catch(err) { input.setCustomValidity(err.message); input.reportValidity(); return; }
  input.setCustomValidity('');
  seed=input.value=name;
  const url=new URL(location.href);
  url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
  links=[];
  updateScore();
  selected=home;
  scale=Math.min(1.25,Math.max(.78,map.clientWidth/1200));
  center();
  terrain();
}
function available(id) {
  return cells[selected].neighbors.includes(id) && !links.some(([a,b])=>
    (a===selected && b===id)||(b===selected && a===id));
}
function render() {
  owned=new Set([home,...links.map(edge=>edge[1])]);
  const line=([a,b])=>`<line x1="${cells[a].x}" y1="${cells[a].y}" x2="${cells[b].x}" y2="${cells[b].y}"/>`;
  const options=cells[selected].neighbors.filter(available).map(id=>[selected,id]);
  $('#network').innerHTML=`<g stroke="white" stroke-width="7">${links.map(line).join('')}</g>
    <g stroke="black" stroke-width="3">${links.map(line).join('')}</g>
    <g stroke="white" stroke-width="5">${options.map(line).join('')}</g>
    <g stroke="black" stroke-width="2.5" stroke-dasharray="5 4">${options.map(line).join('')}</g>`;
  $('#nodes').innerHTML=cells.map(c=>{
    const current=c.id===selected, target=available(c.id), mine=owned.has(c.id);
    const el=$('#terrain').children[c.id];
    el.classList.toggle('target',mine||target);
    el.setAttribute('tabindex',mine||target?'0':'-1');
    el.setAttribute('aria-disabled',String(!mine&&!target));
    el.setAttribute('aria-pressed',String(mine));
    const dot=(r,fill,stroke,w)=>`<circle cx="${c.x}" cy="${c.y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`;
    if(!mine&&!target) return dot(2.6,'var(--ink)','none',0);
    return (current?dot(16,'none',c.home?'white':'var(--ink)',2):'')+
      dot(10,'white','black',2.5)+(mine?dot(7,'black','none',0):'');
  }).join('');
  $('#undo').disabled=!links.length;
  $('#score').textContent=`${owned.size} / ${cells.length} cells · ${links.length} edges`;
  $('#hint').textContent=owned.size===cells.length?'World connected.':options.length?'Choose an outlined neighbor.':'Select a black center to branch.';
  $('#info').textContent=describe(cells[selected]);
}
function choose(id) {
  if(available(id)) {links.push([selected,id]);updateScore();}
  else if(!owned.has(id)) {
    $('#hint').textContent='Choose a cell on a dashed line.';
    return;
  }
  selected=id;
  render();
  const {x,y}=cells[id];
  if(Math.abs(x-cx)*scale>map.clientWidth/2-90 || Math.abs(y-cy)*scale>map.clientHeight/2-90) center();
}

function view() {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  const clamp=(n,a)=>Math.max(0,Math.min(n,a));
  cx=clamp(cx,1500); cy=clamp(cy,1100);
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
}
function center() {cx=cells[selected].x;cy=cells[selected].y;view();}
function zoom(factor,x=0,y=0) {
  const old=scale;
  scale=Math.max(Math.min(.55,map.clientWidth/1500,map.clientHeight/1100),Math.min(3,scale*factor));
  cx+=x*(1/old-1/scale); cy+=y*(1/old-1/scale);
  view();
}
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
map.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0) return;
  drag={x:e.clientX,y:e.clientY,cx,cy,id:e.target.closest('[data-id]')?.dataset.id};
  map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
  if(!e.isPrimary) return;
  if(!drag) {
    const id=e.target.closest('[data-id]')?.dataset.id;
    $('#info').textContent=describe(cells[id??selected]);
    return;
  }
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)>5) drag.moved=true;
  if(drag.moved) {cx=drag.cx-dx/scale;cy=drag.cy-dy/scale;view();}
};
map.onpointerup=e=>{
  if(!e.isPrimary||!drag) return;
  if(!drag.moved && drag.id!=null) choose(+drag.id);
  drag=null;
};
map.onlostpointercapture=()=>{drag=null;};
map.onpointerleave=()=>$('#info').textContent=describe(cells[selected]);
map.onfocusin=e=>{
  if(e.target.dataset.id) {
    const c=cells[e.target.dataset.id];
    if(e.target.matches(':focus-visible')) {cx=c.x;cy=c.y;view();}
    $('#info').textContent=describe(c);
  }
};
map.onkeydown=e=>{
  if(e.key==='+'||e.key==='=') zoom(1.3);
  if(e.key==='-') zoom(1/1.3);
  if((e.key==='Enter'||e.key===' ')&&e.target.dataset.id) {
    e.preventDefault();choose(+e.target.dataset.id);
  }
};
$('#zoom').children[0].onclick=()=>zoom(1.3);
$('#zoom').children[1].onclick=center;
$('#zoom').children[2].onclick=()=>zoom(1/1.3);
$('#undo').onclick=()=>{selected=links.pop()[0];updateScore();render();center();};
$('#reset').onclick=()=>load(seed);
$('#shuffle').onclick=()=>load(crypto.getRandomValues(new Uint32Array(1))[0].toString(36));
$('#help').onclick=()=>{menu.showModal();mix();};
menu.onclose=mix;
$('#resume').onclick=$('#close').onclick=()=>menu.close();
input.oninput=()=>input.setCustomValidity('');
$('form').onsubmit=e=>{e.preventDefault();load(input.value.trim());};
window.onresize=view;
dark.onchange=terrain;
load(new URL(location.href).searchParams.get('seed')||'Terra');
if(!cells) load('Terra');
