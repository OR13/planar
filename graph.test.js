const assert=require('node:assert/strict');
const {closeCycle,enclosed,harvest,collection,solveFlow}=require('./graph');
const p={a:{x:0,y:0},b:{x:100,y:0},c:{x:100,y:100},d:{x:0,y:100},e:{x:200,y:0}};
const edges=[['a','b'],['b','c'],['c','d']];
assert.deepEqual(closeCycle(edges,'d','e'),[]);
const cycle=closeCycle(edges,'d','a');
const poly=cycle.map(id=>p[id]);
assert.equal(poly.length,4);
assert(enclosed({x:50,y:50},poly));
assert(!enclosed(p.e,poly));
const land=[
  {id:'1',x:45,y:30,hue:285,sides:12,count:4,height:1},
  {id:'2',x:25,y:50,hue:0,sides:7,count:2,height:0},
  {id:'3',x:65,y:20,hue:285,sides:12,count:1,height:1},
  {id:'4',x:205,y:50,hue:0,sides:5,count:10,height:0},
  {id:'5',x:75,y:50,hue:0,sides:10,count:2,height:0}
];
const world={chunk:(x,y)=>!x&&!y?land:[]};
const captures=harvest(world,poly,new Map());
const claimed=new Map(captures.map(c=>[c.id,c]));
assert.equal(claimed.size,4);
assert.equal(harvest(world,poly,claimed).length,0);
assert.deepEqual(collection(claimed).map(g=>[g.key,g.count,g.rate]),[['0/10',2,2],['0/7',2,2],['285/12',5,10]]);
const tree=solveFlow(p,edges,'a',[]);
assert(tree.nodes.get('b').p>tree.nodes.get('c').p);
assert.equal(tree.nodes.get('d').p,0);
assert.equal(tree.nodes.get('d').out.length,0);
const loop=solveFlow(p,[...edges,['d','a'],['b','e']],'a',[cycle]);
assert(loop.loops[0].flux>0);
assert.equal(loop.nodes.get('a').out.length,2);
assert(loop.nodes.get('d').p>loop.nodes.get('b').p);
console.log('Loop capture, collection, pressure and circulation passed');
