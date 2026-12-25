"use client";

import { useState } from "react";
import { WAITLIST_ROLES, MANUAL_INTAKE_HREF } from "@/lib/waitlist-shared";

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
      <div className="intake-closed" id="waitlist" role="status">
        <div className="intake-top"><span className="status-dot" /> Early access · Request by email</div>
        <h2>Be part of the first group.</h2>
        <p>Our online signup system is not open yet. Send an email request for early access; each request is manually reviewed.</p>
        <a className="primary-button" href={MANUAL_INTAKE_HREF}>Request early access by email <span aria-hidden="true">↗</span></a>
        <small>This opens a prefilled email draft. Send it to request inclusion in the manually reviewed beta list and receive updates; a click does not sign you up or grant login access. Your role is optional. Reply to request removal. No patient or medical information, please.</small>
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
