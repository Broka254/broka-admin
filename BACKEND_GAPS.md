# BROKA Admin backend gaps and release blockers

**Inspected backend:** `Broka254/broka` at commit `e79a364`, domain
`backend/api/domains/service_communications`.

**Scope:** no backend file was modified in this remediation. The items below are
integration blockers that must be fixed, tested, and deployed in the backend
repository before the corresponding guarantees can be claimed in this admin app.

## Release blockers

### 1. Draft creation is not idempotent on the server

The admin client sends `X-Idempotency-Key`, and the server-side admin proxy
forwards it. The frontend also reuses one key for retries of the same logical
payload and blocks duplicate in-flight submissions. Those are client request
identity controls, **not server-side deduplication**.

Evidence from the inspected backend:

- `POST /admin/communications` is handled by the draft creation handler at
  `backend/api/domains/service_communications/router.py:612`.
- That handler accepts the communication body, authenticated admin, and database
  session; it does not read, persist, scope, or replay an idempotency key.
- The frontend therefore cannot guarantee that a timeout plus retry creates one
  draft, and it cannot guarantee that concurrent identical requests converge.

Required backend behavior:

1. Require and validate an idempotency key for draft creation.
2. Scope the key to the authenticated actor and the create-draft operation.
3. Persist a request fingerprint and result (or a concurrency-safe reservation)
   in durable storage.
4. Reject reuse of the key with a different payload.
5. Return the original result for a valid replay, including concurrent identical
   requests, without creating a second draft.
6. Cover replay, conflicting-payload reuse, and concurrent submission in backend
   tests.

Until that exists, the dashboard must not call draft creation idempotency-safe.
No browser-only registry is used as a substitute for this guarantee.

### 2. `confirmed_delivered` is not device-delivery evidence

The backend records an in-app-only recipient as `status="delivered"` once the
announcement is available in the authenticated feed. The delivery summary then
sets `confirmed_delivered` to the count of recipient rows whose status is
`delivered`.

Evidence from the inspected backend:

- In-app-only delivery is written as `delivered` in
  `backend/api/domains/service_communications/service.py:822-836`.
- The summary maps `confirmed_delivered` directly to
  `by_status["delivered"]` in
  `backend/api/domains/service_communications/router.py:446-475`.
- FCM provider acceptance is a separate recipient status and does not prove that
  a device displayed a notification.

Required backend correction:

- Keep in-app publication/availability, provider acceptance, in-app read
  acknowledgement, and device acknowledgement as distinct states.
- Derive a device-confirmed metric only from evidence that actually proves device
  display or receipt.
- Rename or remove `confirmed_delivered` so a misleading label cannot be rendered
  by another client.
- Add contract fixtures for in-app-only, provider-accepted, read, failed, and
  device-confirmed outcomes.

The admin dashboard hides the confirmed-device metric as **Unavailable** and
labels the backend `delivered` status as “In-app available / device unverified”.
It does not substitute a different statistic under the old label.

### 3. Delivery completion is conflated with incident resolution

The delivery worker automatically marks any published communication
`completed` when no recipient rows remain queued, sending, or retry-scheduled. It
does not check whether an incident is operationally resolved.

Evidence from the inspected backend:

- `complete_published_communications()` in
  `backend/api/domains/service_communications/service.py:1048-1065` updates all
  published communications with terminal recipient rows to `completed`.
- Recipient delivery settlement is therefore used as the incident communication's
  completion trigger, even though delivery success is unrelated to incident
  resolution.
- The manual `POST /admin/communications/{id}/complete` endpoint also completes a
  communication; it is not an incident-resolution record.

Required backend correction:

- Keep “delivery campaign finished” and “operational incident resolved” as
  distinct lifecycle events.
- Do not infer incident resolution from recipient status, statistics, provider
  acceptance, or a `completed_at` communication timestamp.
- Require an explicit, authorized administrator action to resolve the incident,
  with actor, timestamp, reason, and audit evidence.
- Keep communication completion behavior separate for communication types whose
  lifecycle is valid.

The dashboard labels a completed incident as **DELIVERY COMPLETE**, shows a
prominent warning, and never renders “Incident Resolved”. Production approval for
incident management remains blocked until the backend correction is implemented
and verified.

## Verified contract facts and limitations

| Area | Verified backend behavior |
|---|---|
| Audience preview | `POST /admin/communications/preview` validates `{audience:{kind,user_ids}}` and returns `kind`, `count`, `max_audience`, and `allowed`. `/admin/communications/audience/preview` is not a supported route. |
| List search | `GET /admin/communications` supports `status`, `communication_type`, `severity`, `search`, `limit`, and `offset`. `search` is a case-insensitive **title-only** match; message bodies are not searched. |
| Expiry clearing | `PATCH /admin/communications/{id}` accepts `expires_at: null` to clear an existing expiry. The dashboard sends JSON `null`, not an omitted field. |
| Types and severities | `announcement`, `maintenance`, `incident`, `product_update`; `low`, `normal`, `high`, `critical`. |
| Channels | `in_app` (required) and `push` (optional). SMS and email are not implemented. |
| Audience kinds | `all`, `buyers`, `sellers`, `store_owners`, `user_ids`, with at most 5,000 explicit user IDs. |
| Recipient retry | Recipient responses include `retry_eligible`. Retry accepts an optional `recipient_ids` list; an explicit empty selection must not be treated as “retry all”. `service.py:retry_eligible_recipients` confirms that an **omitted** list means every eligible recipient, so the admin client only ever sends an explicit, non-empty selection. |
| Publication idempotency | `POST /admin/communications/{id}/publish` is guarded by `idempotency_guard` and by a per-communication `publish_idempotency_key` (`router.py:publish_communication`). The admin client therefore reuses one key for a retry of the same lifecycle action. This guard does **not** cover draft creation. |
| Schedule validation | `POST /admin/communications/{id}/schedule` validates only the draft status, a future `scheduled_at`, and that `scheduled_at` precedes `expires_at`. It does not re-validate the audience, so the admin UI requires a current, allowed audience preview before scheduling. |
| Provider acceptance | `provider_accepted` means FCM accepted the request. It is not device-display proof. |
| In-app reads | `read_count` counts in-app read acknowledgements. It is not push or device-delivery evidence. |
| Worker diagnostics | The response documents sweep/claim timing, batch/concurrency configuration, process-local counters for the last pass, and durable backlog counts. The `last_pass` counters are process-local and reset on process restart; they are not a durable delivery history. |

### 4. Production service-cost API — implemented in current backend source, lacks idempotency

The current backend source mounts
`api.domains.service_costs.router` from `backend/main.py` at
`/admin/revenue/costs`. It provides service reports, summary, raw usage,
cost entries, adjustments and effective-dated pricing. The admin dashboard
branch has been updated to consume these actual paths and payload shapes.

The backend contract does not provide the former
`/admin/production-costs` or `/manual-entries` endpoints. Cost-entry creation
uses `POST /admin/revenue/costs/entries` and currently has **no
`X-Idempotency-Key` server deduplication guarantee**. A timeout followed by a
retry can create duplicate ledger entries. The dashboard does not claim
retry-safe idempotency here and surfaces backend conflicts as-is.

Remaining provider coverage is intentionally reported as unpriced/unavailable
where no usage or trustworthy billing amount exists. Provider invoices can be
recorded through cost entries; pricing is maintained through effective-dated
pricing records. The live deployed API and database migration still need
staging verification before production readiness can be claimed.

## Architectural, Authorization & Contract Weaknesses

| Weakness | Evidence & Observed Impact | Required Backend Remediation |
|---|---|---|
| **No granular RBAC differentiation in practice** | Backend `api/core/permissions.py` defines a `Permission` enum and `require_permission` checks, but admin accounts effectively carry all flags without differentiated operational roles (e.g. read-only analyst vs support triage vs finance approver). | Define and enforce least-privilege admin sub-roles so the dashboard can gate mutations and sensitive views per role. |
| **Manual OpenAPI / schema mirroring** | Published backend OpenAPI lacks complete typed admin schemas, forcing the frontend to hand-mirror contracts across 6 Zod files (`lib/api/*schemas.ts`) with optional compatibility fields. | Export generated OpenAPI / JSON Schema artifacts from FastAPI in CI so frontend schemas can be validated or generated automatically. |
| **Process-local telemetry counters** | `/admin/ai-savings`, `/admin/event-metrics`, and `worker` `last_pass` counters live in worker memory, reset on deploy, and reflect only one API process under multi-worker scaling. | Persist or aggregate worker counters in Redis/DB if cross-worker durability is required for operational alerting. |
| **Missing dedicated admin endpoints** | `/escrow` (direct escrow intervention), `/commissions` (commission time-series), `/zeno/negotiations` (per-negotiation admin inspection), and user search analytics have no backend endpoints; `/alerts` was previously unpersisted (now resolved via `admin_alerts` + `/admin/alerts/stream`). | Decide whether each surface requires a backend read endpoint or should remain consolidated under Finance Integrity, Revenue, and Zeno Activity. |
| **Auth verification overhead per request** | `GET /auth/me` is required synchronously on middleware and server checks because access tokens carry no short-lived admin verification or edge-cacheable session claim; upstream latency directly slows every dashboard route transition and fails closed at 5s. | Consider compact admin role claims with revocation checking or low-latency `/auth/me` caching on the backend edge. |
| **No post-publication communication withdrawal** | Published notices can expire or be marked delivery-complete, but cannot be recalled or retracted via an admin endpoint. | Add an explicit withdrawal/retraction endpoint if post-publication recall is an operational requirement. |
| **FCM configuration dependency** | Push attempts require backend Firebase credentials; in-app publication still succeeds silently when push is unconfigured. | Surface explicit FCM readiness status in `/admin/health/services` so operators know before publishing. |
| **Hardened backend & staging verification** | Hardened backend changes and production environment secrets/reviewers (`production` environment in GitHub Actions) must be deployed and verified end-to-end against seeded non-production data and `https://api.production.broka.co.ke`. | Complete staging smoke verification with live Redis and real PostgreSQL data before approving production release. |

## Verified vs Resolved Status Note

- **Admin Alert Centre (`admin_alerts` + `/admin/alerts/stream`)**: Previously listed here as missing; now implemented on the backend and wired to `/alerts` with acknowledgement/resolution and SSE fallback polling.

## Production decision

Production approval is **not** justified while blockers 1–3 (and `POST /admin/revenue/costs/entries` idempotency) remain open. The
frontend is intentionally honest about these limitations, but honesty is not a
substitute for backend idempotency, reliable device evidence, or an explicit
incident-resolution lifecycle.
