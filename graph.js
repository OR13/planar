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
    if(!groups.has(key)) groups.set(key,{key,hue:c.hue,sides:c.sides,tier:c.tier??"Common",count:0,modifier:1+.08*c.height});
    groups.get(key).count+=c.count;
  }
  return [...groups.values()].sort((a,b)=>a.hue-b.hue||b.sides-a.sides)
    .map(g=>({...g,rate:g.sides*g.count*g.modifier}));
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
  // Each bridge leaving a closed face carries fresh particles. A
  // connector between two loops can carry them in both directions.
  const rim=new Set(), outlets=[];
  for(const {order} of loops) order.forEach((id,i)=>{
    node(id).onLoop=true;
    rim.add(linkKey(id,order[(i+1)%order.length]));
  });
  for(const n of nodes.values()) {
    n.feed=[];
    for(const {to,k} of n.paths) {
      if(rim.has(linkKey(n.id,to.id))) continue;
      const flux=k*(.12+Math.abs(n.p-to.p));
      n.feed.push({id:to.id,flux});
      if(n.onLoop) outlets.push({a:n.id,b:to.id,flux});
    }
  }
  return {nodes,loops,outlets};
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
function tighten(points,edges,click,origin,claimed,boundary,ensure=()=>{}) {
  const boundaries=faces(points,edges);
  const poly=ids=>ids.map(id=>points[id]);
  const area=ids=>signedArea(poly(ids));
  let ring=boundary || boundaries.filter(ids=>enclosed(click,poly(ids))).sort((a,b)=>area(a)-area(b))[0];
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
  if(!keep.length && click) keep.push(click);
  const dist=(a,b)=>Math.hypot(points[a].x-points[b].x,points[a].y-points[b].y);
  let changed=false;
  for(let pass=0;pass<128;pass++) {
    const n=ring.length, current=poly(ring), before=signedArea(current);
    const used=new Set([...blocked,...ring]);
    let best=null, saving=.001;
    // Look beyond adjacent corners. Test successively longer segments
    // of the boundary against shortest paths through its interior.
    const spans=new Set([5,9,Math.floor(n/4),Math.floor(n/3),Math.floor(n/2)]);
    const interior=new Map();
    for(let i=0;i<n;i++) {
      const arc=ring.slice(i).concat(ring.slice(0,i));
      const a=arc[0];
      let length=dist(a,arc[1]);
      for(let j=2;j<=Math.min(Math.max(10,Math.floor(n/2)),n-1);j++) {
        const b=arc[j], mid=arc[j-1];
        if(mid===origin || degree.get(mid)>2 || shared.get(linkKey(arc[j-2],mid))>1 ||
          shared.get(linkKey(mid,b))>1) break;
        length+=dist(mid,b);
        if(length-distance(points[a],points[b])<=saving) continue;
        const alternatives=[];
        if(j>=4 && spans.has(j) && i%Math.max(1,Math.floor(j/5))===0) {
          const path=shortestPath(points,[a],new Set([b]),length-saving,(id,from)=>{
            if(other.has(linkKey(id,from))) return false;
            if(id===b) return true;
            if(used.has(id)) return false;
            ensure(id);
            if(!interior.has(id)) interior.set(id,!!points[id] && !points[id].count && enclosed(points[id],current));
            return interior.get(id);
          });
          if(path) alternatives.push(path.slice(1,-1));
        }
        if(j>10 && !alternatives.length) continue;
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

const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function networkLength(points,edges) {
  return edges.reduce((s,[a,b])=>s+distance(points[a],points[b]),0);
}

// Multi-source A*. The straight-line distance to the closest destination
// is a lower bound for both network and stroke routing.
function shortestPath(points,sources,ends,limit,allowed,extra=()=>0) {
  const heap=[],best=new Map(),parent=new Map();
  function visit(id,g,from) {
    if(g>=(best.get(id)??limit)) return;
    const p=points[id];
    let h=Infinity;
    for(const goal of ends) h=Math.min(h,distance(p,points[goal]));
    const f=g+h;
    if(f>=limit) return;
    best.set(id,g);
    parent.set(id,from);
    let i=heap.length;
    while(i>0) {
      const j=(i-1)>>1;
      if(heap[j].f<=f) break;
      heap[i]=heap[j];i=j;
    }
    heap[i]={id,g,f};
  }
  for(const id of sources) visit(id,0,null);
  while(heap.length) {
    const {id,g}=heap[0],last=heap.pop();
    if(heap.length) {
      let i=0;
      while(2*i+1<heap.length) {
        let j=2*i+1;
        if(j+1<heap.length && heap[j+1].f<heap[j].f) j++;
        if(heap[j].f>=last.f) break;
        heap[i]=heap[j];i=j;
      }
      heap[i]=last;
    }
    if(g!==best.get(id)) continue;
    if(ends.has(id)) {
      const path=[];
      for(let v=id;v!==null;v=parent.get(v)) path.push(v);
      return path.reverse();
    }
    const p=points[id];
    for(const n of p.neighbors) {
      if(!allowed(n,id)) continue;
      const q=points[n];
      if(q && !q.count) visit(n,g+distance(p,q)+extra(q),id);
    }
  }
  return null;
}
function asEdges(path) {return path.slice(1).map((b,i)=>[path[i],b]);}

function adjacency(edges) {
  const adj=new Map();
  for(const [a,b] of edges) {
    if(!adj.has(a)) adj.set(a,[]);
    if(!adj.has(b)) adj.set(b,[]);
    adj.get(a).push(b);adj.get(b).push(a);
  }
  return adj;
}

// Collapse each connected set of loop edges into a routing terminal.
// A free connector can meet any vertex of either terminal.
function reroute(points,edges,origin,ensure) {
  const rings=faces(points,edges), rim=new Set(), terminals=new Map();
  const skeleton=[];
  for(const ring of rings) for(const [a,b] of asEdges([...ring,ring[0]])) {
    rim.add(linkKey(a,b));
    skeleton.push([a,b]);
  }
  const loopAdj=adjacency(skeleton);
  for(const id of loopAdj.keys()) {
    if(terminals.has(id)) continue;
    const group=new Set([id]);
    for(const v of group) {
      terminals.set(v,group);
      for(const n of loopAdj.get(v)) group.add(n);
    }
  }
  const adj=adjacency(edges),seen=new Set();
  const stop=id=>id===origin || terminals.has(id) || adj.get(id).length!==2;
  let result=edges;
  for(const [a,ns] of adj) {
    if(!stop(a)) continue;
    for(const n of ns) {
      if(rim.has(linkKey(a,n)) || seen.has(linkKey(a,n))) continue;
      const chain=[a,n];
      let b=n;
      while(!stop(b)) {
        b=adj.get(b).find(v=>v!==chain.at(-2));
        chain.push(b);
      }
      const part=asEdges(chain);
      const cut=new Set(part.map(([u,v])=>linkKey(u,v)));
      for(const k of cut) seen.add(k);
      const fixed=result.filter(([u,v])=>!cut.has(linkKey(u,v)));
      const occupied=new Set([origin,...fixed.flat()]);
      const start=terminals.get(a)??new Set([a]);
      const end=terminals.get(b)??new Set([b]);
      const route=shortestPath(points,start,end,networkLength(points,part)-.001,id=>{
        if(end.has(id)) return true;
        if(occupied.has(id)||start.has(id)) return false;
        ensure(id);
        return true;
      });
      if(route) result=fixed.concat(asEdges(route));
    }
  }
  return result;
}

// Revisit every face after moving the connections. Each accepted edit
// strictly decreases length. Ends, the origin and branch junctions stay
// connected, including those lying outside the current camera window.
function tightenNetwork(points,edges,origin,claimed,ensure=()=>{}) {
  let result=edges;
  const originalLength=networkLength(points,edges);
  for(let i=0;i<12;i++) {
    const before=networkLength(points,result);
    result=reroute(points,result,origin,ensure);
    const rings=faces(points,result);
    for(const ring of rings) {
      for(const id of ring) for(const n of points[id].neighbors) ensure(n);
      const edit=tighten(points,result,null,origin,claimed,ring,ensure);
      if(edit.status==='changed') result=edit.edges;
    }
    if(networkLength(points,result)>=before-.001) break;
  }
  const saved=originalLength-networkLength(points,result);
  if(saved<.001) return null;
  const polys=faces(points,result).map(face=>face.map(id=>points[id]));
  if(polys.length!==faces(points,edges).length) return null;
  for(const c of claimed.values()) if(!polys.some(p=>enclosed(c,p))) return null;
  if(loopBins(points,result,claimed).some(bin=>!bin.members.size)) return null;
  return {edges:result,saved};
}
if(typeof module!=='undefined') Object.assign(module.exports,{tightenNetwork,networkLength,shortestPath});

// Smallest enclosing face owns a cell, even for nested loops. The
// sorted set of hue/side pairs defines the product, independently of
// the order of drawing, loop direction and number of each ingredient.
function loopBins(points,edges,claimed) {
  const bins=faces(points,edges).map(ids=>{
    const poly=ids.map(id=>points[id]);
    return {ids,poly,area:signedArea(poly),members:new Map()};
  }).sort((a,b)=>a.area-b.area);
  for(const [id,c] of claimed) {
    const bin=bins.find(b=>enclosed(c,b.poly));
    if(bin) bin.members.set(id,c);
  }
  return bins;
}

// Cut one redundant arc per empty face. Between junctions all interior
// vertices have degree two, so the other side keeps every branch connected.
function collapseEmpty(points,edges,origin,claimed) {
  while(true) {
    const bins=loopBins(points,edges,claimed);
    const empty=bins.find(b=>!b.members.size);
    if(!empty) return edges;
    const adj=adjacency(edges), shared=new Set();
    for(const bin of bins) if(bin!==empty) {
      bin.ids.forEach((a,i)=>shared.add(linkKey(a,bin.ids[(i+1)%bin.ids.length])));
    }
    const ring=empty.ids;
    const stops=ring.map((id,i)=>id===origin||adj.get(id).length!==2?i:-1).filter(i=>i>=0);
    if(!stops.length) stops.push(0);
    const doubled=ring.concat(ring);
    const arcs=stops.map((start,i)=>{
      const end=stops[i+1]??stops[0]+ring.length;
      const path=asEdges(doubled.slice(start,end+1));
      const keys=path.map(([a,b])=>linkKey(a,b));
      return {keys,shared:keys.some(k=>shared.has(k)),length:networkLength(points,path)};
    });
    // A fully surrounded void must merge with one neighbor.
    arcs.sort((a,b)=>a.shared-b.shared||b.length-a.length);
    const remove=new Set(arcs[0].keys);
    edges=edges.filter(([a,b])=>!remove.has(linkKey(a,b)));
  }
}

function loopProducts(points,edges,claimed,bins=loopBins(points,edges,claimed)) {
  if(!claimed.size) return [];
  const products=new Map();
  for(const {members} of bins) {
    if(!members.size) continue;
    const ingredients=collection(members);
    const key=ingredients.map(g=>g.key).join('+');
    if(!products.has(key)) products.set(key,{key,loops:0,members:new Map()});
    const product=products.get(key);
    product.loops++;
    for(const [id,c] of members) product.members.set(id,c);
  }
  return [...products.values()].map(({key,loops,members})=>{
    const ingredients=collection(members);
    const raw=ingredients.reduce((sum,item)=>sum+item.rate,0);
    const values={Common:1,Uncommon:2,Rare:3,Epic:4,Mythic:5};
    const multiplier=ingredients.reduce((sum,g)=>sum+values[g.tier]*g.rate,0)/raw;
    const rate=raw/ingredients.length**3;
    return {key,loops,ingredients,rate,multiplier,pathRate:rate*multiplier/400};
  });
}
if(typeof module!=='undefined') Object.assign(module.exports,{loopProducts,collapseEmpty});

// Resource 00 pays for physical length, including inter-loop connectors.
// Rank exposed edges by perimeter per unit of loop income. Protect shared
// boundaries, and let an unproductive tip fail before opening any loop.
const pathPerUnit=35, failureTime=6, reserveLimit=20;
function collapseDelay(stage) {return Math.max(2,failureTime-2*stage);}
// Expand through incident edges only, so the dashed warning exactly
// covers the next connected break, even across junctions.
function fracture(edges,weakest,stage) {
  const broken=new Set();
  if(!weakest) return broken;
  const limit=3*2**Math.min(stage,2);
  const incident=new Map();
  for(const edge of edges) for(const id of edge) {
    if(!incident.has(id)) incident.set(id,[]);
    incident.get(id).push(edge);
  }
  broken.add(weakest);
  for(const edge of broken) for(const id of edge) {
    for(const neighbor of incident.get(id)) {
      broken.add(neighbor);
      if(broken.size>=limit) return broken;
    }
  }
  return broken;
}
function maintenance(points,edges,bins) {
  const adj=adjacency(edges), support=new Map();
  let income=0;
  const bonus={Common:0,Uncommon:.2,Rare:.4,Epic:.6,Mythic:.8};
  for(const {ids,members} of bins) {
    if(!members.size) continue;
    let weight=0,extra=0;
    for(const c of members.values()) {
      weight+=c.count;
      extra+=c.count*(bonus[c.tier]??0);
    }
    const kinds=new Set([...members.values()].map(c=>c.hue+'/'+c.sides));
    const rate=1+extra/weight+.75*(kinds.size-1);
    income+=rate;
    const perimeter=ids.reduce((s,a,i)=>s+distance(points[a],points[ids[(i+1)%ids.length]]),0);
    ids.forEach((a,i)=>{
      const key=linkKey(a,ids[(i+1)%ids.length]);
      support.set(key,support.has(key)?0:perimeter/rate);
    });
  }
  let weakest=null,priority=-1,longest=0;
  for(const edge of edges) {
    const [a,b]=edge,len=distance(points[a],points[b]);
    const tip=adj.get(a).length===1||adj.get(b).length===1;
    const score=tip?Infinity:(support.get(linkKey(a,b))??0);
    if(score>priority || (score===priority && len>longest)) {
      weakest=edge;priority=score;longest=len;
    }
  }
  return {income,upkeep:networkLength(points,edges)/(100*pathPerUnit),weakest};
}
function advanceReserve(amount,damage,net,seconds,limit=reserveLimit) {
  if(net>=-1e-9) return {amount:Math.min(limit,amount+Math.max(0,net)*seconds),damage:0};
  const uncovered=Math.max(0,seconds-amount/(-net));
  return {amount:Math.max(0,amount+net*seconds),damage:Math.min(failureTime,damage+uncovered)};
}
if(typeof module!=='undefined') Object.assign(module.exports,{maintenance,advanceReserve,failureTime,fracture,collapseDelay});

// A recipe is active only while its ingredients share a bounded face.
// Duplicate recipes provide redundancy, not another copy of the bonus.
const materials={
  Alloy:'20% less base upkeep',
  Lens:'35% farther vision',
  Capacitor:'+12 reserve capacity'
};
function contrast(a,b) {
  return Math.min(Math.abs(a-b),360-Math.abs(a-b))>=60;
}
function recipes(parts) {
  const names=[];
  if(new Set(parts.map(g=>g.sides)).size>1) names.push('Alloy');
  if(parts.some(a=>parts.some(b=>contrast(a.hue,b.hue)))) names.push('Lens');
  if(parts.length>=3) names.push('Capacitor');
  return names;
}
function supply(products,config) {
  const active=new Set(products.flatMap(p=>recipes(p.ingredients)));
  const types=new Set(products.flatMap(p=>p.ingredients.map(g=>g.key)));
  const possible=config.hues.length*config.sides.length;
  const goals=[];
  function need(at,label,met) {if(!met) goals.push({at,label});}
  if(possible>1) {
    need(60,'Sustain two color–shape pairs',types.size>=2);
    need(100,'Combine two pairs in one loop',products.some(p=>p.ingredients.length>1));
  }
  if(config.sides.length>1) need(135,'Alloy · mix side counts in one loop',active.has('Alloy'));
  if(config.hues.some(a=>config.hues.some(b=>contrast(a,b))))
    need(165,'Lens · mix hues at least 60° apart',active.has('Lens'));
  if(possible>=3) need(210,'Capacitor · combine three pairs',active.has('Capacitor'));
  return {active,goals,factor:active.has('Alloy')?.8:1,
    limit:reserveLimit+(active.has('Capacitor')?12:0),sight:active.has('Lens')?1.35:1};
}
function operatingCost(length,supply) {
  const excess=supply.goals.reduce((sum,g)=>sum+Math.max(0,length-g.at),0);
  return (length*supply.factor+excess*.5)/pathPerUnit;
}
// Invert the piecewise linear cost curve at each missing supply threshold.
function supportedPath(income,supply) {
  let slope=supply.factor, total=income*pathPerUnit;
  for(const goal of supply.goals) {
    if(total<=goal.at*slope) break;
    total+=goal.at*.5;
    slope+=.5;
  }
  return total/slope;
}
if(typeof module!=='undefined') Object.assign(module.exports,{recipes,supply,operatingCost,supportedPath});
