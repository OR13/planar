// Resource traits are visual consequences of the battle's existing factor
// affinity. No extra randomness or combat-state changes enter rendering.
const PARTICLE_SHAPES={
  3:{name:'Needle rush',spread:.40,rate:1.36,size:.80,filaments:3,gaps:[5,5,18]},
  4:{name:'Dense column',spread:.62,rate:.88,size:1.20,filaments:4,gaps:[4,4,4,24]},
  5:{name:'Forked eddies',spread:.90,rate:1.04,size:.95,filaments:5,gaps:[9,3,15]},
  6:{name:'Swarm',spread:1.22,rate:1.08,size:.83,filaments:6,gaps:[6,10,7,8]},
  7:{name:'Rolling burst',spread:1.00,rate:.81,size:1.06,filaments:5,gaps:[3,3,3,3,32]}
};
function particleProfile(resource,bonus=0,contested=false) {
  const shape=PARTICLE_SHAPES[resource.sides]??PARTICLE_SHAPES[5];
  const color=1+Math.floor(resource.hue/15),boost=1+Math.max(0,bonus)*.26;
  const spacing=.82+((color*7)%24)/24*.52;
  const rate=shape.rate*(.82+color*.023)*boost*(contested?1.45:1);
  const gaps=shape.gaps.map(g=>Math.round(g*spacing/boost*10)/10);
  const dashes=gaps.flatMap(g=>[.1,g]),cycle=dashes.reduce((sum,d)=>sum+d,0);
  return {name:shape.name,color,spread:shape.spread*(.85+((color*5)%24)/24*.34),filaments:shape.filaments,
    size:shape.size*(1+Math.max(0,bonus)*.12),seconds:cycle/(15*rate),dashes,cycle,rate,bonus};
}
if(typeof module!=='undefined') module.exports={particleProfile};
