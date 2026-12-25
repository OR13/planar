const assert=require('node:assert/strict');
const {analyzeTree,optimizeTree,shortestPath,networkLength,advanceReserve,
  fracture,collapseDelay,recipes,supply,operatingCost,supportedPath}=require('./graph');
const palette={hues:[0,45,180],sides:[3,7]};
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
const state=s=>analyzeTree(points,route(s),'o',palette);
assert.equal(state('om').income,0);
assert.equal(state('om ma').products[0].rate,6);
assert.equal(state('om ma').claims.size,1);
assert.equal(state('om ma').upkeep,2/35);
assert.equal(state('om ac').claims.size,0);
assert.equal(state('om ac').income,0);
const joined=state('om ma mb');
assert.equal(joined.products.length,1);
assert(joined.supplies.active.has('Alloy'));
assert.equal(joined.products[0].key,'0/3+45/7');
assert.equal(state('om ma od db').products.length,2);
const full=state('om ma mb bc');
assert.equal(full.supplies.active.size,3);
assert.equal(full.supplies.limit,32);
assert.equal(full.supplies.sight,1.35);
const ring=state('om ma mb bc ac');
assert.equal(ring.cycles.length,1);
assert.equal(ring.rim.size,4);
assert.equal(ring.products[0].rate,full.products[0].rate);
assert(ring.upkeep>full.upkeep);
assert.equal(fracture([...ring.rim],ring.cycles[0],0).size,3);
assert.equal(state('om ma od db mb').products.length,2);
assert.deepEqual(shortestPath(points,['o'],new Set(['a']),201,()=>true),['o','m','a']);
const long=route('od de ef fb bc ca');
const shorter=optimizeTree(points,long,'o',()=>{});
assert(networkLength(points,shorter)<networkLength(points,long));
const tree=analyzeTree(points,shorter,'o',palette);
assert.equal(tree.cycles.length,0);
assert.equal(tree.claims.size,3);
const tightened=optimizeTree(points,route('om ma mb bc ac'),'o',()=>{});
assert.equal(networkLength(points,tightened),400);
assert.equal(analyzeTree(points,tightened,'o',palette).claims.size,3);
console.log('Resource connections, shortest routes, cycles and tree optimization passed');
const chain=Array.from({length:20},(_,i)=>[String(i),String(i+1)]);
assert.deepEqual([0,1,2,3].map(collapseDelay),[6,4,2,2]);
assert.deepEqual([0,1,2,3].map(n=>fracture(chain,chain[9],n).size),[3,6,12,12]);
assert.deepEqual(advanceReserve(8,0,1,1000),{amount:20,damage:0});
assert.deepEqual(advanceReserve(20,0,-2,12),{amount:0,damage:2});
const recipe=(...ingredients)=>({ingredients});
const separate=supply([recipe(red),recipe(amber)],palette);
assert.equal(separate.goals[0].at,100);
const alloy=supply([recipe(red,amber)],palette);
assert.equal(operatingCost(70,alloy),1.6);
assert.deepEqual(recipes([{hue:345,sides:3},red]),[]);
assert.deepEqual(recipes([amber,cyan]),['Lens']);
assert.equal(advanceReserve(18,0,3,6,full.supplies.limit).amount,32);
assert.equal(supply([recipe(red)],{hues:[0],sides:[3]}).goals.length,0);
for(const budget of [separate,alloy,full.supplies]) for(const len of [0,60,102,150,210,450]) {
  assert(Math.abs(supportedPath(operatingCost(len,budget),budget)-len)<1e-8);
}
console.log('Branch recipes, supply thresholds and cascading decay passed');
