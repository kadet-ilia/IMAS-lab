/* Geometry and ambient neural field for the completed experiment picker.
   CSS transforms and Canvas 2D; no external libraries or WebGL. */
(() => {
  const variants=Object.freeze(["rail","orbital","coverflow","drum","helix"]);
  const count=globalThis.IMAS_EXPERIMENT_CATALOG?.length??7,half=count/2;
  const mod=(v,n=count)=>((v%n)+n)%n;
  const delta=(i,p)=>mod(i-p+half)-half;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const nearest=p=>mod(Math.round(p));
  // Size and position are CSS pixels. Depth and scale are normalized.
  function geometry(kind,i,p,w,h,tilt=0){
    const d=delta(i,p),a=d*Math.PI/half,front=(1+Math.cos(a))/2;
    const bw=Math.min(Math.max(1,w-10),clamp(w*.34,132,238)),bh=Math.min(Math.max(1,h-16),clamp(h*.62,162,300));
    const r=Math.max(0,(w-bw)*.44),ry=h*(.09+.14*clamp(tilt,0,1));
    let x=w/2,y=h*.5,k=1,rot=0,roll=0,z=front,opacity=1,hook=0;
    switch(kind){
      case "orbital":x+=Math.sin(a)*r;y=h*.46+Math.cos(a)*ry*.65;k=.51+.49*front;rot=-Math.sin(a)*35;roll=Math.sin(a)*4;break;
      case "coverflow":x+=d*Math.min(w*.235,195);y+=Math.abs(d)*h*.025;k=1-Math.min(2.8,Math.abs(d))*.19;rot=-Math.sign(d)*Math.min(58,Math.abs(d)*32);z=1-Math.abs(d)/half;opacity=Math.abs(d)>2.45?.20:1;break;
      case "drum":x+=Math.sin(a)*r*.69;y+=Math.sin(a)*h*.26;k=.48+.52*front;rot=Math.sin(a)*23;roll=Math.sin(a)*11;break;
      case "helix":x+=Math.sin(a)*r;y+=Math.sin(a+.55)*h*.20-Math.sin(.55)*h*.20;k=.48+.52*front;rot=-Math.sin(a)*36;roll=Math.sin(a)*8;break;
      default: x+=Math.sin(a)*r;y=h*.25+Math.cos(a)*ry+bh*(.55+.45*front)/2+9;k=.55+.45*front;rot=-Math.sin(a)*38;hook=h*.25+Math.cos(a)*ry;break;
    }
    if(kind==="coverflow")y+=tilt*Math.abs(d)*h*.045;
    if(kind==="drum")y+=tilt*Math.cos(a)*h*.09;
    if(kind==="helix")y+=tilt*Math.sin(a)*h*.08;
    if(kind!=="coverflow")opacity=front>.6?1:.18+.62*front;
    // Keep every projected card inside the stage; back cards may occlude
    // each other by design. The front card is always fully readable.
    x=clamp(x,bw*k/2+5,Math.max(bw*k/2+5,w-bw*k/2-5));
    y=clamp(y,bh*k/2+8,Math.max(bh*k/2+8,h-bh*k/2-8));
    return {x,y,k,rot,roll,z,opacity,bw,bh,hook,d,front};
  }
  function neuralField(canvas,owner,reduced){
    const c=canvas.getContext("2d");if(!c)return {start(){},refresh(){},stop(){}};
    let w=1,h=1,nodes=[],edges=[],raf=0,last=-Infinity,running=false,low=false,px=-1e6,py=-1e6;
    let color="#46c9bf",secondary="#0f9d8a",frames=0;
    const randFactory=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
    function palette(){
      const css=getComputedStyle(document.documentElement);
      color=css.getPropertyValue("--imas-signal").trim()||"#46c9bf";
      secondary=css.getPropertyValue("--imas-rim").trim()||color;
    }
    function rebuild(){
      const box=canvas.getBoundingClientRect();w=Math.max(1,box.width);h=Math.max(1,box.height);
      low=!!document.querySelector('.page:is([data-quality="cpu"],[data-quality="eco"])')||(navigator.hardwareConcurrency||4)<=4;
      const d=Math.min(devicePixelRatio||1,low?1:1.35,Math.sqrt((low?600000:1400000)/(w*h)));
      canvas.width=Math.max(1,Math.round(w*d));canvas.height=Math.max(1,Math.round(h*d));
      const n=Math.round(clamp(w*h/(low?23000:13000),30,low?72:120));
      const rng=randFactory(72531),radius=clamp(Math.sqrt(w*h/n)*1.75,80,195);
      nodes=Array.from({length:n},()=>({x:rng()*w,y:rng()*h,r:.55+Math.pow(rng(),1.7)*2.25,base:.16+rng()*.44,phase:rng()*Math.PI*2,speed:.55+rng()*1.7,lit:0}));
      edges=[];const seen=new Set();
      for(let i=0;i<n;i++){
        const a=nodes[i],near=nodes.map((b,j)=>({j,d:Math.hypot(a.x-b.x,a.y-b.y)})).filter(b=>b.j!==i&&b.d<radius).sort((a,b)=>a.d-b.d).slice(0,3);
        for(const b of near){const key=Math.min(i,b.j)+":"+Math.max(i,b.j);if(!seen.has(key)){seen.add(key);edges.push({i,j:b.j,alpha:.09+(1-b.d/radius)*.19,phase:rng()*6.28});}}
      }
      palette();last=-Infinity;draw(performance.now(),true);
    }
    function draw(now,force=false){
      const dt=Number.isFinite(last)?Math.min(.2,Math.max(0,(now-last)/1000)):.033;
      if(!force&&now-last<1000/(low?24:30)-1)return;
      last=now;frames++;
      c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);c.clearRect(0,0,w,h);
      const time=reduced.matches?0:now/1000,R=clamp(Math.min(w,h)*.24,105,205);
      for(const n of nodes){
        const proximity=Math.max(0,1-Math.hypot(n.x-px,n.y-py)/R);
        const target=proximity*proximity;
        n.lit+= (target-n.lit)*(reduced.matches?1:1-Math.exp(-dt*12));
        n.bright=clamp(n.base*(.73+.27*Math.sin(time*n.speed+n.phase))+.85*n.lit,.06,1);
      }
      c.lineWidth=.65;c.strokeStyle=color;
      for(const e of edges){
        const a=nodes[e.i],b=nodes[e.j];
        c.globalAlpha=clamp(e.alpha*(.78+.22*Math.sin(time*.7+e.phase))+.40*Math.max(a.lit,b.lit),0,.68);
        c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
        if(!low&&!reduced.matches&&(e.i+e.j)%9===0){
          const q=mod(time*.26+e.phase,1);c.globalAlpha=.24+.36*Math.max(a.lit,b.lit);c.fillStyle=secondary;c.beginPath();c.arc(a.x+(b.x-a.x)*q,a.y+(b.y-a.y)*q,.8,0,Math.PI*2);c.fill();
        }
      }
      for(const n of nodes){
        c.fillStyle=color;c.globalAlpha=n.bright*.16;c.beginPath();c.arc(n.x,n.y,n.r*(2.5+n.lit),0,Math.PI*2);c.fill();
        c.fillStyle=n.lit>.2?secondary:color;c.globalAlpha=n.bright;c.beginPath();c.arc(n.x,n.y,n.r*(.82+.45*n.lit),0,Math.PI*2);c.fill();
      }
      c.globalAlpha=1;
    }
    function frame(t){raf=0;if(!running||document.hidden||reduced.matches)return;draw(t);raf=requestAnimationFrame(frame);}
    function wake(){if(running&&!document.hidden&&!reduced.matches&&!raf)raf=requestAnimationFrame(frame);}
    function refresh(){palette();if(running){draw(performance.now(),true);wake();}}
    function pointer(e){if(!running)return;const b=canvas.getBoundingClientRect();px=e.clientX-b.left;py=e.clientY-b.top;if(reduced.matches)draw(performance.now(),true);}
    owner.addEventListener("pointermove",pointer,{passive:true});
    owner.addEventListener("pointerleave",()=>{px=py=-1e6;if(running&&reduced.matches)draw(performance.now(),true);});
    document.addEventListener("visibilitychange",()=>{if(document.hidden){cancelAnimationFrame(raf);raf=0;}else{last=-Infinity;wake();}});
    reduced.addEventListener("change",()=>{cancelAnimationFrame(raf);raf=0;refresh();});
    new ResizeObserver(()=>{if(running)rebuild();}).observe(canvas);
    return {start(){if(running)return;running=true;canvas.hidden=false;rebuild();wake();},refresh,stop(){running=false;cancelAnimationFrame(raf);raf=0;},stats(){return {nodes:nodes.length,edges:edges.length,frames,low,peak:Math.max(0,...nodes.map(n=>n.lit)),running};}};
  }
  globalThis.IMASCarousel=Object.freeze({variants,geometry,mod,delta,nearest,neuralField});
})();
