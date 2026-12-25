export const WAITLIST_ROLES = ["clinic administration", "practice operations", "technology", "other"] as const;
export type WaitlistRole = typeof WAITLIST_ROLES[number];

// Owner’s already-public email; clicking opens a draft, never records a signup.
export const MANUAL_INTAKE_HREF = "mailto:noelyt101@gmail.com?subject=" +
  encodeURIComponent("VoxAssist early access request") + "&body=" +
  encodeURIComponent("I'd like to join the VoxAssist early-access list and receive updates. My role (optional): [role]. Please contact me at this sending email. No patient or medical information.");
