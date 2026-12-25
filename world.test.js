const assert = require('node:assert/strict');
const {generate, rules} = require('./world');

assert.deepEqual(generate('Terra'),generate('Terra'));
assert.throws(()=>rules('bad|360|3|2'));
assert.throws(()=>rules('bad|30|13|2'));
assert.throws(()=>rules('bad|30|3|-1'));
assert(generate('fixed|75|7|2').every(c=>c.hue===75 && c.sides===7));
const side = (a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
let localHue=0, localShape=0, farHue=0, farShape=0;
const delta=(a,b)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
for(let n=0;n<40;n++) {
  const cells=generate('test'+n);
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
  assert.equal(seen.size,165);
}
assert(localHue<farHue && localShape<farShape);
console.log('40 connected planar worlds passed. Neighbor vs distant differences',
  {hue:localHue/farHue,sides:localShape/farShape});
