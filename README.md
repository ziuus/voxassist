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

## Experimental authenticated recording API

Normal-mode recording list/read/create/text-edit/delete/audio requests require a verified **Supabase Auth bearer token**. The server validates it through the Auth service, checks the authenticated UUID, uses a request-scoped public/anon-key client with that token, and explicitly filters rows by owner. It rejects secret/service-role keys, untrusted owner changes, and mismatched audio keys. The Google/NextAuth login currently uses a MongoDB identity, not a verified linked Supabase UUID; therefore it is **not** accepted as recording access and the normal dashboard is disabled pending migration. Do not use real data to test this interface.

Chat, report templates, live-token/live-chunk, events, transcription, retry and report generation are closed to normal-mode requests until their separate authorization, provider, and worker lifecycle design is verified. Synthetic local demo keeps fictional CRUD and deterministic chat; external transcription/report/retry processing is disabled. The two-user integration tests run the real route handlers and SDK against a mocked Auth/PostgREST transport, not a real Supabase deployment or a proof of deployed RLS.

## Experimental backend setup

The Supabase schema is in `supabase_voxassist_schema.sql`. New audio objects use `recordings/<owner-uuid>/<record-uuid>/<record-uuid>.<ext>`. Normal local storage likewise nests by owner and record. Legacy record-only keys are refused, including if a new owner reuses an old record ID. The separate `supabase_recording_audio_namespace.sql` migration proposes a NOT VALID check for existing installations (new/updated rows must match the namespace); it has not been applied or executed against PostgreSQL. Existing audio requires a separately reviewed migration with verified owner and object provenance; never relabel or copy old files automatically. Configuration alone does not make this a secure deployment. Do not connect a real clinic database or upload real patient data. Test using isolated fictional fixtures only.

## Experimental provider configuration

Google lists `gemini-2.0-flash` as shut down June 1, 2026, and recommends `gemini-3.6-flash` ([Gemini API deprecations](https://ai.google.dev/gemini-api/docs/deprecations#gemini-2.0-models), checked 2026-12-25). The future chat adapter honors `AI_PROVIDER` and the selected provider's `GOOGLE_MODEL`, `OPENAI_MODEL`, or explicit `GROQ_MODEL`. Missing config, retired model, empty response or provider failure results in an explicitly degraded local-only response, never a silent cross-vendor retry. Demo mode never makes provider calls, and normal chat remains blocked as described above. Model availability and provider behavior have only been tested with mocks, not real credentials.

## Offline and cache privacy

Offline/PWA caching is intentionally disabled. The previous generated Workbox worker cached API, page, audio and cross-origin responses. Builds no longer use `next-pwa`. The replacement `/sw.js` is a migration-only worker: it has no fetch handler, no precache and no cache writes, claims existing clients, removes the known legacy runtime caches and its exact-scope Workbox caches, then unregisters. If purge fails it stays inert and retries on the next reset message. The app attempts an update/cleanup when the matching root-scope worker exists and retries on reconnection. It never registers a new caching service worker. API/private-page responses and the worker script are configured no-store; audio responses and demo/authenticated recording route responses are also explicitly no-store.

Already-offline clients using the old worker cannot be remotely purged while disconnected. Reconnect and reload (or manually clear site data/unregister the old worker) before relying on the migration. This change does not prove prior browser HTTP caches, downloaded files, or already-open pages have been erased, and does not claim real browser behavior until a synthetic browser test is performed. Offline authenticated records or signed audio are deliberately not supported.

## Recording upload limits

The recording-create multipart endpoint checks a declared Content-Length before reading and caps streamed body bytes at 10 MiB + 128 KiB even with absent/incorrect length. The audio file cap is 10 MiB; metadata is limited to one supported field of each kind, bounded plain text, a 64 KiB transcript, and no caller-owned path/owner fields. A valid fictional transcript can be submitted without audio. The supported upload types are WAV (PCM/float/extensible container), MP3, Ogg Opus/Vorbis, FLAC, WebM with audio codec markers, and audio-only M4A/MP4. Both a recognized audio MIME (including common aliases) and conservative matching container/header signatures are required. Original names and reported MIME are not used to create storage paths; generated names use canonical extensions and content types. The UI limits file size and does not log transcripts. Local playback uses canonical audio content type, no-store and nosniff; S3 upload/signing parameters request canonical content type and no-store.

These checks are **bounded format sanity checks**, not full media decoding, malware scanning, file safety certification, or proof that each input is accepted by any specific external API. Ingress/proxy request size, rate/time limits, hostile decoder isolation, and full codec validation still require independent verification. External provider processing remains disabled.

Local files are created exclusively without overwriting. After an explicit PostgreSQL insert rejection (data/constraint/permission SQLSTATE), a best-effort rollback can remove only the newly created local blob whose device/inode still matches. Ambiguous network/DB results, changed files, and S3 objects are intentionally not automatically removed. S3 conditional create is requested, but actual S3-compatible behavior, ACLs and signed response headers have not been tested. This is **not** an atomic database/object transaction, complete deletion guarantee, or reconciliation system; uncertain files require reviewed cleanup.

## Development checks

`pnpm test` runs the repository's unit/regression tests without external provider calls. Live integration tests are explicitly opt-in and may incur costs; they were not used to validate this prototype. Further work is required before any real-world release:

- migrate the browser login to verified Supabase Auth, or implement an independently reviewed identity linkage;
- verify ownership and authorization using an isolated test database with actual RLS policies and audit the signed audio lifecycle; implement secure event, queued-job, chat, report-template and provider-token authorization before enabling these features;
- verify ingress request limits, time/rate limits, actual media decoding/isolated processing, provider constraints and malware checks; preserve complete deletion guarantees and audit history; implement reconciliation and test object-store policy and signed URL access independently;
- independently verify the privacy migration worker and offline/browser HTTP behavior in a clean synthetic browser environment before considering any future offline functionality;
- implement consent, audited data handling, retention/deletion, provider privacy controls, and independent security/compliance review.

Feedback on non-sensitive administrative workflows is welcome through GitHub issues. Never include real patient information, recordings, credentials, or private data.
