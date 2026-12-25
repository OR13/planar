// Orbital distances are measured from the singularity in a 640-unit field.
const threats=['Swarm','Armor','Raiders'];
const counters=['red–yellow','green–cyan','blue–violet'];
const tau=Math.PI*2;
function blueprint(product) {
  const parts=product?.ingredients??[];
  const roles=[...new Set(parts.map(g=>g.hue<90||g.hue>=330?0:g.hue<195?1:2))];
  const sides=Math.max(3,...parts.map(g=>g.sides));
  const power=parts.length?1+(parts.length-1)*.65+(product.multiplier-1)*.22+(sides-3)*.04:.8;
  return {roles,power,hues:parts.map(g=>g.hue),cost:parts.length?3000:6,
    name:!parts.length?'Scout':parts.length>1?'Prism': ['Flare','Lance','Swift'][roles[0]]};
}
function newDefense(random) {
  const state={time:0,wave:0,next:35,integrity:12,kills:0,started:false,
    ships:[],enemies:[],shots:[],queue:[],focus:0,upcoming:0,random};
  launch(state,blueprint());
  return state;
}
function launch(s,plan) {
  if(s.ships.length>=8||!s.integrity) return false;
  let slot=0;
  while(s.ships.some(ship=>ship.slot===slot)) slot++;
  const radius=[113,168,213][slot%3];
  const hp=Math.round(7*plan.power);
  const angle=slot*2.4;
  s.ships.push({...plan,slot,radius,hp,max:hp,cool:0,angle,x:radius*Math.cos(angle),y:radius*Math.sin(angle),
    speed:(slot%3===1?-1:1)*65/radius});
  return true;
}
function startWave(s) {
  const w=++s.wave;
  s.focus=s.upcoming;
  s.upcoming=w===1?1:w===2?2:(s.focus+1+Math.floor(s.random()*2))%3;
  const n=5+2*w+Math.floor(w*w/9);
  const side=s.random()*tau;
  for(let i=0;i<n;i++) {
    const type=w>=4 && i%4===3?(s.focus+1+Math.floor(s.random()*2))%3:s.focus;
    const hp=(2+w*.55+w*w*.035)*[1,2.4,1.15][type];
    const angle=side+(i%3)*.09+Math.floor(i/3)*2.4;
    s.queue.push({time:s.time+9*i/n,angle,radius:309,type,hp,max:hp,
      sides:w===1?0:Math.min(12,2+w+(type===1?1:0)),
      speed:([21,16,34][type]+w*.9),spin:s.random()*tau,drift:s.random()-.5});
  }
  s.next=s.time+Math.max(16,27-w*.55);
}
function advanceDefense(s,dt) {
  if(!s.integrity) return;
  for(const ship of s.ships) {
    ship.angle=(ship.angle+ship.speed*dt)%tau;
    ship.x=ship.radius*Math.cos(ship.angle);
    ship.y=ship.radius*Math.sin(ship.angle);
    ship.cool-=dt;
  }
  if(!s.started) return;
  s.time+=dt;
  if(s.time>=s.next) startWave(s);
  while(s.queue.length&&s.queue[0].time<=s.time) s.enemies.push(s.queue.shift());
  for(const e of s.enemies) {
    e.radius-=dt*e.speed;
    e.angle+=dt*(e.drift*.42+(e.type===2?.45*Math.sin(s.time*3+e.spin):0));
    e.x=e.radius*Math.cos(e.angle);
    e.y=e.radius*Math.sin(e.angle);
  }
  for(const shot of s.shots) shot.life-=dt;
  s.shots=s.shots.filter(b=>b.life>0);
  for(const ship of s.ships) {
    let target=null,best=Infinity;
    for(const e of s.enemies) {
      if(e.hp<=0) continue;
      const d=(e.x-ship.x)**2+(e.y-ship.y)**2;
      if(d<17**2&&!e.hit) {
        e.hit=true;
        ship.hp-=e.type===1?3:1;
        if(ship.hp<=0) break;
      }
      if(ship.cool>0) continue;
      const match=ship.roles.includes(e.type);
      const priority=e.radius-(match?42:0);
      if(d<(145+ship.power*16+(match?65:0))**2 && priority<best) {
        best=priority;target=e;
      }
    }
    if(!target||ship.hp<=0) continue;
    const match=ship.roles.includes(target.type);
    const harm=ship.power*(match?2.1:target.type===1?.54:1);
    target.hp-=harm;
    if(ship.roles.includes(0)) for(const e of s.enemies) {
      if(e!==target && (e.x-target.x)**2+(e.y-target.y)**2<35**2) e.hp-=harm*.55;
    }
    ship.cool=(ship.roles.includes(2)?.44:.69)/Math.sqrt(ship.power);
    s.shots.push({x:ship.x,y:ship.y,u:target.x,v:target.y,life:.14,hue:ship.hues[0]??195});
  }
  s.ships=s.ships.filter(ship=>ship.hp>0);
  s.enemies=s.enemies.filter(e=>{
    if(e.hp<=0) {s.kills++;return false;}
    if(e.radius>43) return true;
    s.integrity=Math.max(0,s.integrity-(e.type===1?2:1));
    return false;
  });
}
if(typeof module!=='undefined') module.exports={newDefense,launch,blueprint,advanceDefense};
