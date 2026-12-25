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
let initialScale,world,visible=[],frameKey,radius,steps,tree,order=[],focusCell=null;
const edits=[],pairCache=new Map();
let health=100,cycleAge=0,stage=0,threatened=new Set(),lastTick=0;
const cycleDelay=3;
let paused=document.hidden,lastTap=null;
function pauseClock() {
  lastTick=performance.now();
  paused=document.hidden||menu.open;
}
document.addEventListener('visibilitychange',pauseClock);
const shapeNames=['','','','Triangle','Square','Pentagon','Hexagon','Heptagon'];
const hueNames=['Red','Vermilion','Orange','Amber','Yellow','Lime','Chartreuse','Leaf','Green','Mint','Jade','Turquoise',
  'Cyan','Sky','Azure','Cobalt','Blue','Indigo','Violet','Purple','Magenta','Pink','Rose','Crimson'];
function hueName(h) {return hueNames[Math.round(h/15)%24]+(h%15?' '+h+'°':'');}
function symbol(key,c) {
  if(key==='hue') return `<i style="background:hsl(${c.hue} 90% 62%)"></i>${hueName(c.hue)}`;
  const pts=Array.from({length:c.sides},(_,i)=>{
    const a=2*Math.PI*i/c.sides+(c.sides===4?Math.PI/4:-Math.PI/2);
    return [9+8*Math.cos(a),9+8*Math.sin(a)].join(',');
  }).join(' ');
  return `<svg width="18" height="18" aria-hidden="true"><polygon points="${pts}" fill="currentColor"/></svg>${shapeNames[c.sides]}`;
}
// Choose actual neighboring terrain, including in restricted seed palettes.
// Cache by patch so visiting another point on the same ridge never rerolls it.
function partners(source) {
  if(pairCache.has(source.center)) return pairCache.get(source.center);
  const nearby=[];
  const col=Math.floor(source.i/COLS),row=Math.floor(source.j/ROWS);
  for(let x=col-1;x<=col+1;x++) for(let y=row-1;y<=row+1;y++)
    for(const c of world.chunk(x,y)) if(c.count&&c.center!==source.center) nearby.push(c);
  nearby.sort((a,b)=>distance(a,source)-distance(b,source));
  const result=[];
  const hue=nearby.find(c=>c.hue!==source.hue);
  const shape=nearby.find(c=>c.sides!==source.sides&&c.center!==hue?.center)
    ??nearby.find(c=>c.sides!==source.sides);
  if(hue) result.push({key:'hue',target:hue});
  if(shape) result.push({key:'sides',target:shape});
  pairCache.set(source.center,result);
  return result;
}
function showNeeds() {
  const box=$('#needs');
  box.replaceChildren();
  for(const {source,key,target} of tree.needs) {
    const row=document.createElement('button');
    row.innerHTML=`<span>${symbol(key==='hue'?'sides':'hue',source)}</span><small>needs</small><span>${symbol(key,target)}</span><b>↗</b>`;
    row.title='Locate a match';
    row.onclick=()=>{
      lastTap=null;
      focusCell=target;
      cx=target.x;cy=target.y;
      frameKey=null;
      view();
    };
    box.append(row);
  }
}
function showRisk() {
  const loop=tree.cycles.length>0;
  const deficit=healthRate(tree)<0;
  const danger=loop||(deficit&&health<=30);
  const breaking=loop?cycleDelay-cycleAge:health/-healthRate(tree);
  const state=danger?'danger':deficit?'warning':'healthy';
  const label=loop?'Loop':danger?'Danger':deficit?'Unbalanced':'Healthy';
  const time=Math.max(1,Math.ceil(breaking));
  const action=matchMedia('(pointer: coarse)').matches?'Double-tap':'Double-click';
  const note=loop?action+' to cut the loop':tree.detached?action+' to reconnect':
    !tree.claims.size?'Connect a colored cell':deficit?'Select a need to locate a match. '+action+' the map to balance.':
    tree.sequence.length+(tree.sequence.length===1?' deposit':' deposits')+' balanced';
  const status=$('#health');
  if(status.dataset.state!==state) status.dataset.state=state;
  $('#condition').textContent=label;
  $('#time').textContent=loop||deficit?'Break in '+time+'s':Math.round(health)+'%';
  $('#gauge').style.transform='scaleX('+(loop?Math.max(0,breaking/cycleDelay):health/100)+')';
  $('#advice').textContent=note;
  $('#weak').classList.toggle('danger',danger);
  sound?.tension(loop?1:deficit?.2+.8*(1-health/100):0);
}
function advance() {
  const now=performance.now(),dt=paused?0:(now-lastTick)/1000;
  lastTick=now;
  if(!tree) return;
  if(tree.cycles.length) cycleAge+=dt;
  else health=Math.max(0,Math.min(100,health+healthRate(tree)*dt));
}
function tick() {
  if(paused) return;
  advance();
  if(tree.cycles.length?cycleAge>=cycleDelay:health<=0&&healthRate(tree)<0) {
    drag=null;
    const broken=tree.cycles.length?fracture([...tree.rim],tree.cycles[0],stage):threatened;
    const prior=stage;
    stage=Math.min(2,stage+1);
    health=stage===1?15:8;
    cycleAge=0;
    replaceEdges(links.filter(e=>!broken.has(e)),home);
    edits.at(-1).priorStage=prior;
    notify(broken.size+' edges lost');
  }
  showRisk();
}
setInterval(tick,250);
function inventory() {
  advance();
  tree=analyzeTree(cells,links,home,order,partners);
  order=tree.sequence;
  if(!tree.cycles.length) cycleAge=0;
  if(healthRate(tree)>0) stage=0;
  threatened=tree.cycles.length?tree.rim:fracture(links,healthRate(tree)<0?tree.weakest:null,stage);
  focusCell=null;
  showNeeds();
}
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
    <path class="glyphs" pointer-events="none" d="${glyphs(c)}"/><circle class="site" cx="${c.x}" cy="${c.y}" r="3"/></g>`;
}

function describe(c) {
  if(c.id===home) return 'Origin';
  if(!c.count) return owned.has(c.id)?'Network point':'Transit diamond';
  return hueName(c.hue)+' · '+shapeNames[c.sides];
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
  const lights=[...graph].map(id=>cells[id]);
  if(focusCell) lights.push(focusCell);
  for(const p of lights) {
    const x0=Math.max(left-160,p.x-pad), x1=Math.min(right+160,p.x+pad);
    const y0=Math.max(top-160,p.y-pad), y1=Math.min(bottom+160,p.y+pad);
    if(x0>x1 || y0>y1) continue;
    for(let x=Math.floor(x0/1500);x<=Math.floor(x1/1500);x++)
      for(let y=Math.floor(y0/1100);y<=Math.floor(y1/1100);y++) include(x,y);
  }
  if(focusCell) retained[focusCell.id]=focusCell;
  cells=retained;
  visibility();
  visible=Object.values(cells).filter(c=>{
    const x=Math.floor((c.x-left)/20), y=Math.floor((c.y-top)/20);
    return x>=0 && x<fog.width && y>=0 && y<fog.height && alpha[(x+y*fog.width)*4+3]>=180;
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
  const extent=radius+160;
  const distances=new Float32Array(fog.width*fog.height).fill(extent**2);
  const segments=[[home,home],...links];
  if(focusCell) segments.push([focusCell.id,focusCell.id]);
  for(const [a,b] of segments) {
    const p=cells[a], q=cells[b];
    const dx=q.x-p.x, dy=q.y-p.y, length2=dx*dx+dy*dy||1;
    const left=Math.max(0,Math.floor((Math.min(p.x,q.x)-extent-leftEdge)/20));
    const right=Math.min(fog.width,Math.ceil((Math.max(p.x,q.x)+extent-leftEdge)/20));
    const top=Math.max(0,Math.floor((Math.min(p.y,q.y)-extent-topEdge)/20));
    const bottom=Math.min(fog.height,Math.ceil((Math.max(p.y,q.y)+extent-topEdge)/20));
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
    // Fade gently across explored cells, then fall off outside their centers.
    const d=Math.sqrt(distances[i]);
    const t=d<=radius ? .33*(d/radius)**2:.33+.67*(d-radius)/(extent-radius);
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
  lastTap=null;
  pairCache.clear();
  order=[];
  radius=870;
  drag=null;
  paused=document.hidden;
  if(menu.open) menu.close();
  $('#hint').textContent='';
  const url=new URL(location.href);
  url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
  home=ORIGIN;
  links=[];
  tree=null;
  cycleAge=stage=0;
  edits.length=0;
  health=100;
  lastTick=performance.now();
  elements.clear();
  $('#terrain').replaceChildren();
  cells=Object.fromEntries(world.chunk(0,0).map(c=>[c.id,c]));
  owned=new Set([home]);
  inventory();
  drawGraph();
  frameKey=null;
  updateScore();
  selected=home;
  scale=initialScale=Math.min(1.15,Math.max(.46,map.clientWidth/1650));
  center();
}
function targets(from) {
  const set=new Set(cells[from].neighbors.filter(id=>cells[id]));
  for(const [a,b] of links) {
    if(a===from) set.delete(b);
    if(b===from) set.delete(a);
  }
  return set;
}
function render() {
  inventory();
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
  const lines=links.filter(e=>!threatened.has(e)&&tree.reached.has(e[0])).map(segment);
  $('#detached').setAttribute('d',links.filter(e=>!threatened.has(e)&&!tree.reached.has(e[0])).map(segment).join(''));
  $('#edges').setAttribute('d',lines.join(''));

  $('#weak').setAttribute('d',[...threatened].map(segment).join(''));
  $('#weak').removeAttribute('style');
  showRisk();
  $('#nodes').innerHTML=[...owned].map(id=>{
    const p=cells[id];
    return `<circle cx="${p.x}" cy="${p.y}" r="${id===home?6:3.5}" opacity="${tree.reached.has(id)?1:.35}"/>`;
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
    el.classList.toggle('deposit',!!c.count);
    el.classList.toggle('step',next);
    el.classList.toggle('owned',mine);
    el.querySelector('.site').setAttribute('r',next?8:c.count?5:2.5);
    el.classList.toggle('claimed',tree.claims.has(c.id));
    el.classList.toggle('match',!!c.count && tree.needs.some(n=>c[n.key]===n.target[n.key]));
    el.classList.toggle('located',c.id===focusCell?.id);
    el.classList.toggle('target',mine||next||c.count>0);
    el.setAttribute('tabindex',mine||next||c.count>0?'0':'-1');
    el.setAttribute('aria-disabled',String(!mine&&!next&&!c.count));
    el.setAttribute('aria-pressed',String(mine));
  }
  preview();
  $('#undo').disabled=!edits.length;
  $('#score').textContent=`${links.length} edge${links.length===1?'':'s'} · ${tree.claims.size} connected`;
}
// Click and preview share the same routing and selection rules.
function connection(id) {
  if(steps.has(id)) return [selected,id];
  if(!cells[id].count||tree.reached.has(id)) return null;
  const nearest=Math.min(...[...tree.reached].map(v=>distance(cells[v],cells[id])));
  return shortestPath(cells,tree.reached,new Set([id]),nearest*2+300,n=>{
    if(tree.reached.has(n)) return false;
    ensureSite(n);return true;
  });
}
function choose(id) {
  if(!cells[id]) return;
  const path=connection(id);
  if(path) addPath(path);
  else if(owned.has(id)) {
    selected=id;
    draw();
  } else if(cells[id].count) return notify('No route found.');
  else return;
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
function center() {focusCell=null;frameKey=null;const p=cells[selected];cx=p.x;cy=p.y;view();}
function zoom(factor,x=0,y=0) {
  if(drag) return;
  const old=scale;
  scale=Math.max(minScale(),Math.min(3,scale*factor));
  radius=Math.max(radius,870+145*Math.floor(Math.log2(initialScale/scale)*2+.00001));
  cx+=x*(1/old-1/scale); cy+=y*(1/old-1/scale);
  view();
}
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
let hovered=null;
function preview(id) {
  if(id && !drag && hovered===id) return;
  elements.get(hovered)?.classList.remove('hovered');
  hovered=id??null;
  if(drag?.build && drag.moved) {
    const path=drag.path;
    const key=path.join('/');
    if(drag.estimate?.key!==key) {
      const projected=analyzeTree(cells,links.concat(asEdges(path)),home,order,partners);
      const count=projected.needs.length;
      drag.estimate={key,text:projected.cycles.length?'Loop · breaks in 3s':projected.detached?'Disconnected':
        count?count+' unmet need'+(count===1?'':'s'):'Balanced'};
    }
  }
  $('#draftCost').textContent=drag?.estimate?.text??'';
  $('#draftCost').classList.toggle('short',!!drag?.estimate&&drag.estimate.text!=='Balanced');
  let marker=cells[selected];
  if(drag?.build && drag.moved) {
    const path=drag.path;
    const coords=path.map(id=>cells[id]);
    const line=coords.map((p,i)=>{
      if(!i) return 'M'+p.x+','+p.y;
      if(i===coords.length-1) return 'L'+p.x+','+p.y;
      const a=coords[i-1], b=coords[i+1];
      return `L${.8*p.x+.2*a.x},${.8*p.y+.2*a.y}Q${p.x},${p.y} ${.8*p.x+.2*b.x},${.8*p.y+.2*b.y}`;
    }).join('');
    const tip=cells[path.at(-1)];
    const ghost=drag.closed?'':`<line x1="${tip.x}" y1="${tip.y}" x2="${drag.last.x}" y2="${drag.last.y}"/>`;
    $('#preview').innerHTML=`<path class="drawing" d="${line}"/>${ghost}`;
    marker=tip;
  } else {
    const el=elements.get(id);
    const path=el?.classList.contains('target')?connection(id):null;
    const group=$('#preview');
    group.classList.toggle('loop',!!path&&owned.has(id)&&tree.reached.has(id)&&tree.reached.has(selected));
    if(path) {
      el.classList.add('hovered');
      group.innerHTML=asEdges(path).map(edgePath).join('');
    } else if(owned.has(id)) {
      el.classList.add('hovered');
      group.innerHTML=[...targets(id)].map(n=>edgePath([id,n])).join('');
    } else group.replaceChildren();
  }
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
  const next=optimizeTree(cells,links,home,ensureSite);
  const saved=tree.length-networkLength(cells,next)/100;
  if(saved<.00001) return notify('No shorter tree found.');
  replaceEdges(next,home);
  notify('Tree shortened.');
}
function balanceTree() {
  const {edges,order:sequence}=rebalance(cells,links,home,order,partners,ensureSite);
  const existing=new Set(links.map(e=>linkKey(...e)));
  if(edges.length===links.length&&edges.every(e=>existing.has(linkKey(...e)))) {
    return notify(tree.needs.length?'No closer match found.':'Tree is balanced.');
  }
  const added=edges.flat().filter(id=>!owned.has(id));
  replaceEdges(edges,home,selected,home,sequence);
  if(added.length) {
    // Fit new routes and the selection.
    const points=[...added,selected].map(id=>cells[id]);
    const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
    const x=Math.min(...xs),y=Math.min(...ys);
    const dx=Math.max(...xs)-x,dy=Math.max(...ys)-y;
    const w=map.clientWidth,h=map.clientHeight;
    if(x<cx-(w/2-40)/scale||x+dx>cx+(w/2-40)/scale||
       y<cy-(h/2-35)/scale||y+dy>cy+(h/2-45)/scale) {
      cx=x+dx/2;cy=y+dy/2;
      zoom(Math.min(1,(w-90)/(dx||1)/scale,(h-90)/(dy||1)/scale));
    }
  }
  notify(tree.needs.length||tree.detached?'Tree updated · needs remain':'Tree balanced');
}
function replaceEdges(next,fallback,focus=selected,nextHome=home,sequence=order) {
  edits.push({links,selected,home,order,points:[...owned].map(id=>cells[id])});
  order=sequence;
  home=nextHome;
  links=next;
  selected=focus===home || links.flat().includes(focus)?focus:fallback;
  render();
}
function removePoint(id) {
  if(!links.length) return notify('This is your last build point.');
  const remaining=links.filter(([a,b])=>a!==id && b!==id);
  const survivors=new Set(remaining.flat());
  const neighbors=links.filter(edge=>edge.includes(id)).flat().filter(n=>n!==id);
  // Keep visibility anchored to the surviving network.
  // For the last edge the opposite endpoint becomes the sole build point.
  const neighbor=neighbors.find(n=>survivors.has(n));
  const anchor=id!==home?home:neighbor??remaining[0]?.[0]??neighbors[0];
  replaceEdges(remaining,neighbor??anchor,selected,anchor);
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
  if(!closest) for(const edge of tree.rim) {
    const a=cells[edge[0]],b=cells[edge[1]],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy)));
    if(Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy)<Math.min(22,10/scale)) {
      replaceEdges(links.filter(e=>e!==edge),home);
      return notify('Loop cut.');
    }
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
function addPath(path) {
  if(path.length<2) return;
  const next=links.concat(asEdges(path));
  const prior=tree.cycles.length;
  replaceEdges(next,home,path.at(-1));
  if(tree.cycles.length>prior) {health=Math.max(1,health-15);showRisk();}
}
function beginStroke(id,p) {
  drag.path=[owned.has(id)?id:selected];
  drag.used=new Set(links.map(([a,b])=>linkKey(a,b)));
  drag.visited=new Set(drag.path);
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
  if(drag.closed) return;
  const tip=drag.path.at(-1), start=cells[tip];
  const d=distance(start,p);
  if(d<29) return;
  // Hysteresis keeps small hand movements from switching cells.
  let next, best=d-13;
  for(const id of start.neighbors) {
    ensureSite(id);
    if(drag.used.has(linkKey(tip,id))) continue;
    const gap=distance(p,cells[id]);
    if(gap<best && gap<86) {best=gap;next=id;}
  }
  if(next) {extendStroke(next);return;}
  if(d<115) return;
  // Fill gaps in fast pointer strokes.
  let goal,nearest=85;
  const i=Math.floor(p.x/100),j=Math.floor(p.y/100);
  for(let u=i-1;u<=i+1;u++) for(let v=j-1;v<=j+1;v++) {
    const id=siteKey(u,v);
    ensureSite(id);
    const c=cells[id],gap=distance(c,p);
    if(gap<nearest && !drag.visited.has(id)) {goal=id;nearest=gap;}
  }
  if(!goal) return;
  const route=shortestPath(cells,[tip],new Set([goal]),d*2+155,(id,from)=>{
    if(drag.used.has(linkKey(id,from)) || drag.visited.has(id)) return false;
    ensureSite(id);
    return true;
  },q=>.5*Math.abs((q.x-start.x)*(p.y-start.y)-(q.y-start.y)*(p.x-start.x))/d);
  if(route) for(const id of route.slice(1)) if(!extendStroke(id)||drag.closed) break;
}
function trace(p) {
  const dx=p.x-drag.last.x,dy=p.y-drag.last.y;
  const samples=Math.ceil(Math.hypot(dx,dy)/22);
  for(let i=1;i<=samples;i++)
    approach({x:drag.last.x+dx*i/samples,y:drag.last.y+dy*i/samples});
  drag.last=p;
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
  if(!drag.moved) {
    const now=performance.now();
    const again=lastTap&&now-lastTap.time<360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<12;
    const id=drag.id;
    drag=null;
    if(again) {
      const first=lastTap;
      lastTap=null;
      // Fold any first-click edit into the same undo step.
      const n=edits.length;
      if(first.refund!==null&&edits.at(-1)===first.entry) {
        health=first.refund;
        undo();
        first.entry=null;
      }
      balanceTree();
      if(first.entry && edits[n-1]===first.entry && edits.length===n+1) edits.pop();
    } else {
      const n=edits.length,priorHealth=health,priorCycles=tree.cycles.length;
      if(id!=null) choose(id);
      lastTap={refund:tree.cycles.length>priorCycles?priorHealth:null,time:now,x:e.clientX,y:e.clientY,entry:edits.length>n?edits.at(-1):null};
    }
    preview();
    return;
  }
  lastTap=null;
  if(drag.build) {
    trace(worldPoint(e));
    const path=drag.path;
    drag=null;
    addPath(path);
  } else drag=null;
  preview();
};
map.onlostpointercapture=()=>{if(drag){drag=null;draw();}};
map.onpointerleave=()=>preview();
map.onfocusout=()=>preview();
map.onfocusin=e=>{
  if(e.target.dataset.id) {
    const c=cells[e.target.dataset.id];
    if(e.target.matches(':focus-visible')) {cx=c.x;cy=c.y;view();preview(c.id);}
  }
};
map.onkeydown=e=>{
  if(e.key.toLowerCase()==='b') balanceTree();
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
  lastTap=null;
  if(drag || !edits.length) return;
  if(menu.open) menu.close();
  const previous=edits.pop();
  order=previous.order;
  home=previous.home;
  links=previous.links;
  selected=previous.selected;
  for(const p of previous.points) cells[p.id]=p;
  if(previous.priorStage!==undefined) {
    stage=previous.priorStage;
    health=8;
    cycleAge=cycleDelay-2;
  }
  render();
  center();
}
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
