const $ = selector => document.querySelector(selector);
const map = $('#map'), input = $('#seed');
let cells,links,seed,scale,cx,cy,drag,home,initialScale,game,world;
let paused=false,speed=1,elapsed=0,lastTick=0,signature='';
const names=['Frost','Ember'];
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
  const clip='ridge'+c.i+'_'+c.j;
  const contours=c.count?`<clipPath id="${clip}"><polygon points="${poly}"/></clipPath>
    <path class="contours" clip-path="url(#${clip})" d="${c.contours??=world.contours(c)}"/>`:'';
  return `<g style="--h:${c.hue};--fade:${c.fade};--height:${c.height||0}">
    <polygon class="zone" points="${poly}"/>${contours}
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
  $('#hubs').replaceChildren();$('#fronts').replaceChildren();
  $('#inspect').textContent='';
  $('#terrain').innerHTML=game.sites.map((s,i)=>`<g data-patch="${i}">${s.members.map(cluster).join('')}</g>`).join('');
  // Begin with a visible foothold on both sides.
  for(let i=0;i<5;i++) game.step();
  center();render();pauseClock();
}
function center() {
  const points=Object.values(cells);
  const xs=points.map(c=>c.x),ys=points.map(c=>c.y);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  cx=x+w/2;cy=y+h/2;
  const portrait=map.clientHeight>map.clientWidth;
  $('#arena').setAttribute('transform',portrait?`rotate(90 ${cx} ${cy})`:'');
  scale=initialScale=Math.min(map.clientWidth/((portrait?h:w)+480),map.clientHeight/((portrait?w:h)+480));
  view();
}
function view() {
  const w=map.clientWidth/scale,h=map.clientHeight/scale;
  map.setAttribute('viewBox',`${cx-w/2} ${cy-h/2} ${w} ${h}`);
  $('#level').textContent=Number((100*scale/initialScale).toPrecision(3))+'%';
  map.style.setProperty('--unit',Math.max(.65,Math.min(14,1/scale)));
}
function zoom(factor,x=0,y=0) {
  if(drag||!(factor>0)) return;
  const old=scale,next=old*factor;
  if(!Number.isFinite(next)||!Number.isFinite(map.clientWidth/next)||cx+1/next===cx) return;
  scale=next;
  cx+=x*(1/old-1/scale);cy+=y*(1/old-1/scale);view();
}
function line(a,b,cls) {
  return `<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>`;
}
function tint(t) {return t?t.i?'ember':'ice':'neutral';}
function render() {
  const next=game.teams.map(t=>t.edges.map(e=>e.join('/')).join(';')).join('|');
  if(signature!==next) {
    signature=next;
    links=game.teams.flatMap(t=>t.edges);
    updateScore();
    $('#trees').innerHTML=game.teams.map(t=>`<g class="${tint(t)}">${t.edges.map(([i,j])=>{
      const a=cells[i],b=cells[j];
      return a.center===b.center?line(a,b,'twig')+`<circle cx="${b.x}" cy="${b.y}" class="bud"/>`:
        line(a,b,'supply')+line(a,b,'flow');
    }).join('')}</g>`).join('');
  }
  for(const t of game.teams) {
    const el=$('#team'+t.i);
    el.querySelector('span').textContent=t.held.length+(t.held.length===1?' patch':' patches');
    el.querySelector('i').style.transform='scaleX('+t.stock/100+')';
    el.title=Math.round(t.stock)+' reserve · '+Math.round(t.health)+'% health · '+t.needs.length+' unmet needs';
  }
  $('#lanes').textContent=game.lanes.length?game.lanes.length+(game.lanes.length===1?' lane':' lanes'):'Expanding';
  sound?.tension(Math.min(1,game.lanes.length/10));
  game.sites.forEach((s,i)=>{
    const owner=tint(s.owner),el=$('#terrain').children[i];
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
      el.innerHTML=line(a,b,'bed')+line(a,b,'attack ice')+line(b,a,'attack ember')+
        '<g class="clash"><circle class="pulse"/><circle class="spark"/></g>';
      group.append(el);
    }
    used.add(el);
    const x=a.x+(b.x-a.x)*lane.pos,y=a.y+(b.y-a.y)*lane.pos;
    for(const l of el.querySelectorAll('.attack')) {
      l.setAttribute('x2',x);l.setAttribute('y2',y);
    }
    el.lastElementChild.style.transform='translate('+x+'px,'+y+'px)';
  }
  for(const el of [...group.children]) if(!used.has(el)) el.remove();
  $('#score').textContent=game.captures+' captures · '+Math.floor(game.tick/2)+' seconds';
  $('#stats').textContent=game.teams.map(t=>names[t.i]+' · '+Math.round(t.stock)+' reserve · '+Math.round(t.health)+'% health · '+t.edges.length+'/12 links · '+t.needs.length+' unmet').join('\n');
  inspect();
}
let inspected=null;
function inspect() {
  const s=game.sites[inspected];
  $('#inspect').textContent=s?[s.owner?names[s.owner.i]:'Neutral',hueName(s.hub.hue),shapeNames[s.hub.sides],s.hub.tier,
    '+'+s.yield.toFixed(1)+'/s'].join(' · '):'';
}
function pauseClock() {
  lastTick=performance.now();
  $('#pause').textContent=paused?'Play':'Pause';
  map.classList.toggle('paused',paused||menu.open||document.hidden);
}
function tick() {
  const now=performance.now();
  if(!document.hidden&&!paused&&!menu.open) elapsed+=Math.min(1000,now-lastTick)*speed;
  lastTick=now;
  if(elapsed>=500) {
    while(elapsed>=500) {game.step();elapsed-=500;}
    render();
  }
}
setInterval(tick,50);
document.addEventListener('visibilitychange',pauseClock);
$('#pause').onclick=()=>{paused=!paused;pauseClock();};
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
    const index=e.target.closest('[data-patch]')?.dataset.patch;
    if(inspected!==index) {inspected=index;inspect();}
    return;
  }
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
  if(e.code==='Space'&&!menu.open&&!e.repeat&&!e.target.closest('button')) {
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
window.onresize=()=>{if(scale===initialScale) center();else view();};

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
