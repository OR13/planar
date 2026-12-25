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

// Clip by every perpendicular bisector. A shared segment gives a dual edge.
function partition(cells, width, height) {
  for (const p of cells) {
    let poly = [[0,0],[width,0],[width,height],[0,height]];
    for (const q of cells) {
      if (p === q) continue;
      const dx=q.x-p.x, dy=q.y-p.y;
      const side = ([x,y]) => dx*(x-(p.x+q.x)/2)+dy*(y-(p.y+q.y)/2);
      const out = [];
      poly.forEach((a,i) => {
        const b = poly[(i+1)%poly.length], u=side(a), v=side(b);
        if (u <= 0) out.push(a);
        if ((u<=0) !== (v<=0)) out.push(a.map((n,k) => n+(b[k]-n)*u/(u-v)));
      });
      poly = out;
    }
    p.poly = poly;
    p.neighbors = [];
    poly.forEach(([x,y],i) => {
      const [a,b] = poly[(i+1)%poly.length];
      if (Math.hypot(a-x,b-y)<1e-6) return;
      const dist = q => Math.hypot(q.x-(x+a)/2,q.y-(y+b)/2);
      const q = cells.find(q => p!==q && Math.abs(dist(q)-dist(p))<1e-7);
      if (q) p.neighbors.push(q.id);
    });
  }
}

function generate(seed) {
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
  const cells = [];
  for (let j=0;j<11;j++) for (let i=0;i<15;i++) {
    const id=cells.length, home=id===82;
    const x=i+.5+(home?0:(random()-.5)*.66);
    const y=j+.5+(home?0:(random()-.5)*.66);
    const u=x/4, v=y/4;
    const [hue,h] = color(.48*value(u,v)+.45*gradient(u*1.7,v*1.7)+.08*random());
    const [sides,s] = shape(.42*value(v+7,u)+.4*gradient(v,u+9)+.08*random());
    const chance=h*s;
    const tier=chance<.0005?'Mythic':chance<.0015?'Epic':chance<.004?'Rare':chance<.009?'Uncommon':'Common';
    cells.push({id,x:x*100,y:y*100,home,hue,sides,chance,tier});
  }
  partition(cells,1500,1100);
  return cells;
}

if (typeof module !== 'undefined') module.exports = {generate,rules};
