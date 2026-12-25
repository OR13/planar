// A seed is name|hues|sides|power. Lists run from common to rare.
function rules(seed) {
  const [name, colors, shapes, power = '1.45', ...extra] = seed.split('|');
  function list(raw, defaults, min, max) {
    if (!raw) return defaults;
    const values = raw.split(',').map(Number);
    if (!/^\d+(,\d+)*$/.test(raw) || new Set(values).size !== values.length ||
        values.some(n => n < min || n > max)) throw Error('Check hues (0–359) and sides (3–7).');
    return values;
  }
  if (!name.trim() || extra.length || !(+power >= 0 && +power <= 6) || !power.trim())
    throw Error('Use name|hues|sides|power with power from 0 to 6.');
  return {
    hues: list(colors, Array.from({length:20}, (_,i) => i*15), 0,359),
    sides: list(shapes, [7,6,5,4,3], 3,7),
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
    const ordered=values===config.sides?[...values].sort((a,b)=>b-a):values;
    const entries=ordered.map((value,i)=>({value,weight:(1+i/4)**-config.power}));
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
  // Sample elongated, warped ridgelines in a rotated coordinate frame.
  // Both axes vary continuously, independently of chunk boundaries.
  const angle=random()*Math.PI, cos=Math.cos(angle), sin=Math.sin(angle);
  // Keep the origin between ridges, including after noise warping.
  let offset=random()*9;
  const start=offset+1.2*warpX(0,0);
  if(start<3 || start>6) offset+=4.5-start;
  const ranges=new Map();
  function ridge(u,v) {
    return v+offset+1.5*Math.sin(u*.58+v*.19)+1.2*warpX(u/3,v/4)+.42*gradient(u,v);
  }
  // The same seed and coordinate must describe both the site and
  // every contour sample, including samples in neighboring chunks.
  const spacing=19, separation=12;
  function rangeAt(col,row) {
    const id=siteKey(col,row);
    if(ranges.has(id)) return ranges.get(id);
    const rng=randomStream(seed+'range'+id);
    const mid=spacing*col-9*randomStream(seed+'row'+row)();
    const a=rng(), b=rng();
    const kind=Math.floor(a*6);
    const range={mid,row,kind,length:4.4+1.5*a,width:1.25+.62*b,
      flip:rng()<.5?-1:1,skew:rng()*1.6-.8,phase:6.28*rng(),
      color:color(.8*value(mid/18,row*.8)+.42*gradient(mid/10,row*.85)),
      shape:shape(.68*value(row*.8+7,mid/19)+.32*gradient(row,mid/13))};
    if(ranges.size>=256) ranges.delete(ranges.keys().next().value);
    ranges.set(id,range);
    return range;
  }
  function slopeAt(r,u,v) {
    const x=(u-r.mid)*r.flip,y=ridge(u,v)-separation*r.row;
    const breadth=r.width*(1+.26*warpY(u/2,v/3));
    const t=x/r.length;
    const rough=.21*warpX(u*1.3,v*1.3);
    switch(r.kind) {
      case 0: return Math.hypot(t,y/breadth);
      case 1: { // crescent
        const bow=(t*t-.35)*3*r.flip;
        return Math.hypot(t,(y-bow)/(breadth*(1-.38*t)))+rough;
      }
      case 2: { // diverging ridgelines
        const fork=Math.max(0,t+.26)*2.65;
        return Math.hypot(t,Math.min(Math.abs(y-fork),Math.abs(y+fork*.8))/(breadth*.84))+rough;
      }
      case 3: { // scalloped massif
        const a=Math.atan2(y,x);
        return Math.hypot(x*.29,(y-r.skew*x*.4)*.32)/(1+.19*Math.cos(4*a+r.phase))+rough;
      }
      case 4: { // long taper and a shoulder
        const main=Math.hypot(x/6.5,(y-r.skew*x*.5)/(breadth*(1-.48*t)));
        return Math.min(main,Math.hypot((x+1.8)/2.2,(y-2.1)/1.75))+rough;
      }
      default: { // eroded chain
        let d=Infinity;
        for(let k=-1;k<=1;k++) {
          const h=Math.sin(k*2+r.phase)*1.6;
          d=Math.min(d,Math.hypot((x-k*3.9)/2.25,(y-h)/(breadth*1.32)));
        }
        return d+rough;
      }
    }
  }
  // Intersect the same scalar field used for elevation with a small
  // triangular mesh. Grid alignment keeps lines continuous across sites.
  function contours(c) {
    const [col,row]=c.center.split(',').map(Number);
    const range=rangeAt(col,row);
    const xs=c.poly.map(p=>p[0]),ys=c.poly.map(p=>p[1]);
    const stride=16;
    let previous=[],path='';
    function triangle(a,b,d) {
      const lo=Math.min(a.z,b.z,d.z),hi=Math.max(a.z,b.z,d.z);
      for(let level=.14;level<1.3;level+=.17) {
        if(lo>=level||hi<level) continue;
        let cmd='M';
        for(const [p,q] of [[a,b],[b,d],[d,a]]) {
          if((p.z<level)===(q.z<level)) continue;
          const f=(level-p.z)/(q.z-p.z);
          path+=cmd+(p.x+f*(q.x-p.x)).toFixed(2)+','+(p.y+f*(q.y-p.y)).toFixed(2);
          cmd='L';
        }
      }
    }
    for(let y=Math.floor(Math.min(...ys)/stride)*stride;y<=Math.max(...ys)+stride;y+=stride) {
      const line=[];
      for(let x=Math.floor(Math.min(...xs)/stride)*stride;x<=Math.max(...xs)+stride;x+=stride) {
        const dx=(x-750)/100,dy=(y-550)/100;
        const z=slopeAt(range,cos*dx+sin*dy,cos*dy-sin*dx);
        const i=line.length;
        line.push({x,y,z});
        if(i && previous.length) {
          triangle(previous[i-1],previous[i],line[i]);
          triangle(previous[i-1],line[i-1],line[i]);
        }
      }
      previous=line;
    }
    return path;
  }
  function paint(site) {
    const home=site.id===ORIGIN;
    Object.assign(site,{home,bridge:!home,count:0,weight:0,fade:0,hue:0,sides:0});
    if(home || Math.hypot(site.x-750,site.y-550)<360) return;
    const x=site.x/100-7.5,y=site.y/100-5.5;
    const u=cos*x+sin*y, v=cos*y-sin*x;
    const f=ridge(u,v);
    const row=Math.round(f/separation);
    const col=Math.round((u+9*randomStream(seed+'row'+row)())/spacing);
    const center=siteKey(col,row), range=rangeAt(col,row);
    const across=(f-separation*row)/range.width;
    const slope=Math.max(0,slopeAt(range,u,v));
    if(slope>=1) return;
    site.bridge=false;
    const [hue,h]=range.color, [sides,s]=range.shape;
    const chance=h*s;
    const tier=chance<.0005?'Mythic':chance<.0015?'Epic':chance<.004?'Rare':chance<.009?'Uncommon':'Common';
    const density=randomStream(seed+'patch'+site.id);
    const rich=slope<.35 && density()<.002;
    const fade=Math.max(.14,1-slope**1.5);
    const count=rich?32+Math.floor(9*density()):Math.max(1,Math.round((5+4*density())*fade));
    const weight=Math.min(880,125*(count-4));
    const height=hue/Math.max(285,...config.hues);
    const tangent=angle-Math.atan2(slopeAt(range,u+.15,v)-slopeAt(range,u-.15,v),
      slopeAt(range,u,v+.15)-slopeAt(range,u,v-.15));
    Object.assign(site,{landform:range.kind,tangent,across,center,hue,height,sides,chance,tier,count,weight,fade,rich});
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
    // for placement, plus five for clipping.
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
      const site=grid.get(siteKey(i,j));
      paint(site);
      if(i>=x0 && j>=y0 && i<x0+COLS && j<y0+ROWS) cells.push(site);
    }
    for(const site of cells) partition(site,grid);
    cache.set(key,cells);
    if(cache.size>112) cache.delete(cache.keys().next().value);
    return cells;
  }
  // The rotated range bin bounds the entire patch, including islands
  // separated by transit cells. Add a site of padding for displacement.
  const patches=new Map();
  function patch(key) {
    if(patches.has(key)) return patches.get(key);
    const [col,row]=key.split(',').map(Number);
    const u=rangeAt(col,row).mid,v=row*separation-offset;
    const x=750+100*(cos*u-sin*v),y=550+100*(sin*u+cos*v);
    const dx=100*(Math.abs(cos)*spacing/2+Math.abs(sin)*10.5+1);
    const dy=100*(Math.abs(sin)*spacing/2+Math.abs(cos)*10.5+1);
    const members=[];
    for(let i=Math.floor((x-dx)/1500);i<=Math.floor((x+dx)/1500);i++)
      for(let j=Math.floor((y-dy)/1100);j<=Math.floor((y+dy)/1100);j++)
        for(const c of chunk(i,j)) if(c.center===key) members.push(c);
    if(!members.length) return null;
    const mx=members.reduce((s,c)=>s+c.x,0)/members.length;
    const my=members.reduce((s,c)=>s+c.y,0)/members.length;
    const d=c=>(c.x-mx)**2+(c.y-my)**2;
    const hub=members.reduce((a,b)=>d(a)<=d(b)?a:b);
    if(patches.size>=64) patches.delete(patches.keys().next().value);
    patches.set(key,{members,hub});
    return patches.get(key);
  }
  // Far zoom uses a sampled representation of the same rotated ranges.
  function overview(x,y,w,h) {
    const u=cos*(x-750)+sin*(y-550),v=cos*(y-550)-sin*(x-750);
    const col=Math.round(u/1900),row=Math.round((v/100+offset)/12);
    const r=Math.ceil(Math.hypot(w,h)/2300)+2;
    const stride=2**Math.max(0,Math.ceil(Math.log2(r/19)));
    const out=[];
    for(let i=-r;i<=r;i+=stride) for(let j=-r;j<=r;j+=stride) {
      const a=Math.floor((col+i)/stride)*stride,b=Math.floor((row+j)/stride)*stride;
      const range=rangeAt(a,b),m=range.mid,n=b*separation-offset;
      const px=750+100*(cos*m-sin*n),py=550+100*(sin*m+cos*n);
      if(Math.abs(px-x)<=w/2+950&&Math.abs(py-y)<=h/2+950)
        out.push({key:siteKey(a,b),x:px,y:py,hue:range.color[0],sides:range.shape[0],stride});
    }
    return out;
  }
  return {chunk,contours,patch,overview};
}

if(typeof module!=='undefined') module.exports={createWorld,rules,ORIGIN,COLS,ROWS};
