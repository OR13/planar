const assert=require('node:assert/strict');
const {clusterRoute,analyzeTree,optimizeTree,shortestPath,networkLength,rebalance,healthRate,fracture}=require("./graph");
const red={hue:0,sides:3,key:'0/3'},amber={hue:45,sides:7,key:'45/7'},cyan={hue:180,sides:7,key:'180/7'};
const points={
  o:{x:0,y:0},m:{x:100,y:0},a:{x:200,y:0,...red},
  b:{x:100,y:100,...amber},c:{x:200,y:100,...cyan},
  d:{x:0,y:100},e:{x:0,y:200},f:{x:100,y:200}
};
for(const [id,p] of Object.entries(points)) {
  p.id=id;p.count=p.sides?2:0;p.height=p.hue/285;p.tier='Common';
  p.neighbors=Object.keys(points).filter(k=>k!==id&&Math.hypot(points[k].x-p.x,points[k].y-p.y)<=100);
}
const route=s=>s.split(' ').map(e=>[...e]);
for(const p of Object.values(points)) p.center=p.id;
const partners=()=>[{key:'hue',target:points.b},{key:'sides',target:points.c}];
const state=(edges,order=['a'])=>analyzeTree(points,edges,'o',order,partners);
const base=route('om ma');
const lacking=state(base);
assert.equal(lacking.needs.length,2);
assert(healthRate(lacking)<0);
assert.equal(state(route('om ma ac')).needs.length,1);
assert.equal(state(route('om ma mb')).needs.length,0);
assert.equal(analyzeTree(points,base,'o').needs.length,0);
assert.equal(state(route('om ma mb bc ca')).rim.size,4);
assert.equal(state(route('om ma bc')).detached,true);
assert.equal(state(route('om ma bc')).claims.size,1);
assert.deepEqual(shortestPath(points,new Set(['m']),id=>id==='b',101,()=>true),['m','b']);
assert.equal(shortestPath(points,new Set(['m']),id=>id==='b',99,()=>true),null);
const detour=route('od de ef fb bm ma');
assert(networkLength(points,optimizeTree(points,detour,'o',()=>{}))<networkLength(points,detour));
for(const edges of [[],base,route('om ma bc'),route('om ma mb bc ca'),detour]) {
  const result=rebalance(points,edges,'o',['a'],partners,()=>{});
  const tree=state(result.edges,result.order);
  assert(!tree.detached&&!tree.cycles.length&&!tree.needs.length);
  assert(healthRate(tree)>0);
  for(const id of edges.flat()) if(points[id].count) assert(tree.claims.has(id));
  for(const [a,b] of result.edges) assert(points[a].neighbors.includes(b));
}
assert.equal(fracture(detour,detour[2],0).size,3);
assert.equal(fracture(detour,detour[2],1).size,6);
// Both cells belong to the same deposit. The best entry depends on
// the whole tree, not the particular cell clicked.
const terrain={...points,c:{...points.c,center:'a'}};
function routeToPatch(edges) {
  return clusterRoute(terrain,analyzeTree(terrain,edges,'o'),edges,'a',()=>{});
}
assert.deepEqual(routeToPatch([]),{tip:'a',added:base});
assert.deepEqual(routeToPatch(route('od db')),{tip:'c',added:route('bc')});
assert.deepEqual(routeToPatch(base),{tip:'a',added:[]});
assert.deepEqual(routeToPatch(route('ma')),{tip:'a',added:route('om')});
assert.deepEqual(routeToPatch(route('om db bc')),{tip:'a',added:route('ma')});
console.log('Tree and balance tests passed');
