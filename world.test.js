const assert = require('node:assert/strict');
const {generate, rules, MAX_RING} = require('./world');

assert.deepEqual(generate('Terra'),generate('Terra'));
assert.throws(()=>rules('bad|360|3|2'));
assert.throws(()=>rules('bad|30|13|2'));
assert.throws(()=>rules('bad|30|3|-1'));
assert(generate('fixed|75|7|2').every(c=>c.hue===75 && c.sides===7));
const side = (a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
let localHue=0, localShape=0, farHue=0, farShape=0;
const delta=(a,b)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
for(let n=0;n<40;n++) {
  const seed='test'+n;
  const cells=generate(seed,n%5);
  assert(cells[82].home && cells[82].neighbors.length>=3);
  assert(cells.some(c=>c.empty));
  assert(cells.filter(c=>c.reachable && c.layer===0).length>=60);
  for(const c of cells) {
    assert(c.poly.length>=3);
    for(const n of c.neighbors) {
      assert(Math.hypot(c.x-cells[n].x,c.y-cells[n].y)>=51.999);
    }
  }
  for(const c of cells){
    if(c.empty) {
      assert.equal(c.count,0);
      assert.equal(c.neighbors.length,0);
      assert(!c.reachable);
    } else if(!c.home) {
      assert(c.count>=8 && c.count<=40);
      assert.equal(c.weight,(c.count-24)*55);
    }
  }
  const seen=new Set([82]), edges=[];
  for(const id of seen) {
    const a=cells[id];
    for(const j of a.neighbors) {
      seen.add(j);
      const b=cells[j];
      assert(b.neighbors.includes(id));
      if(j<id) continue;
      const far=cells[(id+82)%cells.length];
      localHue+=delta(a.hue,b.hue);
      farHue+=delta(a.hue,far.hue);
      localShape+=Math.abs(a.sides-b.sides);
      farShape+=Math.abs(a.sides-far.sides);
      for(const [c,d] of edges) {
        assert(!(side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0));
      }
      edges.push([a,b]);
    }
  }
  assert.equal(seen.size,cells.filter(c=>c.reachable).length);
  for(const id of seen) assert(!cells[id].empty);
  if(n%5===MAX_RING) {
    const inner=generate(seed);
    for(const c of inner) {
      const outer=cells[c.id];
      assert.deepEqual(c.poly,outer.poly);
      assert.equal(c.count,outer.count);
      assert(c.neighbors.every(id=>outer.neighbors.includes(id)));
    }
  }
}
assert(localHue<farHue && localShape<farShape);
console.log('40 planar worlds passed. Neighbor vs distant differences',
  {hue:localHue/farHue,sides:localShape/farShape});
