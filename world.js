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

const MAX_RING=4;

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
      const q=grid.get(u+100*v);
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
    const q=grid.get(i+100*j);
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
    if(q && !q.empty && q.id!==undefined) p.neighbors.push(q.id);
  });
}

function generate(seed,ring=0,attempt=0) {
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
  const cells=[], grid=new Map();
  const voids=field(seed+'void'+(attempt||''));
  const warpX=field(seed+'west'), warpY=field(seed+'north');
  const channels=field(seed+'channels',true);
  // Inner rings always consume the same random sequence. Three extra
  // rings supply guard sites whose IDs are never exposed to gameplay.
  for(let layer=0;layer<=ring+3;layer++) {
    const m=2*layer;
    for(let j=-m;j<11+m;j++) for(let i=-m;i<15+m;i++) {
      if(layer && i>=2-m && j>=2-m && i<13+m && j<9+m) continue;
      const id=layer<=ring?cells.length:undefined, home=i===7 && j===5;
      const [px,py]=position(i,j,grid,warpX,warpY,randomStream(seed+'site'+i+','+j));
      const x=px/100,y=py/100;
      const u=x/4, v=y/4;
      const [hue,h] = color(.48*value(u,v)+.45*gradient(u*1.7,v*1.7)+.08*random());
      const [sides,s] = shape(.42*value(v+7,u)+.4*gradient(v,u+9)+.08*random());
      const chance=h*s;
      const tier=chance<.0005?'Mythic':chance<.0015?'Epic':chance<.004?'Rare':chance<.009?'Uncommon':'Common';
      const density=randomStream(seed+'@'+i+','+j);
      const coast=voids(x/2.9+.7*warpX(x/2,y/2),y/2.9+.7*warpY(x/2,y/2));
      const erosion=channels(x/1.65,y/1.65);
      const empty=Math.hypot(x-7.5,y-5.5)>1.55 && coast+.78*erosion+.55*(density()-.5)>.16;
      const count=empty||home?0:8+Math.floor(density()*33);
      const weight=home||empty?0:(count-24)*55;
      const site={id,i,j,x:x*100,y:y*100,home,hue,sides,chance,tier,count,weight,empty,layer};
      grid.set(i+100*j,site);
      if(id!==undefined) cells.push(site);
    }
  }
  for(const p of cells) partition(p,grid);
  // Always judge the same opening region, even when generating outer
  // rings. Reroll only the void field if the origin is boxed in.
  const opening=new Set([82]);
  for(const id of opening) for(const n of cells[id].neighbors) {
    if(cells[n].layer===0) opening.add(n);
  }
  if(opening.size<60 && attempt<16) return generate(seed,ring,attempt+1);
  // Mark disconnected islands as inaccessible until a route opens.
  const reachable=new Set([82]);
  for(const id of reachable) for(const n of cells[id].neighbors) reachable.add(n);
  for(const c of cells) c.reachable=reachable.has(c.id);
  return cells;
}

if (typeof module !== 'undefined') module.exports = {generate,rules,MAX_RING};
