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

const linkKey=(a,b)=>[a,b].sort().join('/');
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
    // With many terminals, Dijkstra avoids scanning every goal per visit.
    if(ends.size>24) h=0;
    else for(const goal of ends) h=Math.min(h,distance(p,points[goal]));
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
      if(q) visit(n,g+distance(p,q)+extra(q),id);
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

function branchProducts(bins) {
  const products=new Map();
  for(const {members} of bins) {
    if(!members.size) continue;
    const ingredients=collection(members);
    const key=ingredients.map(g=>g.key).join('+');
    if(!products.has(key)) products.set(key,{key,branches:0,members:new Map()});
    const product=products.get(key);
    product.branches++;
    for(const [id,c] of members) product.members.set(id,c);
  }
  return [...products.values()].map(({key,branches,members})=>{
    const ingredients=collection(members);
    const raw=ingredients.reduce((sum,item)=>sum+item.rate,0);
    const values={Common:1,Uncommon:2,Rare:3,Epic:4,Mythic:5};
    const multiplier=ingredients.reduce((sum,g)=>sum+values[g.tier]*g.rate,0)/raw;
    const rate=raw/ingredients.length**3;
    return {key,branches,ingredients,rate,multiplier,pathRate:rate*multiplier/400};
  });
}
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
function advanceReserve(amount,damage,net,seconds,limit=reserveLimit) {
  if(net>=-1e-9) return {amount:Math.min(limit,amount+Math.max(0,net)*seconds),damage:0};
  const uncovered=Math.max(0,seconds-amount/(-net));
  return {amount:Math.max(0,amount+net*seconds),damage:Math.min(failureTime,damage+uncovered)};
}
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
    need(100,'Combine two pairs on one branch',products.some(p=>p.ingredients.length>1));
  }
  if(config.sides.length>1) need(135,'Alloy · mix side counts on one branch',active.has('Alloy'));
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

// An origin branch is a connected component after removing the root.
// Only reachable colored sites produce. The first spanning forest also
// identifies redundant edges and their cycle paths for the warning.
function analyzeTree(points,edges,root,config) {
  const reached=new Set([root]),claims=new Map(),bins=[];
  const forest=[],parent=new Map(),cycles=[];
  function find(id) {
    let v=id;
    while(parent.has(v)) v=parent.get(v);
    if(v!==id) parent.set(id,v);
    return v;
  }
  for(const edge of edges) {
    const [a,b]=edge,x=find(a),y=find(b);
    if(x===y) cycles.push(edge);
    else {parent.set(x,y);forest.push(edge);}
  }
  // Redundant edges never combine two recipes or create a production bonus.
  const adj=adjacency(forest);
  if(points[root].count && adj.has(root)) {
    claims.set(root,points[root]);
    bins.push({members:new Map([[root,points[root]]])});
  }
  for(const start of adj.get(root)??[]) {
    if(reached.has(start)) continue;
    const queue=[start],members=new Map();
    reached.add(start);
    for(const id of queue) {
      if(points[id].count) {
        members.set(id,points[id]);
        claims.set(id,points[id]);
      }
      for(const n of adj.get(id)) if(!reached.has(n)) {
        reached.add(n);queue.push(n);
      }
    }
    if(members.size) bins.push({members});
  }
  const products=branchProducts(bins),supplies=supply(products,config);
  const patches=new Map();
  for(const c of claims.values()) {
    const key=c.center??c.id;
    const patch=patches.get(key)??{tier:c.tier,count:0};
    patch.count+=c.count;
    patches.set(key,patch);
  }
  let income=0;
  const bonus={Common:0,Uncommon:.1,Rare:.2,Epic:.3,Mythic:.4};
  for(const {tier,count} of patches.values()) income+=.36+Math.min(count,20)*.012+(bonus[tier]??0);
  const length=networkLength(points,edges)/100;
  const upkeep=operatingCost(length,supplies);
  let weakest=null,best=-1;
  for(const e of edges) {
    const [a,b]=e;
    const tip=e.some(v=>v!==root&&adj.get(v).length===1&&!points[v].count);
    const score=(!reached.has(a)?4:tip?3:adj.get(a).length===1||adj.get(b).length===1?2:1)*1e6+distance(points[a],points[b]);
    if(score>best) {weakest=e;best=score;}
  }
  const rim=new Set();
  if(cycles.length) {
    const [a,b]=cycles[0];
    const path=closeCycle(forest,a,b);
    const keys=new Set(asEdges(path).map(e=>linkKey(...e)));
    for(const edge of forest) if(keys.has(linkKey(...edge))) rim.add(edge);
    rim.add(cycles[0]);
  }
  return {reached,claims,products,supplies,income,upkeep,length,weakest,cycles,rim};
}

function pruneTree(edges,terminals) {
  const adj=adjacency(edges),remove=new Set(),queue=[];
  const degree=new Map();
  for(const [id,ns] of adj) {
    degree.set(id,ns.length);
    if(ns.length===1&&!terminals.has(id)) queue.push(id);
  }
  for(const v of queue) {
    remove.add(v);
    for(const n of adj.get(v)) if(!remove.has(n)) {
      degree.set(n,degree.get(n)-1);
      if(degree.get(n)===1&&!terminals.has(n)) queue.push(n);
    }
  }
  return edges.filter(([a,b])=>!remove.has(a)&&!remove.has(b));
}

// Compare a minimum spanning forest of existing edges with a fresh
// shared-path tree grown from the root. Search only within the incumbent
// length. Newly chosen paths touch the partial tree at their start only.
function optimizeTree(points,edges,root,ensure) {
  const len=e=>distance(points[e[0]],points[e[1]]);
  const parent=new Map(),forest=[];
  function find(v) {while(parent.has(v)) v=parent.get(v);return v;}
  for(const e of [...edges].sort((a,b)=>len(a)-len(b))) {
    const u=find(e[0]),v=find(e[1]);
    if(u!==v) {parent.set(u,v);forest.push(e);}
  }
  const terminals=new Set([root,...edges.flat().filter(id=>points[id].count)]);
  if(terminals.size===1) return forest;
  const connected=[...terminals].every(id=>find(id)===find(root));
  const incumbent=connected?pruneTree(forest,terminals):forest;
  const bound=networkLength(points,incumbent);
  const remaining=new Set(terminals),tree=new Set([root]),result=[];
  remaining.delete(root);
  let cost=0;
  while(remaining.size) {
    const path=shortestPath(points,tree,remaining,bound-cost,id=>{
      if(tree.has(id)) return false;
      ensure(id);return true;
    });
    if(!path) return incumbent;
    for(const e of asEdges(path)) {
      result.push(e);cost+=len(e);tree.add(e[1]);remaining.delete(e[1]);
    }
  }
  return result;
}
if(typeof module!=='undefined') module.exports={analyzeTree,optimizeTree,shortestPath,networkLength,
  advanceReserve,fracture,collapseDelay,recipes,supply,operatingCost,supportedPath,branchProducts};
