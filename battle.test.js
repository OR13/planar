const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
// Run the same classic scripts as the static page without a browser.
const sim=vm.createContext({});
for(const file of ['world.js','graph.js','battle.js'])
  vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8'),sim,{filename:file});
function run(seed) {
  const g=sim.createBattle(sim.createWorld(seed),seed);
  const samples=[];
  let contacts=0,drained=false,changing=false;
  const routes=g.paths.map(p=>p.edge).concat(g.sites.flatMap(s=>s.branches));
  for(const e of routes) for(const f of routes) assert(!sim.crosses(g.points,e,f));
  for(let i=1;i<=600;i++) {
    g.step();
    if(g.lanes.length) contacts++;
    for(const t of g.teams) {
      assert.equal(t.base.owner,t);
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
  assert(contacts>300&&drained&&changing&&g.captures>0);
  console.log(seed,contacts,'ticks in contact,',g.captures,'captures');
  return JSON.stringify(samples);
}
assert.equal(run('Terra'),run('Terra'));
for(const seed of ['Spiral','Orie','Red|0|7','Planar']) run(seed);
