// Each 15-degree hue band has a number from 1 to 24.
function colorNumber(hue) {return 1+Math.floor(hue/15);}
function affinity(attacker,defender) {
  let a=attacker.sides,b=colorNumber(defender.hue);
  while(b) [a,b]=[b,a%b];
  return a===attacker.sides?1.05:a>1 ? .45 : 0;
}
// Fixed simulation ticks. Only the seed and the tick count affect decisions.
function createBattle(world,seed) {
  const rng=randomStream(seed+'-opponents');
  const points={},sites=[],paths=[],byId=new Map(),byKey=new Map();
  const explored=new Set(),reserved=[];
  // Each newly held patch reveals its surrounding range bins. Viewing
  // terrain never reveals it to an AI or advances its random stream.
  function reveal(col,row) {
    const added=[];
    for(let y=row-1;y<=row+1;y++) for(let x=col-1;x<=col+1;x++) {
      const key=x+','+y;
      if(explored.has(key)) continue;
      explored.add(key);
      const patch=world.patch(key);
      if(!patch) continue;
      const {hub,members}=patch;
      for(const c of members) points[c.id]=c;
      const capacity=16+members.reduce((sum,c)=>sum+c.count*.23,0);
      const s={hub,members,id:hub.id,col:x,row:y,owner:null,near:[],rest:0,branches:[],
        yield:.8+hub.sides*.16,capacity,left:capacity,spent:0};
      sites.push(s);byId.set(s.id,s);byKey.set(key,s);added.push(s);
    }
    if(!added.length) return;
    const candidates=[];
    for(const a of added) for(const b of sites) {
      if(a===b||added.includes(b)&&a.id>b.id) continue;
      const length=distance(a.hub,b.hub);
      if(length<3600) candidates.push({a,b,edge:[a.id,b.id],length});
    }
    for(const c of candidates.sort((a,b)=>a.length-b.length)) {
      const {a,b,edge,length}=c;
      if(length>2450&&a.near.length>=2&&b.near.length>=2) continue;
      if(reserved.some(e=>crosses(points,edge,e))) continue;
      paths.push(c);reserved.push(edge);a.near.push(b);b.near.push(a);
    }
    paths.sort((a,b)=>a.length-b.length);
    for(const s of added) {
      const options=sites.filter(o=>o!==s).sort((a,b)=>distance(a.hub,s.hub)-distance(b.hub,s.hub));
      s.requests=['hue','sides'].map(key=>({key,target:options.find(o=>o.hub[key]!==s.hub[key])?.hub})).filter(r=>r.target);
      s.cells=[...s.members].sort((a,b)=>distance(a,s.hub)-distance(b,s.hub));
      for(const c of s.cells.slice(1)) {
        const edge=[s.id,c.id];
        if(reserved.some(e=>crosses(points,e,edge))) continue;
        reserved.push(edge);s.branches.push(edge);
      }
    }
  }
  reveal(0,0);
  const sims=[...sites].sort((a,b)=>a.hub.x-b.hub.x);
  const teams=[sims[0],sims.at(-1)].map((base,i)=>{
    const t={base,i,stock:72,health:100,order:[],next:0,focus:null,edges:[],needs:[],held:[]};
    base.owner=t;return t;
  });
  const game={points,sites,teams,paths,byKey,lanes:[],tick:0,captures:0,step,winner:null};
  for(const t of teams) reveal(t.base.col,t.base.row);
  const fronts=new Map();
  function claim(s,t) {
    s.owner=t;s.rest=game.tick+4;
    if(t) {t.order.push(s.hub.center);reveal(s.col,s.row);}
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
    const claims=new Map(t.held.filter(s=>s.left>0).map(s=>[s.id,s.hub]));
    const result=balanceNeeds(claims,[...new Set(t.order)],c=>byId.get(c.id).requests);
    t.order=result.sequence;t.needs=result.needs;
    // Prune low-value local branches first, keeping the 12-link budget.
    const locals=[];
    for(const s of t.held) if(s.left>0&&s.branches.length) {
      const reach=Math.ceil((1-s.left/s.capacity)*s.branches.length);
      for(let j=0;j<Math.min(4,reach);j++) {
        locals.push({edge:s.branches[reach-1-j],priority:(s===t.focus ? .35 : 0)+s.yield-j});
      }
    }
    locals.sort((a,b)=>b.priority-a.priority);
    t.edges.push(...locals.slice(0,Math.max(0,12-t.edges.length)).map(c=>c.edge));
  }
  function harvest(t) {
    t.income=0;
    for(const s of t.held) {
      const branches=t.edges.filter(e=>e[0]===s.id&&points[e[1]].center===s.hub.center).length;
      const take=Math.min(s.left,(s.yield+.32*branches)*.5);
      s.left-=take;
      s.spent=Math.floor(s.cells.length*(1-s.left/s.capacity));
      t.income+=take*2;
    }
  }
  function decide(t) {
    const enemy=teams[1-t.i];
    const options=sites.filter(s=>!s.owner&&s.left>0&&s.rest<=game.tick&&s.near.some(n=>n.owner===t));
    const scored=options.map(s=>{
      const matches=t.needs.filter(n=>s.hub[n.key]===n.target[n.key]).length;
      const advance=distance(s.hub,enemy.base.hub)/800;
      const pressure=s.near.filter(n=>n.owner===enemy).length;
      const advantage=s.near.reduce((v,n)=>n.owner!==enemy?v:v+affinity(s.hub,n.hub)-affinity(n.hub,s.hub),0);
      const value=advantage+matches*2+s.yield+s.left/20-advance+pressure*(t.stock>45?.42:-1)+rng()*1.5;
      return {s,value};
    }).sort((a,b)=>b.value-a.value);
    if(scored.length&&t.stock>=16&&t.held.length<10) {
      claim(scored[0].s,t);t.stock-=7;
    }
    const border=t.held.filter(s=>s.near.some(n=>n.owner===enemy));
    t.focus=border[Math.floor(rng()*border.length)]??null;
    t.next=game.tick+4+Math.floor(rng()*3);
  }
  function force(s) {
    const t=s.owner;
    const branches=t.edges.filter(e=>e[0]===s.id&&points[e[1]].center===s.hub.center).length;
    return .35+(s.left>0 ? .5*s.yield : 0)+.12*branches+.012*t.stock+.006*t.health+
      (t.focus===s?1.2:0)+.075*t.held.length+(s===t.base ? .35:0);
  }
  function step() {
    if(game.winner) return;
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
      const delta=force(a)-force(b)+affinity(a.hub,b.hub)-affinity(b.hub,a.hub);
      lane.pos+=.034*delta+(rng()-.5)*.045;
      lane.pos=Math.max(0,Math.min(1,lane.pos));
      lanes.push(lane);
    }
    fronts.clear();active.forEach((p,i)=>fronts.set(p,lanes[i]));
    for(const t of teams) {
      harvest(t);
      t.drain=.87*active.length+.62*t.held.length+.4*t.needs.length;
      t.stock=Math.max(0,Math.min(100,t.stock+(t.income-t.drain)*.5));
      const strain=healthRate({needs:t.needs,length:networkLength(points,t.edges)/100,excess:Math.max(0,t.edges.length-12)});
      t.health=Math.max(0,Math.min(100,t.health+.5*(strain+(t.stock>25?2.4:0)-(t.stock===0?10:0))));
    }
    // Resolve a single breakthrough per tick, then recompute supply.
    const breach=lanes.find(l=>l.pos>=1||l.pos<=0);
    if(breach) {
      const lost=breach.pos>=1?breach.b:breach.a;
      const winner=breach.pos>=1?breach.a.owner:breach.b.owner;
      if(lost===lost.owner.base) {
        game.winner=winner;game.reason='Home captured';
        for(const s of sites) if(s.owner!==winner) s.owner=null;
        if(winner.held.length>=13) {
          const source=breach.pos>=1?breach.a:breach.b;
          const leaf=winner.edges.find(([a,b])=>b!==source.id&&!winner.edges.some(([p])=>p===b));
          if(leaf) byId.get(leaf[1]).owner=null;
        }
        lost.owner=winner;
      } else claim(lost,winner.held.length<13?winner:null);
      winner.stock=Math.max(0,winner.stock-5);game.captures++;
    }
    for(const t of teams) if(!game.winner&&t.health<=0) {
      game.winner=teams[1-t.i];game.reason='Network collapse';
    }
    for(const t of teams) inventory(t);
    game.lanes=game.winner?[]:lanes.filter(l=>l.a.owner===teams[0]&&l.b.owner===teams[1]);
  }
  for(const t of teams) inventory(t);
  return game;
}
if(typeof module!=='undefined') module.exports={createBattle,colorNumber,affinity};
