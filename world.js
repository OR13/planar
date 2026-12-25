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
    hues: list(colors, Array.from({length:24}, (_,i) => i*15), 0,359),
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
  if(p.empty) return;
  poly.forEach(([x,y],i)=>{
    const [a,b]=poly[(i+1)%poly.length];
    if(Math.hypot(a-x,b-y)<1e-6) return;
    const power=q=>((x+a)/2-q.x)**2+((y+b)/2-q.y)**2-q.weight;
    const q=nearby.find(q=>Math.abs(power(q)-power(p))<1e-6);
    if(q && !q.empty) p.neighbors.push(q.id);
  });
}

function createWorld(seed) {
  const config = rules(seed);
  const random = randomStream(seed);
  const value = field(seed+'v'), gradient = field(seed+'g',true);
  // Periodic smooth fields plus a uniform phase preserve uniform marginal
  // quantiles across seeds while producing correlated samples within a map.
  function sampler(values, phase) {
    const weights = values.map((_,i) => (1+i/4)**-config.power);
    const sum = weights.reduce((a,b) => a+b);
    return t => {
      let target = ((phase+t)%1+1)%1*sum;
      let i=0;
      while (i<weights.length-1 && target>=weights[i]) target-=weights[i++];
      return [values[i], weights[i]/sum];
    };
  }
  const color = sampler(config.hues,random()), shape = sampler(config.sides,random());

  const voids=field(seed+'void');
  const warpX=field(seed+'west'), warpY=field(seed+'north');
  const channels=field(seed+'channels',true);
  const bend=random()*Math.PI*2;
  // One continuous winding strip connects the origin to distant regions.
  // Its slope is bounded so all cells touched by the curve remain land.
  const route=x=>5.5+3*(Math.sin((x-7.5)/8+bend)-Math.sin(bend));
  const cache=new Map();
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
    // for placement, plus five for clipping at the chunk boundary.
    for(let pass=0;pass<4;pass++) {
      const margin=5+2*(3-pass);
      for(let j=y0-margin;j<y0+ROWS+margin;j++) for(let i=x0-margin;i<x0+COLS+margin;i++) {
        if(phase(i,j)!==pass) continue;
        const id=siteKey(i,j);
        const [x,y]=position(i,j,grid,warpX,warpY,randomStream(seed+'site'+id));
        grid.set(id,{id,x,y,i,j});
      }
    }
    for(let j=y0-5;j<y0+ROWS+5;j++) for(let i=x0-5;i<x0+COLS+5;i++) {
      const id=siteKey(i,j),home=id===ORIGIN;
      const site=grid.get(id);
      const {x:px,y:py}=site;
      const local=randomStream(seed+'pigment'+id);
      const x=px/100,y=py/100;
      const u=x/4, v=y/4;
      const [hue,h] = color(.48*value(u,v)+.45*gradient(u*1.7,v*1.7)+.08*local());
      const [sides,s] = shape(.42*value(v+7,u)+.4*gradient(v,u+9)+.08*local());
      const chance=h*s;
      const tier=chance<.0005?'Mythic':chance<.0015?'Epic':chance<.004?'Rare':chance<.009?'Uncommon':'Common';
      const density=randomStream(seed+'@'+i+','+j);
      const coast=voids(x/2.9+.7*warpX(x/2,y/2),y/2.9+.7*warpY(x/2,y/2));
      const erosion=channels(x/1.65,y/1.65);
      const empty=Math.abs(y-route(x))>1.6 && coast+.78*erosion+.55*(density()-.5)>.015;
      const count=empty||home?0:8+Math.floor(density()*33);
      const weight=home||empty?0:(count-24)*55;
      Object.assign(site,{home,hue,sides,chance,tier,count,weight,empty});
      if(i>=x0 && j>=y0 && i<x0+COLS && j<y0+ROWS) cells.push(site);
    }
    for(const site of cells) partition(site,grid);
    cache.set(key,cells);
    if(cache.size>32) cache.delete(cache.keys().next().value);
    return cells;
  }
  return {chunk};
}

if(typeof module!=='undefined') module.exports={createWorld,rules,ORIGIN,COLS,ROWS};
