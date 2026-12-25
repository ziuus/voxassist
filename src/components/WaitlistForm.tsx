"use client";

import { useState } from "react";
import { WAITLIST_ROLES, MANUAL_INTAKE_HREF } from "@/lib/waitlist-shared";

const draft = new URL(MANUAL_INTAKE_HREF);
const manualAddress = draft.pathname;
const manualSubject = draft.searchParams.get("subject") ?? "";

function ManualCopy() {
  const [message, setMessage] = useState("");
  async function copy(label: string, value: string) {
    try {
      if (!navigator.clipboard) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(value);
      setMessage(`${label} copied.`);
    } catch {
      // Older clients may reject Clipboard API. Copy only this public plain-text detail.
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const field = document.createElement("textarea");
      field.value = value;
      field.readOnly = true;
      field.tabIndex = -1;
      field.style.position = "fixed";
      field.style.left = "-9999px";
      document.body.appendChild(field);
      field.select();
      let copied = false;
      try { copied = document.execCommand("copy"); } catch { /* Visible selection remains the fallback. */ }
      field.remove();
      active?.focus({ preventScroll: true });
      setMessage(copied ? `${label} copied.` : `Select the ${label.toLowerCase()} above to copy it manually.`);
    }
  }
  return <div className="manual-copy" aria-label="Email request details">
    <div className="copy-row"><span>Email</span><span className="copy-value">{manualAddress}</span><button type="button" aria-label="Copy email address" onClick={() => copy("Email address", manualAddress)}>Copy</button></div>
    <div className="copy-row"><span>Subject</span><span className="copy-value">{manualSubject}</span><button type="button" aria-label="Copy email subject" onClick={() => copy("Subject", manualSubject)}>Copy</button></div>
    <span className="copy-status" aria-live="polite">{message}</span>
  </div>;
}

export function WaitlistForm({ available, contactEmail }: { available: boolean; contactEmail?: string }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available || !consent || status === "sending") return;
    setStatus("sending");
    setMessage("");
    try {
      const response = await fetch("/api/waitlist", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role: role || null, consent }),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok || typeof data.message !== "string") {
        setStatus("error");
        setMessage(typeof data.error === "string" ? data.error : "Signup could not be confirmed. Please try again later.");
        return;
      }
      setEmail(""); setRole(""); setConsent(false);
      setStatus("success"); setMessage(data.message);
    } catch {
      setStatus("error");
      setMessage("Signup could not be confirmed. Please try again later.");
    }
  }

  if (!available) {
    return (
      <div className="manual-intake" id="waitlist">
        <a className="primary-button hero-button" href={MANUAL_INTAKE_HREF}>Request early access <span aria-hidden="true">→</span></a>
        <p className="intake-note">Send the email draft for an invitation and beta updates. No account is created.</p>
        <details className="manual-details"><summary>Email not opening? Copy details</summary><ManualCopy/><small>Your role is optional. Reply to request removal.</small></details>
      </div>
    );
  }

  if (status === "success") return (
    <div className="intake-closed receipt" id="waitlist" role="status">
      <div className="intake-top"><span className="status-dot" /> You're on the list</div>
      <h2>Thank you for joining.</h2>
      <p>{message}</p>
      <small>Early access will be by invitation. No account has been created.</small>
    </div>
  );

  return (
    <form className="intake-form" id="waitlist" onSubmit={submit}>
      <div className="intake-top"><span className="status-dot" /> Invite-only beta</div>
      <h2>Be part of the first group.</h2>
      <p>Leave your work email and optionally tell us which kind of work you do.</p>
      <label htmlFor="waitlist-email">Work email <span aria-hidden="true">*</span></label>
      <input id="waitlist-email" name="email" type="email" autoComplete="email" maxLength={254}
        placeholder="you@yourclinic.com" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={status === "sending"} />
      <label htmlFor="waitlist-role">Your role <span className="optional">(optional)</span></label>
      <select id="waitlist-role" value={role} onChange={(e) => setRole(e.target.value)} disabled={status === "sending"}>
        <option value="">Choose a role</option>
        {WAITLIST_ROLES.map((item) => <option key={item} value={item}>{item[0].toUpperCase() + item.slice(1)}</option>)}
      </select>
      <label className="consent-label">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required disabled={status === "sending"} />
        <span>I agree to receive email about the VoxAssist beta. I will not share patient or medical information.</span>
      </label>
      <button className="primary-button" type="submit" disabled={!consent || status === "sending"}>
        {status === "sending" ? "Joining…" : "Join the waitlist"} <span aria-hidden="true">↗</span>
      </button>
      {message && <p className="form-error" role="alert">{message}</p>}
      <small>Email and optional role are stored privately for beta contact. No account is created.
        {contactEmail && <> To request removal, email <a href={"mailto:" + contactEmail}>{contactEmail}</a>.</>}
      </small>
    </form>
  );
}
