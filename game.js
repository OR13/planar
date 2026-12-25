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
let initialScale,world,visible=[],frameKey,radius,tree,order=[],focusCell=null;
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
  if(tree.excess) {
    const trim=document.createElement('button');
    trim.textContent='Trim '+tree.excess;
    trim.title='Right-click a branch to trim it and its descendants';
    trim.onclick=()=>{
      const edge=links.find(([a,b])=>cells[a].center===cells[b].center)??links.at(-1);
      if(edge) {selected=edge[1];center();}
      notify(trim.title);
    };
    box.append(trim);
  }
  for(const {source,key,target} of tree.needs) {
    const row=document.createElement('button');
    const item=key==='hue'?hueName(target.hue):shapeNames[target.sides];
    const requester=key==='hue'?shapeNames[source.sides]:hueName(source.hue);
    row.innerHTML=symbol(key,target);
    row.title=requester+' needs '+item;
    row.setAttribute('aria-label',row.title+'. Locate a match.');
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
  const status=$('#health');
  if(status.dataset.state!==state) status.dataset.state=state;
  const vitals=$('.vitals');
  vitals.title=label+' · '+Math.round(health)+'% health';
  $('#time').textContent=loop||deficit?'Break in '+time+'s':Math.round(health)+'%';
  $('#gauge').style.transform='scaleX('+(loop?Math.max(0,breaking/cycleDelay):health/100)+')';
  vitals.setAttribute('aria-label',vitals.title+(loop||deficit?', break in '+time+' seconds':''));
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
    const remaining=rooted(links.filter(e=>!broken.has(e)),home);
    const lost=links.length-remaining.length;
    replaceEdges(remaining,home);
    edits.at(-1).priorStage=prior;
    notify(lost+' edges lost');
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
// Evaluate fog at cell centers so memory depends on explored terrain,
// independent of the zoomed-out viewport.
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

  const pad=radius+240;
  const lights=[...graph].map(id=>cells[id]);
  if(focusCell) lights.push(focusCell);
  // Long center-to-center links illuminate the corridor between hubs.
  for(const [a,b] of links) {
    const p=cells[a],q=cells[b],steps=Math.ceil(distance(p,q)/600);
    for(let i=1;i<steps;i++) lights.push({x:p.x+(q.x-p.x)*i/steps,y:p.y+(q.y-p.y)*i/steps});
  }
  for(const p of lights) {
    const x0=Math.max(left-160,p.x-pad), x1=Math.min(right+160,p.x+pad);
    const y0=Math.max(top-160,p.y-pad), y1=Math.min(bottom+160,p.y+pad);
    if(x0>x1 || y0>y1) continue;
    for(let x=Math.floor(x0/1500);x<=Math.floor(x1/1500);x++)
      for(let y=Math.floor(y0/1100);y<=Math.floor(y1/1100);y++) include(x,y);
  }
  if(focusCell) retained[focusCell.id]=focusCell;
  cells=retained;
  const segments=[[home,home],...links];
  if(focusCell) segments.push([focusCell.id,focusCell.id]);
  visible=Object.values(cells).filter(c=>{
    if(c.x<left||c.x>right||c.y<top||c.y>bottom) return false;
    let nearest=Infinity;
    for(const [a,b] of segments) {
      nearest=Math.min(nearest,segmentDistance(c,cells[a],cells[b]));
      if(nearest<radius*.25) break;
    }
    c.light=1-.28*Math.min(1,nearest/radius)**2;
    return nearest<=radius;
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

function edgePath([a,b]) {
  return `<line x1="${cells[a].x}" y1="${cells[a].y}" x2="${cells[b].x}" y2="${cells[b].y}"/>`;
}
function segmentDistance(p,a,b) {
  const dx=b.x-a.x,dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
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
  const hubs=new Set(tree.sequence.map(key=>world.patch(key).hub.id));
  $('#nodes').innerHTML=[...owned].map(id=>{
    const p=cells[id];
    return `<circle cx="${p.x}" cy="${p.y}" r="${id===home||hubs.has(id)?6:3.5}" opacity="${tree.reached.has(id)?1:.35}"/>`;
  }).join('');
}
function draw() {
  const connected=new Set(tree.sequence);
  $('#selection').setAttribute('cx',cells[selected].x);
  $('#selection').setAttribute('cy',cells[selected].y);
  for(const c of visible) {
    const mine=owned.has(c.id), claimed=!!c.count&&connected.has(c.center);
    const el=elements.get(c.id);
    el.style.opacity=c.light;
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
    el.classList.toggle('owned',mine);
    el.querySelector('.site').setAttribute('r',c.count?5:2.5);
    el.classList.toggle('claimed',claimed);
    el.classList.toggle('match',!!c.count && tree.needs.some(n=>c[n.key]===n.target[n.key]));
    el.classList.toggle('located',c.id===focusCell?.id);
    el.classList.toggle('target',c.count>0);
    el.setAttribute('tabindex',c.count>0?'0':'-1');
    el.setAttribute('aria-disabled',String(!c.count));
    el.setAttribute('aria-pressed',String(claimed));
  }
  preview();
  $('#undo').disabled=!edits.length;
  $('#score').textContent=`${links.length} edge${links.length===1?'':'s'} · ${tree.claims.size} connected`;
}
// Rebuild the backbone from hubs, preserving exactly the local cells
// left by pruning. Only an explicit double-click expands a patch.
function plan(keys,expand=null) {
  const patches=keys.map(key=>{
    const {hub,members}=world.patch(key);
    const ids=[];
    for(const c of members) if(c===hub||key===expand||owned.has(c.id)) {
      cells[c.id]=c;
      ids.push(c.id);
    }
    return {hub:hub.id,ids};
  });
  return hubTree(cells,home,patches);
}
function choose(key,expand=false) {
  if(!key) return;
  const tip=world.patch(key).hub.id;
  const keys=order.includes(key)?order:[...order,key];
  if(!owned.has(tip)||expand) {
    const edges=plan(keys,expand?key:null);
    if(edges.length!==links.length||!owned.has(tip)) replaceEdges(edges,home,tip,home,keys);
    if(expand) fit([...owned].filter(id=>cells[id].center===key));
    else if(Math.abs(cells[tip].x-cx)*scale>map.clientWidth/2-15||
            Math.abs(cells[tip].y-cy)*scale>map.clientHeight/2-15) fit([home,tip]);
  } else {
    selected=tip;
    draw();
  }
}
function view() {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  stream();
  const percent=100*scale/initialScale;
  $('#level').textContent=(percent<1||percent>=10000?Number(percent.toPrecision(2)):Math.round(percent))+'%';
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
}
function center() {focusCell=null;frameKey=null;const p=cells[selected];cx=p.x;cy=p.y;view();}
function zoom(factor,x=0,y=0) {
  if(drag) return;
  preview();
  const old=scale;
  if(!(factor>0)||!Number.isFinite(factor)) return;
  const next=scale*factor;
  if(!Number.isFinite(next)||!Number.isFinite(map.clientWidth/next)||cx+1/next===cx) return;
  scale=next;
  radius=Math.max(radius,870+145*Math.sqrt(Math.max(0,Math.log2(initialScale/scale)*8)));
  cx+=x*(1/old-1/scale); cy+=y*(1/old-1/scale);
  view();
}
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
let hovered=null,cutPreview=null;
function preview(id,cut=null) {
  if(cut!==cutPreview) {
    cutPreview=cut;
    const lost=new Set(cut?[cut[1]]:[]);
    const marked=[];
    for(const edge of links) {
      if(lost.has(edge[0])) lost.add(edge[1]);
      if(lost.has(edge[1])) marked.push(edge);
    }
    $('#trim').innerHTML=marked.map(edgePath).join('');
  }
  if(cut) id=null;
  const patch=cells[id]?.count?cells[id].center:null;
  if(patch===hovered) return;
  hovered=patch;
  const group=$('#preview');
  group.replaceChildren();
  for(const el of map.querySelectorAll('.hovered')) el.classList.remove('hovered');
  if(patch===null) return;
  for(const c of visible) if(c.center===patch) elements.get(c.id).classList.add('hovered');
  const tip=world.patch(patch).hub;
  const existing=new Set(links.map(e=>linkKey(...e)));
  const added=owned.has(tip.id)?[]:plan([...order,patch]).filter(e=>!existing.has(linkKey(...e)));
  group.innerHTML=added.map(edgePath).join('')+
    `<circle cx="${tip.x}" cy="${tip.y}" r="9"/>`;
}
function fit(added) {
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
}
function balanceTree() {
  const sequence=[...order];
  let needs=tree.needs;
  for(let count=0;count<8;count++) {
    const candidates=needs.map(n=>n.target);
    if(!sequence.length) {
      for(let x=-1;x<=1;x++) for(let y=-1;y<=1;y++)
        for(const c of world.chunk(x,y)) if(c.count) candidates.push(c);
    }
    const hubs=[cells[home],...sequence.map(k=>world.patch(k).hub)];
    const cost=c=>Math.min(...hubs.map(h=>distance(h,c)));
    const target=candidates.filter(c=>!sequence.includes(c.center)).sort((a,b)=>cost(a)-cost(b))[0];
    if(!target) break;
    sequence.push(target.center);
    const claims=new Map(sequence.map(k=>[k,world.patch(k).hub]));
    needs=balanceNeeds(claims,sequence,partners).needs;
  }
  if(sequence.length===order.length) return notify(tree.excess?'Right-click a branch to trim.':'No new matches needed.');
  const edges=plan(sequence);
  const added=edges.flat().filter(id=>!owned.has(id));
  replaceEdges(edges,home,selected,home,sequence);
  fit(added);
  notify(tree.needs.length||tree.excess?'Tree updated · needs remain':'Tree balanced');
}
function replaceEdges(next,fallback,focus=selected,nextHome=home,sequence=order) {
  edits.push({links,selected,home,order,points:[...owned].map(id=>cells[id])});
  order=sequence;
  home=nextHome;
  links=next;
  selected=focus===home || links.flat().includes(focus)?focus:fallback;
  render();
}
function cutAt(p) {
  let cut=null,best=Math.min(30,10/scale);
  // Each non-root node has exactly one incoming edge.
  for(const edge of links) {
    const d=distance(p,cells[edge[1]]);
    if(d<best) {cut=edge;best=d;}
  }
  if(!cut && distance(p,cells[home])>best) for(const edge of links) {
    const d=segmentDistance(p,cells[edge[0]],cells[edge[1]]);
    if(d<best) {cut=edge;best=d;}
  }
  return cut;
}
map.oncontextmenu=e=>{
  e.preventDefault();
  if(drag) return;
  lastTap=null;
  const cut=cutAt(worldPoint(e));
  if(!cut) return;
  const remaining=rooted(links.filter(e=>e!==cut),home);
  replaceEdges(remaining,cut[0]);
};
function worldPoint(e) {
  return new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse());
}
map.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||e.ctrlKey) return;
  preview();
  const id=e.target.closest('[data-id]')?.dataset.id;
  drag={x:e.clientX,y:e.clientY,cx,cy,key:cells[id]?.center};
  map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
  if(!e.isPrimary) return;
  if(!drag) {preview(e.target.closest('[data-id]')?.dataset.id,cutAt(worldPoint(e)));return;}
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.moved && Math.hypot(dx,dy)<=5) return;
  drag.moved=true;
  cx=drag.cx-dx/scale;
  cy=drag.cy-dy/scale;
  view();
};
map.onpointerup=e=>{
  if(!e.isPrimary||!drag) return;
  if(!drag.moved) {
    const now=performance.now();
    const again=lastTap&&now-lastTap.time<360&&Math.hypot(lastTap.x-e.clientX,lastTap.y-e.clientY)<12;
    const key=drag.key;
    drag=null;
    if(again) {
      const first=lastTap;
      lastTap=null;
      // Fold any first-click edit into the same undo step.
      const n=edits.length;
      if(first.key) choose(first.key,true);
      else balanceTree();
      if(first.entry && edits[n-1]===first.entry && edits.length===n+1) edits.pop();
    } else {
      const n=edits.length;
      choose(key);
      lastTap={key,time:now,x:e.clientX,y:e.clientY,entry:edits.length>n?edits.at(-1):null};
    }
    preview();
    return;
  }
  lastTap=null;
  drag=null;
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
    e.preventDefault();choose(cells[e.target.dataset.id]?.center,e.shiftKey);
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

// A second finger cancels the pan before the pinch changes the camera.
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
