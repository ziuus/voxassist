import { WaitlistForm } from "@/components/WaitlistForm";
import { getWaitlistConfig } from "@/lib/waitlist";
import { MANUAL_INTAKE_HREF } from "@/lib/waitlist-shared";

export const dynamic = "force-dynamic";

const steps = [
  { number: "01", title: "Capture the everyday", copy: "Explore a simpler way to capture spoken staff handoffs about equipment, supplies, rosters and routine reminders." },
  { number: "02", title: "Make sense of it", copy: "Organize the details into a staff-reviewed checklist designed around how your team actually works." },
  { number: "03", title: "Keep people in control", copy: "Review the result before using it. We are learning from feedback before opening the prototype." },
];

function WaveMark({ small = false }: { small?: boolean }) {
  return <span className={small ? "wave-mark wave-small" : "wave-mark"} aria-hidden="true">
    {[18, 28, 42, 58, 36, 24, 14].map((h, i) => <i key={i} style={{ "--bar": h + "%", "--delay": (i * 0.13) + "s" } as React.CSSProperties} />)}
  </span>;
}

export default function Page() {
  const config = getWaitlistConfig();
  return (
    <main>
      <header className="site-header shell">
        <a className="brand" href="/" aria-label="VoxAssist home"><WaveMark small /><span>VoxAssist<span className="brand-period">.</span></span></a>
        <div className="header-right"><span className="header-label">Research prototype</span><a className="header-link" href="#waitlist">Early access <span aria-hidden="true">↗</span></a></div>
      </header>

      <section className="hero shell">
        <div className="hero-copy">
          <div className="eyebrow"><span className="pill-dot" /> VOICE TO STRUCTURED NOTES</div>
          <h1>Less admin.<br /><em>More clarity.</em></h1>
          <p className="hero-intro">From spoken staff handoffs to reviewable checklists.</p>
          <p className="hero-description">We’re exploring whether voice-to-structured handoff checklists can make routine clinic administration less repetitive. Help shape a thoughtful, review-first experience from the ground up.</p>
          <a className="text-link" href={config ? "#waitlist" : MANUAL_INTAKE_HREF}>{config ? "Join the waitlist" : "Request early access by email"} <span aria-hidden="true">{config ? "↓" : "↗"}</span></a>
          <div className="hero-note"><span>01 — EARLY RESEARCH</span><span>INVITE ONLY</span></div>
        </div>
        <div className="hero-visual">
          <div className="visual-card">
            <div className="visual-heading"><span className="visual-kicker"><WaveMark small /> VOICE CAPTURE</span><span className="demo-label">Fictional example</span></div>
            <div className="visual-wave" aria-hidden="true">
              {Array.from({ length: 45 }, (_, i) => <i key={i} style={{ "--height": (14 + Math.abs(Math.sin(i * 0.63) * Math.cos(i * 0.18)) * 72) + "%", "--delay": (i * 0.045) + "s" } as React.CSSProperties} />)}
            </div>
            <div className="recording-note"><span className="recording-icon">◉</span><p>“Check the spare equipment and share Monday’s staff roster.”</p></div>
            <div className="visual-divider"><span>STRUCTURED DRAFT</span><span>Review first ↘</span></div>
            <div className="note-row"><span>01</span><div><h3>Equipment check</h3><p>Review spare equipment</p></div><span className="note-check">↳</span></div>
            <div className="note-row"><span>02</span><div><h3>Roster reminder</h3><p>Share Monday’s staff roster</p></div><span className="note-check">↳</span></div>
            <div className="visual-foot"><span>Example, not a live recording.</span><span>NO PATIENT DATA</span></div>
          </div>
          <div className="visual-caption"><span>01 / From spoken thought to a clear draft</span><span>VOXASSIST STUDIO</span></div>
        </div>
      </section>

      <section className="journey">
        <div className="shell">
          <div className="section-top"><span className="eyebrow">THE IDEA</span><h2>Make the routine<br />feel less routine.</h2></div>
          <div className="steps">{steps.map((step) => <article key={step.number}><span className="step-number">{step.number}</span><h3>{step.title}</h3><p>{step.copy}</p></article>)}</div>
        </div>
      </section>

      <section className="access shell">
        <div className="access-copy">
          <div className="eyebrow"><span className="pill-dot" /> HELP SHAPE THE BETA</div>
          <h2>Built with the people who do the work.</h2>
          <p>Are you part of a clinic or practice operations team? We want to understand where everyday administrative documentation creates friction, and what a useful tool should do differently.</p>
          <div className="principles"><span><span aria-hidden="true">✓</span> Fictional examples only</span><span><span aria-hidden="true">✓</span> No signup to the product itself</span><span><span aria-hidden="true">✓</span> Review-first approach</span></div>
        </div>
        <WaitlistForm available={Boolean(config)} contactEmail={config?.contactEmail} />
      </section>

      <footer className="site-footer shell">
        <div><a className="brand" href="/"><WaveMark small /><span>VoxAssist<span className="brand-period">.</span></span></a><p>Research prototype · Invite-only early access.<br />Not a clinical service. Do not provide patient information.</p></div>
        <span>© 2026 VoxAssist</span>
      </footer>
    </main>
  );
}
