const assert=require('node:assert/strict'),{particleProfile}=require('./particle-profile');
const seen=new Set();
for(let sides=3;sides<=7;sides++) {
  for(let color=1;color<=24;color++) {
    const resource={sides,hue:(color-1)*15};
    const p=particleProfile(resource,0,true),q=particleProfile(resource,1.05,true);
    assert.equal(p.color,color);assert(p.seconds>0&&p.spread>0&&p.filaments>=3);
    assert(q.rate>p.rate&&q.size>p.size&&q.seconds<p.seconds);
    assert.equal(p.dashes.reduce((sum,d)=>sum+d,0),p.cycle);
    assert.deepEqual(p,particleProfile(resource,0,true));
    seen.add(JSON.stringify([p.rate,p.spread,p.dashes,p.size,p.filaments]));
  }
}
assert.equal(seen.size,120);
console.log('120 deterministic resource particle profiles and affinity boosts verified.');
