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

const linkKey=(a,b)=>[a,b].sort().join('/');
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function networkLength(points,edges) {
  return edges.reduce((s,[a,b])=>s+distance(points[a],points[b]),0);
}

// Multi-source A*. The straight-line distance to the closest destination
// is a lower bound when every edge costs its geometric length.
function shortestPath(points,sources,ends,limit,allowed,built=null) {
  const heap=[],best=new Map(),parent=new Map();
  const dynamic=typeof ends==='function';
  function visit(id,g,from) {
    if(g>=(best.get(id)??limit)) return;
    const p=points[id];
    let h=Infinity;
    // With many terminals, Dijkstra avoids scanning every goal per visit.
    if(dynamic||built||ends.size>24) h=0;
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
    if(dynamic?ends(id):ends.has(id)) {
      const path=[];
      for(let v=id;v!==null;v=parent.get(v)) path.push(v);
      return path.reverse();
    }
    const p=points[id];
    for(const n of p.neighbors) {
      if(!allowed(n,id)) continue;
      const q=points[n];
      if(q) visit(n,g+(built?.has(linkKey(id,n))?0:distance(p,q)),id);
    }
  }
  return null;
}
// Multi-source Dijkstra stops on the cheapest cell of the requested
// patch. Detached branches can be reused without paying for them twice.
function clusterRoute(points,tree,edges,center,ensure) {
  const built=tree.detached?new Set(edges.map(e=>linkKey(...e))):null;
  const path=shortestPath(points,tree.reached,id=>points[id].count&&points[id].center===center,
    Infinity,id=>{
      if(tree.reached.has(id)) return false;
      ensure(id);
      return !!points[id];
    },built);
  if(!path) return null;
  return {tip:path.at(-1),added:asEdges(path).filter(e=>!built?.has(linkKey(...e)))};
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
// A patch that answers an outstanding request completes that exchange.
// Replaying in connection order keeps requests stable as the tree reroutes.
function balanceNeeds(claims,order,partners) {
  const patches=new Map();
  for(const c of claims.values()) if(!patches.has(c.center)) patches.set(c.center,c);
  const sequence=order.filter(id=>patches.has(id));
  const known=new Set(sequence);
  for(const id of patches.keys()) if(!known.has(id)) sequence.push(id);
  const have={hue:new Set(),sides:new Set()},missing=new Map();
  for(const id of sequence) {
    const source=patches.get(id);
    let helped=false;
    for(const key of ['hue','sides']) {
      have[key].add(source[key]);
      if(missing.delete(key+source[key])) helped=true;
    }
    if(helped) continue;
    for(const {key,target} of partners(source)) {
      const request=key+target[key];
      if(!have[key].has(target[key])&&!missing.has(request))
        missing.set(request,{key,source,target});
    }
  }
  return {sequence,needs:[...missing.values()]};
}
function healthRate(tree) {
  const count=tree.needs.length;
  if(!count&&!tree.detached) return 6;
  return -(1+count*.8+Math.min(3,tree.length/45));
}

function analyzeTree(points,edges,root,order=[],partners=()=>[]) {
  const reached=new Set([root]),claims=new Map();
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
  const adj=adjacency(forest);
  for(const id of reached) {
    if(points[id].count && adj.has(id)) claims.set(id,points[id]);
    for(const n of adj.get(id)??[]) reached.add(n);
  }
  const {sequence,needs}=balanceNeeds(claims,order,partners);
  const detached=edges.some(([a])=>!reached.has(a));
  const length=networkLength(points,edges)/100;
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
  return {reached,claims,sequence,needs,detached,length,weakest,cycles,rim};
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


// First join detached trees. Then grow shared paths to the closest
// matching cells. A search stops at the first point of another component,
// so adding a path to the forest cannot make a new cycle.
function rebalance(points,edges,root,order,partners,ensure) {
  const redundant=new Set(analyzeTree(points,edges,root,order,partners).cycles);
  let next=edges.filter(edge=>!redundant.has(edge));
  let state=analyzeTree(points,next,root,order,partners);
  const extend=route=>{
    next=next.concat(asEdges(route));
    state=analyzeTree(points,next,root,state.sequence,partners);
  };
  while(state.detached) {
    const goals=new Set(next.flat().filter(id=>!state.reached.has(id)));
    const route=shortestPath(points,state.reached,goals,Infinity,id=>{
      if(state.reached.has(id)) return false;
      ensure(id);return !!points[id];
    });
    if(!route) break;
    extend(route);
  }
  const empty=!state.claims.size;
  for(let i=0;i<8&&!state.detached;i++) {
    const needs=state.needs;
    const start=empty&&i===0;
    if(!start&&!needs.length) break;
    // Multi-source Dijkstra finds the minimum added length to any
    // matching cell, including matches not presently in the viewport.
    const route=shortestPath(points,state.reached,id=>{
      const c=points[id];
      return !state.reached.has(id)&&c.count&&(start||needs.some(n=>c[n.key]===n.target[n.key]));
    },3600,id=>{
      if(state.reached.has(id)) return false;
      ensure(id);return !!points[id];
    });
    if(!route) break;
    extend(route);
  }
  const shorter=optimizeTree(points,next,root,ensure);
  const final=analyzeTree(points,shorter,root,state.sequence,partners);
  if(!final.detached&&final.needs.length<=state.needs.length)
    return {edges:shorter,order:final.sequence};
  return {edges:next,order:state.sequence};
}
if(typeof module!=='undefined') module.exports={clusterRoute,analyzeTree,optimizeTree,shortestPath,networkLength,
  balanceNeeds,healthRate,fracture,rebalance};
