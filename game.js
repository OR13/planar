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
let ring, initialScale, total;
const minScale=()=>initialScale/4;

// Adapt lattice spacing to fit the exact requested count inside a cell.
// Keep whole glyphs and reserve the central point for the graph.
function glyphs(c) {
  if(!c.count) return '';
  const rand=randomStream(seed+'#'+c.id);
  const angle=c.sides===4?Math.PI/4:-Math.PI/2;
  const points=Array.from({length:c.sides},(_,k)=>{
    const a=angle+2*Math.PI*k/c.sides;
    return [Math.cos(a),Math.sin(a)];
  });
  const area=c.poly.reduce((sum,[x,y],i)=>{
    const [u,v]=c.poly[(i+1)%c.poly.length];
    return sum+(x*v-y*u)/2;
  },0);
  const bounds=c.poly.map(([x,y],i)=>{
    const [u,v]=c.poly[(i+1)%c.poly.length];
    const len=Math.hypot(u-x,v-y);
    return [x,y,(u-x)/len,(v-y)/len];
  });
  const rotation=rand()*Math.PI/3;
  const cos=Math.cos(rotation), sin=Math.sin(rotation);
  const extent=Math.max(...c.poly.map(([x,y])=>Math.hypot(x-c.x,y-c.y)));
  let step=Math.sqrt(area/c.count), slots=[], r;
  while(slots.length<c.count) {
    step*=.94;
    slots=[];
    const n=Math.ceil(extent/(.866*step))+1;
    r=step*.35;
    for(let j=-n;j<=n;j++) for(let i=-n;i<=n;i++) {
      const a=i+(j%2)*.5+.19*(rand()-.5);
      const b=j*.866+.19*(rand()-.5);
      const x=c.x+step*(a*cos-b*sin);
      const y=c.y+step*(a*sin+b*cos);
      if(Math.hypot(x-c.x,y-c.y)<r+5) continue;
      if(bounds.every(([a,b,u,v])=>u*(y-b)-v*(x-a)>r+1))
        slots.push({x,y,order:rand()});
    }
  }
  // Repeat one relative outline so rounding never changes its size.
  const outline=points.slice(1).map(([a,b],i)=>
    [(a-points[i][0])*r,(b-points[i][1])*r].map(v=>v.toFixed(3)).join(',')
  ).join(' ');
  return slots.sort((a,b)=>a.order-b.order).slice(0,c.count).map(({x,y})=>
    'M'+(x+points[0][0]*r).toFixed(2)+','+(y+points[0][1]*r).toFixed(2)+'l'+outline+'Z'
  ).join('');
}

function cluster(c) {
  if(!c.reachable) return '<g/>';
  const poly=c.poly.map(p=>p.join(',')).join(' ');
  return `<g data-id="${c.id}" role="button" style="--h:${c.hue}" aria-label="Cell ${c.id+1}, ${describe(c)}">
    <polygon class="zone" points="${poly}"/>
    <path class="glyphs" pointer-events="none" d="${glyphs(c)}"/></g>`;
}

function describe(c) {
  return c.home?'Origin':`${c.count} × ${c.sides} sides · ${c.hue}° · ${c.tier} · ${(100*c.chance).toPrecision(2)}%`;
}
function terrain() {
  fogKey='';
  total=cells.filter(c=>c.reachable).length;
  $('#terrain').innerHTML=cells.map(cluster).join('');
  render();
}
// Sample the minimum distance to the graph on a coarse grid. SVG
// interpolates the mask between samples as the player pans and zooms.
const fog=document.createElement('canvas');
fog.width=175;
fog.height=155;
const brush=fog.getContext('2d');
let fogKey='';
function visibility() {
  const key=seed+'|'+ring+'|'+JSON.stringify(links);
  if(key===fogKey) return;
  fogKey=key;
  const radius=540+ring*125;
  const distances=new Float32Array(fog.width*fog.height).fill(radius**2);
  const segments=links.length?links:[[home,home]];
  for(const [a,b] of segments) {
    const p=cells[a], q=cells[b];
    const dx=q.x-p.x, dy=q.y-p.y, length2=dx*dx+dy*dy||1;
    const left=Math.max(0,Math.floor((Math.min(p.x,q.x)-radius+1000)/20));
    const right=Math.min(fog.width,Math.ceil((Math.max(p.x,q.x)+radius+1000)/20));
    const top=Math.max(0,Math.floor((Math.min(p.y,q.y)-radius+1000)/20));
    const bottom=Math.min(fog.height,Math.ceil((Math.max(p.y,q.y)+radius+1000)/20));
    for(let j=top;j<bottom;j++) for(let i=left;i<right;i++) {
      const x=i*20-990-p.x,y=j*20-990-p.y;
      const t=Math.max(0,Math.min(1,(x*dx+y*dy)/length2));
      const index=j*fog.width+i;
      distances[index]=Math.min(distances[index],(x-dx*t)**2+(y-dy*t)**2);
    }
  }
  const pixels=brush.createImageData(fog.width,fog.height);
  pixels.data.fill(255);
  for(let i=0;i<distances.length;i++) {
    const t=Math.max(0,(Math.sqrt(distances[i])/radius-.26)/.74);
    pixels.data[4*i+3]=255*(1-t*t*(3-2*t));
  }
  brush.putImageData(pixels,0,0);
  $('#lights').setAttribute('href',fog.toDataURL());
  for(const c of cells) {
    if(!c.reachable) continue;
    const index=Math.floor((c.y+1000)/20)*fog.width+Math.floor((c.x+1000)/20);
    const el=$('#terrain').children[c.id];
    el.style.display=pixels.data[index*4+3]?'':'none';
  }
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
  ring=0;
  scale=initialScale=Math.min(1.4,Math.max(.86,map.clientWidth/1000));
  center();
  terrain();
}
function available(id) {
  return cells[id]?.reachable && cells[selected].neighbors.includes(id) && !links.some(([a,b])=>
    (a===selected && b===id)||(b===selected && a===id));
}
function render() {
  owned=new Set([home,...links.map(edge=>edge[1])]);
  visibility();
  const line=([a,b])=>`<line x1="${cells[a].x}" y1="${cells[a].y}" x2="${cells[b].x}" y2="${cells[b].y}"/>`;
  const options=cells[selected].neighbors.filter(available).map(id=>[selected,id]);
  $('#network').innerHTML=links.map(line).join('')+'<g id="preview"></g>';
  $('#nodes').innerHTML=cells.map(c=>{
    if(!c.reachable) return '';
    const current=c.id===selected, target=available(c.id), mine=owned.has(c.id);
    const el=$('#terrain').children[c.id];
    el.classList.toggle('claimed',mine);
    el.classList.toggle('target',mine||target);
    el.setAttribute('tabindex',mine||target?'0':'-1');
    el.setAttribute('aria-disabled',String(!mine&&!target));
    el.setAttribute('aria-pressed',String(mine));
    if(!mine&&!target) return '';
    const radius=current?8:target?10:4;
    const fill=target?'url(#candidate)':'white';
    return `<circle cx="${c.x}" cy="${c.y}" r="${radius}" fill="${fill}" stroke="white" stroke-width="${target?1.6:1}"/>`;
  }).join('');
  $('#undo').disabled=!links.length;
  $('#score').textContent=`${owned.size} / ${total} cells · ${links.length} edges`;
  $('#hint').textContent=owned.size===total?(ring===MAX_RING?'World connected.':'Zoom out to expand the map.'):options.length?'Choose an outlined neighbor.':'Select a white point to branch.';
  $('#info').textContent=describe(cells[selected]);
}
function choose(id) {
  if(available(id)) {links.push([selected,id]);updateScore();}
  else if(!owned.has(id)) {
    $('#hint').textContent='Choose a white ring to connect.';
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
  const pad=ring*200;
  cx=clamp(cx+pad,1500+2*pad)-pad;
  cy=clamp(cy+pad,1100+2*pad)-pad;
  $('#zoomIn').disabled=scale>=3;
  $('#zoomOut').disabled=scale<=minScale();
  $('#level').textContent=Math.round(100*scale/initialScale)+'%';
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
}
function center() {cx=cells[selected].x;cy=cells[selected].y;view();}
function zoom(factor,x=0,y=0) {
  const old=scale;
  scale=Math.max(minScale(),Math.min(3,scale*factor));
  const needed=Math.min(MAX_RING,Math.floor(Math.log2(initialScale/scale)*2+0.00001));
  if(needed>ring) {
    ring=needed;
    cells=generate(seed,ring);
    terrain();
  }
  cx+=x*(1/old-1/scale); cy+=y*(1/old-1/scale);
  view();
}
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
function preview(id) {
  const a=cells[selected], b=cells[id];
  $('#preview').innerHTML=b && available(b.id)
    ? `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` : '';
}
map.onpointerover=e=>{if(!drag) preview(e.target.closest('[data-id]')?.dataset.id);};
map.onpointerdown=e=>{
  preview();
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
map.onpointerleave=()=>{preview();$('#info').textContent=describe(cells[selected]);};
map.onfocusout=()=>preview();
map.onfocusin=e=>{
  if(e.target.dataset.id) {
    const c=cells[e.target.dataset.id];
    if(e.target.matches(':focus-visible')) {preview(c.id);cx=c.x;cy=c.y;view();}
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
$('#zoomIn').onclick=()=>zoom(1.3);
$('#center').onclick=center;
$('#zoomOut').onclick=()=>zoom(1/1.3);
$('#undo').onclick=()=>{selected=links.pop()[0];updateScore();render();center();};
$('#reset').onclick=()=>load(seed);
$('#shuffle').onclick=()=>load(crypto.getRandomValues(new Uint32Array(1))[0].toString(36));
$('#help').onclick=()=>{menu.showModal();mix();};
menu.onclose=mix;
$('#resume').onclick=$('#close').onclick=()=>menu.close();
input.oninput=()=>input.setCustomValidity('');
$('form').onsubmit=e=>{e.preventDefault();load(input.value.trim());};
window.onresize=view;

load(new URL(location.href).searchParams.get('seed')||'Terra');
if(!cells) load('Terra');
