// A new edge between already connected nodes closes a simple cycle.
// Keep the cycle with that move so undo also releases its captures.
function closeCycle(edges,start,end) {
  const adj=new Map();
  for(const [a,b] of edges) {
    if(!adj.has(a)) adj.set(a,[]);
    if(!adj.has(b)) adj.set(b,[]);
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  const prev=new Map([[start,null]]);
  for(const id of prev.keys()) {
    if(id===end) {
      const cycle=[];
      for(let v=id;v!==null;v=prev.get(v)) cycle.push(v);
      return cycle;
    }
    for(const n of adj.get(id)||[]) if(!prev.has(n)) prev.set(n,id);
  }
  return [];
}

function enclosed(point,poly) {
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++) {
    const a=poly[i],b=poly[j];
    if((a.y>point.y)!==(b.y>point.y) &&
        point.x<a.x+(b.x-a.x)*(point.y-a.y)/(b.y-a.y)) inside=!inside;
  }
  return inside;
}

function harvest(world,poly,claimed) {
  const found=[];
  const xs=poly.map(c=>c.x), ys=poly.map(c=>c.y);
  // Displaced sites can spill slightly across a chunk boundary.
  const x0=Math.floor((Math.min(...xs)-70)/1500), x1=Math.floor((Math.max(...xs)+70)/1500);
  const y0=Math.floor((Math.min(...ys)-70)/1100), y1=Math.floor((Math.max(...ys)+70)/1100);
  for(let j=y0;j<=y1;j++) for(let i=x0;i<=x1;i++) {
    for(const c of world.chunk(i,j))
      if(c.count && !claimed.has(c.id) && enclosed(c,poly)) found.push(c);
  }
  return found;
}

function collection(claimed) {
  const groups=new Map();
  for(const c of claimed.values()) {
    const key=c.hue+'/'+c.sides;
    if(!groups.has(key)) groups.set(key,{key,hue:c.hue,sides:c.sides,count:0,modifier:1+c.height});
    groups.get(key).count+=c.count;
  }
  return [...groups.values()].sort((a,b)=>a.hue-b.hue||b.sides-a.sides)
    .map(g=>({...g,rate:g.count*g.modifier}));
}

// Unit pressure at the origin. Ends drain to zero. Each internal
// junction balances incoming/outgoing flow, with a small distributed
// loss so closed networks also receive fresh flow from the source.
function solveFlow(points,edges,origin,cycles) {
  const nodes=new Map();
  function node(id) {
    if(!nodes.has(id)) nodes.set(id,{id,p:id===origin?1:0,paths:[],out:[]});
    return nodes.get(id);
  }
  const length=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y);
  node(origin);
  for(const [a,b] of edges) {
    const u=node(a), v=node(b), k=100/length(a,b);
    u.paths.push({to:v,k});
    v.paths.push({to:u,k});
  }
  for(let i=0;i<120;i++) {
    let delta=0;
    for(const n of nodes.values()) {
      if(n.id===origin || n.paths.length===1) continue;
      let sum=0,conductance=.007;
      for(const {to,k} of n.paths) {sum+=k*to.p;conductance+=k;}
      const p=sum/conductance;
      delta=Math.max(delta,Math.abs(n.p-p));
      n.p=p;
    }
    if(delta<1e-7) break;
  }
  for(const n of nodes.values()) {
    for(const {to,k} of n.paths) {
      const flux=(n.p-to.p)*k;
      if(flux>0) n.out.push({id:to.id,flux});
    }
  }
  // The source supplies a circulating component to each closed path.
  // Longer paths offer more resistance. Orient with the largest drop.
  const loops=[];
  for(const cycle of cycles) {
    if(!cycle.length) continue;
    let drop=0, resistance=0, highest=0;
    cycle.forEach((a,i)=>{
      const b=cycle[(i+1)%cycle.length];
      const k=100/length(a,b);
      const d=(node(a).p-node(b).p)*k;
      resistance+=1/k;
      highest=Math.max(highest,node(a).p);
      if(Math.abs(d)>Math.abs(drop)) drop=d;
    });
    const order=drop<0?[...cycle].reverse():cycle;
    const flux=highest/resistance;
    loops.push({order,flux});
  }
  return {nodes,loops};
}
if(typeof module!=='undefined') module.exports={closeCycle,enclosed,harvest,collection,solveFlow};

const linkKey=(a,b)=>[a,b].sort().join('/');
function signedArea(poly) {
  return poly.reduce((s,a,i)=>{
    const b=poly[(i+1)%poly.length];
    return s+a.x*b.y-b.x*a.y;
  },0)/2;
}

// Walk the next half-edge in angular order. Split off returning spurs
// at repeated vertices, leaving the simple boundaries of bounded faces.
function faces(points,edges) {
  const adj=new Map(),seen=new Set(),result=[];
  for(const [a,b] of edges) {
    if(!adj.has(a)) adj.set(a,[]);
    if(!adj.has(b)) adj.set(b,[]);
    adj.get(a).push(b);adj.get(b).push(a);
  }
  for(const [id,ns] of adj) {
    const theta=n=>Math.atan2(points[n].y-points[id].y,points[n].x-points[id].x);
    ns.sort((a,b)=>theta(a)-theta(b));
  }
  for(const [start,ns] of adj) for(const next of ns) {
    let a=start,b=next;
    const stack=[a];
    while(!seen.has(a+'/'+b)) {
      seen.add(a+'/'+b);
      const index=stack.indexOf(b);
      if(index<0) stack.push(b);
      else {
        const ring=stack.slice(index);
        stack.length=index+1;
        if(ring.length>=3 && signedArea(ring.map(id=>points[id]))>0) result.push(ring);
      }
      const exits=adj.get(b);
      [a,b]=[b,exits[(exits.indexOf(a)+exits.length-1)%exits.length]];
    }
  }
  return result;
}

// Pull a boundary inward along legal chords or unused interior sites.
// Each accepted replacement reduces perimeter and area, retains branch
// junctions, and keeps all captured resource centers inside.
function tighten(points,edges,click,origin,claimed) {
  const boundaries=faces(points,edges);
  const poly=ids=>ids.map(id=>points[id]);
  const area=ids=>signedArea(poly(ids));
  let ring=boundaries.filter(ids=>enclosed(click,poly(ids))).sort((a,b)=>area(a)-area(b))[0];
  if(!ring) return {status:'outside'};
  const degree=new Map(),shared=new Map();
  for(const id of edges.flat()) degree.set(id,(degree.get(id)||0)+1);
  function keys(ids) {return ids.map((a,i)=>linkKey(a,ids[(i+1)%ids.length]));}
  for(const face of boundaries) for(const key of keys(face)) shared.set(key,(shared.get(key)||0)+1);
  const original=new Set(keys(ring));
  const fixed=edges.filter(([a,b])=>!original.has(linkKey(a,b)));
  const other=new Set(fixed.map(([a,b])=>linkKey(a,b)));
  const blocked=new Set(fixed.flat());
  const initial=poly(ring);
  const keep=[...claimed.values()].filter(p=>enclosed(p,initial));
  if(!keep.length) keep.push(click);
  const dist=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y);
  let changed=false;
  for(let pass=0;pass<128;pass++) {
    const n=ring.length, current=poly(ring), before=signedArea(current);
    const used=new Set([...blocked,...ring]);
    let best=null, saving=.001;
    for(let i=0;i<n;i++) {
      const arc=ring.slice(i).concat(ring.slice(0,i));
      const a=arc[0];
      let length=dist(a,arc[1]);
      for(let j=2;j<=Math.min(10,n-1);j++) {
        const b=arc[j], mid=arc[j-1];
        if(mid===origin || degree.get(mid)>2 || shared.get(linkKey(arc[j-2],mid))>1 ||
          shared.get(linkKey(mid,b))>1) break;
        length+=dist(mid,b);
        const alternatives=[];
        if(j<n-1 && points[a].neighbors.includes(b)) alternatives.push([]);
        for(const v of points[a].neighbors) {
          if(used.has(v)||!points[v]||points[v].count||!points[v].neighbors.includes(b)) continue;
          if(enclosed(points[v],current)) alternatives.push([v]);
        }
        for(const via of alternatives) {
          const path=[a,...via,b];
          let cost=0,valid=true;
          for(let k=1;k<path.length;k++) {
            const u=path[k-1],v=path[k];
            const center={x:(points[u].x+points[v].x)/2,y:(points[u].y+points[v].y)/2};
            if(other.has(linkKey(u,v))||!enclosed(center,current)) {valid=false;break;}
            cost+=dist(u,v);
          }
          if(!valid || length-cost<=saving) continue;
          const candidate=[a,...via,...arc.slice(j)];
          if(candidate.length<3) continue;
          const shape=poly(candidate), after=signedArea(shape);
          if(after<=0 || after>=before-.01 || !keep.every(c=>enclosed(c,shape))) continue;
          best=candidate;
          saving=length-cost;
        }
      }
    }
    if(!best) break;
    ring=best;
    changed=true;
  }
  if(!changed) return {status:'tight'};
  return {status:'changed',edges:fixed.concat(ring.map((id,i)=>[id,ring[(i+1)%ring.length]])),ring};
}
if(typeof module!=='undefined') Object.assign(module.exports,{faces,tighten,signedArea});
