const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
// Run the same classic scripts as the static page without a browser.
const scripts=['world.js','graph.js','battle.js'].map(f=>fs.readFileSync(__dirname+'/'+f,'utf8')).join('\n');
const sim=vm.runInThisContext('(()=>{'+scripts+';return {createWorld,createBattle,rooted,crosses,affinity,colorNumber}})()');
assert.equal(sim.colorNumber(359),24);
assert.equal(sim.affinity({sides:3},{hue:165}),1.05);
assert.equal(sim.affinity({sides:6},{hue:105}),.45);
assert.equal(sim.affinity({sides:5},{hue:165}),0);
function run(seed) {
  const g=sim.createBattle(sim.createWorld(seed),seed);
  const samples=[];
  let contacts=0,drained=false,changing=false;
  const left=new Map(),initial=g.sites.length;
  for(let i=1;i<=600&&!g.winner;i++) {
    g.step();
    if(g.lanes.length) contacts++;
    for(const s of g.sites) {
      assert(s.left>=0&&s.left<=(left.get(s)??s.capacity));
      left.set(s,s.left);
    }
    for(const t of g.teams) {
      if(!g.winner) assert(t.base.owner===t);
      assert(t.edges.length<=12);
      assert(t.stock>=0&&t.stock<=100&&t.health>=0&&t.health<=100);
      assert.equal(t.edges.length,sim.rooted(t.edges,t.base.id).length);
      const nodes=new Set(t.edges.flat().concat(t.base.id));
      assert(t.held.every(s=>nodes.has(s.id)&&s.owner===t));
      if(g.lanes.length&&t.drain>t.income) drained=true;
      if(t.held.length>=5) changing=true;
    }
    for(const {a,b,pos} of g.lanes) {
      assert(a.owner===g.teams[0]&&b.owner===g.teams[1]);
      assert(pos>=0&&pos<=1);
    }
    if(i%20===0) samples.push(g.teams.map(t=>[t.held.length,t.stock,t.health,t.edges]).concat(g.captures));
  }
  assert(g.winner&&contacts&&drained&&changing&&g.captures>0);
  assert(g.sites.length>initial&&g.sites.some(s=>s.left===0));
  const routes=g.paths.map(p=>p.edge).concat(g.sites.flatMap(s=>s.branches));
  for(const e of routes) for(const f of routes) assert(!sim.crosses(g.points,e,f));
  const end=g.tick;
  g.step();assert.equal(g.tick,end);
  samples.push([end,g.reason,g.winner.i]);
  console.log(seed,contacts,'ticks in contact,',g.captures,'captures');
  return JSON.stringify(samples);
}
assert.equal(run('Terra'),run('Terra'));
for(const seed of ['Spiral','Orie','Red|0|7','Planar']) run(seed);
