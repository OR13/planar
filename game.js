const $ = selector => document.querySelector(selector);
const map = $('#map'), input = $('#seed');
let cells, owned, links, selected, seed, scale, cx, cy, drag;
let home=ORIGIN;
const menu=$('dialog');
let context, sound, enabled=true, suspendTimer;
function updateScore() {
  if(sound) sound.update(scoreGraph(cells,links,home));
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
  $('#listen').setAttribute('aria-pressed',String(enabled));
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
  if(event.target.closest?.('#listen')) return;
  context.resume().catch(audioError);
}
for(const type of ['pointerdown','pointerup','keydown','click'])
  document.addEventListener(type,unlockAudio,true);
$('#listen').onclick=toggleSound;
$('#key').onchange=e=>sound?.tune(e.target.value);
$('#volume').oninput=mix;
document.addEventListener('visibilitychange',mix);
let initialScale, world, visible=[], frameKey, radius, steps;
const captured=new Map(), historyOfMoves=[], edits=[];
const startingPath=40, unitsPerPath=10;
let white=0, whiteRate=0, upkeep=0, damage=0, weakest=null;
let stage=0, threatened=new Set();
let config, supplies, baseRadius=870;
const discovered=new Set();
let paused=document.hidden;
function pauseClock() {
  lastCredit=performance.now();
  paused=document.hidden||menu.open;
}
document.addEventListener('visibilitychange',pauseClock);
function showWhite() {
  const label=white.toFixed(2)+' / '+supplies.limit;
  const net=whiteRate-upkeep;
  const fill=$('#reserveFill'),outlook=$('#outlook');
  fill.style.transform='scaleX('+white/supplies.limit+')';
  fill.classList.toggle('deficit',net< -1e-9);
  outlook.classList.toggle('deficit',net< -1e-9);
  const length=Math.floor((supportedPath(whiteRate,supplies)-built)*10+1e-8)/10;
  const amount=Math.abs(length).toFixed(1);
  const message=net< -1e-9?'Cut '+amount+' path or add income. '+collapseETA(net)+'s to failure.':
    built?amount+' more path supported':'Close a loop to cover upkeep.';
  if(outlook.textContent!==message) outlook.textContent=message;
  if($('#white').textContent!==label) $('#white').textContent=label;
  $('#convert').disabled=white<unitsPerPath;
}
$('#convert').onclick=()=>{
  credit();
  if(white<unitsPerPath) return;
  white-=unitsPerPath;
  capacity++;
  showWhite();
  showPath();
  showRisk();
  notify('Added one white path.');
};
let capacity, built, pathRate, lastCredit, draftCost=0;
const pathLength=edges=>networkLength(cells,edges)/100;
function collapseETA(net,limit=supplies.limit) {
  return Math.max(1,Math.ceil(Math.min(white,limit)/-net+collapseDelay(stage)-damage));
}
function showPath() {
  const remaining=Math.max(0,capacity-built);
  const cost=$('#draftCost');
  cost.classList.toggle('short',draftCost>remaining+1e-8);
  const estimate=drag?.estimate;
  const net=estimate?.net??0;
  const deficit=net< -1e-9;
  cost.classList.toggle('strained',deficit && draftCost<=remaining);
  const preview=estimate?'Path  '+draftCost.toFixed(2)+' / '+remaining.toFixed(2)+
    '\nNet  '+(deficit?'−':'+')+Math.abs(net).toFixed(2)+'/s'+
    (deficit?' · '+collapseETA(net,estimate.limit)+'s to failure':' · Stable'):'';
  const text=preview+(estimate?.note?'\n'+estimate.note:'');
  if(cost.textContent!==text) cost.textContent=text;
}
function credit() {
  const now=performance.now();
  // Production is simulation time, independent of visible sprites or FPS.
  const elapsed=paused?0:(now-lastCredit)/1000;
  capacity+=pathRate*elapsed;
  const state=advanceReserve(white,damage,whiteRate-upkeep,elapsed,supplies.limit);
  white=state.amount;
  damage=state.damage;
  showWhite();
  lastCredit=now;
  showPath();
}
function showRisk() {
  const deficit=upkeep-whiteRate;
  const seconds=deficit>1e-9?white/deficit:Infinity;
  const delay=collapseDelay(stage);
  const level=Math.min(1,damage/delay);
  const warning=$('#risk');
  const text=level?'Collapse in '+Math.max(1,Math.ceil(delay-damage))+'s · '+threatened.size+(threatened.size===1?' edge':' edges'):
    seconds<=10?'Reserve empty in '+Math.ceil(seconds)+'s':'';
  if(warning.textContent!==text) warning.textContent=text;
  const line=$('#weak');
  if(deficit>1e-9) {
    line.style.strokeWidth=String(1.6-level);
    line.style.strokeDasharray=level?(10-7*level)+' '+(2+5*level):'14 3';
  }
  sound?.tension(Math.max(0,1-seconds/15)*.45+level*.55);
}
function failEdge() {
  drag=null;
  const count=threatened.size;
  const remaining=links.filter(e=>!threatened.has(e));
  const bins=loopBins(cells,remaining,captured);
  const lost=[];
  for(const [id,c] of captured) {
    if(bins.some(bin=>bin.members.has(id))) continue;
    lost.push(c);
    captured.delete(id);
  }
  damage=0;
  const priorStage=stage;
  stage=Math.min(2,stage+1);
  whiteRate=upkeep=pathRate=0; // The old graph was settled by tick().
  replaceEdges(remaining,home);
  edits.at(-1).lost=lost;
  edits.at(-1).priorStage=priorStage;
  notify(count+(count===1?' edge lost':' edges lost')+(lost.length?' · '+lost.length+' cells released':''));

}
function tick() {
  if(paused) return;
  credit();
  if(damage>=collapseDelay(stage) && weakest) failEdge();
  showRisk();
}
setInterval(tick,250);
function icon(g) {
  const pts=Array.from({length:g.sides},(_,i)=>{
    const a=2*Math.PI*i/g.sides-Math.PI/2;
    return [16+14*Math.cos(a),16+14*Math.sin(a)].join(',');
  }).join(' ');
  return `<svg width="20" height="20" viewBox="0 0 32 32"><polygon points="${pts}" fill="hsl(${g.hue} 85% 60%)"/></svg>`;
}
function loopLabel(count) {
  return count+' loop'+(count===1?'':'s');
}
function inventory(bins) {
  credit();
  const products=loopProducts(cells,links,captured,bins);
  built=pathLength(links);
  const budget=maintenance(cells,links,bins??[]);
  whiteRate=budget.income;
  supplies=supply(products,config);
  white=Math.min(white,supplies.limit);
  radius=baseRadius*supplies.sight;
  upkeep=operatingCost(built,supplies);
  const gap=supplies.goals[0];
  const penalty=upkeep-built*supplies.factor/pathPerUnit;
  const goal=$('#goal');
  goal.classList.toggle('deficit',penalty>1e-9);
  $('#goalTitle').textContent=gap?(penalty>1e-9?'Missing supply · +'+penalty.toFixed(2)+'/s upkeep':'Before '+gap.at+' path'):'All supplies active';
  $('#goalText').textContent=gap?gap.label:'Keep your recipes enclosed.';
  for(const name of supplies.active) discovered.add(name);
  $('#discoveries').textContent=[...discovered].map(name=>supplies.active.has(name)?name:name+' (offline)').join(' · ');
  weakest=budget.weakest;
  const net=whiteRate-upkeep;
  if(net>=-1e-9) stage=damage=0;
  threatened=fracture(links,net< -1e-9?weakest:null,stage);
  showWhite();
  $('#commonLoops').textContent=loopLabel(products.reduce((sum,g)=>sum+g.loops,0));
  $('#upkeep').textContent='−'+upkeep.toFixed(2)+'/s';
  $('#net').textContent='Net '+(net< -1e-9?'−':'+')+Math.abs(net).toFixed(2)+'/s';
  $('#net').classList.toggle('deficit',net< -1e-9);
  $('#commonRate').textContent='+'+whiteRate.toFixed(2)+'/s';
  pathRate=products.reduce((sum,g)=>sum+g.pathRate,0);
  showPath();
  $('#empty').hidden=!!products.length;
  $('#resources').innerHTML=products.map((item,index)=>{
    const name=(item.ingredients.length>1?'Composite ':'Resource ')+String(index+1).padStart(2,'0');
    const parts=item.ingredients.map(g=>
      `<div class="part">${icon(g)}<span>${g.hue}° · ${g.sides} sides</span><span>${g.tier}</span></div>`
    ).join('');
    const source=loopLabel(item.loops);
    const effects=recipes(item.ingredients).map(name=>`<p class="effect">${name} · ${materials[name]}</p>`).join('');
    const support=.75*(item.ingredients.length-1)*item.loops;
    return `<section class="item"><div><strong>${name}</strong><small>${source}</small></div>
      ${parts}${effects}${support?`<p class="effect">+${support.toFixed(2)} Resource 00/s</p>`:''}<div class="production"><span>+${item.rate.toFixed(2)}/s</span>
      <span>×${+item.multiplier.toFixed(2)} → ${+item.pathRate.toPrecision(3)} path/s</span></div></section>`;
  }).join('');
}
function toggleInventory() {
  const open=$('#play').classList.toggle('open');
  $('#inventory').setAttribute('aria-expanded',String(open));
}
$('#inventory').onclick=$('#hide').onclick=toggleInventory;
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
  // Short contour rows follow the local tangent of the ridge.
  if(!c.rich) {
    const u=Math.cos(c.tangent),v=Math.sin(c.tangent);
    const rows=c.count>5?2:1;
    for(r=5+4*c.fade;r>=3.2;r*=.9) {
      slots=[];
      for(let row=0;row<rows;row++) {
        const n=row?Math.floor(c.count/2):Math.ceil(c.count/rows);
        for(let k=0;k<n;k++) {
          const a=(k-(n-1)/2)*2.4*r;
          const b=(row-(rows-1)/2)*2.4*r-c.across*(7+a*a/180);
          slots.push({x:c.x+a*u-b*v,y:c.y+a*v+b*u,order:k});
        }
      }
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
  const clip='ridge'+c.i+'_'+c.j;
  const contours=c.count?`<clipPath id="${clip}"><polygon points="${poly}"/></clipPath>
    <path class="contours" clip-path="url(#${clip})" d="${c.contours??=world.contours(c)}"/>`:'';
  return `<g data-id="${c.id}" role="button" class="${c.bridge?'bridge':''}" style="--h:${c.hue};--fade:${c.fade};--height:${c.height||0}" aria-label="Cell ${c.id}, ${describe(c)}">
    <title>${describe(c)}</title>
    <polygon class="zone" points="${poly}"/>${contours}
    <path class="glyphs" pointer-events="none" d="${glyphs(c)}"/></g>`;
}

function describe(c) {
  if(c.id===home) return 'Origin';
  if(!c.count) return owned.has(c.id)?'Network point':'Transit diamond';
  return `Elevation ${Math.round(c.height*100)} · ${c.count} × ${c.sides} sides · ${c.tier} · ${(100*c.chance).toPrecision(2)}%`;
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
  const graph=owned;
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
  // Keep the interiors of large loops lit beyond the edge reveal radius.
  for(const c of captured.values()) {
    if(c.x>=left-pad && c.x<=right+pad && c.y>=top-pad && c.y<=bottom+pad) retained[c.id]=c;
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
function edgePath([a,b]) {
  return `<line x1="${cells[a].x}" y1="${cells[a].y}" x2="${cells[b].x}" y2="${cells[b].y}"/>`;
}
function visibility() {
  const distances=new Float32Array(fog.width*fog.height).fill(radius**2);
  const segments=[[home,home],...links];
  for(const id of captured.keys()) if(cells[id]) segments.push([id,id]);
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
let hintTimer;
function notify(text) {
  clearTimeout(hintTimer);
  $('#hint').textContent=text;
  hintTimer=setTimeout(()=>$('#hint').textContent='',2200);
}
function load(name) {
  try { world=createWorld(name); }
  catch(err) { input.setCustomValidity(err.message); input.reportValidity(); return; }
  input.setCustomValidity('');
  seed=input.value=name;
  config=rules(seed);
  discovered.clear();
  baseRadius=870;
  supplies=supply([],config);
  drag=null;
  paused=document.hidden;
  if(menu.open) menu.close();
  $('#hint').textContent='';
  const url=new URL(location.href);
  url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
  home=ORIGIN;
  links=[];
  captured.clear();
  historyOfMoves.length=0;
  edits.length=0;
  white=8;
  stage=whiteRate=upkeep=damage=0;
  weakest=null;
  capacity=startingPath;
  built=pathRate=draftCost=0;
  lastCredit=performance.now();
  $('#play').classList.remove('open');
  $('#inventory').setAttribute('aria-expanded','false');
  inventory();
  elements.clear();
  $('#terrain').replaceChildren();
  cells=Object.fromEntries(world.chunk(0,0).map(c=>[c.id,c]));
  owned=new Set([home]);
  drawGraph();
  frameKey=null;
  updateScore();
  selected=home;
  scale=initialScale=Math.min(1.15,Math.max(.46,map.clientWidth/1650));
  center();
}
function targets(from) {
  const set=new Set(cells[from].neighbors.filter(id=>cells[id] && !cells[id].count));
  for(const [a,b] of links) {
    if(a===from) set.delete(b);
    if(b===from) set.delete(a);
  }
  return set;
}
function render() {
  const bins=loopBins(cells,links,captured);
  inventory(bins);
  owned=new Set([home,...links.flat()]);
  drawGraph();
  updateScore();
  stream(true);
}
// Only rebuild the static SVG when the graph changes.
function drawGraph() {
  const segment=([a,b])=>{
    const p=cells[a], q=cells[b];
    return `M${p.x},${p.y}L${q.x},${q.y}`;
  };
  const lines=links.filter(e=>!threatened.has(e)).map(segment);
  $('#edges').setAttribute('d',lines.join(''));
  $('#weak').setAttribute('d',[...threatened].map(segment).join(''));
  $('#weak').removeAttribute('style');
  showRisk();
  $('#nodes').innerHTML=[...owned].map(id=>{
    const p=cells[id];
    return `<circle cx="${p.x}" cy="${p.y}" r="3.5"/>`;
  }).join('');
}
function draw() {
  steps=targets(selected);
  for(const c of visible) {
    const mine=owned.has(c.id), next=steps.has(c.id);
    const el=elements.get(c.id);
    if(!c.count) {
      el.classList.toggle('bridge',c.id!==home);
      const label=describe(c);
      const title=el.querySelector('title');
      if(title.textContent!==label) {
        title.textContent=label;
        el.setAttribute('aria-label','Cell '+c.id+', '+label);
      }
    }
    el.classList.toggle('claimed',captured.has(c.id));
    el.classList.toggle('target',mine||next);
    el.setAttribute('tabindex',mine||next?'0':'-1');
    el.setAttribute('aria-disabled',String(!mine&&!next));
    el.setAttribute('aria-pressed',String(mine||captured.has(c.id)));
  }
  preview();
  $('#undo').disabled=!links.length&&!edits.length;
  $('#score').textContent=`${links.length} edge${links.length===1?'':'s'} · ${captured.size} enclosed`;
}
function choose(id) {
  if(!cells[id] || cells[id].count) {
    notify('Surround colored cells to capture them.');
    return;
  }
  if(steps.has(id)) {
    addPath([selected,id]);
  } else if(owned.has(id)) {
    selected=id;
    draw();
  } else return;
  const {x,y}=cells[id];
  if(Math.abs(x-cx)*scale>map.clientWidth/2-80 || Math.abs(y-cy)*scale>map.clientHeight/2-80) center();
}
function view() {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  stream();
  $('#zoomIn').disabled=scale>=3;
  $('#zoomOut').disabled=scale<=minScale();
  $('#level').textContent=Math.round(100*scale/initialScale)+'%';
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
}
function center() {const p=cells[selected];cx=p.x;cy=p.y;view();}
function zoom(factor,x=0,y=0) {
  if(drag) return;
  const old=scale;
  scale=Math.max(minScale(),Math.min(3,scale*factor));
  baseRadius=Math.max(baseRadius,870+145*Math.floor(Math.log2(initialScale/scale)*2+.00001));
  radius=baseRadius*supplies.sight;
  cx+=x*(1/old-1/scale); cy+=y*(1/old-1/scale);
  view();
}
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
function preview(id) {
  if(drag?.build && drag.moved) {
    const path=drag.path.concat(drag.snap);
    const key=path.join('/');
    if(drag.estimate?.key!==key) {
      // Open strokes cannot change income. Only simulate topology on closure.
      let cost=pathLength(asEdges(path)),income=whiteRate,projected=supplies;
      if(drag.closed||drag.snap.length) {
        const plan=planStroke(path);
        cost=pathLength(plan.next)-built;
        const bins=loopBins(cells,plan.next,plan.claims);
        income=maintenance(cells,plan.next,bins).income;
        projected=supply(loopProducts(cells,plan.next,plan.claims,bins),config);
      }
      const changes=[];
      for(const name of projected.active) if(!supplies.active.has(name)) changes.push('+'+name);
      for(const name of supplies.active) if(!projected.active.has(name)) changes.push('−'+name);
      const gap=projected.goals[0];
      if(gap&&built+cost>gap.at) changes.push(gap.label);
      drag.estimate={key,cost,net:income-operatingCost(built+cost,projected),note:changes.join(' · '),limit:projected.limit};
    }
  }
  draftCost=drag?.estimate?.cost??0;
  showPath();
  let marker=cells[selected];
  if(drag?.build && drag.moved) {
    const path=drag.path.concat(drag.snap);
    const coords=path.map(id=>cells[id]);
    const line=coords.map((p,i)=>{
      if(!i) return 'M'+p.x+','+p.y;
      if(i===coords.length-1) return 'L'+p.x+','+p.y;
      const a=coords[i-1], b=coords[i+1];
      return `L${.8*p.x+.2*a.x},${.8*p.y+.2*a.y}Q${p.x},${p.y} ${.8*p.x+.2*b.x},${.8*p.y+.2*b.y}`;
    }).join('');
    const tip=cells[path.at(-1)];
    const ghost=drag.snap.length?'':`<line x1="${tip.x}" y1="${tip.y}" x2="${drag.last.x}" y2="${drag.last.y}"/>`;
    $('#preview').innerHTML=`<path class="drawing" d="${line}"/>${ghost}`;
    marker=tip;
  } else $('#preview').innerHTML=steps.has(id)?edgePath([selected,id]):'';
  $('#selection').setAttribute('cx',marker.x);
  $('#selection').setAttribute('cy',marker.y);
}
// Routing must see the whole network, including offscreen chunks.
function ensureSite(id) {
  if(cells[id]) return;
  const [i,j]=id.split(',').map(Number);
  for(const c of world.chunk(Math.floor(i/COLS),Math.floor(j/ROWS))) cells[c.id]=c;
}
function pull() {
  const result=tightenNetwork(cells,links,home,captured,ensureSite);
  if(!result) {
    notify('No shorter route found.');
    return;
  }
  const remaining=[...new Set(result.edges.flat())];
  const nearest=remaining.reduce((a,b)=>distance(cells[a],cells[selected])<distance(cells[b],cells[selected])?a:b);
  replaceEdges(result.edges,nearest);
  notify('Network tightened. Undo to restore it.');
}

// Topology edits retain captures. Store the previous graph as one undo
// step, including points that could leave the streaming terrain cache.
function replaceEdges(next,fallback,added=[],focus=selected,nextHome=home) {
  edits.push({links,selected,home,added,points:[...owned].map(id=>cells[id]),
    history:historyOfMoves.slice(),length:next.length});
  home=nextHome;
  links=next;
  historyOfMoves.length=0;
  for(const cycle of faces(cells,links)) historyOfMoves.push({cycle,found:[]});
  selected=focus===home || links.flat().includes(focus)?focus:fallback;
  render();
}
function removePoint(id) {
  if(!links.length) return notify('This is your last build point.');
  // The recorded cycles cover every edge that belongs to a loop,
  // including edges shared between faces and junctions with tails.
  if(historyOfMoves.some(move=>move.cycle.includes(id)))
    return notify('Points on a loop are protected.');
  const remaining=links.filter(([a,b])=>a!==id && b!==id);
  const survivors=new Set(remaining.flat());
  const neighbors=links.filter(edge=>edge.includes(id)).flat().filter(n=>n!==id);
  // Keep visibility anchored to the surviving network.
  // For the last edge the opposite endpoint becomes the sole build point.
  const neighbor=neighbors.find(n=>survivors.has(n));
  const anchor=id!==home?home:neighbor??remaining[0]?.[0]??neighbors[0];
  replaceEdges(remaining,neighbor??anchor,[],selected,anchor);
  notify('Point removed. Undo to restore it.');
}
map.oncontextmenu=e=>{
  e.preventDefault();
  if(drag) return;
  const point=worldPoint(e);
  let closest, distance=Math.min(34,14/scale);
  for(const id of owned) {
    const d=Math.hypot(point.x-cells[id].x,point.y-cells[id].y);
    if(d<distance) {closest=id;distance=d;}
  }
  // A tiny origin spur can be easier to hit along its line.
  if(!closest) {
    const neighbors=adjacency(links).get(home);
    if(neighbors?.length===1) {
      const a=cells[home],b=cells[neighbors[0]],dx=b.x-a.x,dy=b.y-a.y;
      const t=((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy);
      if(t>=0 && t<1 && Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy)<Math.min(16,8/scale))
        closest=home;
    }
  }
  if(closest) removePoint(closest);
  else pull();
};
function worldPoint(e) {
  return new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());
}
// Preview and commit use the same topology, including empty loop removal.
// Work on copies so a draft can never produce income or alter Undo.
function planStroke(path) {
  const edges=links.slice(), sites=new Set(owned), claims=new Map(captured);
  const moves=[];
  let closed=false;
  for(const [a,b] of asEdges(path)) {
    const cycle=sites.has(b)?closeCycle(edges,a,b):[];
    const found=cycle.length?harvest(world,cycle.map(v=>cells[v]),claims):[];
    if(cycle.length) closed=true;
    moves.push({cycle,found});
    edges.push([a,b]);
    sites.add(b);
    for(const c of found) claims.set(c.id,c);
  }
  const next=closed?collapseEmpty(cells,edges,home,claims):edges;
  return {next,claims,moves,collapsed:next!==edges};
}
function addPath(path) {
  const {next,moves,collapsed}=planStroke(path);
  credit();
  const need=pathLength(next)-capacity;
  if(need>1e-8) {
    notify('Short by '+(Math.ceil(need*100)/100).toFixed(2)+' path.'+(pathRate?'':' Restart or try a new seed.'));
    draw();
    return;
  }
  const added=moves.flatMap(move=>move.found);
  for(const c of added) captured.set(c.id,c);
  const gain=added.length;
  if(collapsed) {
    const survivors=new Set([home,...next.flat()]);
    const tip=path.findLast(id=>survivors.has(id))??home;
    if(next.length===links.length && next.every((edge,i)=>edge===links[i])) {
      selected=tip;
      render();
    } else {
      replaceEdges(next,tip,added,tip);
    }
    notify(gain?'Empty loops dissolved. Colored cells captured.':'Empty loop dissolved.');
    return;
  }
  links=next;
  for(const move of moves) historyOfMoves.push(move);
  selected=path.at(-1);
  if(gain) {notify(`Captured ${gain} colored cell${gain===1?'':'s'}.`);}
  render();
}
function beginStroke(id,p) {
  drag.path=[owned.has(id)?id:selected];
  drag.used=new Set(links.map(([a,b])=>linkKey(a,b)));
  drag.visited=new Set(drag.path);
  drag.snap=[];
  if(steps.has(id)&&!owned.has(id)) extendStroke(id);
  trace(p);
}
function extendStroke(id) {
  const tail=drag.path.at(-1);
  // Avoid a tiny accidental triangular loop when the pointer grazes
  // a point that was just visited. Deliberate single clicks still work.
  if(drag.path.length>=3 && drag.path.at(-3)===id) return false;
  drag.used.add(linkKey(tail,id));
  drag.closed=drag.visited.has(id)||owned.has(id);
  drag.visited.add(id);
  drag.path.push(id);
  return true;
}
function approach(p) {
  const tip=drag.path.at(-1), start=cells[tip];
  const d=distance(start,p);
  if(d<29) return;
  // Hysteresis keeps small hand movements from switching cells.
  let next, best=d-13;
  for(const id of start.neighbors) {
    ensureSite(id);
    if(cells[id].count || drag.used.has(linkKey(tip,id))) continue;
    const gap=distance(p,cells[id]);
    if(gap<best && gap<86) {best=gap;next=id;}
  }
  if(next) {extendStroke(next);return;}
  if(d<115) return;
  // Bridge gaps where a rough outline clips the colored terrain.
  let goal,nearest=85;
  const i=Math.floor(p.x/100),j=Math.floor(p.y/100);
  for(let u=i-1;u<=i+1;u++) for(let v=j-1;v<=j+1;v++) {
    const id=siteKey(u,v);
    ensureSite(id);
    const c=cells[id],gap=distance(c,p);
    if(!c.count && gap<nearest && !drag.visited.has(id)) {goal=id;nearest=gap;}
  }
  if(!goal) return;
  const route=shortestPath(cells,[tip],new Set([goal]),d*2+155,(id,from)=>{
    if(drag.used.has(linkKey(id,from)) || drag.visited.has(id)) return false;
    ensureSite(id);
    return true;
  },q=>.5*Math.abs((q.x-start.x)*(p.y-start.y)-(q.y-start.y)*(p.x-start.x))/d);
  if(route) for(const id of route.slice(1)) if(!extendStroke(id)) break;
}
function closure(p) {
  if(drag.closed || drag.path.length<4) return [];
  const tip=drag.path.at(-1), goals=new Set();
  const tolerance=Math.min(145,Math.max(88,52/scale));
  for(const id of [...owned,...drag.path.slice(0,-2)]) {
    if(id!==tip && id!==drag.path.at(-3) && distance(cells[id],p)<=tolerance && !drag.used.has(linkKey(tip,id))) goals.add(id);
  }
  if(!goals.size) return [];
  const route=shortestPath(cells,[tip],goals,240,(id,from)=>{
    if(drag.used.has(linkKey(from,id))) return false;
    ensureSite(id);
    return goals.has(id)||(!drag.visited.has(id)&&!owned.has(id));
  });
  return route?.slice(1)??[];
}
function trace(p) {
  const dx=p.x-drag.last.x,dy=p.y-drag.last.y;
  const samples=Math.ceil(Math.hypot(dx,dy)/22);
  for(let i=1;i<=samples;i++)
    approach({x:drag.last.x+dx*i/samples,y:drag.last.y+dy*i/samples});
  drag.last=p;
  drag.snap=closure(p);
  preview();
}
map.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||e.ctrlKey) return;
  preview();
  const id=e.target.closest('[data-id]')?.dataset.id;
  drag={x:e.clientX,y:e.clientY,cx,cy,id,last:worldPoint(e),build:owned.has(id)||steps.has(id)};
  map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
  if(!e.isPrimary) return;
  if(!drag) {preview(e.target.closest('[data-id]')?.dataset.id);return;}
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved && Math.hypot(dx,dy)>4) {
    drag.moved=true;
    if(drag.build) {beginStroke(drag.id,worldPoint(e));return;}
  }
  if(!drag.moved) return;
  if(drag.build) trace(worldPoint(e));
  else {cx=drag.cx-dx/scale;cy=drag.cy-dy/scale;view();}
};
map.onpointerup=e=>{
  if(!e.isPrimary||!drag) return;
  if(drag.moved && drag.build) {
    trace(worldPoint(e));
    const path=drag.path.concat(drag.snap);
    drag=null;
    addPath(path);
  } else {
    if(!drag.moved && drag.id!=null) choose(drag.id);
    drag=null;
  }
  preview();
};
map.onlostpointercapture=()=>{if(drag){drag=null;draw();}};
map.onpointerleave=()=>preview();
map.onfocusout=()=>preview();
map.onfocusin=e=>{
  if(e.target.dataset.id) {
    const c=cells[e.target.dataset.id];
    if(e.target.matches(':focus-visible')) {preview(c.id);cx=c.x;cy=c.y;view();}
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
function undo() {
  if(drag || (!links.length && !edits.length)) return;
  if(menu.open) menu.close();
  if(edits.at(-1)?.length===links.length) {
    const previous=edits.pop();
    home=previous.home;
    links=previous.links;
    for(const c of previous.added) captured.delete(c.id);
    if(previous.lost) {
      for(const c of previous.lost) captured.set(c.id,c);
      stage=previous.priorStage;
      damage=collapseDelay(stage)-2;
    }
    selected=previous.selected;
    for(const p of previous.points) cells[p.id]=p;
    historyOfMoves.length=0;
    for(const move of previous.history) historyOfMoves.push(move);
    render();
    center();
    return;
  }
  selected=links.pop()[0];
  const {found}=historyOfMoves.pop();
  for(const c of found) captured.delete(c.id);
  render();
  center();
};
$('#undo').onclick=undo;
document.addEventListener('keydown',e=>{
  if(!(e.metaKey||e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase()!=='z') return;
  if(e.target.matches('input,textarea,select,[contenteditable]')) return;
  e.preventDefault();
  undo();
});
$('#reset').onclick=()=>load(seed);
$('#newSeed').onclick=$('#shuffle').onclick=()=>load(crypto.getRandomValues(new Uint32Array(1))[0].toString(36));
$('#help').onclick=()=>{menu.showModal();pauseClock();mix();};
menu.onclose=()=>{
  pauseClock();
  input.value=seed;
  input.setCustomValidity('');
  mix();
};
$('#resume').onclick=$('#close').onclick=()=>menu.close();
input.oninput=()=>input.setCustomValidity('');
$('form').onsubmit=e=>{e.preventDefault();load(input.value.trim());};
window.onresize=view;

// A second finger cancels the draft before the pinch changes the camera.
let pinch=0;
const playField=$('main');
function span(touches) {
  const [a,b]=touches;
  return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
}
playField.addEventListener('touchstart',e=>{
  if(e.touches.length!==2) return;
  drag=null;
  preview();
  pinch=span(e.touches);
},{passive:true});
playField.addEventListener('touchmove',e=>{
  if(!pinch||e.touches.length!==2) return;
  e.preventDefault();
  const next=span(e.touches);
  zoom(next/pinch);
  pinch=next;
},{passive:false});
playField.addEventListener('touchend',()=>{pinch=0;});
playField.addEventListener('touchcancel',()=>{pinch=0;});

load(new URL(location.href).searchParams.get('seed')||'Terra');
if(!cells) load('Terra');
startSound();
