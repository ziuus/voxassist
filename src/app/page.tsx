import { WaitlistForm } from "@/components/WaitlistForm";
import { NoteExample } from "@/components/HandoffScene";
import { getWaitlistConfig } from "@/lib/waitlist";

export const dynamic = "force-dynamic";

function Mark() {
  return <svg viewBox="0 0 36 36" width="34" height="34" fill="none" aria-hidden="true"><rect width="36" height="36" rx="10" fill="currentColor"/><path d="M8 18h4l3-8 5 16 3-8h5" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

export default function Page() {
  const config = getWaitlistConfig();
  return (
    <main>
      <header className="mast wrap">
        <a className="brand" href="/" aria-label="VoxAssist home"><Mark/><span>voxassist<span className="period">.</span></span></a>
        <nav aria-label="Main navigation"><a className="nav-example" href="#example">Example</a><a className="nav-cta" href="#waitlist">Early access <span aria-hidden="true">→</span></a></nav>
      </header>
      <section className="hero wrap" aria-labelledby="hero-title">
        <h1 id="hero-title">Voice to <span>structured notes.</span></h1>
        <p className="hero-copy">We’re building a simpler way for clinic staff to turn everyday spoken reminders into notes they can review.</p>
        {!config ? <WaitlistForm available={false}/> : <a className="primary-button hero-button" href="#waitlist">Join the waitlist <span aria-hidden="true">→</span></a>}
      </section>
      <NoteExample/>
      {config && <section className="configured-intake wrap" aria-label="Early access"><WaitlistForm available contactEmail={config.contactEmail}/></section>}
      <footer className="site-footer wrap">
        <a className="brand" href="/" aria-label="VoxAssist home"><Mark/><span>voxassist<span className="period">.</span></span></a>
        <p>In early development. Not available for clinical use.</p><span>© 2026 VoxAssist</span>
      </footer>
    </main>
  );
}
