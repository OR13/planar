function particleFlow(canvas) {
  let origin;
  const ctx=canvas.getContext('2d');
  let points={},model,streams=[],packets=[],sparks=[],last=0,emission=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let feeds=[],pending=false;
  function invalidate() {
    if(!pending && !document.hidden) {
      pending=true;
      requestAnimationFrame(frame);
    }
  }
  reduced.addEventListener('change',invalidate);
  document.addEventListener('visibilitychange',invalidate);
  function update(cells,edges,bins,anchor) {
    invalidate();
    if(origin!==anchor) {
      origin=anchor;
      packets=[];
      sparks=[];
      emission=0;
    }
    points=cells;
    const prior=new Map(model?.outlets.map(o=>[o.a+'/'+o.b,o.delay]));
    model=solveFlow(cells,edges,origin,bins.map(bin=>bin.ids));
    const sources=new Set();
    for(const o of model.outlets) {
      o.source=o.a+'/'+o.b;
      o.delay=prior.get(o.source)??0;
      sources.add(o.source);
    }
    // Seed a continuous stream along every segment, including low-flow
    // branches. Prefer circulation over the pressure drop on loop edges.
    const currents=new Map();
    for(const {order,flux} of model.loops) order.forEach((a,i)=>{
      const b=order[(i+1)%order.length];
      const key=[a,b].sort().join('/');
      if((currents.get(key)?.flux??-1)<flux) currents.set(key,{a,b,flux});
    });
    const old=new Map(streams.map(s=>[s.key,s]));
    streams=edges.map(([a,b])=>{
      const key=[a,b].sort().join('/');
      const current=currents.get(key);
      if(current) ({a,b}=current);
      else if(model.nodes.get(a).p<model.nodes.get(b).p) [a,b]=[b,a];
      const dx=points[b].x-points[a].x,dy=points[b].y-points[a].y;
      const len=Math.hypot(dx,dy);
      const flux=current?.flux??Math.abs(model.nodes.get(a).p-model.nodes.get(b).p)*100/len;
      const rand=randomStream('stream'+key);
      const previous=old.get(key);
      const phase=previous?(previous.a===a?previous.phase:1-previous.phase):rand();
      return {key,a,b,dx,dy,len,phase,speed:42+145*Math.sqrt(flux),bend:2*rand()-1,
        grains:previous?.grains??Array.from({length:Math.ceil(len/2.7)},(_,i)=>({
          t:(i+rand())/Math.ceil(len/2.7),offset:rand()*2-1,size:.5+rand(),wave:rand()*Math.PI*2
        }))};
    });
    // Project each deposit onto the closest segment of its own face.
    // A mote enters that segment at the projection and follows its flow.
    const byKey=new Map(streams.map(s=>[s.key,s]));
    const phases=new Map(feeds.map(f=>[f.cell.id,f.phase]));
    feeds=[];
    for(const {ids,members} of bins) {
      const rim=ids.map((id,i)=>byKey.get(linkKey(id,ids[(i+1)%ids.length])));
      for(const cell of members.values()) {
        let best=Infinity, target;
        for(const edge of rim) {
          const a=points[edge.a];
          const t=Math.max(0,Math.min(1,((cell.x-a.x)*edge.dx+(cell.y-a.y)*edge.dy)/edge.len**2));
          const dx=a.x+t*edge.dx-cell.x,dy=a.y+t*edge.dy-cell.y;
          const len=Math.hypot(dx,dy);
          if(len<best) {
            best=len;
            target={edge,t,dx,dy,len};
          }
        }
        const rand=randomStream('feed'+cell.id);
        feeds.push({...target,cell,phase:phases.get(cell.id)??rand(),bend:(rand()-.5)*Math.min(44,best*.35)});
      }
    }
    const valid=p=>model.nodes.get(p.a)?.paths.some(q=>q.to.id===p.b);
    const circulating=new Map();
    for(const p of packets) if(p.loop) {
      if(!circulating.has(p.loop.key)) circulating.set(p.loop.key,[]);
      circulating.get(p.loop.key).push(p);
    }
    packets=packets.filter(p=>!p.loop&&!p.deposit&&valid(p)&&(!p.source||sources.has(p.source)));
    for(const loop of model.loops) {
      loop.key=loop.order.join('/');
      const saved=circulating.get(loop.key);
      if(saved) {
        for(const p of saved) {p.loop=loop;p.flux=loop.flux;packets.push(p);}
        continue;
      }
      const rand=randomStream('orbit'+loop.key);
      const n=Math.ceil(loop.order.length/3);
      for(let i=0;i<n;i++){
        const index=Math.floor((i+rand()*.8)*loop.order.length/n);
        packets.push({loop,index,a:loop.order[index],b:loop.order[(index+1)%loop.order.length],t:rand(),pace:.72+rand()*.62,wave:rand()*Math.PI*2,swirl:rand()*10-5,flux:loop.flux});
      }
    }
    if(!edges.length) {sparks=[];packets=[];emission=0;}
  }
  function next(id,packet) {
    const node=model.nodes.get(id);
    if(packet?.source && (node.onLoop||id===origin)) return;
    // Off the rims the remaining graph is a forest. Never turn back.
    const options=packet?.source?node.feed.filter(e=>e.id!==packet.a):node.out;
    let choice=Math.random()*options.reduce((s,e)=>s+e.flux,0);
    for(const opt of options) if((choice-=opt.flux)<=0) return {a:id,b:opt.id,t:0,flux:opt.flux};
  }
  function burst(at) {
    for(let i=0;i<13;i++){
      const angle=Math.random()*Math.PI*2, velocity=40+Math.random()*105;
      sparks.push({x:at.x,y:at.y,vx:velocity*Math.cos(angle),vy:velocity*Math.sin(angle),life:.25+Math.random()*.25});
    }
  }
  const sprite=document.createElement('canvas');
  sprite.width=sprite.height=48;
  const g=sprite.getContext('2d'), glow=g.createRadialGradient(24,24,0,24,24,24);
  for(const [r,a] of [[0,1],[.16,1],[.26,.6],[.55,.16],[1,0]]) glow.addColorStop(r,'rgba(255,255,255,'+a+')');
  g.fillStyle=glow;
  g.fillRect(0,0,48,48);
  function frame(now) {
    pending=false;
    if(!model||document.hidden||!map.clientWidth) return;
    if(streams.length&&!reduced.matches) invalidate();
    const dt=Math.min(.06,(now-last)/1000);
    last=now;
    const w=map.clientWidth,h=map.clientHeight,dpr=Math.min(devicePixelRatio,scale<.4?1.25:2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    if(model.nodes.size===1) return;
    function light(x,y,r,opacity) {
      const u=(x-cx)*scale+w/2,v=(y-cy)*scale+h/2;
      if(u< -r||v< -r||u>w+r||v>h+r) return;
      ctx.globalAlpha=opacity;
      ctx.drawImage(sprite,u-r,v-r,2*r,2*r);
    }
    const time=reduced.matches?0:now*.001;
    const size=Math.max(.55,Math.min(1.5,Math.sqrt(scale)));
    // Keep screen-space spacing roughly constant at low zoom.
    const stride=Math.min(8,Math.max(1,Math.round(1/scale)));
    const radius=3.4*size*Math.min(1.4,Math.sqrt(stride));
    const halfW=(w/2+15)/scale,halfH=(h/2+15)/scale;
    for(const s of streams) {
      if(!reduced.matches) s.phase=(s.phase+s.speed*dt/s.len)%1;
      const a=points[s.a];
      if(Math.abs(a.x+s.dx/2-cx)>halfW+Math.abs(s.dx/2) ||
         Math.abs(a.y+s.dy/2-cy)>halfH+Math.abs(s.dy/2)) continue;
      for(let i=0;i<s.grains.length;i+=stride) {
        const grain=s.grains[i];
        const wave=Math.sin(grain.wave+time*(1.6+grain.size));
        const t=(1+s.phase+grain.t+wave*.026)%1;
        const curl=Math.sin(t*Math.PI)*(s.bend*6+2*Math.sin(t*6+time*1.8));
        const drift=(grain.offset*3.8+wave*2.2)/size;
        const d=(curl+drift)/s.len;
        const x=a.x+s.dx*t-s.dy*d,y=a.y+s.dy*t+s.dx*d;
        const opacity=.56+.26*wave;
        light(x,y,radius*grain.size,opacity);
      }
    }
    for(const f of feeds) {
      const {cell,dx,dy,len,edge}=f;
      if(Math.abs(cell.x+dx/2-cx)>halfW+Math.abs(dx/2)+24 ||
         Math.abs(cell.y+dy/2-cy)>halfH+Math.abs(dy/2)+24) continue;
      const interval=Math.max(.55,1.7/Math.sqrt(cell.count));
      if(!reduced.matches) f.phase+=dt/interval;
      const duration=Math.max(.38,len/175);
      const arrival=duration/interval;
      if(!reduced.matches && Math.floor(f.phase-arrival)>Math.floor(f.phase-arrival-dt/interval)) {
        packets.push({a:edge.a,b:edge.b,t:f.t,flux:edge.flux,deposit:true});
      }
      f.phase%=1;
      for(let age=f.phase*interval;age<duration;age+=interval) {
        for(let i=0;i<4;i++) {
          const t=Math.max(0,(age-i*.023)/duration);
          const curve=f.bend*Math.sin(t*Math.PI)/(len||1);
          light(cell.x+t*dx-curve*dy,cell.y+t*dy+curve*dx,(5-i*.65)*size,
            Math.min(1,t*10)*(.95-i*.25));
        }
      }
    }
    if(reduced.matches) return;
    for(const o of model.outlets) {
      o.delay-=dt;
      if(o.delay<=0) {
        packets.push({source:o.source,a:o.a,b:o.b,t:0,flux:o.flux});
        o.delay=.12+.08*Math.random();
      }
    }
    emission-=dt;
    if(emission<=0) {
      const p=next(origin);
      if(p) packets.push(p);
      emission=.115;
    }
    packets=packets.filter(p=>{
      const a=points[p.a],b=points[p.b],dx=b.x-a.x,dy=b.y-a.y;
      const len=Math.hypot(dx,dy);
      let speed=80+185*Math.sqrt(Math.min(p.flux,1));
      if(p.loop) speed*=p.pace*(1+.18*Math.sin(time*2+p.wave));
      p.t+=dt*speed/len;
      if(Math.abs(a.x+dx/2-cx)<=halfW+Math.abs(dx/2) &&
         Math.abs(a.y+dy/2-cy)<=halfH+Math.abs(dy/2)) {
        // Use adjacent edges as tangents so motes turn through each
        // vertex, with a different lateral oscillation for each orbit.
        let ux=0,uy=0,vx=0,vy=0,drift=0;
        if(p.loop) {
          const ids=p.loop.order;
          const before=points[ids[(p.index+ids.length-1)%ids.length]];
          const after=points[ids[(p.index+2)%ids.length]];
          ux=.28*(b.x-before.x)-dx;uy=.28*(b.y-before.y)-dy;
          vx=.28*(after.x-a.x)-dx;vy=.28*(after.y-a.y)-dy;
          drift=(p.swirl+2.5*Math.sin(time*3+p.wave))/len;
        }
        for(let i=scale<.4?0:2;i>=0;i--) {
          const t=Math.max(0,Math.min(1,p.t-i*3/len));
          const k=t*(1-t),d=4*k*drift;
          const x=a.x+t*dx+k*((1-t)*ux-t*vx)-dy*d;
          const y=a.y+t*dy+k*((1-t)*uy-t*vy)+dx*d;
          light(x,y,5.4*size*(1-i*.1),i ? .2 : .96);
        }
      }
      if(p.t<1) return true;
      if(p.deposit) return false;
      if(p.loop) {
        p.index=(p.index+1)%p.loop.order.length;
        p.a=p.b;p.b=p.loop.order[(p.index+1)%p.loop.order.length];
        p.t=(p.t-1)*len/distance(points[p.a],points[p.b]);
        return true;
      }
      const out=next(p.b,p);
      if(out) {Object.assign(p,out);return true;}
      if(p.b!==origin&&model.nodes.get(p.b).paths.length===1) burst(b);
      return false;
    });
    sparks=sparks.filter(s=>{
      s.life-=dt;
      s.x+=s.vx*dt;s.y+=s.vy*dt;
      s.vx*=Math.exp(-dt*4);s.vy*=Math.exp(-dt*4);
      if(s.life<=0) return false;
      light(s.x,s.y,3.5*size,Math.min(1,s.life*4));return true;
    });
  }
  return {update,invalidate};
}
