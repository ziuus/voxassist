# VoxAssist

Experimental voice-to-structured-notes prototype built with Next.js, Supabase, and optional AI providers.

**Research software only.** VoxAssist is not validated for clinical use, certified HIPAA-compliant, or safe for handling patient records. Do not enter actual patient names, medical details, audio, or other sensitive information. Generated notes and chatbot responses may be incorrect; they must not be used for diagnosis, treatment, billing, or clinical decisions.

The repository contains experimental recording, file-upload, transcription, report-template, and retrieval/chat features. Some audio/transcript processing can send data to external AI providers if configured. Existing database RLS schema is not evidence that application-layer authentication, access isolation, encryption, retention, or other compliance controls are complete.

## Local synthetic demo (no provider credentials needed)

1. Install dependencies: `pnpm install --frozen-lockfile`.
2. Set `NEXT_PUBLIC_DEMO_MODE=true` and `PROD=false` in `.env.local`.
3. Leave AI provider keys unset for the synthetic demo.
4. Run `pnpm dev` and open the local application.

Only fictional examples are appropriate. Demo records, templates, and local uploads are isolated under `data/demo/`, gitignored, and not automatically imported from legacy files. The first demo recording-store access initializes a labeled fictional staff scheduling note; deleting all records leaves the store empty. Outside explicit demo mode, missing recordings/template backend configuration produces an unavailable response rather than silently reading or writing local demo data. Setting `PROD=true` or running with `NODE_ENV=production` disables demo mode even when the demo flag is supplied. Never deploy or share a demo with sensitive data.

## Experimental backend setup

The Supabase schema is in `supabase_voxassist_schema.sql`. Configuration alone does not make this a secure deployment. Do not connect a real clinic database or upload real patient data. Test using isolated fictional fixtures only.

## Development checks

`pnpm test` runs the repository's unit/regression tests without external provider calls. Live integration tests are explicitly opt-in and may incur costs; they were not used to validate this prototype. Further work is required before any real-world release:

- authenticate and authorize every recording, audio, report, events, retry, chat, and live-token endpoint;
- enforce request-scoped user ownership in persistence and prevent client mutation of owner/storage keys;
- verify anonymous and cross-user denial with separate synthetic users, including queued jobs and signed audio URLs;
- implement consent, audited data handling, retention/deletion, provider privacy controls, and independent security/compliance review.

Feedback on non-sensitive administrative workflows is welcome through GitHub issues. Never include real patient information, recordings, credentials, or private data.
