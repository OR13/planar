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
