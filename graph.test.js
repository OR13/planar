const assert=require('node:assert/strict');
const {analyzeTree,healthRate,fracture,hubTree,rooted,crosses}=require("./graph");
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
const {createWorld,ORIGIN}=require('./world');
for(const seed of ['Terra','Spiral','Tidal']) {
  const world=createWorld(seed);
  const cells=world.chunk(0,0);
  const points=Object.fromEntries(cells.map(c=>[c.id,c]));
  const patches=[...new Set(cells.filter(c=>c.count).map(c=>c.center))].map(key=>{
    const {hub,members}=world.patch(key);
    for(const c of members) points[c.id]=c;
    for(const c of cells.filter(c=>c.center===key)) assert(members.some(p=>p.id===c.id));
    return {hub:hub.id,ids:members.map(c=>c.id)};
  });
  const hubs=new Set([ORIGIN,...patches.map(p=>p.hub)]);
  const edges=hubTree(points,ORIGIN,patches);
  const tree=analyzeTree(points,edges,ORIGIN);
  assert(!tree.detached&&!tree.cycles.length);
  assert.equal(tree.sequence.length,patches.length);
  for(const edge of edges) {
    const [a,b]=edge;
    if(points[a].center!==points[b].center) assert(hubs.has(a)&&hubs.has(b));
    assert(!edges.some(e=>crosses(points,e,edge)));
  }
  if(edges.length>12) {
    assert(healthRate(tree)<0);
    const trimmed=rooted(edges.slice(0,12),ORIGIN);
    assert(healthRate(analyzeTree(points,trimmed,ORIGIN))>0);
  }
}
assert.deepEqual(rooted(route('om ma mb bc'), 'o'),route('om ma mb bc'));
assert.deepEqual(rooted(route('om ma bc'), 'o'),route('om ma'));
assert.equal(fracture(base,base[0],0).size,2);
console.log('Tree, patch and trim tests passed');
