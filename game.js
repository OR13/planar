const $ = selector => document.querySelector(selector);
const map = $('#map'), input = $('#seed');
let cells,links,seed,scale,cx,cy,drag,home,initialScale,game,world;
let following=true;
let paused=false,speed=1,elapsed=0,lastTick=0,signature='';
const names=['White','Black'];
// Keep deterministic game ticks, but give the spectator three times longer
// to watch an engagement. Speed controls still multiply this cadence.
const TICK_MS=1500;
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
  $('#roots').replaceChildren();$('#lanes').title='';
  $('#hubs').replaceChildren();$('#fronts').replaceChildren();
  $('#inspect').textContent='';
  $('#terrain').replaceChildren();$('#wild').replaceChildren();
  terrainKey='';
  // Begin with a visible foothold on both sides.
  game.step();
  center();render();pauseClock();
}
function center() {
  following=true;
  const points=game.sites.filter(s=>s.owner).flatMap(s=>s.members);
  const xs=points.map(c=>c.x),ys=points.map(c=>c.y);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  cx=x+w/2;cy=y+h/2;
  const portrait=(map.clientHeight>map.clientWidth)!==(h>w);
  $('#arena').setAttribute('transform',portrait?`rotate(90 ${cx} ${cy})`:'');
  scale=initialScale=Math.min(map.clientWidth/((portrait?h:w)+1350),map.clientHeight/((portrait?w:h)+1350));
  view();
}
function view() {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
  $('#level').textContent=Number((100*scale/initialScale).toPrecision(3))+'%';
  map.style.setProperty('--unit',Math.max(.65,Math.min(14,1/scale)));
  stream();
}
function zoom(factor,x=0,y=0) {
  if(drag||!(factor>0)) return;
  const old=scale,next=old*factor;
  if(!Number.isFinite(next)||!Number.isFinite(map.clientWidth/next)||cx+1/next===cx) return;
  following=false;scale=next;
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

// Endpoints remain the exact graph sites. Bundles wander around a
// shared centerline, with finer filaments splitting and rejoining it.
function fibers(a,b,resource,key,group=null) {
  const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(len<1) {group?.replaceChildren();return '';}
  const nx=-dy/len,ny=dx/len,rand=randomStream(key);
  const span=Math.min(86,len*.09);
  const segments=Math.max(3,Math.ceil(len/165));
  const bend=(rand()-.5)*span*1.9,phase=rand()*6;
  function at(t,fuzz=0) {
    const offset=Math.sin(t*Math.PI)*(bend+span*.32*Math.sin(9*t+phase)+fuzz);
    return [round(a.x+t*dx+nx*offset),round(a.y+t*dy+ny*offset)];
  }
  function strand(fuzz) {
    let path='M'+at(0),prev=at(0);
    for(let i=1;i<=segments;i++) {
      const point=at(i/segments,(rand()-.5)*fuzz);
      path+='Q'+prev+' '+[round((prev[0]+point[0])/2),round((prev[1]+point[1])/2)];
      prev=point;
    }
    return path+'L'+prev;
  }
  const trunk=strand(0),web=Array.from({length:5},()=>strand(span*1.5)).join('');
  const count=Math.max(1,Math.round(len/85));
  let shapes='';
  for(let i=0;i<count;i++) {
    const [x,y]=at((i+.35+rand()*.3)/count,(rand()-.5)*span*.24);
    shapes+=polygon(x,y,Math.min(10+rand()*5,len*.09),resource.sides,Math.atan2(dy,dx));
  }
  const layers=[['web',web],['vein',trunk],['cargo',shapes],['mist',Array.from({length:3},()=>strand(span*1.1)).join('')],
    ['mist slow',Array.from({length:3},()=>strand(span*1.4)).join('')],['rim',trunk],['flow',trunk]];
  // Keep the animations running as the front advances.
  if(group?.children.length) {
    layers.forEach(([,d],i)=>group.children[i].setAttribute('d',d));
    return;
  }
  const color=`fill="hsl(${resource.hue} 93% 62%)"`;
  const markup=layers.map(([cls,d])=>`<path class="${cls}" ${cls==='cargo'?color:''} d="${d}"/>`).join('');
  if(group) group.innerHTML=markup;
  return markup;
}
// Harvesting leaves a fine branching trace, separate from live supply
// links. Extend the nearest older filament toward each newly spent cell.
function mycelium(s,owner) {
  if(!s.root) {
    s.root=document.createElementNS('http://www.w3.org/2000/svg','g');
    $('#roots').append(s.root);
    s.reach=1;
  }
  s.root.setAttribute('class',owner+(s.left?'':' dry'));
  const reach=Math.min(s.cells.length,1+s.spent);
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
    s.root.insertAdjacentHTML('beforeend',`<path class="lace" d="${d}"/><path class="sap" d="${d}"/>`);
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
      if(outside) center();
    }
    links=game.teams.flatMap(t=>t.edges);
    updateScore();
    $('#trees').innerHTML=game.teams.map(t=>`<g class="${tint(t)}">${t.edges.map(([i,j])=>{
      const a=cells[i],b=cells[j];
      return fibers(a,b,b,i+'/'+j);
    }).join('')}</g>`).join('');
  }
  for(const t of game.teams) {
    const el=$('#team'+t.i);
    el.querySelector('span').textContent=t.held.length+(t.held.length===1?' patch':' patches');
    el.querySelector('i').style.transform='scaleX('+t.stock/100+')';
    el.title=Math.round(t.stock)+' reserve · '+Math.round(t.health)+'% health · '+t.needs.length+' unmet needs';
  }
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
      s.previousSpent=s.spent;
      for(let j=0;j<s.spent;j++) el.children[j].classList.add('spent');
    }
    if(el.getAttribute('class')!==owner) {
      el.setAttribute('class',owner);
      const node=$('#hubs').children[i];
      if(node) node.remove();
      const g=document.createElementNS('http://www.w3.org/2000/svg','g');
      g.setAttribute('transform',`translate(${s.hub.x} ${s.hub.y})`);
      g.setAttribute('class',owner);
      g.innerHTML=(s.owner===null?'':`<circle class="wave"/>`)+
        (s===s.owner?.base?'<rect class="base" transform="rotate(45)"/>':'<circle class="hub"/>')+
        (s.owner?'<circle class="core"/>':'');
      $('#hubs').insertBefore(g,$('#hubs').children[i]??null);
    }
  });
  const group=$('#fronts');
  const used=new Set();
  for(const lane of game.lanes) {
    const a=lane.a.hub,b=lane.b.hub;
    const key=a.id+'/'+b.id;
    let el=group.querySelector('[data-lane="'+key+'"]');
    if(!el) {
      el=document.createElementNS('http://www.w3.org/2000/svg','g');
      el.dataset.lane=key;
      el.innerHTML='<g class="white"></g><g class="black"></g><g class="clash"><circle class="pulse"/><circle class="spark"/></g>';
      group.append(el);
    }
    used.add(el);
    const x=a.x+(b.x-a.x)*lane.pos,y=a.y+(b.y-a.y)*lane.pos;
    fibers(a,{x,y},a,key+'0',el.children[0]);
    fibers(b,{x,y},b,key+'1',el.children[1]);
    el.lastElementChild.style.transform='translate('+x+'px,'+y+'px)';
  }
  for(const el of [...group.children]) if(!used.has(el)) el.remove();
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
      return names[a.owner.i]+' · '+k+' sides vs color '+n+' ('+match+') +'+bonus;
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
  following=false;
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
