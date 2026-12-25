# Optional synthetic PostgreSQL proof

A separate, pinned test-only package. The application package.json, pnpm lockfile, dependencies and production entry points are unchanged. PGlite 0.6.4 runs an embedded in-memory PostgreSQL engine (not a mock SQL parser). See [PGlite's official getting started guide](https://pglite.dev/docs/). This harness never reads application environment variables, database URLs, or any real records. It starts no server, uses no online database, and closes both disposable databases.

From repository root:

```sh
npm ci --prefix proofs/synthetic-sql --ignore-scripts --no-audit --no-fund
npm --prefix proofs/synthetic-sql test
```

The first command downloads only the locked free test package; its package-lock pins the version and integrity. The second runs fully local. Use Node.js 24 (tested 24.24.0). No database credentials, real data, Supabase project, AWS account or payment required. Do not connect real patient data. Both database instances are synthetic, using hard-coded fictional UUIDs and notes.

## What it verifies

The script loads the actual repository fresh schema and the actual owner/audio namespace migration. A second in-memory database uses `legacy-schema.sql`, copied verbatim from main commit `0c7431f89d8fe82e2becf77e70a16db1f43750bf` solely as a historical migration fixture. Its old comment wording is archival, not a healthcare compliance claim.

The eleven checks exercise actual PostgreSQL policy and constraint enforcement under non-owner test roles:

1. Fresh schema executes; namespace constraint is validated.
2. Anonymous synthetic role cannot read or insert records.
3. Authenticated synthetic actor A can insert an owned record, but cannot insert as B.
4. A and B each see only their own rows.
5. Cross-owner update/delete returns no row; own update succeeds.
6. Owner reassignment and mismatched/legacy audio keys are blocked, including record-ID rewrite.
7. Own deletion succeeds, preserving B's record.
8. Template policies permit fictional global defaults and each user's own template only.
9. NOT VALID migration is idempotent and preserves old incompatible metadata unchanged.
10. New invalid keys and edits to incompatible legacy rows are rejected; valid new keys succeed.
11. VALIDATE CONSTRAINT fails until legacy metadata is addressed.

The test defines a **synthetic** `auth.users` table and `auth.uid()` function derived from a test session setting, and explicitly creates and grants non-owner test roles. This confirms the checked SQL's local PostgreSQL behavior, not actual Supabase-issued JWT claims, hosted Auth, deployed roles/grants, object-store policies, signed URL behavior, network security, or regulatory/clinical readiness. PGlite engine/version and exact source/schema digests are printed. It is not a clinical validation or compliance certification.

## Verification snapshot from the preceding draft stack

Exact application source at draft PR #11: commit `069d85389350560df8fbe46f0f7b774998d65f56`, tree `e5e58d7670b0e68acd89c3bfa40f2661e26071fa`. The serial app suite passed 61 tests, three explicit live-provider skips, zero failures; TypeScript and diff checks passed. The full production build with provider/database/storage credentials deliberately unset exited successfully (Next.js 16.1.6 webpack; existing middleware deprecation warning). No generated Workbox artifact remained, and the application working tree stayed clean.

A credential-free loopback-only HTTP smoke on that built tree confirmed served `/sw.js` identical to the migration-only source (SHA256 `04913be307da6046eed1bb6e75e69cef1a5beae6d8d1ace424ec6a33ef474631`), no-store header, old Workbox URL 404, anonymous list/audio/chat/live-token 401 no-store, synthetic bearer/missing backend 503 no-store, and normal dashboard's explicit unavailable state. The local server was stopped. No actual browser service-worker installation/migration test was possible; native GUI unavailable. An already-offline old client cannot be remotely purged until reconnect/update or manual clear.
