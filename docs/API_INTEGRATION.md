# BROKA FastAPI integration audit

**Runtime API:** `https://api.broka.co.ke`
**Inspected backend source:** `Broka254/broka` at commit `e79a364`
(hardened admin surface; not yet deployed)
**Source version observed:** backend health returns `6.0.0`.

## Authentication

| Operation | Path | Verified source contract |
|---|---|---|
| Sign in | `POST /auth/login` | JSON `{phone,password}`; returns `access_token`, `refresh_token`, `token_type`, user identity fields |
| Current user | `GET /auth/me` | Full account dictionary; `is_admin`, `trust_score`, `trust_band`, `is_flagged` available |
| Refresh | `POST /auth/token/refresh` | JSON `{refresh_token}`; returns access token and optional rotated refresh token |
| Revoke | `POST /auth/token/revoke` | JSON `{refresh_token}`; `204` response |

The admin app validates these source-compatible payloads on the server and stores tokens only in HttpOnly cookies.

## Administrative reads

Original reads: `/admin/summary`, `/users`, `/ai-savings`, `/ledger-integrity`, `/audit-logs`, `/fraud-events`, `/transactions`, `/workflow-versions`, `/event-metrics`, `/event-catalog`, `/diagnostics/econfirm`, `/diagnostics/client-ip`.

Added in the working tree: `/admin/ops-snapshot`, `/admin/deals`, `/admin/deals/{id}`, `/admin/listings`, `/admin/stores`, `/admin/disputes`, `/admin/payments`, `/admin/finance-integrity`, `/admin/health/services`, `/admin/zeno/activity`, `/admin/users/{user_id}`, `POST /admin/fraud-events/{event_id}/resolve`.

The frontend allowlist, dynamic detail patterns, and Zod schemas mirror these return dictionaries; contract drift fails closed with a 502 and a structured log line.

## Founder intelligence, reports and complaint triage

Served by `api/domains/admin/intelligence.py` and `api/domains/feedback/router.py`
in the `broka` backend (branch `feat/founder-intelligence`). Contracts live in
`lib/api/intelligence-schemas.ts`; open enumerations (category signals, insight
areas) are plain strings so a new value renders instead of failing the page.

| Operation | Path | Notes |
|---|---|---|
| Pulse | `GET /admin/intelligence/pulse?window_days=1..90` | Period against the one before; liquidity, seller replies, balance, complaints, money, Day-30 targets, break-even |
| Insights | `GET /admin/intelligence/insights?window_days=1..90` | Deterministic, ranked rules with evidence and a dashboard link |
| Categories / counties | `GET /admin/intelligence/categories`, `/geography` `?window_days=7..180` | Demand against live supply, signal and recommendation |
| Funnel | `GET /admin/intelligence/funnel?from=&to=` | Signups in range, followed through both journeys (max 366 days) |
| Cohorts | `GET /admin/intelligence/cohorts?weeks=2..12` | Weekly activity retention, report-local weeks |
| Sellers | `GET /admin/intelligence/sellers?limit=1..100` | Buyers waiting over 24h, busiest sellers, stale listings |
| Report archive | `GET /admin/reports?kind=&limit=&offset=` | Stored reports and the schedule |
| Live preview | `GET /admin/reports/preview?kind=` | The period in progress; never stored |
| Report | `GET /admin/reports/{id}` | Payload plus a Markdown rendering |
| Generate | `POST /admin/reports/generate` `{kind, period_date?}` | Closed periods only; replaces that period's report |
| Complaint queue | `GET /admin/feedback?queue=&kind=&category=&severity=&search=&user_id=&related_user_id=&sort=` | Reporter, age, deadline and breach per row |
| Complaint stats | `GET /admin/feedback/stats` | Deadlines, unanswered complaints, repeat-reported accounts |
| Complaint | `GET /admin/feedback/{id}` | Related listing, user and deal, reporter history, audit timeline |
| Triage | `PATCH /admin/feedback/{id}` `{status?, admin_response?}` | Pushes the reporter; returns `notified_devices` |

Proxy rules added with these routes:

- A path containing a `.` or `..` segment (also percent-encoded) is refused for
  reads and writes: `fetch()` would resolve it out of the allowlisted prefix.
- Mutations forward only the validated body. The browser's query string is no
  longer appended to the upstream URL.
- An upstream `204` passes through as an empty `204`.
- When the access cookie is missing or its JWT is near expiry, the server
  refreshes up front (shared across parallel requests). A refused refresh token
  (`400`/`401`/`403`) expires both cookies with their original attributes; a
  temporary refresh or upstream failure returns `503` and keeps both cookies so
  a retry can succeed.

## Administrative writes

- `POST /admin/users/{user_id}/flag` — requires `reason` (3-500 chars), no-op when already flagged, creates a fraud event on first flag.
- `POST /admin/users/{user_id}/unflag`
- `POST /admin/users/{user_id}/recompute-trust`
- `POST /admin/users/{user_id}/promote-admin` — requires `reason`.
- `POST /admin/fraud-events/{event_id}/resolve` — records `reviewed_by_admin` and an audit row.
- `POST /admin/email/send` — Email Reply (`/email-reply`): one message to one address, sent from the BROKA admin address. Body `{ to, subject, message }`, all plain text; the request schema is strict, so a sender, Reply-To, HTML, cc or bcc is refused (`422`) before anything is forwarded. The sender and `Reply-To` are the backend's `BROKA_ADMIN_EMAIL_FROM` setting; the dashboard shows them but cannot change them. Requires the `can_send_admin_email` permission, is limited to 30 sends an hour per administrator, and answers `{ status: "sent", message_id, sender, reply_to }` once the provider has accepted the message (acceptance, not inbox delivery). Sending only: there is no endpoint that reads a mailbox or lists what was sent.
  - **Idempotency:** the proxy requires `X-Idempotency-Key`. An email cannot be recalled, so the browser keeps one key per message, reuses it for every retry after a failure that may have sent it (no answer, a 5xx, a request still in flight) and takes a new one after a refusal that sent nothing or a changed message. The backend hashes the key into the provider's own `Idempotency-Key`, so a retry after a timeout returns the first result instead of a second email.
  - **Failures** carry a fixed message written by the backend, never the provider's own error text (which can echo the recipient): `email_rejected` (422, check the address), `email_sender_refused` (502, the Resend key or the sending domain), `email_provider_limit` (429), `email_duplicate_request` (409), `email_provider_unavailable` (502, may not have been sent; retrying is safe) and `email_not_configured` (503).
  - **Audit:** each attempt writes `admin_email_sent` or `admin_email_failed` with the administrator, the provider's message id, the recipient's domain and the lengths of the subject and message. Neither the address, the subject nor the message is logged or audited.

The admin-domain user/fraud mutations above are guarded by
`idempotency_guard`, which reads **`X-Idempotency-Key`**, and record audit rows.
The frontend previously sent `Idempotency-Key`, which the guard did not read; that
header mismatch is fixed. This statement does **not** extend to Service
Communications draft creation, whose inspected handler has no creation-idempotency
enforcement.

## Production cost tracking (verified backend integration)

The admin dashboard consumes the production-cost domain mounted in
`Broka254/broka/backend/main.py` at `/admin/revenue/costs`
(`api/domains/service_costs/router.py`). The UI validates the backend response
contracts and uses the same-origin proxy; it never connects directly to the
database or provider billing APIs.

| Operation | Backend route | Dashboard use |
|---|---|---|
| Service ledger | `GET /admin/revenue/costs/services?from=YYYY-MM-DD&to=YYYY-MM-DD` | Service usage, actual/estimated/manual/effective costs and currency totals |
| Summary | `GET /admin/revenue/costs/summary?from=...&to=...` | Aggregate totals and provider usage metrics |
| Usage events | `GET /admin/revenue/costs/usage?from=...&to=...` | Raw provider operation history |
| Cost entries | `GET /admin/revenue/costs/entries?from=...&to=...` | Invoice and manually entered billing-period records |
| Adjustments | `GET /admin/revenue/costs/adjustments?from=...&to=...` | Audited manual adjustment history |
| Pricing | `GET /admin/revenue/costs/pricing?service_key=...` | Effective-dated service unit prices |
| Create cost entry | `POST /admin/revenue/costs/entries` | Invoice, estimate or manual cost entry |
| Update cost entry | `PATCH /admin/revenue/costs/entries/{id}` | Correct an existing entry; manual changes append an adjustment |
| Create pricing | `POST /admin/revenue/costs/pricing` | Add a new effective-dated rate |
| Update pricing | `PATCH /admin/revenue/costs/pricing/{id}` | Correct a future price or close its validity window |

All read routes require `ADMIN_SUMMARY`; writes require `MANAGE_COSTS`.
Reporting windows are half-open `[from, to)` in UTC. Amounts are integer
minor currency units. Unknown cost is `null`, not zero. Currency totals are
never combined across currencies. The service response includes the reporting
period, generation time, per-service usage counts, success/failure counts,
token counts, actual/estimated/manual/adjusted/effective amounts, cost source,
confidence and status.

The backend does **not** expose the earlier proposed
`/admin/production-costs` or `/manual-entries` routes. The dashboard has been
updated to use the actual `/admin/revenue/costs` routes and request/response
shapes. Cost entry creation is not guarded by an idempotency key in the current
backend contract; the UI does not claim retry-safe idempotency and displays
backend conflicts if the same service/period/source entry already exists.

## Authorization

The admin router now attaches granular dependencies from `api/core/permissions.py`: `ADMIN_SUMMARY`, `MANAGE_USERS`, `PROMOTE_ADMIN`, `VIEW_TRANSACTIONS`, `VIEW_ALL_DISPUTES`, `OVERRIDE_ESCROW`. All current admins hold every flag, so behavior is backward compatible; defining restricted admin sub-roles would require schema storage and is intentionally not done.

## OpenAPI mismatch

The live OpenAPI document still advertises empty success schemas for these responses even though the router returns concrete dictionaries. The frontend labels its schemas **source-derived** and fails closed on drift. The backend CI should publish a regenerated OpenAPI document or a versioned contract artifact.

## Notification surfaces

No admin alert-retrieval or acknowledgement endpoint exists. `/alerts` is therefore a derived view over `/admin/ops-snapshot` and `/admin/health/services`; it renders severity, snapshot time and links, but no unread count, notification delivery or acknowledgement state.

The service-communications workspace (`/communications`) is integrated with the
backend source in `Broka254/broka`, domain `service_communications`. Its frontend
work is complete, but production use is blocked by the backend gaps listed below.
It supports:
- CRUD on communication drafts (`GET /admin/communications`, `POST /admin/communications`, `PATCH /admin/communications/{id}`)
- Concurrency control via `expected_version`
- Non-side-effecting audience preview (`POST /admin/communications/preview`)
- Lifecycle actions: `POST /admin/communications/{id}/schedule`, `POST /admin/communications/{id}/publish`, `POST /admin/communications/{id}/cancel`, `POST /admin/communications/{id}/complete`
- Per-recipient delivery ledger and retry: `GET /admin/communications/{id}/recipients`, `POST /admin/communications/{id}/recipients/retry`
- Worker diagnostics: `GET /admin/communications/diagnostics/worker` (durable backlog plus process-local last-pass counters that reset on worker restart)
- Server-side title search and pagination through `search`, `limit`, and `offset`; message bodies are not searchable.
- Delivery telemetry truthfulness: FCM provider acceptance, in-app availability/read acknowledgements, and device evidence are kept distinct. Confirmed device delivery is shown as unavailable because the backend's `confirmed_delivered` field includes in-app-only rows.
- Channels supported: `in_app` (required) and `push` (optional, requires backend FCM configuration). SMS, email, app_release, and withdrawal endpoints do not exist in the backend and are not exposed.
- Expiry updates accept ISO UTC timestamps and JSON `null` to clear an existing expiry.
- Known release blockers: draft creation has no server-side idempotency guarantee; `confirmed_delivered` is not device evidence; and `service.py:complete_published_communications` automatically marks published incidents as complete once recipient delivery attempts settle, regardless of incident resolution.
- Target semantics verified in the inspected backend: publication is guarded by `X-Idempotency-Key` (`router.py:publish_communication`), scheduling validates only status/timestamp/expiry ordering, and `retry_eligible_recipients` treats an omitted `recipient_ids` list as "retry every eligible recipient". The admin client accordingly reuses one key per logical lifecycle action, gates scheduling and publication on a current allowed audience preview, and refuses a retry without an explicit non-empty selection.

The client reuses an idempotency key for retries of the same logical draft payload
and prevents duplicate in-flight submissions. This is request identity only, not a
substitute for persisted server-side deduplication. See
[`BACKEND_GAPS.md`](../BACKEND_GAPS.md).

## Proxy request and error handling

The same-origin proxy (`app/api/broka/[...path]/route.ts`) is the only path from the
browser to the protected API:

- Communications endpoints are explicitly allowlisted for both reads and mutations;
  an unlisted path or method is rejected before any upstream call.
- Mutations require a same-origin `Origin`/`Referer` check and an authenticated
  server-side session cookie; access and refresh tokens stay in HttpOnly cookies.
- Request bodies are read with a 512 KiB ceiling that is enforced against the
  actual byte stream, so a missing or misleading `Content-Length` cannot bypass it.
- Communications request schemas are strict. An unsupported field is rejected with
  `422 validation_failed` instead of being forwarded or silently dropped.
- A 5xx upstream body is never relayed to the browser (it may contain a stack trace
  or an internal payload); a 4xx detail is relayed after being length-capped; a 404
  upstream is reported as `endpoint_unavailable`. The one exception is an operation
  that lists the error codes its backend gives (`relayErrorCodes`, used by
  `admin/email/send`): a failure body carrying one of those codes is relayed with its
  code and fixed message whatever its status, so "the email provider refused the
  sender" is not shown as "temporarily unavailable". A 5xx without a listed code is
  still replaced by the generic message, and so is any 5xx on another operation.
- Responses are validated against the registered response contract. Contract drift
  returns `502 contract_validation_failed` and is logged as a structured event.
- Every proxy response is sent with `Cache-Control: no-store`, and the route is
  `force-dynamic`.

## Deployment automation

`.github/workflows/ci.yml` performs validation only (install, test, typecheck,
lint, production build, artifact upload) and can never deploy. Production
deployment is isolated in `.github/workflows/deploy-railway.yml`, which is
`workflow_dispatch`-only, fails a `require-main` guard when dispatched from a
branch other than `main`, and runs the deployment in the `production` environment
with Railway credentials taken from that environment's secrets. Required reviewers
and deployment protection rules are GitHub repository settings and must be
configured and verified manually.

## Known operational notes

- Middleware authorization calls to `/auth/me` and `/auth/token/refresh` are bounded at 5 seconds. Timeouts, network errors and `5xx` responses fail closed without rendering protected content: the browser gets a retryable `503` page and its session cookies are left intact. Only a genuine token refusal (refresh rejected or `/auth/me` returning `401`/`404` after renewal, or a non-admin `403`/`is_admin=false`) redirects to `/login`. Workspace screens that receive a proxy `401` verify `/api/auth/me` once before redirecting, retrying in place when the session is still valid.
- `commission_earned_kes` (and the ops snapshot commission figures) are recognized commission on `released` deals — not proof of reconciled bank cash. `/admin/finance-integrity` exposes the real reconciliation checks.
- `ledger-integrity.balanced` is true by construction; `escrow_integrity_ok` and `negative_escrow_deals` are the assertions that can fail.
- Process-local counters (AI savings, event metrics) are labelled `scope: process_local`, `durability: none` in both backend responses and UI.
- External provider statuses in `/admin/health/services` are configuration checks only (`probe: not_run`); the live E-Confirm probe remains `/admin/diagnostics/econfirm`.
