// Cache the orbital chart. Only ships, attackers and shots move each frame.
function orbitRenderer(canvas) {
  const c=canvas.getContext('2d'),chart=document.createElement('canvas');
  const g=chart.getContext('2d');
  let unit=1;
  function disk(ctx,r,fill,stroke) {
    ctx.beginPath();ctx.arc(0,0,r,0,tau);
    if(fill) {ctx.fillStyle=fill;ctx.fill();}
    if(stroke) {ctx.strokeStyle=stroke;ctx.stroke();}
  }
  function background(w,h) {
    chart.width=canvas.width=w;chart.height=canvas.height=h;
    chart.dataset.ready='true';
    unit=Math.min(w,h)/660;
    g.fillStyle='#e6e9e8';g.fillRect(0,0,w,h);
    const rand=randomStream('orbital chart');
    g.translate(w/2,h/2);g.scale(unit,unit);
    for(let i=0;i<2200;i++) {
      g.fillStyle=i%7?'#44505231':'#fff';
      g.fillRect((rand()-.5)*w/unit,(rand()-.5)*h/unit,1.15,1.15);
    }
    g.lineWidth=.7;
    for(const r of [113,168,213,300]) disk(g,r,null,'#899594');
    g.setLineDash([2,6]);
    for(const r of [85,250,285]) disk(g,r,null,'#adb6b4');
    g.setLineDash([]);
    for(let i=0;i<120;i++){
      g.rotate(tau/120);g.fillStyle='#6c7979';
      g.fillRect(0,300,i%5?.65:1.3,i%5?4:10);
    }
    const halo=g.createRadialGradient(0,0,41,0,0,100);
    halo.addColorStop(0,'white');halo.addColorStop(.2,'#ffffffad');halo.addColorStop(1,'#ffffff00');
    disk(g,100,halo);
    g.rotate(-.27);
    for(let i=0;i<90;i++){
      const a=rand()*tau,r=45+rand()**2*37;
      g.beginPath();g.ellipse(0,0,r,43+(r-43)*.37,0,a,a+rand()*3);
      g.strokeStyle=i%3?'#14181b4d':'white';g.lineWidth=.3+rand()*1.3;g.stroke();
    }
    disk(g,43,'#020304','#fff');
  }
  return function draw(state) {
    const dpr=Math.min(devicePixelRatio,2);
    const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
    if(!w||!h) return;
    if(canvas.width!==w||canvas.height!==h||!chart.dataset.ready) background(w,h);
    c.setTransform(1,0,0,1,0,0);
    c.drawImage(chart,0,0);
    c.translate(w/2,h/2);c.scale(unit,unit);
    c.lineWidth=2.4;
    c.beginPath();c.arc(0,0,39,-Math.PI/2,tau*state.integrity/12-Math.PI/2);
    c.strokeStyle=state.integrity>4?'#ffffff':'#ff694f';c.stroke();
    for(const e of state.enemies) {
      c.save();c.translate(e.x,e.y);c.rotate(e.spin+state.time*.7);
      const r=[6,11,8][e.type];
      if(!e.sides) disk(c,r,'black');
      else {
        c.beginPath();
        const star=e.sides>=7;
        const n=star?e.sides*2:e.sides;
        for(let i=0;i<n;i++){
          const a=i*tau/n,d=star&&i%2?r*.62:r;
          c.lineTo(Math.cos(a)*d,Math.sin(a)*d*(e.type===2?1.5:1));
        }
        c.closePath();c.fillStyle='black';c.fill();
        if(e.type===1) disk(c,5,null,'#aaa');
      }
      c.restore();
    }
    for(const b of state.shots) {
      c.globalAlpha=b.life/.14;c.strokeStyle='hsl('+b.hue+' 85% 40%)';
      c.beginPath();c.moveTo(b.x,b.y);c.lineTo(b.u,b.v);c.stroke();
    }
    c.globalAlpha=1;
    for(const ship of state.ships) {
      c.save();c.translate(ship.x,ship.y);c.rotate(ship.angle+Math.sign(ship.speed)*Math.PI/2);
      c.lineWidth=1.6;c.strokeStyle='#101416';c.fillStyle='#fff';
      const wings=ship.name==='Scout'?7:ship.name==='Swift'?6:ship.name==='Prism'?14:10;
      const nose=ship.name==='Lance'?20:15;
      c.beginPath();c.moveTo(nose,0);c.lineTo(-10,-wings);
      if(ship.name==='Prism') {c.lineTo(-3,-5);c.lineTo(-13,0);c.lineTo(-3,5);}
      else c.lineTo(-6,0);
      c.lineTo(-10,wings);c.closePath();c.fill();c.stroke();
      const hues=ship.hues.length?ship.hues:[195];
      for(let i=0;i<hues.length;i++){
        c.fillStyle='hsl('+hues[i]+' 88% 48%)';
        c.fillRect(-6+i*10/hues.length,-3,10/hues.length,6);
      }
      c.restore();
      if(ship.hp<ship.max) {
        c.fillStyle='#15191a';c.fillRect(ship.x-10,ship.y+16,20,2);
        c.fillStyle='#fa7147';c.fillRect(ship.x-10,ship.y+16,20*ship.hp/ship.max,2);
      }
    }
  };
}
