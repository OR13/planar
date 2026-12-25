function particleFlow(canvas,origin) {
  const ctx=canvas.getContext('2d');
  let points={},model,packets=[],sparks=[],last=0,emission=0;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function update(cells,edges,cycles) {
    points=cells;
    model=solveFlow(cells,edges,origin,cycles);
    const valid=p=>model.nodes.get(p.a)?.paths.some(q=>q.to.id===p.b);
    packets=packets.filter(p=>!p.loop&&valid(p));
    for(const loop of model.loops) {
      const n=Math.ceil(loop.order.length/7);
      for(let i=0;i<n;i++){
        const index=Math.floor(i*loop.order.length/n);
        packets.push({loop,index,a:loop.order[index],b:loop.order[(index+1)%loop.order.length],t:0,flux:loop.flux});
      }
    }
    if(!edges.length) {sparks=[];packets=[];emission=0;}
  }
  function next(id) {
    const options=model.nodes.get(id).out;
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
    requestAnimationFrame(frame);
    if(!model||!map.clientWidth) return;
    const dt=Math.min(.06,(now-last)/1000);
    last=now;
    const w=map.clientWidth,h=map.clientHeight,dpr=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    if(reduced.matches || model.nodes.size===1) return;
    function light(x,y,r,opacity) {
      const u=(x-cx)*scale+w/2,v=(y-cy)*scale+h/2;
      ctx.globalAlpha=opacity;
      ctx.drawImage(sprite,u-r,v-r,2*r,2*r);
    }
    emission-=dt;
    if(emission<=0) {
      const p=next(origin);
      if(p) packets.push(p);
      emission=.31;
    }
    packets=packets.filter(p=>{
      const a=points[p.a],b=points[p.b],dx=b.x-a.x,dy=b.y-a.y;
      const len=Math.hypot(dx,dy);
      const speed=80+185*Math.sqrt(Math.min(p.flux,1));
      p.t+=dt*speed/len;
      for(let i=5;i>=0;i--) {
        const t=Math.max(0,Math.min(1,p.t-i*3/len));
        light(a.x+t*dx,a.y+t*dy,Math.max(7,13*Math.sqrt(scale))*(1-i*.1),i ? .15 : 1);
      }
      if(p.t<1) return true;
      if(p.loop) {
        p.index=(p.index+1)%p.loop.order.length;
        p.a=p.b;p.b=p.loop.order[(p.index+1)%p.loop.order.length];p.t=0;
        return true;
      }
      const out=next(p.b);
      if(out) {Object.assign(p,out);return true;}
      if(model.nodes.get(p.b).paths.length===1) burst(b);
      return false;
    });
    sparks=sparks.filter(s=>{
      s.life-=dt;
      s.x+=s.vx*dt;s.y+=s.vy*dt;
      s.vx*=Math.exp(-dt*4);s.vy*=Math.exp(-dt*4);
      if(s.life<=0) return false;
      light(s.x,s.y,6,Math.min(1,s.life*4));return true;
    });
  }
  requestAnimationFrame(frame);
  return {update};
}
