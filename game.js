const $ = selector => document.querySelector(selector);
const map = $('#map'), input = $('#seed');
let cells, owned, links, selected, seed, scale, cx, cy, drag;
const home=ORIGIN;
const menu=$('dialog');
let context, sound, enabled=true, suspendTimer;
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
function startSound() {
  try {
    if(!sound) {
      context=new AudioContext();
      sound=makeAudio(context);
      sound.tune($('#key').value);
      updateScore();
    }

    showSound();
    mix();
  } catch { audioError(); }
}
function toggleSound() {
  enabled=!enabled;
  startSound();
}
// Some browsers keep a new context suspended until user activation.
function unlockAudio(event) {
  if(!enabled || !context || context.state==='running') return;
  if(event.target.closest?.('#sound,#listen')) return;
  context.resume().catch(audioError);
}
for(const type of ['pointerdown','pointerup','keydown','click'])
  document.addEventListener(type,unlockAudio,true);
$('#listen').onclick=$('#sound').onclick=toggleSound;
$('#key').onchange=e=>sound?.tune(e.target.value);
$('#volume').oninput=mix;
document.addEventListener('visibilitychange',mix);
let initialScale, world, visible=[], frameKey, radius, routes, steps, trail=[];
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
  // On a peak use a closed contour. On its shoulders curve the row
  // toward the peak, keeping the center clear for the graph.
  if(!c.rich) {
    const summit=c.id===c.center;
    const direction=summit?rotation:Math.atan2(c.y-c.peakY,c.x-c.peakX);
    const d=Math.hypot(c.x-c.peakX,c.y-c.peakY);
    for(r=5.5+4*c.fade;r>=4;r*=.9) {
      const ring=summit?Math.max(r+7,1.18*r/Math.sin(Math.PI/c.count)):d-r-7;
      const delta=summit?2*Math.PI/c.count:2*Math.asin(Math.min(1,1.2*r/ring));
      slots=Array.from({length:c.count},(_,i)=>{
        const a=direction+(i-(c.count-1)/2)*delta;
        return {x:c.peakX+ring*Math.cos(a),y:c.peakY+ring*Math.sin(a),order:i};
      });
      if(slots.every(({x,y})=>bounds.every(([a,b,u,v])=>u*(y-b)-v*(x-a)>r+1))) break;
      slots=[];
    }
  }
  while(slots.length<c.count) {
    step*=.94;
    slots=[];
    const n=Math.ceil(extent/(.866*step))+1;
    // Sparse borders keep small glyphs instead of inflating a few
    // shapes to fill the available space.
    r=c.rich?step*.46:Math.min(step*.35,5.5+4*c.fade);
    const jitter=c.rich ? .025 : .19;
    for(let j=-n;j<=n;j++) for(let i=-n;i<=n;i++) {
      const a=i+(j%2)*.5+jitter*(rand()-.5);
      const b=j*.866+jitter*(rand()-.5);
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
  const poly=c.poly.map(p=>p.join(',')).join(' ');
  const marker=c.bridge?`<path class="pass" d="M${c.x} ${c.y-6}l6 6 -6 6 -6 -6Z"/>`:'';
  return `<g data-id="${c.id}" role="button" class="${c.bridge?'bridge':''}" style="--h:${c.hue};--fade:${c.fade};--height:${c.height||0}" aria-label="Cell ${c.id}, ${describe(c)}">
    <polygon class="zone" points="${poly}"/>
    <path class="glyphs" pointer-events="none" d="${glyphs(c)}"/>${marker}</g>`;
}

function describe(c) {
  if(c.bridge) return 'Transit diamond · passage only';
  return c.home?'Origin':`Elevation ${Math.round(c.height*100)} · ${c.count} × ${c.sides} sides · ${c.tier} · ${(100*c.chance).toPrecision(2)}%`;
}
// Keep the graph separate from the terrain cache. Only chunks that
// intersect the local view and its light sources need polygon paths.
const fog=document.createElement('canvas');
const brush=fog.getContext('2d');
let leftEdge,topEdge;
function stream(force=false) {
  const w=map.clientWidth/scale, h=map.clientHeight/scale;
  const left=Math.floor((cx-w/2)/500)*500-250;
  const top=Math.floor((cy-h/2)/500)*500-250;
  const right=Math.ceil((cx+w/2)/500)*500+250;
  const bottom=Math.ceil((cy+h/2)/500)*500+250;
  const col=Math.floor(cx/(COLS*100)), row=Math.floor(cy/(ROWS*100));
  const key=[left,top,right,bottom,col,row,radius].join('/');
  if(!force && key===frameKey) return;
  frameKey=key;
  leftEdge=left; topEdge=top;
  fog.width=(right-left)/20;
  fog.height=(bottom-top)/20;
  for(const el of [$('#fog'),$('#lights')]) {
    el.setAttribute('x',left);
    el.setAttribute('y',top);
    el.setAttribute('width',right-left);
    el.setAttribute('height',bottom-top);
  }
  const retained=Object.create(null);
  const graph=new Set([...owned,...trail]);
  for(const [,,via] of links) for(const id of via) graph.add(id);
  for(const id of graph) retained[id]=cells[id];
  const chunks=new Set();
  function include(x,y) {
    const key=siteKey(x,y);
    if(chunks.has(key)) return;
    chunks.add(key);
    for(const c of world.chunk(x,y)) retained[c.id]=c;
  }
  include(col,row);
  const pad=radius+240;
  for(const id of graph) {
    const p=cells[id];
    const x0=Math.max(left-160,p.x-pad), x1=Math.min(right+160,p.x+pad);
    const y0=Math.max(top-160,p.y-pad), y1=Math.min(bottom+160,p.y+pad);
    if(x0>x1 || y0>y1) continue;
    for(let x=Math.floor(x0/1500);x<=Math.floor(x1/1500);x++)
      for(let y=Math.floor(y0/1100);y<=Math.floor(y1/1100);y++) include(x,y);
  }
  cells=retained;
  visibility();
  visible=Object.values(cells).filter(c=>{
    const x=Math.floor((c.x-left)/20), y=Math.floor((c.y-top)/20);
    return x>=0 && x<fog.width && y>=0 && y<fog.height && alpha[(x+y*fog.width)*4+3]>0;
  });
  // Reuse SVG elements so panning does not interrupt keyboard focus.
  const current=new Set(visible.map(c=>c.id));
  for(const [id,el] of elements) if(!current.has(id)) {
    el.remove();
    elements.delete(id);
  }
  const terrain=$('#terrain');
  for(const c of visible) if(!elements.has(c.id)) {
    terrain.insertAdjacentHTML('beforeend',cluster(c));
    elements.set(c.id,terrain.lastElementChild);
  }
  draw();
}
const elements=new Map();
let alpha;
function pathOf([a,b,via=[]]) { return [a,...via,b]; }
function edgePath(edge) {
  const point=id=>cells[id].x+','+cells[id].y;
  return `<polyline fill="none" stroke-linejoin="round" points="${pathOf(edge).map(point).join(' ')}"/>`;
}
function pending() {
  return [selected,trail.at(-1),trail.slice(0,-1)];
}
function visibility() {
  const distances=new Float32Array(fog.width*fog.height).fill(radius**2);
  const segments=[];
  for(const edge of (trail.length?[...links,pending()]:links)) {
    const ids=pathOf(edge);
    for(let i=1;i<ids.length;i++) segments.push([ids[i-1],ids[i]]);
  }
  if(!segments.length) segments.push([home,home]);
  for(const [a,b] of segments) {
    const p=cells[a], q=cells[b];
    const dx=q.x-p.x, dy=q.y-p.y, length2=dx*dx+dy*dy||1;
    const left=Math.max(0,Math.floor((Math.min(p.x,q.x)-radius-leftEdge)/20));
    const right=Math.min(fog.width,Math.ceil((Math.max(p.x,q.x)+radius-leftEdge)/20));
    const top=Math.max(0,Math.floor((Math.min(p.y,q.y)-radius-topEdge)/20));
    const bottom=Math.min(fog.height,Math.ceil((Math.max(p.y,q.y)+radius-topEdge)/20));
    for(let j=top;j<bottom;j++) for(let i=left;i<right;i++) {
      const x=i*20+leftEdge+10-p.x,y=j*20+topEdge+10-p.y;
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
  alpha=pixels.data;
}
function load(name) {
  try { world=createWorld(name); }
  catch(err) { input.setCustomValidity(err.message); input.reportValidity(); return; }
  input.setCustomValidity('');
  seed=input.value=name;
  const url=new URL(location.href);
  url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
  links=[];
  trail=[];
  elements.clear();
  $('#terrain').replaceChildren();
  cells=Object.fromEntries(world.chunk(0,0).map(c=>[c.id,c]));
  owned=new Set([home]);
  frameKey=null;
  updateScore();
  selected=home;
  radius=820;
  scale=initialScale=Math.min(1.15,Math.max(.55,map.clientWidth/1440));
  center();
}
function available(id) {
  return routes.has(id);
}
function render() {
  owned=new Set([home,...links.map(edge=>edge[1])]);
  stream(true);
}
function draw() {
  ({routes,steps}=routesFrom(cells,selected,links,trail));
  const local=links.filter(edge=>pathOf(edge).some(id=>elements.has(id)));
  if(trail.length) local.push(pending());
  $('#network').innerHTML=local.map(edgePath).join('')+'<g id="preview"></g>';
  $('#nodes').innerHTML=visible.map(c=>{
    const current=c.id===selected, target=available(c.id), mine=owned.has(c.id);
    const el=elements.get(c.id);
    const actionable=mine||target||steps.has(c.id);
    el.classList.toggle('passable',steps.has(c.id));
    el.classList.toggle('tip',c.id===trail.at(-1));
    el.classList.toggle('claimed',mine);
    el.classList.toggle('target',actionable);
    el.setAttribute('tabindex',actionable?'0':'-1');
    el.setAttribute('aria-disabled',String(!actionable));
    el.setAttribute('aria-pressed',String(mine));
    if(!mine&&!target) return '';
    const radius=current?8:target?10:4;
    const fill=target?'url(#candidate)':'white';
    return `<circle cx="${c.x}" cy="${c.y}" r="${radius}" fill="${fill}" stroke="white" stroke-width="${target?1.6:1}"/>`;
  }).join('');
  $('#undo').disabled=!links.length&&!trail.length;
  $('#cancel').hidden=!trail.length;
  $('#score').textContent=`${owned.size} cell${owned.size===1?'':'s'} · ${links.length} edge${links.length===1?'':'s'}`;
  $('#hint').textContent=trail.length?
    (steps.size||routes.size?'Continue through diamonds or finish on a ring.':'Undo to leave this dead end.'):
    (routes.size?'Choose a white ring or bright diamond.':steps.size?'Select a bright diamond to start a path.':'Select a white point to branch.');
  $('#info').textContent=trail.length?`${trail.length} transit step${trail.length===1?'':'s'}`:describe(cells[selected]);
}
function cancelTrail() {
  trail=[];
  render();
  center();
}
function choose(id) {
  if(steps.has(id)) {
    trail.push(id);
  } else if(available(id)) {
    links.push([selected,id,routes.get(id)]);
    trail=[];
    selected=id;
    updateScore();
  } else if(owned.has(id)) {
    trail=[];
    selected=id;
  } else {
    $('#hint').textContent='Choose a white ring or a bright diamond.';
    return;
  }
  render();
  const {x,y}=cells[id];
  if(Math.abs(x-cx)*scale>map.clientWidth/2-90 || Math.abs(y-cy)*scale>map.clientHeight/2-90) center();
}

function view() {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  stream();
  $('#zoomIn').disabled=scale>=3;
  $('#zoomOut').disabled=scale<=minScale();
  $('#level').textContent=Math.round(100*scale/initialScale)+'%';
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
}
function center() {const p=cells[trail.at(-1)??selected];cx=p.x;cy=p.y;view();}
function zoom(factor,x=0,y=0) {
  const old=scale;
  scale=Math.max(minScale(),Math.min(3,scale*factor));
  radius=Math.max(radius,820+235*Math.floor(Math.log2(initialScale/scale)*2+.00001));
  cx+=x*(1/old-1/scale); cy+=y*(1/old-1/scale);
  view();
}
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
function preview(id) {
  const via=routes.get(id);
  $('#preview').innerHTML=via||steps.has(id)?
    edgePath([trail.at(-1)??selected,id,via?.slice(trail.length)??[]]):'';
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
    $('#info').textContent=describe(cells[id??trail.at(-1)??selected]);
    return;
  }
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(Math.hypot(dx,dy)>5) drag.moved=true;
  if(drag.moved) {cx=drag.cx-dx/scale;cy=drag.cy-dy/scale;view();}
};
map.onpointerup=e=>{
  if(!e.isPrimary||!drag) return;
  if(!drag.moved && drag.id!=null) choose(drag.id);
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
    e.preventDefault();choose(e.target.dataset.id);
  }
};
$('#zoomIn').onclick=()=>zoom(1.3);
$('#center').onclick=center;
$('#zoomOut').onclick=()=>zoom(1/1.3);
$('#undo').onclick=()=>{
  if(trail.length) trail.pop();
  else {selected=links.pop()[0];updateScore();}
  render();
  center();
};
$('#cancel').onclick=cancelTrail;
document.addEventListener('keydown',e=>{
  if(e.key==='Escape' && trail.length && !menu.open) cancelTrail();
});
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
startSound();
