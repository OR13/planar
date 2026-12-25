// A seed is name|hues|sides|power. Lists run from common to rare.
function rules(seed) {
  const [name, colors, shapes, power = '1.45', ...extra] = seed.split('|');
  function list(raw, defaults, min, max) {
    if (!raw) return defaults;
    const values = raw.split(',').map(Number);
    if (!/^\d+(,\d+)*$/.test(raw) || new Set(values).size !== values.length ||
        values.some(n => n < min || n > max)) throw Error('Check hues (0–359) and sides (3–12).');
    return values;
  }
  if (!name.trim() || extra.length || !(+power >= 0 && +power <= 6) || !power.trim())
    throw Error('Use name|hues|sides|power with power from 0 to 6.');
  return {
    hues: list(colors, Array.from({length:20}, (_,i) => i*15), 0,359),
    sides: list(shapes, [3,4,5,6,7,8,9,10,11,12], 3,12),
    power: +power
  };
}

function randomStream(seed) {
  let state = 2166136261;
  for (const ch of seed) state = Math.imul(state ^ ch.codePointAt(0), 16777619);
  return () => {
    let t = state = (state + 0x6D2B79F5) | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Smooth value and gradient noise share the interpolation kernel.
function field(seed, gradient = false) {
  const smooth = t => t*t*(3-2*t);
  const mix = (a,b,t) => a+(b-a)*smooth(t);
  return (x,y) => {
    const i = Math.floor(x), j = Math.floor(y);
    function corner(a,b) {
      const v = randomStream([seed,i+a,j+b].join(':'))();
      if (!gradient) return 2*v-1;
      const angle = v*Math.PI*2;
      return (x-i-a)*Math.cos(angle)+(y-j-b)*Math.sin(angle);
    }
    return mix(mix(corner(0,0),corner(1,0),x-i),mix(corner(0,1),corner(1,1),x-i),y-j);
  };
}

const ORIGIN='7,5';
const COLS=15, ROWS=11;
const siteKey=(i,j)=>i+','+j;
const phase=(i,j)=>(i&1)+2*(j&1);

// Displace sites by up to 70 units. Keep room for every future site
// at its original center, so even the fallback obeys minimum spacing.
function position(i,j,grid,warpX,warpY,rand) {
  const cx=100*i+50, cy=100*j+50;
  if(i===7 && j===5) return [cx,cy];
  const dx=warpX(i/3,j/3)*54, dy=warpY(i/3,j/3)*54;
  for(let k=0;k<24;k++) {
    const a=rand()*2*Math.PI, r=60*Math.sqrt(rand());
    const x=cx+dx+r*Math.cos(a), y=cy+dy+r*Math.sin(a);
    if(Math.hypot(x-cx,y-cy)>70) continue;
    let clear=true;
    for(let u=i-2;u<=i+2 && clear;u++) for(let v=j-2;v<=j+2;v++) {
      if(u===i && v===j) continue;
      const q=phase(u,v)<phase(i,j) && grid.get(siteKey(u,v));
      const distance=q?Math.hypot(x-q.x,y-q.y):Math.hypot(x-100*u-50,y-100*v-50);
      if(distance<(q?59:52)) {clear=false;break;}
    }
    if(clear) return [x,y];
  }
  return [cx,cy];
}

// A site lies within 70 units of its grid center. Including the power
// weights, no point in a cell is farther than 148 units from its site.
// Search the surrounding five rows and columns, including the buffer.
function partition(p,grid) {
  const nearby=[];
  for(let i=p.i-5;i<=p.i+5;i++) for(let j=p.j-5;j<=p.j+5;j++) {
    const q=grid.get(siteKey(i,j));
    if(q && q!==p && (p.x-q.x)**2+(p.y-q.y)**2<300**2) nearby.push(q);
  }
  let poly=[[-160,-160],[160,-160],[160,160],[-160,160]].map(([x,y])=>[x+p.x,y+p.y]);
  for(const q of nearby) {
    const dx=q.x-p.x, dy=q.y-p.y;
    const side=([x,y])=>dx*(x-(p.x+q.x)/2)+dy*(y-(p.y+q.y)/2)+(q.weight-p.weight)/2;
    const out=[];
    poly.forEach((a,i)=>{
      const b=poly[(i+1)%poly.length], u=side(a), v=side(b);
      if(u<=0) out.push(a);
      if((u<=0)!==(v<=0)) out.push(a.map((n,k)=>n+(b[k]-n)*u/(u-v)));
    });
    poly=out;
  }
  p.poly=poly;
  p.neighbors=[];
  poly.forEach(([x,y],i)=>{
    const [a,b]=poly[(i+1)%poly.length];
    if(Math.hypot(a-x,b-y)<1e-6) return;
    const power=q=>((x+a)/2-q.x)**2+((y+b)/2-q.y)**2-q.weight;
    const q=nearby.find(q=>Math.abs(power(q)-power(p))<1e-6);
    if(q) p.neighbors.push(q.id);
  });
}

function createWorld(seed) {
  const config = rules(seed);
  const random = randomStream(seed);
  const value = field(seed+'v'), gradient = field(seed+'g',true);
  // Reflect the quantile at both extremes: a hill crest must not
  // wrap straight from violet to red. Keep the seed's rarity weights.
  function sampler(values, phase) {
    // Keep rarity attached to each seed entry even when we sort the
    // palette by elevation, so custom color lists also rise in hue order.
    const entries=values.map((value,i)=>({value,weight:(1+i/4)**-config.power}));
    if(values===config.hues) entries.sort((a,b)=>a.value-b.value);
    const weights=entries.map(e=>e.weight);
    const sum = weights.reduce((a,b) => a+b);
    return t => {
      const folded=((2*phase+t)%2+2)%2;
      let target=(1-Math.abs(folded-1))*sum;
      let i=0;
      while (i<weights.length-1 && target>=weights[i]) target-=weights[i++];
      return [entries[i].value, weights[i]/sum];
    };
  }
  const color = sampler(config.hues,random()), shape = sampler(config.sides,random());

  const warpX=field(seed+'west'), warpY=field(seed+'north');
  const cache=new Map();
  // Leave a transit band where two patches compete for the same site.
  // Larger patches can grow on gentle slopes, away from nearby peaks.
  function paint(site,grid) {
    if(site.home) return;
    let center, distance=Infinity, second=Infinity;
    for(let i=site.i-5;i<=site.i+5;i++) for(let j=site.j-5;j<=site.j+5;j++) {
      const q=grid.get(siteKey(i,j));
      if(!q.peak) continue;
      const d=Math.hypot(q.x-site.x,q.y-site.y);
      if(d<distance) {second=distance;distance=d;center=q;}
      else second=Math.min(d,second);
    }
    const reach=186+60*gradient(site.x/330,site.y/330);
    if(distance>reach || (distance>0 && second-distance<182)) {
      site.bridge=true;
      return;
    }
    const x=center.x/100,y=center.y/100;
    const z=.68*value(x/5,y/5)+.44*gradient(x/3,y/3);
    const [hue,h]=color(z);
    const [sides,s]=shape(.58*value(y/4+7,x/4)+.32*gradient(y/3,x/3+9));
    const chance=h*s;
    const tier=chance<.0005?'Mythic':chance<.0015?'Epic':chance<.004?'Rare':chance<.009?'Uncommon':'Common';
    const density=randomStream(seed+'patch'+center.id);
    const rich=density()<.002 && distance===0;
    const base=5+Math.floor(6*density()**2);
    const fade=distance===0?1:Math.max(.12,.92-distance/295);
    const count=rich?32+Math.floor(9*density()):Math.max(1,Math.floor(base*fade));
    const weight=Math.min(880,125*(count-4));
    const height=hue/Math.max(285,...config.hues);
    Object.assign(site,{peakX:center.x,peakY:center.y,center:center.id,hue,height,sides,chance,tier,count,weight,fade,rich});
  }
  function chunk(col,row) {
    const key=siteKey(col,row);
    if(cache.has(key)) {
      const result=cache.get(key);
      cache.delete(key);
      cache.set(key,result);
      return result;
    }
    const grid=new Map(), cells=[];
    const x0=col*COLS, y0=row*ROWS;
    // Four parity phases break placement dependencies. Each phase only
    // queries earlier phases within two sites. Six guard sites suffice
    // for placement, plus five for clipping and eight for patch assignment.
    for(let pass=0;pass<4;pass++) {
      const margin=13+2*(3-pass);
      for(let j=y0-margin;j<y0+ROWS+margin;j++) for(let i=x0-margin;i<x0+COLS+margin;i++) {
        if(phase(i,j)!==pass) continue;
        const id=siteKey(i,j);
        const [x,y]=position(i,j,grid,warpX,warpY,randomStream(seed+'site'+id));
        grid.set(id,{id,x,y,i,j});
      }
    }
    for(let j=y0-13;j<y0+ROWS+13;j++) for(let i=x0-13;i<x0+COLS+13;i++) {
      const id=siteKey(i,j),home=id===ORIGIN;
      const rank=home?-1:randomStream(seed+'@'+id)();
      Object.assign(grid.get(id),{home,bridge:false,rank,count:0,weight:0,fade:0,hue:0,sides:0});
    }
    for(let j=y0-10;j<y0+ROWS+10;j++) for(let i=x0-10;i<x0+COLS+10;i++) {
      const site=grid.get(siteKey(i,j));
      site.peak=!site.home;
      for(let x=i-3;x<=i+3 && site.peak;x++) for(let y=j-3;y<=j+3;y++) {
        if(grid.get(siteKey(x,y)).rank>site.rank) site.peak=false;
      }
    }
    for(let j=y0-5;j<y0+ROWS+5;j++) for(let i=x0-5;i<x0+COLS+5;i++) {
      const site=grid.get(siteKey(i,j));
      paint(site,grid);
      if(i>=x0 && j>=y0 && i<x0+COLS && j<y0+ROWS) cells.push(site);
    }
    for(const site of cells) partition(site,grid);
    cache.set(key,cells);
    if(cache.size>32) cache.delete(cache.keys().next().value);
    return cells;
  }
  return {chunk};
}

// A draft is a simple path through unoccupied transit centers. The
// final step can also cross one diamond automatically, as before.
function routesFrom(cells,start,links,trail=[]) {
  const used=new Set(trail);
  const linked=new Set();
  for(const [a,b,via=[]] of links) {
    for(const id of via) used.add(id);
    if(a===start) linked.add(b);
    if(b===start) linked.add(a);
  }
  const routes=new Map(), steps=new Set();
  const tip=trail.at(-1)??start;
  function add(id,path) {
    if(cells[id] && !cells[id].bridge && id!==start && !linked.has(id) && !routes.has(id))
      routes.set(id,path);
  }
  for(const id of cells[tip].neighbors) {
    if(cells[id]?.bridge && !used.has(id)) steps.add(id);
    else add(id,trail);
  }
  for(const id of steps) for(const n of cells[id].neighbors) add(n,[...trail,id]);
  return {routes,steps};
}

if(typeof module!=='undefined') module.exports={routesFrom,createWorld,rules,ORIGIN,COLS,ROWS};
