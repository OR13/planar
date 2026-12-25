const $ = selector => document.querySelector(selector);
const map = $('#map'), input = $('#seed');
let cells,links,seed,scale,cx,cy,drag,home,initialScale,game,world;
let following=true,portrait=false;
const cameraView={};
let paused=false,speed=1,elapsed=0,lastTick=0,signature='',balanceShare=.5;
const names=['White','Black'];
// Keep deterministic game ticks, but give the spectator three times longer
// to watch an engagement. Speed controls still multiply this cadence.
const TICK_MS=1500;
const menu=$('dialog');
const svgNS='http://www.w3.org/2000/svg';
const svgNode=tag=>document.createElementNS(svgNS,tag);
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const animations=new Map(),treeViews=new Map(),frontViews=new Map();
let presentationTime=0,lastFrame=performance.now(),clipId=0;
// The simulation advances in fixed ticks. Only the presentation clock
// interpolates, respecting pause, menu, tab visibility and speed.
function animateView(key,duration,update,finish=()=>{},delay=0) {
  if(reducedMotion.matches) {update(1);finish();return;}
  animations.set(key,{start:presentationTime+delay,duration,update,finish});
  update(0);
}
function advancePresentation(now) {
  const delta=Math.min(50,Math.max(0,now-lastFrame));
  lastFrame=now;
  if(!paused&&!menu.open&&!document.hidden) {
    presentationTime+=delta*speed;
    for(const [key,a] of animations) {
      const t=Math.max(0,Math.min(1,(presentationTime-a.start)/a.duration));
      a.update(t*t*(3-2*t));
      if(t===1) {animations.delete(key);a.finish();}
    }
  }
  requestAnimationFrame(advancePresentation);
}
requestAnimationFrame(advancePresentation);
function settlePresentation() {
  for(const [key,a] of animations) {animations.delete(key);a.update(1);a.finish();}
}
function clipAlong(el,a,b,padding=160) {
  const len=Math.hypot(b.x-a.x,b.y-a.y),id='growth-'+(++clipId);
  const clip=svgNode('clipPath'),rect=svgNode('rect');
  clip.id=id;clip.setAttribute('clipPathUnits','userSpaceOnUse');
  rect.setAttribute('x',-padding);rect.setAttribute('y',-padding);
  rect.setAttribute('height',padding*2);
  rect.setAttribute('transform','translate('+a.x+' '+a.y+') rotate('+Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI+')');
  clip.append(rect);$('#growthClips').append(clip);el.setAttribute('clip-path','url(#'+id+')');
  const set=p=>rect.setAttribute('width',p<=0?0:padding+len*p+(p>=1?padding:0));
  set(0);
  return {rect,set,dispose(){el.removeAttribute('clip-path');clip.remove();}};
}
function grow(el,a,b,duration,delay=0) {
  const clip=clipAlong(el,a,b,220);
  el.growthClip=clip;
  animateView(el,duration,clip.set,()=>{clip.dispose();delete el.growthClip;},delay);
}
function retire(el,cleanup=()=>{}) {
  // Keep the previously drawn portion while its particles fade. Never
  // restart all the other links just because one branch was pruned.
  animateView(el,300,t=>el.style.opacity=1-t,()=>{
    el.growthClip?.dispose();cleanup();el.remove();
  });
}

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
const shapeNames=['','','','Triangle','Square','Pentagon','Hexagon','Heptagon'];
const hueNames=['Red','Vermilion','Orange','Amber','Yellow','Lime','Chartreuse','Leaf','Green','Mint','Jade','Turquoise',
  'Cyan','Sky','Azure','Cobalt','Blue','Indigo','Violet','Purple','Magenta','Pink','Rose','Crimson'];
function hueName(h) {return hueNames[Math.round(h/15)%24]+(h%15?' '+h+'°':'');}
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
  // Invisible hit area: the underlying Voronoi geometry remains available
  // for picking and simulation but is never painted, even when hovered.
  return `<g style="--h:${c.hue};--fade:${c.fade};--height:${c.height||0}">
    <polygon class="zone" points="${poly}"/>
    <path class="glyphs" d="${glyphs(c)}"/></g>`;
}

function load(name) {
  try { world=createWorld(name); }
  catch(err) { input.setCustomValidity(err.message);input.reportValidity();return; }
  seed=input.value=name;
  input.setCustomValidity('');
  if(menu.open) menu.close();
  const url=new URL(location.href);
  url.searchParams.set('seed',seed);
  history.replaceState(null,'',url);
  game=createBattle(world,seed);
  cells=game.points; home=game.teams[0].base.id;
  drag=null;inspected=null;signature='';elapsed=0;paused=false;
  animations.clear();treeViews.clear();frontViews.clear();presentationTime=0;
  $('#growthClips').replaceChildren();$('#trees').replaceChildren();balanceShare=.5;
  $('#roots').replaceChildren();$('#lanes').title='';
  $('#hubs').replaceChildren();$('#fronts').replaceChildren();
  $('#inspect').textContent='';
  $('#terrain').replaceChildren();$('#wild').replaceChildren();
  terrainKey='';
  // Begin with a visible foothold on both sides.
  game.step();
  center();render();pauseClock();
}
function fittedView(keepOrientation=false) {
  const points=game.sites.filter(s=>s.owner).flatMap(s=>s.members);
  const xs=points.map(c=>c.x),ys=points.map(c=>c.y);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const rotated=keepOrientation?portrait:(map.clientHeight>map.clientWidth)!==(h>w);
  return {cx:x+w/2,cy:y+h/2,portrait:rotated,
    scale:Math.min(map.clientWidth/((rotated?h:w)+1350),map.clientHeight/((rotated?w:h)+1350))};
}
function setCamera(target,loadTerrain=true) {
  cx=target.cx;cy=target.cy;scale=target.scale;portrait=target.portrait;
  $('#arena').setAttribute('transform',portrait?`rotate(90 ${cx} ${cy})`:'');
  view(loadTerrain);
}
function center() {
  following=true;animations.delete(cameraView);
  const target=fittedView();
  initialScale=target.scale;setCamera(target);
}
function followGrowth() {
  const from={cx,cy,scale,portrait},target=fittedView(true);
  // Avoid snapping or rotating the whole field when a new colony tip
  // extends beyond the view. Manual Fit still takes effect immediately.
  animateView(cameraView,TICK_MS*.82,t=>setCamera({
    cx:from.cx+(target.cx-from.cx)*t,cy:from.cy+(target.cy-from.cy)*t,
    scale:from.scale+(target.scale-from.scale)*t,portrait:target.portrait
  },false),()=>{initialScale=target.scale;setCamera(target);});
}
function view(loadTerrain=true) {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
  $('#level').textContent=Number((100*scale/initialScale).toPrecision(3))+'%';
  map.style.setProperty('--unit',Math.max(.65,Math.min(14,1/scale)));
  if(loadTerrain) stream();
}
function zoom(factor,x=0,y=0) {
  if(drag||!(factor>0)) return;
  const old=scale,next=old*factor;
  if(!Number.isFinite(next)||!Number.isFinite(map.clientWidth/next)||cx+1/next===cx) return;
  following=false;animations.delete(cameraView);scale=next;
  cx+=x*(1/old-1/scale);cy+=y*(1/old-1/scale);view();
}
let terrainKey='';
const round=n=>Math.round(n*10)/10;
function polygon(x,y,r,n,angle=0) {
  let d='';
  for(let i=0;i<n;i++) {
    const a=angle+i*2*Math.PI/n;
    d+=(i?'L':'M')+round(x+r*Math.cos(a))+','+round(y+r*Math.sin(a));
  }
  return d+'Z';
}
// The spectator loads independent view chunks, never AI discoveries.
function stream() {
  const inv=$('#arena').getScreenCTM().inverse(),box=map.getBoundingClientRect();
  const a=new DOMPoint(box.left,box.top).matrixTransform(inv);
  const b=new DOMPoint(box.right,box.bottom).matrixTransform(inv);
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2,w=Math.abs(a.x-b.x),h=Math.abs(a.y-b.y);
  if(!Number.isFinite(w+h+x+y)) return;
  const l=Math.floor((x-w/2-140)/1500),r=Math.floor((x+w/2+140)/1500);
  const t=Math.floor((y-h/2-140)/1100),u=Math.floor((y+h/2+140)/1100);
  const key=[l,r,t,u,game.sites.length].join('/');
  if(key===terrainKey) return;
  terrainKey=key;
  const wild=$('#wild');
  if((r-l+1)*(u-t+1)>48) {
    wild.innerHTML=world.overview(x,y,w*1.4,h*1.4).filter(c=>!game.byKey.has(c.key)).map(c=>
      `<path fill="hsl(${c.hue} 75% 55%)" d="${polygon(c.x,c.y,38*c.stride,c.sides)}"/>`).join('');
    return;
  }
  const needed=new Set();
  for(let i=0;i<=r-l;i++) for(let j=0;j<=u-t;j++) needed.add([l+i,t+j].join(','));
  for(const child of [...wild.children]) {
    if(!needed.delete(child.dataset.key)) child.remove();
    else for(const part of [...child.children]) if(game.byKey.has(part.dataset.key)) part.remove();
  }
  const add=()=>{
    if(key!==terrainKey||!needed.size) return;
    const id=needed.values().next().value;needed.delete(id);
    const chunks=world.chunk(...id.split(',').map(Number));
    const available=chunks.filter(c=>c.count&&!game.byKey.has(c.center));
    wild.insertAdjacentHTML('beforeend',`<g data-key="${id}">${available.map(c=>`<g data-key="${c.center}">${cluster(c)}</g>`).join('')}</g>`);
    if(needed.size) requestAnimationFrame(add);
  };
  requestAnimationFrame(add);
}
function tint(t) {return t?t.i?'black':'white':'neutral';}

// Both ends of a contest use the same organic centerline, traced in
// opposite directions. The contact spark follows that actual curve.
function centerline(a,b,key) {
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
  const nx=-dy/len,ny=dx/len,rand=randomStream(key);
  const amp=Math.min(115,len*.13);
  const bend=(rand()-.5)*amp*1.6,phase=rand()*Math.PI*2;
  return t=>{
    const offset=Math.sin(Math.PI*t)*(bend+amp*.6*Math.sin(t*Math.PI*2+phase)+amp*.2*Math.sin(t*Math.PI*4-phase));
    return [a.x+dx*t+nx*offset,a.y+dy*t+ny*offset];
  };
}
function configureParticles(el,profile) {
  el.dataset.profile=profile.name;
  el.dataset.color=profile.color;
  el.dataset.bonus=profile.bonus;
  el.style.setProperty('--flow-pattern',profile.dashes.join(' '));
  el.style.setProperty('--flow-offset',-profile.cycle+'px');
  el.style.setProperty('--flow-seconds',profile.seconds+'s');
  el.style.setProperty('--mist-seconds',profile.seconds*1.36+'s');
  el.style.setProperty('--particle-size',profile.size);
}
function fibers(a,b,key,profile,curve=centerline(a,b,key)) {
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<1) return '';
  const nx=-dy/len,ny=dx/len,rand=randomStream(key+'particles');
  const span=Math.min(108,len*.115)*profile.spread;
  const segments=Math.max(5,Math.ceil(len/82));
  function strand(fuzz) {
    const phase=rand()*Math.PI*2,lean=(rand()-.5)*fuzz;
    function at(t) {
      const [x,y]=curve(t);
      const offset=Math.sin(Math.PI*t)*(lean+fuzz*.25*Math.sin(t*11+phase));
      return [round(x+nx*offset),round(y+ny*offset)];
    }
    let path='M'+at(0),prev=at(0);
    for(let i=1;i<=segments;i++) {
      const point=at(i/segments);
      path+='Q'+prev+' '+[round((prev[0]+point[0])/2),round((prev[1]+point[1])/2)];
      prev=point;
    }
    return path+'L'+prev;
  }
  const trunk=strand(0);
  const web=Array.from({length:profile.filaments},()=>strand(span*1.5)).join('');
  const mist=Array.from({length:Math.ceil(profile.filaments/2)},()=>strand(span*1.2)).join('');
  const mistSlow=Array.from({length:Math.floor(profile.filaments/2)},()=>strand(span*1.55)).join('');
  const layers=[['web',web],['vein',trunk],['mist',mist],['mist slow',mistSlow],['rim',trunk],['flow',trunk]];
  // Resource polygons are rendered only by cluster()/stream(), never
  // inside the network. Every path uses its team's grayscale particles.
  return layers.map(([cls,d])=>`<path class="${cls}" d="${d}"/>`).join('');
}
function impactParticles(key) {
  const r=randomStream(key+'impact');
  return Array.from({length:8},(_,i)=>{
    const a=r()*Math.PI*2,dist=4+r()*10;
    return `<circle class="impact ${i%2?'black':'white'}" style="--impact-x:${(Math.cos(a)*dist).toFixed(2)};--impact-y:${(Math.sin(a)*dist).toFixed(2)};--impact-delay:${(-r()*1.6).toFixed(2)}s"/>`;
  }).join('');
}
// Stable per-link groups prevent the animation phase from resetting each
// time a different edge is created, captured or pruned.
function syncTrees() {
  const wanted=new Set();
  for(const t of game.teams) for(const [i,j] of t.edges) {
    const key=t.i+':'+i+'/'+j;wanted.add(key);
    if(treeViews.has(key)) continue;
    const el=svgNode('g');el.setAttribute('class',tint(t));el.dataset.tree=key;
    const a=cells[i],b=cells[j],profile=particleProfile(b);
    configureParticles(el,profile);el.innerHTML=fibers(a,b,i+'/'+j,profile);
    $('#trees').append(el);treeViews.set(key,el);
    grow(el,a,b,TICK_MS*.9);
  }
  for(const [key,el] of treeViews) if(!wanted.has(key)) {
    treeViews.delete(key);retire(el);
  }
}
function syncFronts() {
  const wanted=new Set();
  for(const lane of game.lanes) {
    const a=lane.a.hub,b=lane.b.hub,key=a.id+'/'+b.id;wanted.add(key);
    let view=frontViews.get(key);
    if(!view) {
      const el=svgNode('g');el.dataset.lane=key;
      el.innerHTML='<g class="white"></g><g class="black"></g><g class="clash"><circle class="spark"/>'+impactParticles(key)+'</g>';
      $('#fronts').append(el);
      const curve=centerline(a,b,key),p=particleProfile(a,affinity(a,b),true),q=particleProfile(b,affinity(b,a),true);
      configureParticles(el.children[0],p);configureParticles(el.children[1],q);
      el.children[0].innerHTML=fibers(a,b,key+'0',p,curve);
      el.children[1].innerHTML=fibers(b,a,key+'1',q,t=>curve(1-t));
      const clips=[clipAlong(el.children[0],a,b,300),clipAlong(el.children[1],b,a,300)];
      view={el,clips,pos:lane.pos,target:lane.pos,growth:0};
      view.draw=pos=>{
        view.pos=pos;clips[0].set(pos*view.growth);clips[1].set((1-pos)*view.growth);
        el.lastElementChild.style.opacity=view.growth**3;
        el.lastElementChild.setAttribute('transform','translate('+curve(pos).join(' ')+')');
      };
      frontViews.set(key,view);
      view.draw(lane.pos);
      // A newly created contested edge grows into view, rather than
      // replacing existing supply lines with a sudden full-length path.
      animateView(el,TICK_MS*.85,t=>{view.growth=t;view.draw(view.pos);});
    } else if(view.target!==lane.pos) {
      const start=view.pos;view.target=lane.pos;
      animateView(view,TICK_MS*.9,t=>view.draw(start+(view.target-start)*t));
    }
  }
  for(const [key,view] of frontViews) if(!wanted.has(key)) {
    frontViews.delete(key);animations.delete(view);
    retire(view.el,()=>view.clips.forEach(c=>c.dispose()));
  }
}
// Harvesting leaves a fine branching trace, separate from live supply
// links. Extend the nearest older filament toward each newly spent cell.
function mycelium(s,owner) {
  if(!s.root) {
    s.root=document.createElementNS('http://www.w3.org/2000/svg','g');
    $('#roots').append(s.root);
    s.reach=1;
  }
  const dry=!s.left;
  s.root.setAttribute('class',owner+(dry?' dry':''));
  if(dry&&!s.wasDry) {
    animateView(s.root,TICK_MS*.7,t=>s.root.style.opacity=1-.73*t,()=>s.root.style.removeProperty('opacity'));
  }
  s.wasDry=dry;
  const reach=Math.min(s.cells.length,1+s.spent);
  const begin=s.reach,batch=Math.max(1,reach-begin);
  for(;s.reach<reach;s.reach++) {
    const b=s.cells[s.reach];
    const a=s.cells.slice(0,s.reach).reduce((p,q)=>distance(p,b)<distance(q,b)?p:q);
    const rand=randomStream(seed+'root'+b.id);
    let d='';
    for(let n=0;n<5;n++) {
      const x=(a.x+b.x)/2+(rand()-.5)*94,y=(a.y+b.y)/2+(rand()-.5)*94;
      d+='M'+a.x+','+a.y+'Q'+x+','+y+' '+b.x+','+b.y;
      const bud=b.poly[Math.floor(rand()*b.poly.length)];
      d+='Q'+(b.x+rand()*28-14)+','+(b.y+rand()*28-14)+' '+bud.join(',');
    }
    const el=svgNode('g');el.dataset.root=b.id;
    el.innerHTML=`<path class="lace" d="${d}"/><path class="sap" d="${d}"/>`;
    s.root.append(el);
    grow(el,a,b,TICK_MS*.72,(s.reach-begin)/batch*TICK_MS*.2);
  }
}
function render() {
  const next=game.teams.map(t=>t.edges.map(e=>e.join('/')).join(';')).join('|');
  if(signature!==next) {
    signature=next;
    // Expand the opening frame only until the viewer takes the camera.
    if(following) {
      const inv=map.getScreenCTM().inverse(),matrix=inv.multiply($('#arena').getScreenCTM());
      const outside=game.sites.some(s=>{
        if(!s.owner) return false;
        const p=new DOMPoint(s.hub.x,s.hub.y).matrixTransform(matrix);
        return Math.abs(p.x-cx)*scale>map.clientWidth/2-20||Math.abs(p.y-cy)*scale>map.clientHeight/2-20;
      });
      if(outside) followGrowth();
    }
    links=game.teams.flatMap(t=>t.edges);
    updateScore();
    syncTrees();
  }
  const [white,black]=game.teams;
  const total=white.stock+black.stock;
  const share=game.winner?(game.winner.i===0?1:0):total?white.stock/total:.5;
  const bar=$('#balance-white'),start=balanceShare;
  animateView(bar,TICK_MS*.55,t=>{
    balanceShare=start+(share-start)*t;bar.style.width=(100*balanceShare)+'%';
  });
  $('#status').setAttribute('aria-valuenow',Math.round(100*share));
  $('#status').setAttribute('aria-valuetext',game.winner?names[game.winner.i]+' wins':`White ${Math.round(white.stock)} reserves; Black ${Math.round(black.stock)} reserves`);
  $('#lanes').textContent=game.winner?names[game.winner.i]+' wins':game.lanes.length?game.lanes.length+(game.lanes.length===1?' lane':' lanes'):'Expanding';
  sound?.tension(Math.min(1,game.lanes.length/10));
  if(game.winner) {
    paused=true;pauseClock();
    $('#pause').textContent='Replay';
    $('#lanes').title=game.reason;
  }
  if($('#terrain').children.length!==game.sites.length) {
    const start=$('#terrain').children.length;
    $('#terrain').insertAdjacentHTML('beforeend',game.sites.slice(start).map((s,i)=>
      `<g data-patch="${i+start}">${s.cells.map(cluster).join('')}</g>`).join(''));
    stream();
  }
  game.sites.forEach((s,i)=>{
    const owner=tint(s.owner),el=$('#terrain').children[i];
    if(s.spent) mycelium(s,owner);
    if(s.previousSpent!==s.spent) {
      const start=s.previousSpent??0;
      s.previousSpent=s.spent;
      for(let j=start;j<s.spent;j++) {
        const cell=el.children[j];cell.classList.add('spent');
        animateView(cell,TICK_MS*.7,t=>{
          cell.style.opacity=1-.87*t;
        },()=>cell.style.removeProperty('opacity'));
      }
    }
    if(el.getAttribute('class')!==owner) {
      el.setAttribute('class',owner);
      const node=$('#hubs').children[i];
      if(node) node.remove();
      const g=document.createElementNS('http://www.w3.org/2000/svg','g');
      g.setAttribute('transform',`translate(${s.hub.x} ${s.hub.y})`);
      g.setAttribute('class',owner);
      g.innerHTML=(s.owner===null?'':`<circle class="wave"/>`)+
        (s===s.owner?.base?'<circle class="base"/>':'<circle class="hub"/>')+
        (s.owner?'<circle class="core"/>':'');
      $('#hubs').insertBefore(g,$('#hubs').children[i]??null);
    }
  });
  syncFronts();
  if(game.winner) settlePresentation();
  $('#score').textContent=(game.winner?names[game.winner.i]+' wins · '+game.reason+' · ':'')+game.captures+' captures · '+Math.floor(game.tick*TICK_MS/1000)+' seconds';
  $('#stats').textContent=game.teams.map(t=>names[t.i]+' · '+Math.round(t.stock)+' reserve · '+Math.round(t.health)+'% health · '+t.edges.length+'/12 links · '+t.needs.length+' unmet').join('\n');
  inspect();
}
let inspected=null;
function inspect() {
  const lane=game.lanes.find(l=>l.a.id+'/'+l.b.id===inspected);
  if(lane) {
    const detail=(a,b)=>{
      const n=colorNumber(b.hub.hue),k=a.hub.sides;
      const bonus=affinity(a.hub,b.hub);
      const match=bonus===0?'coprime':bonus===1.05?'divides':'shared factor';
      return names[a.owner.i]+' · '+particleProfile(a.hub,bonus,true).name+' · '+k+' sides vs color '+n+' ('+match+') +'+bonus;
    };
    $('#inspect').textContent=detail(lane.a,lane.b)+'\n'+detail(lane.b,lane.a);
    return;
  }
  const s=game.sites[inspected];
  $('#inspect').textContent=s?[s.owner?names[s.owner.i]:'Neutral',hueName(s.hub.hue),shapeNames[s.hub.sides],s.hub.tier,
    'Color '+colorNumber(s.hub.hue),s.left?Math.ceil(s.left)+' left':'Exhausted'].join(' · '):'';
}
function pauseClock() {
  lastTick=performance.now();
  $('#pause').textContent=game?.winner?'Replay':paused?'Play':'Pause';
  map.classList.toggle('paused',paused||menu.open||document.hidden);
}
function tick() {
  const now=performance.now();
  if(!document.hidden&&!paused&&!menu.open) elapsed+=Math.min(1000,now-lastTick)*speed;
  lastTick=now;
  if(elapsed>=TICK_MS) {
    while(elapsed>=TICK_MS) {game.step();elapsed-=TICK_MS;}
    render();
  }
}
setInterval(tick,50);
document.addEventListener('visibilitychange',pauseClock);
$('#pause').onclick=()=>{if(game.winner) return load(seed);paused=!paused;pauseClock();};
$('#speed').onclick=()=>{
  speed=speed===4?1:speed*2;
  $('#speed').textContent=speed+'×';map.style.setProperty('--speed',speed);
};
map.onwheel=e=>{
  e.preventDefault();
  const box=map.getBoundingClientRect();
  zoom(Math.exp(-e.deltaY*.002),e.clientX-box.left-box.width/2,e.clientY-box.top-box.height/2);
};
map.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0) return;
  inspected=null;inspect();
  drag={x:e.clientX,y:e.clientY,cx,cy};
  map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
  if(!drag) {
    const index=e.target.closest('[data-lane]')?.dataset.lane??e.target.closest('[data-patch]')?.dataset.patch;
    if(inspected!==index) {inspected=index;inspect();}
    return;
  }
  following=false;animations.delete(cameraView);
  cx=drag.cx-(e.clientX-drag.x)/scale;
  cy=drag.cy-(e.clientY-drag.y)/scale;
  view();
};
map.onpointerup=map.onlostpointercapture=()=>drag=null;
map.onpointerleave=()=>{inspected=null;inspect();};
map.oncontextmenu=e=>e.preventDefault();
map.onkeydown=e=>{
  if(e.key==='+'||e.key==='=') zoom(1.3);
  if(e.key==='-') zoom(1/1.3);
};
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&!game.winner&&!menu.open&&!e.repeat&&!e.target.closest('button')) {
    e.preventDefault();$('#pause').click();
  }
});
$('#zoomIn').onclick=()=>zoom(1.3);
$('#center').onclick=center;
$('#zoomOut').onclick=()=>zoom(1/1.3);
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
window.onresize=()=>{if(following) center();else view();};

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
