"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { duration, reviewedDraft, segments, span } from "./fictionalConsultation";
import { fictionalAudio } from "./fictionalConsultationAudio";

const emptyReview = () => segments.map(() => false);
const timingStyle = (segment: typeof segments[number]) => ({
  "--start": `${segment.start / duration * 100}%`,
  "--span": `${(segment.end - segment.start) / duration * 100}%`,
}) as CSSProperties;
type Geometry = { element: HTMLElement; rect: DOMRect; font: number };

/** The only audio is the immutable synthetic clip. No input, storage, AI, or upload. */
export function NoteExample() {
  const [organized, setOrganized] = useState(false);
  const [reviewed, setReviewed] = useState(emptyReview);
  const [selected, setSelected] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioStatus, setAudioStatus] = useState("Choose a source span to replay its words.");
  const [copyStatus, setCopyStatus] = useState("");
  const [moving, setMoving] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const output = useRef<HTMLTextAreaElement>(null);
  const sourceEnd = useRef<number | null>(null);
  const pendingPlayback = useRef(0);
  const positions = useRef<Geometry[]>([]);
  const animations = useRef<Animation[]>([]);
  const timer = useRef(0);
  const playbackFrame = useRef(0);
  const focusFirst = useRef(false);
  const started = useRef(false);
  const reviewCount = reviewed.filter(Boolean).length;
  const draft = reviewedDraft(reviewed);
  const active = playing ? segments.findIndex(segment => elapsed >= segment.start && elapsed < segment.end) : -1;

  function stop(reset = false) {
    pendingPlayback.current++;
    cancelAnimationFrame(playbackFrame.current);
    audio.current?.pause();
    sourceEnd.current = null;
    setPlaying(false);
    if (reset && audio.current) {
      try { audio.current.currentTime = 0; } catch { /* Audio metadata may be unavailable. */ }
      setElapsed(0);
    }
    setAudioStatus(reset ? "Choose a source span to replay its words." : "Sample stopped. Choose a source span to replay.");
  }

  async function playSource(index: number | null) {
    const player = audio.current;
    if (!player) return;
    stop();
    const version = ++pendingPlayback.current;
    setSelected(index);
    const start = index === null ? 0 : segments[index].start;
    sourceEnd.current = index === null ? duration : segments[index].end;
    try {
      player.currentTime = start;
      setElapsed(start);
      await player.play();
      if (version !== pendingPlayback.current) return;
      setPlaying(true);
      const watchEnd = () => {
        if (version !== pendingPlayback.current || player.paused) return;
        if (sourceEnd.current !== null && player.currentTime >= sourceEnd.current) updateTime();
        else playbackFrame.current = requestAnimationFrame(watchEnd);
      };
      playbackFrame.current = requestAnimationFrame(watchEnd);
      setAudioStatus(index === null ? "Playing the synthetic sample." : "Playing the selected source phrase.");
    } catch {
      if (version !== pendingPlayback.current) return;
      setPlaying(false);
      setAudioStatus("Audio unavailable. The written example still works.");
    }
  }

  function updateTime() {
    const player = audio.current;
    if (!player) return;
    const limit = sourceEnd.current;
    if (limit !== null && player.currentTime >= limit) {
      stop();
      player.currentTime = limit;
      setElapsed(limit);
      setAudioStatus("Source playback ended.");
    } else {
      setElapsed(Math.min(duration, player.currentTime));
    }
  }

  function toggle(keyboard: boolean) {
    started.current = true;
    focusFirst.current = keyboard && !organized;
    positions.current = Array.from(panel.current?.querySelectorAll<HTMLElement>("[data-motion]") ?? [])
      .map(element => ({ element, rect: element.getBoundingClientRect(), font: parseFloat(getComputedStyle(element).fontSize) }));
    animations.current.forEach(animation => animation.cancel());
    animations.current = [];
    window.clearTimeout(timer.current);
    setOrganized(value => !value);
    setReviewed(emptyReview());
    setCopyStatus("");
    if (organized) {
      setSelected(null);
      stop(true);
    }
  }

  useLayoutEffect(() => {
    if (!positions.current.length || !started.current) return;
    const old = positions.current;
    positions.current = [];
    const finish = () => {
      setMoving(false);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { finish(); return; }
    setMoving(true);
    old.forEach(({element, rect, font}, index) => {
      const next = element.getBoundingClientRect();
      if (!element.animate || !next.width || !next.height) return;
      const isWord = element.dataset.motion === "word";
      const sx = isWord ? font / parseFloat(getComputedStyle(element).fontSize) : rect.width / next.width;
      const sy = isWord ? sx : rect.height / next.height;
      animations.current.push(element.animate([
        { transform: `translate(${rect.x-next.x}px,${rect.y-next.y}px) scale(${sx},${sy})` },
        { transform: "translate(0,0) scale(1)" },
      ], { duration: isWord ? 510 + index * 40 : 600, easing: "cubic-bezier(.2,.8,.22,1)" }));
    });
    timer.current = window.setTimeout(finish, 680);
  }, [organized]);

  useEffect(() => {
    if (!organized || moving || !focusFirst.current) return;
    const focusTimer = window.setTimeout(() => {
      const first = panel.current?.querySelector<HTMLButtonElement>(".clinical-check");
      if (first && !first.disabled) {
        focusFirst.current = false;
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: "nearest", behavior: "instant" });
      }
    }, 60);
    return () => window.clearTimeout(focusTimer);
  }, [organized, moving]);

  useEffect(() => () => {
    window.clearTimeout(timer.current);
    cancelAnimationFrame(playbackFrame.current);
    animations.current.forEach(animation => animation.cancel());
  }, []);

  async function copyDraft() {
    if (!draft) return;
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(draft);
      setCopyStatus("Fictional draft copied.");
    } catch {
      if (!output.current) return;
      output.current.focus();
      output.current.select();
      let copied = false;
      try { copied = document.execCommand("copy"); } catch { /* Selection stays visible. */ }
      setCopyStatus(copied ? "Fictional draft copied." : "Select the visible text to copy manually.");
    }
  }

  return (
    <section className="example wrap" id="example" aria-labelledby="example-title">
      <div className="example-panel clinical-panel" ref={panel} data-organized={organized} data-moving={moving}>
        <audio ref={audio} src={fictionalAudio} preload="metadata" onTimeUpdate={updateTime}
          onPause={() => { cancelAnimationFrame(playbackFrame.current); setPlaying(false); setAudioStatus(previous => previous.startsWith("Playing") ? "Sample paused. Choose a source span to replay." : previous); }}
          onEnded={() => { stop(); setAudioStatus("Sample ended."); }}
          onError={() => { setPlaying(false); setAudioStatus("Audio unavailable. The written example still works."); }}/>
        <header className="example-header">
          <div className="example-title"><span className="example-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M3 12h3l3-7 5 14 3-7h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            <h2 id="example-title">{organized ? "Draft notes for review" : "Fictional consultation"}</h2>
          </div>
          <button className="clinical-play" type="button" aria-pressed={playing} onClick={() => playing ? stop() : void playSource(null)}>
            <svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor" aria-hidden="true"><path d={playing ? "M5 3h4v14H5zM12 3h4v14h-4z" : "M6 3l11 7-11 7z"}/></svg>
            {playing ? "Stop sample" : "Play sample"}
          </button>
        </header>
        <div className="clinical-body">
          <div className="clinical-phrases" aria-label={organized ? "Fictional draft fields" : "Fictional spoken text"}>
            {segments.map((segment,index) => <div className="clinical-phrase" key={segment.id}
              style={timingStyle(segment)} data-active={active===index} data-selected={selected===index} data-reviewed={reviewed[index]}>
              <button type="button" className="clinical-check" disabled={!organized || moving} aria-pressed={reviewed[index]}
                aria-label={`${reviewed[index] ? "Remove" : "Review"} ${segment.field}`}
                onClick={() => { setReviewed(old => old.map((value,i) => i===index ? !value : value)); setCopyStatus(""); }}>{reviewed[index] ? "✓" : ""}</button>
              <div className="clinical-field"><span className="clinical-label">{segment.field}</span>
                <span className="clinical-words" data-motion="word"><span className="clinical-original">{segment.prefix}</span><span className="clinical-core">{segment.core}</span><span className="clinical-original">{segment.suffix}</span></span>
              </div>
              <button type="button" className="clinical-source" disabled={!organized || moving}
                aria-label={`Replay source for ${segment.field}: ${span(segment)}`} onClick={() => void playSource(index)}>{span(segment)}</button>
            </div>)}
          </div>
          <div className="clinical-timeline">
            <div className="clinical-track-head"><span>Synthetic audio</span><span>{elapsed.toFixed(2)} / {duration.toFixed(2)}s</span></div>
            <div className="clinical-track" style={{"--elapsed": `${elapsed/duration*100}%`} as CSSProperties}>
              {segments.map((segment,index) => <button className="clinical-span" key={segment.id} data-motion="time"
                data-active={active===index} data-selected={selected===index} data-reviewed={reviewed[index]}
                style={timingStyle(segment)} type="button" disabled={moving} aria-label={`Replay source: ${segment.spoken} (${span(segment)})`}
                onFocus={() => setSelected(index)} onClick={() => void playSource(index)}>{span(segment)}</button>)}
              <span className="clinical-playhead" aria-hidden="true"/>
            </div>
            <p className="clinical-audio-status" role="status">{audioStatus}</p>
          </div>
          {organized && <div className="clinical-output" aria-hidden={moving}>
            <div className="clinical-output-head"><span aria-live="polite">{reviewCount} of {segments.length} fields reviewed</span>
              <button className="clinical-copy" type="button" disabled={!reviewCount || moving} onClick={() => void copyDraft()}>Copy fictional draft <span aria-hidden="true">→</span></button></div>
            <textarea ref={output} aria-label="Fictional draft text" value={draft} readOnly rows={Math.max(2,reviewCount+1)}/>
            <p className="clinical-copy-status" role="status">{copyStatus}</p>
          </div>}
        </div>
        <footer className="example-footer"><p>{organized ? "Review the supplied fields you want to keep." : "Only the supplied words become draft fields."}</p>
          <button className="organize-button" type="button" onClick={event => toggle(event.detail===0)}>{organized ? "Reset example" : "Organize example"}<span aria-hidden="true">{organized ? "↺" : "→"}</span></button>
        </footer>
      </div>
      <p className="example-disclosure">Fictional example only. No live AI or recording. Do not include patient or medical information in your email.</p>
    </section>
  );
}
