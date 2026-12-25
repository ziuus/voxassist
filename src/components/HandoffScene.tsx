"use client";

import { useEffect, useRef, useState } from "react";

const notes = [
  { text:"Check the spare equipment", detail:"Equipment check", color:"#a8f5ff", category:"Equipment" },
  { text:"Share Monday’s staff roster", detail:"Roster reminder", color:"#c6fc75", category:"Staff roster" },
  { text:"Refill the supply cupboard", detail:"Supply reminder", color:"#e1c5ff", category:"Supplies" },
] as const;
const clamp = (x:number) => Math.min(1, Math.max(0,x));
const smooth = (x:number) => { const t=clamp(x); return t*t*(3-2*t); };

function ribbonPath(index:number, strand:number, p:number) {
  const k=smooth(p), out=[];
  const a=72;
  const b=940;
  const baseX=a+(b-a)*(index/3);
  const endX=a+(b-a)*((index+1)/3);
  for(let j=0;j<=72;j++) {
    const t=j/72, u=baseX+(endX-baseX)*t;
    const env=Math.pow(Math.sin(Math.PI*t),.72);
    const wave=(Math.sin(t*18.1+index*1.5)+.53*Math.sin(t*36+index))*env;
    const spread=(strand-10)*3.8;
    const y0=221+wave*(30+strand*2.3)+spread*env;
    const x1=a+(b-a)*t;
    const y1=151+index*115+(strand-10)*.105;
    const x=u+(x1-u)*k, y=y0+(y1-y0)*k;
    out.push(`${j===0?'M':'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return out.join(' ');
}

export function HandoffMark() {
  return <svg viewBox="0 105 1000 270" className="hero-ribbon" aria-hidden="true">{notes.map((n,i)=><g key={n.category}>{[2,6,10,14,18].map(strand=><path key={strand} d={ribbonPath(i,strand,0)} stroke="#2445ff" strokeWidth={strand===10?3:1.5} strokeOpacity={strand===10?1:.35} fill="none" vectorEffect="non-scaling-stroke"/>)}</g>)}</svg>;
}

export function HandoffScene() {
  const section=useRef<HTMLElement>(null), panel=useRef<HTMLDivElement>(null), svg=useRef<SVGSVGElement>(null);
  const [selected,setSelected]=useState<number|null>(null);
  const [review,setReview]=useState(false);
  const [checked,setChecked]=useState([false,false,false]);
  const [reduced,setReduced]=useState(false);
  useEffect(()=>{
    const mq=window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0, previous=-1;
    const update=()=>{
      frame=0;
      if(!section.current || !panel.current || !svg.current)return;
      const rect=section.current.getBoundingClientRect();
      const range=Math.max(1,rect.height-panel.current.offsetHeight);
      const v=mq.matches || range===1 ? 1 : clamp(-rect.top/range);
      if(Math.abs(v-previous)<.002)return;
      previous=v;
      const morph=smooth((v-.10)/.62), text=smooth((v-.55)/.25);
      const phaseY=smooth((v-.23)/.30), phaseX=smooth((v-.51)/.27);
      panel.current.style.setProperty('--morph',String(morph));
      panel.current.style.setProperty('--text-progress',String(text));
      panel.current.style.setProperty('--phase-y',String(phaseY));
      panel.current.style.setProperty('--phase-x',String(phaseX));
      svg.current.querySelectorAll<SVGPathElement>('[data-ribbon]').forEach((path)=>{
        const [i,s]=path.dataset.ribbon!.split(':').map(Number);
        path.setAttribute('d',ribbonPath(i,s,morph));
        path.setAttribute('opacity',String(s===10?1:1-morph*.94));
      });
      setReview(v>.78 || mq.matches);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
    const change=()=>{previous=-1;setReduced(mq.matches);schedule();};
    change();window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);mq.addEventListener('change',change);
    return()=>{window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);mq.removeEventListener('change',change);cancelAnimationFrame(frame);};
  },[]);
  const jump=()=>{
    if(!section.current || !panel.current)return;
    const y=window.scrollY+section.current.getBoundingClientRect().top+Math.max(0,section.current.offsetHeight-panel.current.offsetHeight)*.88;
    window.scrollTo({top:y,behavior:reduced?'auto':'smooth'});
  };
  return <section className="handoff" ref={section} id="example" aria-labelledby="scene-title">
    <div className="scene" ref={panel} data-review={review}>
      <div className="scene-inner">
        <header className="scene-top"><span className="tag"><i/> FICTIONAL STAFF NOTE</span><span>02 / FROM VOICE TO REVIEW</span></header>
        <div className="scene-heading"><h2 id="scene-title">{review ? "A clear draft." : "One spoken thought."}</h2><p>{review ? "Explore or check off the illustrative tasks below. Nothing is stored." : "Three routine tasks, said naturally. Scroll to see them become a draft checklist."}</p></div>
        <div className="diagram" data-selected={selected === null ? "none" : selected}>
          <svg className="ribbons" viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true" ref={svg}>
            <defs>{notes.map((n,i)=><linearGradient key={i} id={`ribbon-grad-${i}`} x1="0" y1="0" x2="100%" y2="0"><stop stopColor={n.color} stopOpacity=".34"/><stop offset=".4" stopColor={n.color}/><stop offset="1" stopColor={n.color} stopOpacity=".55"/></linearGradient>)}</defs>
            {notes.map((n,i)=><g key={n.category} className={`ribbon-group group-${i}`}>{Array.from({length:21},(_,s)=><path key={s} data-ribbon={`${i}:${s}`} d={ribbonPath(i,s,0)} stroke={n.color} strokeOpacity={s===10?.95:.55} strokeWidth={s===10?2.4:1.1} fill="none" vectorEffect="non-scaling-stroke"/>)}</g>)}
          </svg>
          <div className="baseline" aria-hidden="true"/><div className="diagram-cap" aria-hidden="true"><span>ILLUSTRATIVE SIGNAL</span><span>03 DETAILS</span></div>
          {notes.map((n,i)=><div key={n.category} className={`phrase phrase-${i}`} style={{"--note-color":n.color} as React.CSSProperties}>
            <button className="phrase-button" type="button" aria-pressed={selected===i}  onClick={()=>setSelected(selected===i?null:i)}><span className="phrase-num">0{i+1}</span><span className="phrase-text">{n.text}<small>{n.detail}</small></span></button>
            <button className="review-toggle" type="button" disabled={!review} aria-label={`${checked[i]?"Uncheck":"Check"} ${n.text}`} aria-pressed={checked[i]} onClick={()=>setChecked(old=>old.map((v,j)=>i===j?!v:v))}>{checked[i]?"✓":""}</button>
          </div>)}
          <div className="diagram-foot" aria-hidden="true"><span>{review?"DRAFT · STAFF REVIEW REQUIRED":"SPOKEN PHRASES"}</span><span>{review?`${checked.filter(Boolean).length} / 3 REVIEWED`: "SCROLL TO ORGANIZE ↓"}</span></div>
        </div>
        <footer className="scene-foot"><span>Illustration only. No voice recording, generated results or patient data.</span><button type="button" className="scene-jump" onClick={jump}>{review?"Draft checklist":"Go to the draft"} <span aria-hidden="true">↓</span></button></footer>
      </div>
    </div>
  </section>;
}
