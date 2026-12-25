"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

const notes = [
  { text: "Check the spare equipment", suffix: "," },
  { text: "share Monday’s staff roster", suffix: "," },
  { text: "refill the supply cupboard", suffix: "." },
] as const;
const colors = ["#b8efff", "#c6fc75", "#e3ccff"];
const smooth = (t: number) => t * t * (3 - 2 * t);
function signalPath(index: number, strand: number, p: number, targetY: number) {
  const path: string[] = [];
  const a = 68, b = 932, left = a + (b - a) * index / 3, right = a + (b - a) * (index + 1) / 3;
  for (let j = 0; j <= 44; j++) {
    const t = j / 44, env = Math.pow(Math.sin(Math.PI * t), .72);
    const wave = (Math.sin(t * 18 + index * 1.7) + .47 * Math.sin(t * 31 + index)) * env;
    const x0 = left + (right - left) * t, y0 = 242 + wave * (13 + strand * 2.3) + (strand - 5) * 3 * env;
    const x1 = a + (b - a) * t, y1 = targetY + (strand - 5) * .10;
    path.push(`${j ? "L" : "M"}${(x0 + (x1 - x0) * p).toFixed(1)},${(y0 + (y1 - y0) * p).toFixed(1)}`);
  }
  return path.join(" ");
}

/** A fixed, fictional example. No audio input, AI request, storage or network. */
export function NoteExample() {
  const [organized, setOrganized] = useState(false);
  const [checked, setChecked] = useState([false, false, false]);
  const phraseRefs = useRef<(HTMLElement | null)[]>([]);
  const previous = useRef<DOMRect[]>([]);
  const motions = useRef<Animation[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const signal = useRef<SVGSVGElement>(null);
  const waveProgress = useRef(0);
  const waveFrame = useRef(0);
  const interacted = useRef(false);
  const focusFirst = useRef(false);
  const autoTimer = useRef<number | undefined>(undefined);
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState<number | null>(null);

  function capturePhrases() {
    previous.current = phraseRefs.current.map(el => el?.getBoundingClientRect() ?? new DOMRect());
    motions.current.forEach(a => a.cancel());
    motions.current = [];
  }

  function toggle(keyboard: boolean) {
    interacted.current = true;
    focusFirst.current = keyboard && !organized;
    window.clearTimeout(autoTimer.current);
    capturePhrases();
    setFocused(null);
    setOrganized(v => !v);
    setChecked([false, false, false]);
  }

  useEffect(() => {
    if (!panel.current || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      setVisible(true);
      // Only animate the optional example on a deliberate scroll into view, not on arrival.
      if (!entries.some(entry => entry.intersectionRatio >= .90) || window.scrollY < 60) return;
      observer.disconnect();
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        autoTimer.current = window.setTimeout(() => {
          if (interacted.current) return;
          capturePhrases();
          setOrganized(true);
        }, 1800);
      }
    }, { threshold: [.1, .9] });
    observer.observe(panel.current);
    return () => { observer.disconnect(); window.clearTimeout(autoTimer.current); };
  }, []);

  useLayoutEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cancelAnimationFrame(waveFrame.current);
    const start = waveProgress.current;
    const end = organized ? 1 : 0;
    const getTargetYs = () => {
      const bounds = canvas.current?.getBoundingClientRect();
      if (!bounds?.height || !organized) return [80, 160, 240];
      return phraseRefs.current.map((el, i) => {
        const row = el?.parentElement?.getBoundingClientRect();
        return row ? (row.bottom - bounds.top - 2) / bounds.height * 300 : 80 + i * 80;
      });
    };
    const targets = getTargetYs();
    const paint = (p: number) => {
      waveProgress.current = p;
      signal.current?.querySelectorAll<SVGPathElement>("[data-line]").forEach(path => {
        const [i, strand] = path.dataset.line!.split(":").map(Number);
        path.setAttribute("d", signalPath(i, strand, p, targets[i] ?? 80 + i * 80));
        path.setAttribute("opacity", String(strand === 5 ? 1 : Math.max(.05, 1 - p * 1.4)));
      });
    };
    if (reduced || start === end) paint(end);
    else {
      const now = performance.now();
      const step = (ts: number) => {
        const t = Math.min(1, (ts - now) / 570);
        paint(start + (end - start) * smooth(t));
        if (t < 1) waveFrame.current = requestAnimationFrame(step);
      };
      waveFrame.current = requestAnimationFrame(step);
    }
    const onResize = () => { if (organized) { const next = getTargetYs(); next.forEach((y, i) => {targets[i] = y;}); paint(waveProgress.current); } };
    window.addEventListener("resize", onResize);
    return () => { cancelAnimationFrame(waveFrame.current); window.removeEventListener("resize", onResize); };
  }, [organized]);

  useLayoutEffect(() => {
    if (!previous.current.length) return;
    const oldRects = previous.current;
    previous.current = [];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    phraseRefs.current.forEach((el, index) => {
      if (!el || !el.animate) return;
      const before = oldRects[index];
      const after = el.getBoundingClientRect();
      motions.current.push(el.animate([
        { transform: `translate(${before.x - after.x}px, ${before.y - after.y}px)`, opacity: 0.86 },
        { transform: "translate(0, 0)", opacity: 1 },
      ], { duration: 560 + index * 55, easing: "cubic-bezier(.18,.78,.22,1)" }));
    });
  }, [organized]);

  useLayoutEffect(() => {
    if (organized && focusFirst.current) {
      focusFirst.current = false;
      panel.current?.querySelector<HTMLButtonElement>(".note-check")?.focus({ preventScroll: true });
    }
  }, [organized]);

  const reviewCount = checked.filter(Boolean).length;
  return (
    <section className="example wrap" id="example" aria-labelledby="example-title">
      <div className="example-panel" ref={panel} data-organized={organized} data-visible={visible} data-focused={focused ?? "none"}>
        <header className="example-header"><div className="example-title"><span className="example-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M3 12h3l3-7 5 14 3-7h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span><h2 id="example-title">{organized ? "Organized notes" : "Spoken note"}</h2></div><span className="example-badge">Example</span></header>
        <div className="note-canvas" ref={canvas}>
          <svg className="note-signal" ref={signal} viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">
            {notes.map((note, i) => <g key={note.text} className={`signal-group group-${i}`}>{Array.from({length: 11}, (_, strand) => <path key={strand} data-line={`${i}:${strand}`} d={signalPath(i, strand, 0, 80 + i * 80)} stroke={colors[i]} strokeOpacity={strand === 5 ? .9 : .45} strokeWidth={strand === 5 ? 2 : 1} fill="none" vectorEffect="non-scaling-stroke"/>)}</g>)}
          </svg>
          <div className="notes" aria-label={organized ? "Example checklist" : "Example spoken text"}>
            {notes.map((note, index) => <div className="note" key={note.text} onPointerEnter={() => { if (organized) setFocused(index); }} onPointerLeave={() => setFocused(null)}>
              <button type="button" className="note-check" onFocus={() => setFocused(index)} onBlur={() => setFocused(null)} aria-label={`${checked[index] ? "Uncheck" : "Check"} ${note.text}`} aria-pressed={checked[index]} disabled={!organized} onClick={() => { interacted.current = true; setChecked(old => old.map((v, i) => i === index ? !v : v)); }}>{checked[index] ? "✓" : ""}</button>
              <span className="note-phrase" ref={el => { phraseRefs.current[index] = el; }}>{note.text}<span className="punctuation">{note.suffix}</span></span>
            </div>)}
          </div>
        </div>
        <footer className="example-footer"><p aria-live="polite">{organized ? `${reviewCount} of 3 notes reviewed` : "Turn the example into a checklist."}</p><button className="organize-button" type="button" onClick={event => toggle(event.detail === 0)}>{organized ? "Reset example" : "Organize example"}<span aria-hidden="true">{organized ? "↺" : "→"}</span></button></footer>
      </div>
      <p className="example-disclosure">Fictional illustration only; no live AI or recording. Do not include patient or medical information in your email.</p>
    </section>
  );
}
