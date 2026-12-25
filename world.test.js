const assert=require('node:assert/strict');
const {createWorld,rules,ORIGIN,COLS,ROWS}=require('./world');
assert.throws(()=>rules('bad|360|3|2'));
assert.throws(()=>rules('bad|30|8|2'));
assert.deepEqual(rules('Terra').sides,[7,6,5,4,3]);
assert.throws(()=>rules('bad|30|3|-1'));
assert(createWorld('fixed|75|7|2').chunk(0,0).every(c=>!c.count || (c.hue===75 && c.sides===7)));
const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const landforms=new Set();
const first=createWorld('Terra');
const origin=first.chunk(0,0);
for(let i=1;i<=40;i++) first.chunk(-i,i);
assert.deepEqual(origin,first.chunk(0,0));
const reverse=createWorld('Terra');
for(const [x,y] of [[-200,328],[207,-212],[0,1],[1,0],[-1,-1],[0,0]]) {
  assert.deepEqual(reverse.chunk(x,y),first.chunk(x,y));
}
let live=0, dense=0, polygons=0, touching=0,colorEdges=0, high=0,low=0;
let localHue=0,localShape=0,farHue=0,farShape=0,voids=0;
const delta=(a,b)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
for(let n=0;n<40;n++){
  const world=createWorld('test'+n);
  const cells=Object.create(null);
  for(const col of [-1,0,1]) for(const row of [-1,0,1]) for(const c of world.chunk(col,row)) cells[c.id]=c;
  const list=Object.values(cells);
  assert.equal(list.length,COLS*ROWS*9);
  const seen=new Set([ORIGIN]),edges=[];
  for(const id of seen) for(const other of cells[id].neighbors) if(cells[other]&&!cells[other].count) seen.add(other);
  assert([...seen].some(id=>cells[id].j<0));
  assert([...seen].some(id=>cells[id].j>=ROWS));
  assert([...seen].some(id=>cells[id].i<0));
  assert([...seen].some(id=>cells[id].i>=COLS));
  assert([...seen].some(id=>cells[id].j<0));
  assert([...seen].some(id=>cells[id].j>=ROWS));
  assert([...seen].some(id=>cells[id].i<0));
  assert([...seen].some(id=>cells[id].i>=COLS));
  for(const [i,c] of list.entries()){
    assert(c.poly.length>=3);
    if(c.bridge) {
      voids++;
      assert.equal(c.count,0);
    } else if(!c.home) {
      live++;
      landforms.add(c.landform);
      assert(Math.hypot(c.x-750,c.y-550)>=360);
      polygons+=c.count;
      assert(!seen.has(c.id));
      assert(c.count>=1 && c.count<=40);
      assert.equal(c.weight,Math.min(880,125*(c.count-4)));
      assert.equal(c.height,c.hue/285);
      assert(c.sides>=3 && c.sides<=7);
      if(c.sides>=6) high++;
      if(c.sides<=5) low++;
      if(c.rich) dense++;
      assert(c.rich?c.count>=32:c.count<=9);
      assert(Number.isFinite(c.tangent));
    }
    for(const id of c.neighbors){
      const b=cells[id];
      if(!b) continue;
      assert(b.neighbors.includes(c.id));
      if(id<c.id) continue;
      assert(Math.hypot(c.x-b.x,c.y-b.y)>=51.999);
      const far=list[(i+220)%list.length];
      if(c.count && b.count) {
        colorEdges++;
        if(c.center!==b.center) touching++;
      }
      if(c.count && b.count && far.count) {
      localHue+=delta(c.hue,b.hue);
      farHue+=delta(c.hue,far.hue);
      localShape+=Math.abs(c.sides-b.sides);
      farShape+=Math.abs(c.sides-far.sides);
      }
      for(const [d,e] of edges)
        if(Math.abs(d.x-c.x)<600 && Math.abs(d.y-c.y)<600) assert(!(side(c,b,d)*side(c,b,e)<0 && side(d,e,c)*side(d,e,b)<0));
      edges.push([c,b]);
    }
  }
}
assert.equal(landforms.size,6);
assert(localHue<farHue && localShape<farShape);
assert(polygons/live<6 && dense/live<.01 && high>low);
assert(touching/colorEdges<.08);
assert(voids/(40*9*ROWS*COLS)>.83);
console.log({live,dense,high,low,touching,colorEdges,average:polygons/live});
console.log('40 worlds passed. Transit fraction',voids/(40*9*ROWS*COLS));
