# VoxAssist — public waitlist only

[Request early access](https://voxassist-vert.vercel.app/) to the invite-only, nonclinical research prototype for routine clinic administration.

This branch is a deliberately small **invite-only public landing**, not a release of the clinical-adjacent prototype. The existing original application source is preserved byte-for-byte under `prototype-src/` and maintenance scripts under `prototype-scripts/`; both are outside the routed app and excluded from TypeScript build. Main/prototype history and the seven draft safety PRs remain reviewable. No prototype route, NextAuth sign-in/session handling, audio, recording or provider execution is part of the public runtime. The old prototype README in `prototype-docs/` is historical and is not a compliance claim.

The public app has only the landing and POST `/api/waitlist`. A server proxy denies every other path except explicitly named static assets and the migration-only service worker. No NextAuth provider or clinical server code is imported at runtime. Existing session cookies or bearer tokens do not unlock a hidden API. Legacy Workbox caching is retired. The landing has no analytics, external fonts, microphone, camera, public signup list/count, login or clinical claims.

## Storage and activation are deliberately closed by default

No existing isolated waitlist backend or billing scope has been verified. With no dedicated configuration, the online form is not shown and the API responds 503 without collecting or claiming to save an email. The landing offers a clearly labeled **manual email early-access request** to Noel’s public contact address (already published in his GitHub profile README), using a consented prefilled draft and optional role. The user must actually send the email; clicking the mailto link creates no receipt, account, count, or website submission. Requests are manually reviewed and do not grant login. The owner can privately record only genuine opted-in sending addresses in the owner-only Gmail label/registry, deduplicated by email; users can request removal by replying. No medical details or patient content should be included. **Do not configure the existing clinical prototype's Supabase project, GitHub Gist, or shared production secrets.**

The intended no-cost path, only after the owner confirms eligibility and authorizes actual provisioning:

1. Verify an unused **Free** Supabase project slot and account usage (Supabase [Free database FAQ](https://supabase.com/kb/faqs/platform/free-postgres-for-side-projects) states up to two Free projects with 500 MB database each; account eligibility and remaining slots are unknown). Create a dedicated waitlist-only Free project, never upgrade or add paid resources. No actual project was created here.
2. In that isolated project only, review and execute `waitlist-backend/schema.sql`. It creates a private RLS table with no anon/authenticated table grants or policies, a unique normalized email, an atomic admission RPC restricted to server service_role, and a 2,000-entry cap. No names, patient details, IP addresses, recordings, or free text are stored. The cap helps limit rows, not infrastructure invocation/rate costs.
3. Confirm the actual dedicated project URL, server-only secret API key (or legacy service_role JWT), RPC permissions and private owner-only access. Verify absence of shared clinical variables on public deployments and that Vercel/Supabase usage remains within no-cost limits, with rate limiting/bot controls before open intake. Do not print or expose credentials or public-editable sheets.
4. Configure **only** the separate `VOX_WAITLIST_SUPABASE_URL`, `VOX_WAITLIST_SUPABASE_SERVER_KEY`, and owner-approved private deletion/contact email `VOX_WAITLIST_CONTACT_EMAIL` as server-side environment settings. Never use NEXT_PUBLIC_ variables for a key. Set `VOX_WAITLIST_STORE_CONFIRMED=dedicated-private-free` and `VOX_WAITLIST_ENABLED=true` only after the owner has actually verified those conditions. This flag is an explicit operational confirmation, not automated proof of account safety.
5. Validate the isolated store/RPC with a synthetic test and owner-only row readback before opening the form. Then allow beta contact emails solely for the user's requested beta updates, handle removal requests privately and set a reviewed retention policy. No automatic outreach is implemented. Unknown/failed storage responses never claim a signup; manual email requests are separate from automated RPC signups. Duplicate valid emails get the same generic receipt as a new durable signup, without exposing existence or counts.

The previously inspected PrayTogether signup uses a GitHub Gist read-modify-write and module cache; we reused its direct waitlist UX idea, not its storage, credentials, counts or client-side email persistence. The connected Google Sheets/Drive tools are not authenticated service credentials usable by a public Vercel server. A private Sheet plus owner-authorized Apps Script with transaction-style LockService and an authenticated server integration is another possible free-with-quotas path, but not verified or implemented (see [Apps Script web apps](https://developers.google.com/apps-script/guides/web) and [quotas](https://developers.google.com/apps-script/guides/services/quotas)). No public editable Sheet or fake fallback.

## Local verification

```sh
pnpm test
pnpm exec tsc --noEmit
pnpm build
pnpm start --hostname 127.0.0.1 --port 3000
```

Run local loopback only with no real credentials. Tests use synthetic emails and mocked RPC transport; actual hosted storage/access has not been established. The dedicated SQL schema was also executed successfully in isolated PGlite PostgreSQL 19.0 (0.6.4): non-owner anon/authenticated roles denied both table and RPC, synthetic service role accepted unique/duplicate-neutral inserts, invalid roles/consent rejected, and the 2,000-entry cap held. This is local synthetic SQL proof, not deployed Supabase or actual signup verification. The waitlist SQL is intended for a dedicated project and should be tested with synthetic rows/roles before activation. No medical data should be entered on any branch. The prior product stack is not approved for hosted clinical use.

## Rollout and rollback

Do not merge the prototype drafts into the waitlist branch. Review the archived-source tree equality, local production build, server path allowlist, direct denied legacy requests and closed-state 503 before any owner-approved deployment. Existing Vercel integration automatically deployed previews for prototype draft branches; access/variables of those prior previews remain unverified. Owner controls isolation/protection and any withdrawal of old preview deployments. Do not assume a new waitlist deployment deletes old deployments or wipes other origins' cached data. Reverting to the prior main commit would restore the old unsafe clinical-facing application; do not use that as a public rollback. For a safe failure, leave the waitlist disabled.
