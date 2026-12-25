const assert=require('node:assert/strict');
const {closeCycle,enclosed,harvest,collection,solveFlow}=require('./graph');
const p={a:{x:0,y:0},b:{x:100,y:0},c:{x:100,y:100},d:{x:0,y:100},e:{x:200,y:0}};
const edges=[['a','b'],['b','c'],['c','d']];
assert.deepEqual(closeCycle(edges,'d','e'),[]);
const cycle=closeCycle(edges,'d','a');
const poly=cycle.map(id=>p[id]);
assert.equal(poly.length,4);
assert(enclosed({x:50,y:50},poly));
assert(!enclosed(p.e,poly));
const land=[
  {id:'1',x:45,y:30,hue:285,sides:12,count:4,height:1},
  {id:'2',x:25,y:50,hue:0,sides:7,count:2,height:0},
  {id:'3',x:65,y:20,hue:285,sides:12,count:1,height:1},
  {id:'4',x:205,y:50,hue:0,sides:5,count:10,height:0},
  {id:'5',x:75,y:50,hue:0,sides:10,count:2,height:0}
];
const world={chunk:(x,y)=>!x&&!y?land:[]};
const captures=harvest(world,poly,new Map());
const claimed=new Map(captures.map(c=>[c.id,c]));
assert.equal(claimed.size,4);
assert.equal(harvest(world,poly,claimed).length,0);
assert.deepEqual(collection(claimed).map(g=>[g.key,g.count,+g.rate.toFixed(2)]),[['0/10',2,20],['0/7',2,14],['285/12',5,64.8]]);
const tree=solveFlow(p,edges,'a',[]);
assert(tree.nodes.get('b').p>tree.nodes.get('c').p);
assert.equal(tree.nodes.get('d').p,0);
assert.equal(tree.nodes.get('d').out.length,0);
const loop=solveFlow(p,[...edges,['d','a'],['b','e']],'a',[cycle]);
assert(loop.loops[0].flux>0);
assert.equal(loop.nodes.get('a').out.length,2);
assert(loop.nodes.get('d').p>loop.nodes.get('b').p);
console.log('Loop capture, collection, pressure and circulation passed');

const {faces,tighten}=require('./graph');
const boundary=[['a','t'],['t','b'],['b','c'],['c','d'],['d','a'],['b','e']];
const sites={...p,t:{x:50,y:-45},q:{x:50,y:-90}};
for(const [id,pt] of Object.entries(sites)) {
  pt.neighbors=boundary.filter(edge=>edge.includes(id)).flat().filter(v=>v!==id);
}
sites.a.neighbors.push('b');
sites.b.neighbors.push('a');
const inside={x:50,y:50};
const shorter=tighten(sites,boundary,inside,'a',claimed);
assert.equal(shorter.status,'changed');
assert.equal(shorter.edges.length,5);
assert(shorter.edges.some(([a,b])=>a==='b'&&b==='e'));
assert.equal(faces(sites,shorter.edges).length,1);
assert.equal(tighten(sites,shorter.edges,inside,'a',claimed).status,'tight');
assert.equal(tighten(sites,boundary,{x:-1,y:90},'a',claimed).status,'outside');
assert.equal(tighten(sites,[...boundary,['t','q']],inside,'a',claimed).status,'tight');
const guarded=new Map([...claimed,['z',{x:50,y:-10}]]);
assert.equal(tighten(sites,boundary,inside,'a',guarded).status,'tight');
assert.equal(faces(sites,[...shorter.edges,['a','c']]).length,2);
console.log('Enclosure tightening retained junctions and protected resources');

const {tightenNetwork,networkLength}=require('./graph');
for(let sides=3;sides<12;sides++) {
  const output=(n,height)=>collection(new Map([[0,{count:1,sides:n,height,hue:0}]]))[0].rate;
  assert(output(sides,1)<output(sides+1,0));
}
// Two protected squares, a detour, a shorter crossing, and an invalid
// shortcut through a colored site. The optimum moves both attachments.
const coords=[[0,0],[2,0],[2,2],[0,2],[8,0],[10,0],[10,2],[8,2],
  [3,-3],[6,-3],[4,2],[6,2],[5,0],[4,2.5]];
const network=Object.fromEntries(coords.map(([x,y],i)=>[String(i),{x,y,neighbors:[],count:i===12?2:0}]));
const route=s=>s.split(' ').slice(1).map((id,i)=>[s.split(' ')[i],id]);
const old=[...route('0 1 2 3 0'),...route('4 5 6 7 4'),...route('1 8 9 4')];
for(const [u,v] of [...old,...route('2 10 11 7'),...route('1 12 4')]){
  network[u].neighbors.push(v);
  network[v].neighbors.push(u);
}
const loot=new Map([[0,{x:1,y:1}],[1,{x:9,y:1}]]);
const optimized=tightenNetwork(network,old,'0',loot);
assert(optimized && optimized.saved>0);
assert.equal(networkLength(network,optimized.edges),22);
assert(!optimized.edges.flat().includes('12'));
assert.equal(faces(network,optimized.edges).length,2);
assert.equal(tightenNetwork(network,optimized.edges,'0',loot),null);
console.log('Side rates and shortest inter-loop connector passed');

const {loopProducts}=require('./graph');
const board={a:{x:0,y:0},b:{x:50,y:0},c:{x:100,y:0},d:{x:100,y:100},e:{x:50,y:100},f:{x:0,y:100}};
const outer=route('a b c d e f a');
const pair=new Map([['r',{x:20,y:30,count:2,hue:0,height:0,sides:5}],['v',{x:80,y:40,count:1,hue:285,height:1,sides:10}]]);
const combined=loopProducts(board,outer,pair);
assert.equal(combined.length,1);
assert.equal(combined[0].key,'0/5+285/10');
assert.equal(combined[0].rate,20.8/8);
assert.equal(combined[0].pathRate,2.6/400);
const rarePair=new Map([...pair].map(([k,c])=>[k,{...c,tier:'Mythic'}]));
assert.equal(loopProducts(board,outer,rarePair)[0].pathRate,2.6*5/400);
const split=outer.concat([['b','e']]);
assert.equal(loopProducts(board,split,pair).length,2);
assert.deepEqual(loopProducts(board,outer,new Map([...pair].reverse())),combined);
const equal=new Map([...pair].map(([id,c])=>[id,{...c,hue:0,height:0,sides:5}]));
assert.equal(loopProducts(board,split,equal)[0].loops,2);
assert.equal(loopProducts(board,split,equal)[0].rate,15);
console.log('Composite products, split loops and pooled recipes passed');

assert.deepEqual(tree.outlets,[]);
assert.deepEqual(loop.outlets.map(o=>[o.a,o.b]),[['b','e']]);
const joinedEdges=[...edges,['d','a'],['b','e'],['e','f'],['f','g'],['g','e']];
const joinedPoints={...p,f:{x:300,y:0},g:{x:250,y:100}};
const joined=solveFlow(joinedPoints,joinedEdges,'a',faces(joinedPoints,joinedEdges));
assert.deepEqual(joined.outlets.map(o=>[o.a,o.b]),[['b','e'],['e','b']]);
assert(joined.outlets.every(o=>o.flux>0));
console.log('Loop sources feed branches and both directions between loops');

const {collapseEmpty}=require('./graph');
const square=[...edges,['d','a']];
assert.deepEqual(collapseEmpty(p,square,'a',new Map()),[]);
assert.equal(collapseEmpty(p,square,'a',claimed),square);
assert.deepEqual(collapseEmpty(p,[...square,['b','e']],'a',new Map()),[['a','b'],['b','e']]);
const withSpur=[...square,['b','f'],['f','c']];
assert.deepEqual(collapseEmpty(joinedPoints,withSpur,'a',claimed),square);
const kept=collapseEmpty(joinedPoints,joinedEdges,'a',claimed);
assert.deepEqual(kept,[...square,['b','e']]);
assert.equal(solveFlow(joinedPoints,kept,'a',faces(joinedPoints,kept)).loops.length,1);
console.log('Empty loops dissolve while retaining branches and productive faces');

const {maintenance,advanceReserve,failureTime}=require('./graph');
const budgetBins=[{ids:['a','b','c','d'],members:new Map([
  ['red',{count:3,tier:'Common'}],['purple',{count:1,tier:'Mythic'}]
])}];
const budget=maintenance(p,[...square,['b','e']],budgetBins);
assert.equal(budget.income,1.2);
assert.equal(budget.upkeep,5/35);
assert.deepEqual(budget.weakest,['b','e']);
assert.deepEqual(advanceReserve(8,0,-2,5),{amount:0,damage:1});
assert.deepEqual(advanceReserve(0,9,0,1),{amount:0,damage:0});
assert.deepEqual(advanceReserve(0,12,1,1),{amount:1,damage:0});
assert.equal(advanceReserve(0,0,-1,100).damage,failureTime);
const divided=maintenance(board,split,[
  {ids:['a','b','e','f'],members:new Map([['a',{count:1,tier:'Rare'}]])},
  {ids:['b','c','d','e'],members:new Map([['b',{count:1,tier:'Common'}]])}
]);
assert.deepEqual(divided.weakest,['c','d']);
assert.equal(divided.upkeep,networkLength(board,split)/3500);
console.log('Upkeep, rarity, failure priority, reserve exhaustion and recovery passed');
const {fracture,collapseDelay}=require('./graph');
const chain=Array.from({length:20},(_,i)=>[String(i),String(i+1)]);
assert.deepEqual([0,1,2,3].map(collapseDelay),[6,4,2,2]);
assert.deepEqual([0,1,2,3].map(n=>fracture(chain,chain[9],n).size),[3,6,12,12]);
assert.equal(fracture([...chain,['x','y']],chain[0],2).has(chain[15]),false);
assert.equal(fracture(chain.slice(0,2),chain[0],2).size,2);
console.log('Connected cascading failure and acceleration passed');

assert.deepEqual(advanceReserve(8,0,1,1000),{amount:20,damage:0});
assert.deepEqual(advanceReserve(20,0,-2,12),{amount:0,damage:2});
console.log('Bounded reserve and overextension passed');

const {supply,recipes,operatingCost,supportedPath}=require('./graph');
const palette={hues:[0,45,180],sides:[3,8]};
const red={hue:0,sides:3,key:'0/3'}, amber={hue:45,sides:8,key:'45/8'}, cyan={hue:180,sides:8,key:'180/8'};
const recipe=(...ingredients)=>({ingredients});
const separate=supply([recipe(red),recipe(amber)],palette);
assert.equal(separate.goals[0].at,100);
assert.equal(separate.active.size,0);
const alloy=supply([recipe(red,amber)],palette);
assert.equal(alloy.factor,.8);
assert.equal(alloy.sight,1);
assert.equal(alloy.goals[0].at,165);
assert.equal(operatingCost(70,alloy),1.6);
assert.equal(operatingCost(170,separate),(170+35+17.5+2.5)/35);
assert.deepEqual(recipes([{hue:345,sides:3},red]),[]);
assert.deepEqual(recipes([amber,cyan]),['Lens']);
const all=supply([recipe(red,amber,cyan)],palette);
assert.equal(all.goals.length,0);
assert.equal(all.limit,32);
assert.equal(all.sight,1.35);
assert.equal(advanceReserve(18,0,3,6,all.limit).amount,32);
assert.equal(supply([recipe(red)],{hues:[0],sides:[3]}).goals.length,0);
for(const state of [separate,alloy,all]) for(const len of [0,60,102,150,210,450]) {
  assert(Math.abs(supportedPath(operatingCost(len,state),state)-len)<1e-8);
}
console.log('Mixed recipes, supply thresholds and supported path passed');
const mixedBudget=maintenance(board,outer,[{ids:Object.keys(board),members:pair}]);
assert.equal(mixedBudget.income,1.75);
assert.equal(supply([recipe(red,amber),recipe(red,amber)],palette).factor,.8);
console.log('Composite support and duplicate effects passed');
