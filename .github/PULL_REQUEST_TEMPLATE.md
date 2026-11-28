## Summary

<!-- Describe what this PR changes and why. Link related issues if applicable. -->

Closes #

## Type of Change

- [ ] `feat`: New feature
- [ ] `fix`: Bug fix
- [ ] `refactor`: Code restructuring without behavior change
- [ ] `security`: Security hardening, RBAC, or dependency patch
- [ ] `ci` / `chore`: Build pipeline, Docker, or repository maintenance
- [ ] `docs`: Documentation updates

## Scope

- [ ] Backend (`backend/`)
- [ ] Frontend (`frontend/`)
- [ ] Automation (`n8n/`)
- [ ] Infrastructure / Docker (`compose.yaml`, `deploy/`, `.github/`)

## Verification Checklist

- [ ] `cd backend && npx tsc --noEmit && npm run test && npm run build` passes
- [ ] `cd frontend && npx tsc --noEmit && npm run build` passes
- [ ] `node n8n/test-workflows.mjs` passes (if workflows were modified)
- [ ] No secrets, `.env` files, or credentials are staged
- [ ] RBAC permissions (`admin` / `reviewer` / `viewer`) and unauthenticated guards verified

## Screenshots / Logs (if UI or API changed)

<!-- Attach before/after screenshots or verification command output -->
