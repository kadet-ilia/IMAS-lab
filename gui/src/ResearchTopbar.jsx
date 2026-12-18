import React,{useEffect,useRef,useState} from "react";
import "./theme/topbar.css";
export const STAND_TITLE="Экспериментально-исследовательский стенд интеллектуальной мультиагентной системы поддержки принятия решений по обеспечению кибербезопасности";
// A4: illustrative directed information graph, not experiment telemetry.
const NODES=[[15,28],[15,71],[50,19],[50,52],[50,83],[84,50]];
const EDGES=[[0,2],[0,3],[1,3],[1,4],[2,5],[3,5],[4,5],[2,3],[3,4]];
function KnowledgeFlow(){
  return <svg className="brand-core" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle className="brand-network-ring" cx="50" cy="50" r="46"/>
    {EDGES.map(([a,b],i)=>{
      const [x,y]=NODES[a],[u,v]=NODES[b],len=Math.hypot(u-x,v-y),dx=(u-x)/len,dy=(v-y)/len;
      const X=u-dx*8,Y=v-dy*8;
      return <g key={i} className={i%2?"brand-link secondary":"brand-link"}>
        <line x1={x+dx*7} y1={y+dy*7} x2={X} y2={Y}/>
        <path d={"M "+(X-dx*5-dy*2.7)+" "+(Y-dy*5+dx*2.7)+" L "+X+" "+Y+" L "+(X-dx*5+dy*2.7)+" "+(Y-dy*5-dx*2.7)}/>
        <g transform={"translate("+x+" "+y+")"}><circle className="brand-packet" r="2.4" style={{"--packet-x":(u-x)+"px","--packet-y":(v-y)+"px","--packet-duration":(1.7+(i%4)*.23)+"s","--packet-delay":(-i*.37)+"s"}}/></g>
      </g>;
    })}
    {NODES.map(([x,y],i)=><g key={i} className="brand-agent" transform={"translate("+x+" "+y+")"}>
      <circle className="brand-agent-halo" r="8.5" style={{"--agent-delay":(-i*.41)+"s"}}/>
      <circle className="brand-agent-shell" r="5.6"/><circle className="brand-agent-center" r="2.2"/>
    </g>)}
  </svg>;
}
// B2: typing / readable hold / staggered dimming / blank. No layout shifts.
const TYPING=4300,HOLD=7000,FADE=2200,BLANK=700,PERIOD=TYPING+HOLD+FADE+BLANK;
const WORDS=STAND_TITLE.split(" ");
function StandTitle({still}){
  const visual=useRef(null);
  useEffect(()=>{
    if(still||!visual.current||typeof Element.prototype.animate!=="function")return;
    const letters=[...visual.current.querySelectorAll(".stand-letter")];
    const animations=letters.map((letter,i)=>{
      const start=TYPING*(i+1)/letters.length/PERIOD,end=(TYPING+HOLD)/PERIOD;
      const loss=end+FADE/PERIOD*(.12+((i*37)%101)/101*.38);
      return letter.animate([{opacity:0,offset:0},{opacity:0,offset:Math.max(0,start-.0005)},{opacity:1,offset:start},{opacity:1,offset:end},{opacity:.72,offset:end+(loss-end)*.45},{opacity:1,offset:loss},{opacity:0,offset:Math.min(loss+FADE/PERIOD*.42,(TYPING+HOLD+FADE)/PERIOD)},{opacity:0,offset:1}],{duration:PERIOD,iterations:Infinity,easing:"linear"});
    });
    return ()=>animations.forEach(a=>a.cancel());
  },[still]);
  return <h1 className="stand-title" title={STAND_TITLE} aria-label={STAND_TITLE}>
    <span ref={visual} className="stand-title-visual" aria-hidden="true">{WORDS.map((word,i)=><React.Fragment key={i}>{i>0?" ":null}<span className="stand-word">{Array.from(word).map((letter,j)=><span className="stand-letter" key={j}>{letter}</span>)}</span></React.Fragment>)}</span>
  </h1>;
}
// C1: deterministic dot matrix; no background animation loop.
function DotMatrix({still}){
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current,bar=canvas?.parentElement;
    if(!canvas||!bar)return;
    const ctx=canvas.getContext("2d");if(!ctx)return;
    let frame=0,pointer=null;
    const paint=()=>{
      frame=0;const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
      const dpr=Math.min(window.devicePixelRatio||1,2),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
      if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
      ctx.fillStyle=getComputedStyle(bar).getPropertyValue("--accent").trim()||"#4f8dff";
      for(let y=8,row=0;y<h;y+=16,row++)for(let x=8,col=0;x<w;x+=16,col++){
        const variation=((row*73+col*137+row*col*17)%97)/96;
        const p=pointer&&!still?Math.max(0,1-Math.hypot(x-pointer.x,y-pointer.y)/104)**2:0;
        ctx.globalAlpha=.10+.19*variation+.52*p;ctx.beginPath();ctx.arc(x,y,.55+variation*.83+p*2.85,0,Math.PI*2);ctx.fill();
      }
      ctx.globalAlpha=1;
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(paint)};
    const move=e=>{if(still||e.pointerType==="touch")return;const r=canvas.getBoundingClientRect();pointer={x:e.clientX-r.left,y:e.clientY-r.top};schedule()};
    const leave=()=>{pointer=null;schedule()};
    const resize=new ResizeObserver(schedule);resize.observe(bar);
    const theme=new MutationObserver(schedule);theme.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme","data-sketch"]});
    bar.addEventListener("pointermove",move,{passive:true});bar.addEventListener("pointerleave",leave);
    window.addEventListener("resize",schedule);schedule();
    return ()=>{resize.disconnect();theme.disconnect();bar.removeEventListener("pointermove",move);bar.removeEventListener("pointerleave",leave);window.removeEventListener("resize",schedule);if(frame)cancelAnimationFrame(frame)};
  },[still]);
  return <canvas ref={ref} className="topbar-dot-matrix" aria-hidden="true"/>;
}
export default function ResearchTopbar({children,showCatalog=true}){
  const [paused,setPaused]=useState(false),[reduced,setReduced]=useState(()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(()=>{const media=window.matchMedia("(prefers-reduced-motion: reduce)");const sync=()=>setReduced(media.matches);media.addEventListener("change",sync);sync();return ()=>media.removeEventListener("change",sync)},[]);
  const still=paused||reduced;
  return <header className="topbar" data-motion={still?"still":"animated"}>
    <DotMatrix still={still}/>
    <div className="brand"><span className="brand-orbit" aria-hidden="true"><KnowledgeFlow/></span><StandTitle still={still}/>
      <button type="button" className="topbar-motion-toggle" aria-pressed={still} disabled={reduced} aria-label="Отключить анимацию верхней панели" title={reduced?"Анимация отключена системной настройкой":paused?"Возобновить анимацию":"Приостановить анимацию"} onClick={()=>setPaused(v=>!v)}>
        <svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{still?<path d="M7 4l9 6-9 6z"/>:<path d="M7 4v12M13 4v12"/>}</svg>
      </button>
      <button type="button" className="topbar-home-button" aria-label="На стартовую страницу" title="Вернуться на стартовую страницу IMAS CyberSec"
        onClick={()=>{
          const theme=globalThis.IMASTheme;
          const mode=document.documentElement.dataset.themeMode || theme.read();
          location.assign(theme.landingURL(mode));
        }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9 21v-7h6v7"/>
        </svg><span>Стартовая</span>
      </button>
      {showCatalog&&<button type="button" className="topbar-home-button topbar-catalog-button" aria-label="Открыть каталог экспериментов" title="Вернуться к выбору эксперимента"
        onClick={()=>{
          const theme=globalThis.IMASTheme;
          location.assign(theme.catalogURL(document.documentElement.dataset.themeMode||theme.read()));
        }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
        </svg><span>Эксперименты</span>
      </button>}
    </div>{children}
  </header>;
}
