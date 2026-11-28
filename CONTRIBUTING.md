# Contributing to DocuGuard

Thank you for contributing to **DocuGuard**! To keep the codebase reliable, auditable, and production-ready, please follow the standards below.

## 1. Branching Strategy (GitFlow)

- `main`: Production-ready releases only. Receives merges exclusively from `develop` or `hotfix/*`.
- `develop`: Integration branch for completed, tested features.
- Work branches split from `develop`:
  - `feat/<short-name>` — New capabilities or endpoints
  - `fix/<short-name>` — Bug fixes and regressions
  - `refactor/<short-name>` — Structural improvements without behavioral changes
  - `security/<short-name>` — RBAC, auth, or dependency security patches
  - `docs/<short-name>` — Documentation updates
  - `chore/<short-name>` — CI/CD, Docker, tooling, or repository hygiene

## 2. Commit Message Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```text
<type>(<scope>): <imperative summary>
```

Examples:
- `feat(documents): add inline PDF streaming and SHA-256 tamper alerts`
- `fix(incidents,n8n): deduplicate open incidents and fix v2 If condition`
- `refactor(layout): streamline AppShell and Sidebar to frameless design`
- `ci(security): add CodeQL SAST workflow and Dependabot updates`

## 3. Pre-PR Verification Checklist

Run these checks locally before opening a Pull Request into `develop`:

```bash
# Backend: type-check, unit tests, production build
cd backend && npx tsc --noEmit && npm run test && npm run build

# Frontend: type-check and Next.js production build
cd frontend && npx tsc --noEmit && npm run build

# n8n: validate all 8 automation workflows
node n8n/test-workflows.mjs

# Docker Compose syntax validation
docker compose config --quiet
```

## 4. Security Guidelines

- Never commit `.env` files, JWT secrets, OAuth client secrets, or database credentials.
- Every new API controller or route must explicitly declare `JwtAuthGuard` and `@Roles(...)` unless documented as a public or webhook-authenticated endpoint.
- See [SECURITY.md](./SECURITY.md) for vulnerability reporting procedures.
