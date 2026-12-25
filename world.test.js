const assert=require('node:assert/strict');
const {routesFrom,createWorld,rules,ORIGIN,COLS,ROWS}=require('./world');
assert.throws(()=>rules('bad|360|3|2'));
assert.throws(()=>rules('bad|30|13|2'));
assert.throws(()=>rules('bad|30|3|-1'));
assert(createWorld('fixed|75|7|2').chunk(0,0).every(c=>!c.count || (c.hue===75 && c.sides===7)));
const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const first=createWorld('Terra');
const origin=first.chunk(0,0);
for(let i=1;i<=40;i++) first.chunk(-i,i);
assert.deepEqual(origin,first.chunk(0,0));
const reverse=createWorld('Terra');
for(const [x,y] of [[-200,328],[207,-212],[0,1],[1,0],[-1,-1],[0,0]]) {
  assert.deepEqual(reverse.chunk(x,y),first.chunk(x,y));
}
let live=0, dense=0, centers=0, polygons=0, passages=0;
let localHue=0,localShape=0,farHue=0,farShape=0,voids=0;
const delta=(a,b)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
for(let n=0;n<40;n++){
  const world=createWorld('test'+n);
  const cells=Object.create(null);
  for(const col of [-1,0,1]) for(const c of world.chunk(col,0)) cells[c.id]=c;
  const list=Object.values(cells);
  assert.equal(list.length,COLS*ROWS*3);
  const seen=new Set([ORIGIN]),edges=[];
  for(const id of seen) for(const other of cells[id].neighbors) if(cells[other]&&!cells[other].bridge) seen.add(other);
  assert([...seen].some(id=>cells[id].i<0));
  assert([...seen].some(id=>cells[id].i>=COLS));
  for(const [i,c] of list.entries()){
    assert(c.poly.length>=3);
    if(c.empty) {
      voids++;
      assert.equal(c.count,0);
      assert.equal(c.neighbors.length,0);
      continue;
    }
    if(c.bridge) {
      assert.equal(c.count,0);
      assert(!seen.has(c.id));
    } else if(!c.home) {
      live++;
      polygons+=c.count;
      assert(c.count>=1 && c.count<=40);
      assert.equal(c.weight,Math.min(880,125*(c.count-4)));
      assert.equal(c.height,c.hue/285);
      if(c.id===c.center) {
        centers++;
        if(c.rich) dense++;
        assert(c.rich?c.count>=32:c.count>=5 && c.count<=10);
      } else if(cells[c.center]) {
        const peak=cells[c.center];
        assert.equal(c.hue,peak.hue);
        assert.equal(c.sides,peak.sides);
        assert(c.fade<peak.fade && c.count<peak.count);
      }
      for(const [end,via] of routesFrom(cells,c.id,[])) {
        assert(!cells[end].bridge && !cells[end].empty);
        if(!via) continue;
        passages++;
        assert(cells[via].bridge && c.neighbors.includes(via) && cells[via].neighbors.includes(end));
        const after=routesFrom(cells,end,[[c.id,end,via]]);
        assert(!after.has(c.id) && ![...after.values()].includes(via));
      }
    }
    for(const id of c.neighbors){
      const b=cells[id];
      if(!b) continue;
      assert(b.neighbors.includes(c.id));
      if(id<c.id) continue;
      assert(Math.hypot(c.x-b.x,c.y-b.y)>=51.999);
      const far=list[(i+220)%list.length];
      if(c.count && b.count && far.count) {
      localHue+=delta(c.hue,b.hue);
      farHue+=delta(c.hue,far.hue);
      localShape+=Math.abs(c.sides-b.sides);
      farShape+=Math.abs(c.sides-far.sides);
      }
      for(const [d,e] of edges)
        assert(!(side(c,b,d)*side(c,b,e)<0 && side(d,e,c)*side(d,e,b)<0));
      edges.push([c,b]);
    }
  }
}
assert(localHue<farHue && localShape<farShape);
assert(passages>0 && polygons/live<5 && dense/centers<.01);
console.log({live,centers,dense,passages,average:polygons/live});
console.log('40 worlds passed. Empty fraction',voids/(40*3*ROWS*COLS));
