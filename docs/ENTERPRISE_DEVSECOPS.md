# Kiến Trúc CI/CD & Bảo Mật Quy Mô Doanh Nghiệp (Enterprise DevSecOps)

Tài liệu mô tả kiến trúc **CI/CD** và **Defense-in-Depth Security** của **DocuGuard**, tham chiếu chuẩn **SLSA Level 2+**, **OWASP ASVS**, **NIST SSDF**, và mô hình vận hành từ các dự án quy mô lớn (`n8n-io/n8n`, `vercel/next.js`, `supabase/supabase`).

---

## 1. Kiến trúc Đường Ống CI/CD (4 Tầng Kiểm Soát)

```mermaid
flowchart LR
    PR["Pull Request / Push"] --> S1["1. Secret Scan (Gitleaks)"]
    PR --> S2["2. CodeQL SAST"]
    PR --> S3["3. SCA + Typecheck + Vitest + n8n Schema"]
    S1 & S2 & S3 --> S4["4. Hardened Docker Build + Trivy CVE Scan"]
    S4 -->|"Merge to main"| CD1["GHCR Push + SLSA Attestation"]
    CD1 --> CD2["Staging Deploy + /api/health Smoke Test"]
    CD2 -->|"Manual Approval Gate"| CD3["Production Deploy + SLA Verify"]
```

### Các workflow đã triển khai trong `.github/`
1. **[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)**:
   - **Least Privilege**: Khóa `permissions: contents: read` ở cấp workflow.
   - **Gitleaks Secret Scanning**: Quét toàn bộ git history (`fetch-depth: 0`) để chặn lộ `MONGODB_URI`, `JWT_SECRET`, `GOOGLE_CLIENT_SECRET`, `GROQ_API_KEY`.
   - **n8n Schema Gate**: Xác thực toàn bộ 8 workflow JSON (`node n8n/test-workflows.mjs`).
   - **Backend & Frontend CI**: Cài đặt bất biến qua `npm ci`, kiểm tra lỗ hổng thư viện `npm audit --omit=dev`, kiểm tra kiểu nghiêm ngặt `tsc --noEmit`, chạy `vitest`, build production.
   - **Container Security (Trivy)**: Build multi-stage image + quét CVE mức `CRITICAL,HIGH` + đẩy báo cáo SARIF lên tab **GitHub Security**.
2. **[`.github/workflows/codeql.yml`](../.github/workflows/codeql.yml)**:
   - Quét SAST tự động cho TypeScript/JavaScript với bộ luật `security-extended,security-and-quality` trên mỗi PR và định kỳ thứ Hai 03:00 UTC.
3. **[`.github/workflows/cd.yml`](../.github/workflows/cd.yml)**:
   - **Immutable Tags**: Đóng gói image theo tag `sha-<12chars>` hoặc SemVer `v*.*.*` lên **GitHub Container Registry (GHCR)**.
   - **Supply-Chain Security (SLSA Provenance)**: Ký chứng thực nguồn gốc build bằng `actions/attest-build-provenance@v2` (OIDC, không cần quản lý private key thủ công).
   - **Progressive Delivery**: Triển khai tự động lên `staging` → chạy smoke test `/api/health` → chờ **Manual Approval** trong GitHub Environment `production` trước khi đẩy lên Production.
4. **[`.github/dependabot.yml`](../.github/dependabot.yml)**:
   - Tự động mở PR vá lỗ hổng hàng tuần cho `npm` (`backend`, `frontend`), `docker`, và `github-actions`.

---

## 2. Bảo Mật Ứng Dụng & Runtime (Defense-in-Depth)

| Lớp bảo mật | Cơ chế đã triển khai | Vị trí mã nguồn |
|---|---|---|
| **HTTP Security Headers** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` (Production), gỡ `X-Powered-By` | `backend/src/common/security/security.middleware.ts`, `frontend/next.config.ts` |
| **Rate Limiting & Anti-Brute-Force** | Memory-bounded Rate Limiter: 20 req/phút cho `/api/auth/login`, 200 req/phút cho API chung, miễn trừ `/api/health` | `backend/src/common/security/security.middleware.ts` |
| **Webhook Integrity** | Xác thực header `X-DocuGuard-Secret` bằng `crypto.timingSafeEqual` (chống Timing Attack) | `backend/src/modules/automation/automation.controller.ts` |
| **CORS Allowlist** | Danh sách domain tường minh qua `FRONTEND_ORIGIN` (tách dấu phẩy), không mở wildcard `*` với `credentials: true` | `backend/src/main.ts` |
| **Container Hardening** | Multi-stage build (gỡ `devDependencies`), chạy bằng non-root user (`node` / `nextjs` UID 1001), `HEALTHCHECK`, Node PID 1 + `app.enableShutdownHooks()` | `backend/Dockerfile`, `frontend/Dockerfile` |
| **Secret Hygiene** | Không hardcode credentials trong `compose.yaml` / source code; chặn bằng Gitleaks | `compose.yaml`, `.github/workflows/ci.yml` |

---

## 3. Cấu Hình Bảo Vệ Trên GitHub Repository (Bắt buộc bật cho Production)

1. **Branch Protection Rules cho nhánh `main`**:
   - Bật **Require a pull request before merging** (tối thiểu 1 reviewer).
   - Bật **Require status checks to pass before merging**: chọn `Secret Scanning (Gitleaks)`, `Validate n8n Workflows`, `Backend CI`, `Frontend CI`, `Container Build & Trivy CVE Scan`, `CodeQL`.
   - Bật **Do not allow bypassing the above settings** và **Block force pushes**.
2. **GitHub Environments (`Settings → Environments`)**:
   - Tạo environment `staging`: thêm `STAGING_BACKEND_DEPLOY_HOOK`, `STAGING_FRONTEND_DEPLOY_HOOK` (Secrets) và `STAGING_API_URL`, `STAGING_FRONTEND_URL` (Variables).
   - Tạo environment `production`: bật **Required reviewers** (chọn chính bạn / Tech Lead), thêm `PROD_BACKEND_DEPLOY_HOOK`, `PROD_FRONTEND_DEPLOY_HOOK` (Secrets) và `PROD_API_URL`, `PROD_FRONTEND_URL` (Variables).
3. **GitHub Advanced Security / Free Security Features (`Settings → Code security`)**:
   - Bật **Dependabot alerts**, **Dependabot security updates**, **Secret scanning** và **Push protection**.

---

## 4. Quy Trình Xoay Secret & Rollback Khi Sự Cố

- **Xoay Secret định kỳ 90 ngày (hoặc ngay lập tức nếu nghi lộ)**:
  1. Tạo chuỗi mới: `openssl rand -hex 32` cho `JWT_SECRET`, `JWT_REFRESH_SECRET`, `N8N_WEBHOOK_SECRET`.
  2. Đổi mật khẩu user MongoDB Atlas (đặc biệt xoay ngay mật khẩu cũ từng xuất hiện trong lịch sử git `compose.yaml`).
  3. Cập nhật đồng bộ trên Render/Koyeb + n8n + GitHub Environment Secrets → redeploy.
- **Rollback tức thì (< 2 phút)**:
  - **Frontend (Vercel)**: Tab *Deployments* → chọn bản ổn định trước → **Instant Rollback**.
  - **Backend (Render / GHCR)**: Deploy lại image theo tag bất biến `ghcr.io/<owner>/docuguard-server:sha-<previous>` hoặc chọn **Rollback** trong Render Events.
