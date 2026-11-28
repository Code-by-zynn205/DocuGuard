# Changelog

All notable changes to **DocuGuard** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.0.0] - 2026-11-28

### Added
- **Strict RBAC & Session Security**:
  - Single-admin allowlist enforcement (`ADMIN_EMAILS`) and live database role validation on every JWT request.
  - Deny-by-default Next.js `proxy.ts` + `AppShell` route protection (only `/` and `/login` are public).
  - Internal service authentication in `JwtAuthGuard` for `n8n` container callbacks over `docuguard-network`.
  - Granular View / Edit / Delete permissions across `admin`, `reviewer`, and `viewer` roles.
- **In-App Document Viewer, Editor & Automatic SHA-256 Tamper Alerts**:
  - Inline document streaming (`GET /api/documents/:id/content`) supporting PDF, images, and text/Markdown/JSON/CSV files directly in the Vault.
  - Live editing (`PATCH /api/documents/:id`) with automatic SHA-256 mismatch detection, backup preservation, `CRITICAL` incident creation, audit logging, n8n alert dispatch, and optional Admin baseline re-seal.
- **Automation Pipelines (8 Production n8n Workflows)**:
  - Added `contract-expiry-sentinel.json` (daily 08:00 expiry monitoring) and `error-dead-letter-guard.json` (global Error Trigger dead-letter guard).
- **Flagship UI & De-boxed Workspace Redesign**:
  - Dark flagship Landing Page with interactive `IntegrityPlayground` and split-screen Enterprise Login.
  - Frameless, Linear/Stripe-inspired workspace layout (`AppShell`, `Sidebar`, `Header`, `StatCard`, `DataTable`, hairline KPI strips).
- **Single-Domain Docker Deployment + Free HTTPS Tunnel**:
  - Nginx Reverse Proxy Gateway (`deploy/nginx/default.conf`) unifying Frontend (`/`) and Backend API (`/api/*`).
  - Cloudflare Tunnel (`cloudflare/cloudflared`) service in `compose.yaml` for instant zero-cost HTTPS domains.
  - Origin-aware `getApiBaseUrl()` and proxy-aware CORS in backend.
- **Enterprise DevSecOps & Repository Governance**:
  - GitHub Actions CI/CD hardening (Gitleaks, SCA audit, Trivy CVE SARIF, SLSA provenance), CodeQL SAST, Dependabot, OWASP headers + rate-limit middleware.
  - Repository governance suite: `CODEOWNERS`, `PULL_REQUEST_TEMPLATE.md`, Issue Forms, `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, `LICENSE`, `.editorconfig`.

### Changed
- Replaced all remaining static/mock UI data with 100% live MongoDB queries:
  - Health Scanner synced 1-to-1 with live Document Vault records.
  - Dashboard 7-day trend and weekly document delta computed dynamically from live API data.
  - Settings API Keys persisted in MongoDB `system_settings`.
  - Safe Recovery approval and restore actions wired directly to backend endpoints with explicit error reporting.
- Reorganized repository root: removed obsolete duplicate Next.js root scaffold and moved standalone community n8n workflows into `n8n/templates/`.

### Fixed
- Fixed n8n `If` node v2 schema in `document-health-scan.json` and `safe-recovery.json` that previously evaluated healthy documents as incident candidates.
- Added open-incident deduplication in `IncidentsService.create()` and automatic resolution of stale alerts when `HealthScannerService` confirms a document is intact and healthy.

---

## [1.0.0] - 2026-11-14

### Added
- Initial release of DocuGuard (NestJS 12 + Next.js 16 + MongoDB + n8n).
- Document Vault with SHA-256 hashing, backup snapshots, quarantine, and soft delete.
- Health Scanner, Incident Center, Audit Logs, and Safe Recovery 1-click Gmail approval.
- Google OAuth2 integration with Google Drive Sync and Gmail notifications.
- Smart Web Clipper AI powered by Groq (`llama-3.3-70b-versatile`) with companion Chrome Extension.
- PDF metadata classification & auto-rename and Invoice AI audit workflows.
