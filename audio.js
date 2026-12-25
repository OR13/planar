// All sound comes from noise. A bank of narrow resonators brings out
// pitches in the broadband signal, like wind across different pipes.
const keys = {'1A': {midi:44, intervals:[0,2,3,5,7,8,10]}};

function scoreGraph(cells, edges, origin) {
  const degree = new Map();
  const notes = edges.map(([a,b]) => {
    for (const id of [a,b]) degree.set(id,(degree.get(id)||0)+1);
    const c = cells[b];
    const direction=Math.atan2(c.y-cells[a].y,c.x-cells[a].x);
    const interval=Math.floor((direction+Math.PI)*7/(2*Math.PI))%7;
    const size=Math.hypot(c.x-cells[a].x,c.y-cells[a].y);
    return {
      pitch: (origin===undefined?c.home:b===origin)?7:interval+(size>110?14:7),
      pan: Math.tanh((c.x-750)/1000),
      length: .5+Math.min(1,size/160)
    };
  });
  // Deleting a point can split a tree. Count independent loops in
  // every remaining component, even when it is detached from the origin.
  const parent=new Map();
  function root(id) {
    while(parent.has(id)) id=parent.get(id);
    return id;
  }
  let cycles=0;
  for(const [a,b] of edges) {
    const u=root(a),v=root(b);
    if(u===v) cycles++;
    else parent.set(v,u);
  }
  const branches = [...degree.values()].filter(n=>n>2).length;
  return {notes, cycles, branches,
    step: .72 - .36*(1-Math.exp(-edges.length/12))};
}

function makeAudio(ctx) {
  const gain = (output,level=0) => {
    const g = ctx.createGain();
    g.gain.value=level;
    g.connect(output);
    return g;
  };
  const limiter=ctx.createDynamicsCompressor();
  limiter.threshold.value=-10;
  limiter.knee.value=4;
  limiter.ratio.value=12;
  limiter.connect(ctx.destination);
  const master=gain(limiter);
  const music=gain(master);
  const wind=gain(master);
  const rate=ctx.sampleRate;
  const white=ctx.createBuffer(1,rate*12,rate);
  const brown=ctx.createBuffer(1,white.length,rate);
  const w=white.getChannelData(0), b=brown.getChannelData(0);
  const rand=randomStream('Planar / wind');
  for(let i=0;i<w.length;i++) w[i]=rand()*2-1;

  // Warm up from the loop's tail so that it wraps without a step.
  const leak=Math.exp(-2*Math.PI*32/rate);
  let last=0;
  for(let i=-rate;i<w.length;i++) {
    last=leak*last+w[(i+w.length)%w.length]*Math.sqrt(1-leak*leak);
    if(i>=0) b[i]=last*.32;
  }
  function loop(buffer) {
    const source=ctx.createBufferSource();
    source.buffer=buffer;
    source.loop=true;
    source.start();
    return source;
  }
  loop(brown).connect(wind);
  const air=loop(white);
  const voices=[];
  let graph, timer, next, beat, active=false, key;
  function fade(bus,to,time=.04) {
    bus.gain.setTargetAtTime(to,ctx.currentTime,time);
  }
  function tune(name) {
    key=name;
    const {midi,intervals}=keys[key];
    for(let i=0;i<21;i++) {
      const pitch=midi+intervals[i%7]+12*Math.floor(i/7);
      const hz=440*2**((pitch-69)/12);
      if(!voices[i]) {
        const filter=ctx.createBiquadFilter();
        filter.type='bandpass';
        filter.Q.value=85;
        air.connect(filter);
        const level=ctx.createGain();
        filter.connect(level);
        voices.push({filter,level,bed:gain(music)});
        level.connect(voices[i].bed);
      }
      const {filter,level}=voices[i];
      filter.frequency.value=hz;
      // Equalize bandwidth so upper notes don't overpower the bass.
      level.gain.value=.115/Math.sqrt(Math.PI*hz/(85*rate));
    }
  }
  function play({pitch,length,pan},time,volume) {
    const source=voices[pitch].level;
    const stereo=ctx.createStereoPanner();
    stereo.pan.value=pan;
    stereo.connect(music);
    const env=gain(stereo);
    source.connect(env);
    env.gain.setValueAtTime(0,time);
    env.gain.linearRampToValueAtTime(volume,time+.055);
    env.gain.exponentialRampToValueAtTime(.0001,time+length);
    setTimeout(()=>{
      source.disconnect(env);
      env.disconnect();
      stereo.disconnect();
    },1000*(length+.3));
  }
  function schedule() {
    if(!active || !graph.notes.length) return;
    const {notes,step,cycles,branches}=graph;
    const phrase=notes.slice(-12);
    next=Math.max(ctx.currentTime,next);
    while(next<ctx.currentTime+.12) {
      const note=phrase[beat%phrase.length];
      play(note,next,.95);
      if(cycles && beat%2===0)
        play({...note,pitch:note.pitch-7,pan:-note.pan},next+step/2,.65);
      if(branches && beat%4===1)
        play(phrase[(beat+branches)%phrase.length],next+step*.75,.55);
      beat++;
      next+=step;
    }
  }
  function update(state) {
    graph=state;
    const levels=Array(21).fill(0);
    levels[0]=.85;
    levels[4]=.37;
    if(state.branches) levels[2]=.46;
    if(state.cycles) levels[7]=.48;
    for(const note of state.notes) levels[note.pitch]=Math.min(.35,levels[note.pitch]+.045);
    voices.forEach(({bed},i)=>fade(bed,levels[i],.18));
    beat=0;
    next=ctx.currentTime+state.step;
    if(active && state.notes.length) play(state.notes.at(-1),ctx.currentTime,1.55);
  }
  function mode(enabled,menu,volume) {
    fade(master,enabled?volume:0,.02);
    fade(wind,menu ? .48 : .085,.12);
    fade(music,menu?0:1,.07);
    const wasActive=active;
    active=enabled&&!menu;
    if(active===wasActive) return;
    clearInterval(timer);
    if(active) {
      next=ctx.currentTime;
      timer=setInterval(schedule,60);
    }
  }
  // Detune the upper octave against the stable bass as reserves drain.
  let previous=0;
  function tension(amount) {
    if(amount===previous) return;
    previous=amount;
    for(let i=7;i<voices.length;i++) {
      const cents=(i%2?1:-1)*(i<14?32:55)*amount;
      voices[i].filter.detune.setTargetAtTime(cents,ctx.currentTime,.24);
    }
  }
  return {tune,update,mode,tension};
}

if(typeof module!=='undefined') module.exports={scoreGraph};
