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
  if(tree.excess) return -(1+count*.8+tree.excess*.25);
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
  const excess=Math.max(0,edges.length-12);
  return {reached,claims,sequence,needs,detached,length,weakest,cycles,rim,excess};
}


function crosses(points,[i,j],[k,l]) {
  if(i===k||i===l||j===k||j===l) return false;
  const a=points[i],b=points[j],c=points[k],d=points[l];
  const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  return side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0;
}

// First form the Euclidean minimum spanning tree between hubs. Then
// span each patch in length order, rejecting links across other trees.
function hubTree(points,root,patches) {
  const result=[],parent=new Map();
  function find(id) {
    while(parent.has(id)) id=parent.get(id);
    return id;
  }
  function join(ids) {
    const candidates=[];
    for(let i=0;i<ids.length;i++) for(let j=0;j<i;j++) {
      const a=ids[i],b=ids[j];
      candidates.push({edge:[a,b],length:distance(points[a],points[b])});
    }
    candidates.sort((a,b)=>a.length-b.length);
    let left=ids.length-1;
    for(const {edge} of candidates) {
      const a=find(edge[0]),b=find(edge[1]);
      if(a===b||result.some(e=>crosses(points,edge,e))) continue;
      parent.set(a,b);
      result.push(edge);
      if(!--left) break;
    }
  }
  join([root,...patches.map(p=>p.hub)]);
  for(const p of patches) join(p.ids);
  return rooted(result,root);
}

// Orient every edge away from the origin. Removing an edge drops its
// downstream subtree, so no invisible disconnected branches remain.
function rooted(edges,root) {
  const adj=adjacency(edges),seen=new Set([root]),out=[];
  for(const a of seen) for(const b of adj.get(a)||[]) {
    if(seen.has(b)) continue;
    seen.add(b);
    out.push([a,b]);
  }
  return out;
}

if(typeof module!=='undefined') module.exports={analyzeTree,healthRate,fracture,hubTree,rooted,crosses};
