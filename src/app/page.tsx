import { WaitlistForm } from "@/components/WaitlistForm";
import { HandoffScene, HandoffMark } from "@/components/HandoffScene";
import { getWaitlistConfig } from "@/lib/waitlist";
import { MANUAL_INTAKE_HREF } from "@/lib/waitlist-shared";

export const dynamic = "force-dynamic";

function Mark() {
  return <svg viewBox="0 0 36 36" width="34" height="34" fill="none" aria-hidden="true"><rect width="36" height="36" rx="10" fill="currentColor"/><path d="M8 18h4l3-8 5 16 3-8h5" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

export default function Page() {
  const config = getWaitlistConfig();
  const cta = config ? "#waitlist" : MANUAL_INTAKE_HREF;
  return (
    <main>
      <header className="mast wrap">
        <a className="brand" href="/" aria-label="VoxAssist home"><Mark/><span>voxassist<span className="period">.</span></span></a>
        <nav aria-label="Main navigation"><a className="nav-example" href="#example">The idea</a><a className="nav-cta" href={cta}>Early access <span aria-hidden="true">→</span></a></nav>
      </header>
      <section className="intro wrap" aria-labelledby="intro-title">
        <div className="intro-rail"><span className="tag"><i/> RESEARCH PROTOTYPE</span><span>01 / THE HANDOFF</span></div>
        <h1 id="intro-title">Speak it.<br/><span>Make it <em>clear.</em></span></h1><a className="hero-signal" href="#example" aria-label="Follow the fictional voice-to-notes illustration"><HandoffMark/><span>VOICE <b>→</b> STRUCTURE</span></a>
        <div className="intro-bottom"><p>A voice-to-notes research prototype for the everyday things that keep a clinic running.</p><div className="intro-action"><a className="action" href={cta}>{config ? "Join the waitlist" : "Request early access by email"}<span aria-hidden="true">→</span></a>{!config && <small>Opens an email draft. Send to request an invitation.</small>}</div></div>
        <div className="intro-index"><a href="#example"><span aria-hidden="true">↓</span> Follow a fictional handoff</a><span>NO LIVE RECORDING</span></div>
      </section>
      <HandoffScene/>
      <section className="ending wrap" aria-labelledby="ending-title">
        <div className="ending-index"><span className="tag"><i/> HELP SHAPE THE BETA</span><span>03 / EARLY ACCESS</span></div>
        <div className="ending-heading"><h2 id="ending-title">Less repetition.<br/>More room for <em>people.</em></h2><p>We’re exploring how routine administrative staff handoffs can become reviewable checklists. If you work in clinic or practice operations, help us understand what a useful review-first experience should do differently.</p></div>
        <div className="access-layout"><div className="principles"><h3>Research, not a clinical service.</h3><ul><li>Fictional examples only.</li><li>No access to the product itself yet.</li><li>Staff review comes first.</li></ul></div><WaitlistForm available={Boolean(config)} contactEmail={config?.contactEmail}/></div>
      </section>
      <footer className="footer wrap"><a className="brand" href="/" aria-label="VoxAssist home"><Mark/><span>voxassist<span className="period">.</span></span></a><p>Research prototype · Invite-only early access.<br/>Not a clinical service. Do not provide patient information.{!config && <><br/>To request removal, reply to your request email.</>}</p><span>© 2026 VoxAssist</span></footer>
    </main>
  );
}
