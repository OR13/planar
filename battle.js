// Fixed simulation ticks. Only the seed and the tick count affect decisions.
function createBattle(world,seed) {
  const rng=randomStream(seed+'-opponents');
  const points={},keys=new Set();
  for(let y=-2;y<=2;y++) for(let x=-2;x<=2;x++) {
    for(const c of world.chunk(x,y)) if(c.count) keys.add(c.center);
  }
  const rank=p=>Math.hypot((p.x-750)/1.65,p.y-550);
  const patches=[...keys].map(k=>world.patch(k)).sort((a,b)=>rank(a.hub)-rank(b.hub)).slice(0,17);
  const sites=patches.map(({hub,members})=>{
    for(const c of members) points[c.id]=c;
    return {hub,members,id:hub.id,owner:null,near:[],rest:0,branches:[]};
  });
  // A shared planar set of potential lanes prevents the two trees crossing.
  const paths=[],candidates=[];
  for(const a of sites) for(const b of sites) if(a.id<b.id)
    candidates.push({a,b,edge:[a.id,b.id],length:distance(a.hub,b.hub)});
  candidates.sort((a,b)=>a.length-b.length);
  for(const c of candidates) {
    const {a,b,edge,length}=c;
    if(length>2300&&a.near.length&&b.near.length) continue;
    if(paths.some(p=>crosses(points,edge,p.edge))) continue;
    paths.push(c);
    a.near.push(b);b.near.push(a);
  }
  // Keep even very sparse seeds connected across gaps in the terrain.
  const connected=new Set([sites[0]]);
  for(const s of connected) for(const n of s.near) connected.add(n);
  while(connected.size<sites.length) {
    const c=candidates.find(p=>connected.has(p.a)!==connected.has(p.b)&&
      !paths.some(q=>crosses(points,p.edge,q.edge)));
    if(!c) break;
    paths.push(c);c.a.near.push(c.b);c.b.near.push(c.a);
    const queue=new Set([c.a,c.b]);
    for(const s of queue) if(!connected.has(s)) {
      connected.add(s);for(const n of s.near) queue.add(n);
    }
  }
  const reserved=paths.map(p=>p.edge);
  for(const s of sites) {
    const {hub,members}=s;
    const nearby=members.filter(c=>c!==hub).sort((a,b)=>distance(a,hub)-distance(b,hub));
    for(const c of nearby) {
      const edge=[s.id,c.id];
      if(reserved.some(e=>crosses(points,e,edge))) continue;
      reserved.push(edge);s.branches.push(edge);
      if(s.branches.length===4) break;
    }
    const options=sites.filter(o=>o!==s).sort((a,b)=>distance(a.hub,hub)-distance(b.hub,hub));
    s.requests=['hue','sides'].map(key=>({key,target:options.find(o=>o.hub[key]!==hub[key])?.hub})).filter(r=>r.target);
    s.yield=.65+hub.sides*.095+Math.min(.6,members.length/70);
  }
  const byId=new Map(sites.map(s=>[s.id,s]));
  const sims=[...sites].sort((a,b)=>a.hub.x-b.hub.x);
  const teams=[sims[0],sims.at(-1)].map((base,i)=>{
    const t={base,i,stock:72,health:100,order:[],next:0,focus:null,edges:[],needs:[],held:[]};
    base.owner=t;return t;
  });
  const game={points,sites,teams,paths,lanes:[],tick:0,captures:0,step};
  const fronts=new Map();
  function claim(s,t) {
    s.owner=t;s.rest=game.tick+4;
    if(t) t.order.push(s.hub.center);
  }
  function inventory(t) {
    // Kruskal in route-length order. Disconnected patches lose supply.
    const parent=new Map();
    function root(s) {while(parent.has(s)) s=parent.get(s);return s;}
    const edges=[];
    for(const {a,b,edge} of paths) if(a.owner===t&&b.owner===t&&root(a)!==root(b)) {
      parent.set(root(a),root(b));edges.push(edge);
    }
    for(const s of sites) if(s.owner===t&&root(s)!==root(t.base)) claim(s,null);
    t.held=sites.filter(s=>s.owner===t);
    t.edges=rooted(edges,t.base.id);
    const claims=new Map(t.held.map(s=>[s.id,s.hub]));
    const result=balanceNeeds(claims,[...new Set(t.order)],c=>byId.get(c.id).requests);
    t.order=result.sequence;t.needs=result.needs;
    // Prune low-value local branches first, keeping the 12-link budget.
    const locals=t.held.flatMap(s=>s.branches.map((edge,i)=>({edge,
      priority:(s===t.focus?3:0)+s.yield-i+(s.near.some(n=>n.owner&&n.owner!==t)?1:0)})));
    locals.sort((a,b)=>b.priority-a.priority);
    const room=Math.max(0,12-t.edges.length);
    t.edges.push(...locals.slice(0,room).map(c=>c.edge));
    t.income=t.held.reduce((sum,s)=>sum+s.yield,0)+.28*Math.min(room,locals.length);
  }
  function decide(t) {
    const enemy=teams[1-t.i];
    const options=sites.filter(s=>!s.owner&&s.rest<=game.tick&&s.near.some(n=>n.owner===t));
    const scored=options.map(s=>{
      const matches=t.needs.filter(n=>s.hub[n.key]===n.target[n.key]).length;
      const advance=distance(s.hub,enemy.base.hub)/800;
      const pressure=s.near.filter(n=>n.owner===enemy).length;
      const value=matches*4+s.yield-advance+pressure*(t.stock>45?.42:-1)+rng()*1.5;
      return {s,value};
    }).sort((a,b)=>b.value-a.value);
    if(scored.length&&t.stock>=16&&t.held.length<12) {
      claim(scored[0].s,t);t.stock-=9;
    }
    const border=t.held.filter(s=>s.near.some(n=>n.owner===enemy));
    t.focus=border[Math.floor(rng()*border.length)]??null;
    t.next=game.tick+4+Math.floor(rng()*3);
  }
  function force(s) {
    const t=s.owner;
    const branches=t.edges.filter(e=>e[0]===s.id&&points[e[1]].center===s.hub.center).length;
    return .35+.55*s.yield+.14*branches+.007*t.stock+.004*t.health+
      (t.focus===s?1.35:0)+Math.max(0,8-t.held.length)*.18+(s===t.base?2:0);
  }
  function step() {
    game.tick++;
    const first=game.tick%2;
    for(const t of [teams[first],teams[1-first]]) if(t.next<=game.tick) decide(t);
    for(const t of teams) inventory(t);
    const active=paths.filter(({a,b})=>a.owner&&b.owner&&a.owner!==b.owner);
    const lanes=[];
    for(const p of active) {
      const a=p.a.owner.i===0?p.a:p.b,b=a===p.a?p.b:p.a;
      const prior=fronts.get(p);
      const lane=prior?.a===a?prior:{a,b,pos:.5};
      const delta=force(a)-force(b);
      lane.pos+=.022*delta+(rng()-.5)*.045;
      lane.pos=Math.max(0,Math.min(1,lane.pos));
      if(b===b.owner.base) lane.pos=Math.min(.87,lane.pos);
      if(a===a.owner.base) lane.pos=Math.max(.13,lane.pos);
      lanes.push(lane);
    }
    fronts.clear();active.forEach((p,i)=>fronts.set(p,lanes[i]));
    for(const t of teams) {
      t.drain=1.1*active.length+.095*t.held.length**2+.55*t.needs.length;
      t.stock=Math.max(0,Math.min(100,t.stock+(t.income-t.drain)*.5));
      const strain=healthRate({needs:t.needs,length:networkLength(points,t.edges)/100,excess:Math.max(0,t.edges.length-12)});
      t.health=Math.max(0,Math.min(100,t.health+.5*(strain+(t.stock>25?2.4:0)-(t.stock===0?7:0))));
    }
    // Resolve a single breakthrough per tick, then recompute supply.
    const breach=lanes.find(l=>l.pos>=1||l.pos<=0);
    if(breach) {
      const lost=breach.pos>=1?breach.b:breach.a;
      const winner=breach.pos>=1?breach.a.owner:breach.b.owner;
      claim(lost,winner.held.length<13?winner:null);winner.stock=Math.max(0,winner.stock-10);game.captures++;
    }
    for(const t of teams) if(t.health<=0) {
      const retreat=t.held.filter(s=>s.owner===t&&s!==t.base)
        .sort((a,b)=>distance(b.hub,t.base.hub)-distance(a.hub,t.base.hub))[0];
      if(retreat) claim(retreat,null);
      t.health=55;t.stock=45;t.next=game.tick+5;
    }
    for(const t of teams) inventory(t);
    game.lanes=lanes.filter(l=>l.a.owner===teams[0]&&l.b.owner===teams[1]);
  }
  for(const t of teams) inventory(t);
  return game;
}
if(typeof module!=='undefined') module.exports={createBattle};
