# DocuGuard — Enterprise Document Integrity, Self-Healing & Automation Platform

[![CI & Security Pipeline](https://github.com/Code-by-zynn205/DocuGuard/actions/workflows/ci.yml/badge.svg)](https://github.com/Code-by-zynn205/DocuGuard/actions/workflows/ci.yml)
[![CD Pipeline](https://github.com/Code-by-zynn205/DocuGuard/actions/workflows/cd.yml/badge.svg)](https://github.com/Code-by-zynn205/DocuGuard/actions/workflows/cd.yml)
[![CodeQL SAST](https://github.com/Code-by-zynn205/DocuGuard/actions/workflows/codeql.yml/badge.svg)](https://github.com/Code-by-zynn205/DocuGuard/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

> **DocuGuard v2.0** là nền tảng quản trị và bảo vệ toàn vẹn tài liệu chuẩn doanh nghiệp: giám sát dấu vân tay **SHA-256** theo thời gian thực, phát hiện chỉnh sửa trái phép, điều phối **8 luồng tự động hóa n8n**, phê duyệt **Safe Recovery 1-Click qua Gmail**, đồng bộ **Google Drive**, và thu thập phân loại thông minh qua **Groq AI + Chrome Extension**.

---

## Kiến trúc hệ thống

```mermaid
flowchart LR
    User["Browser / Chrome Extension"] -->|HTTPS| Tunnel["Cloudflare Tunnel (Free SSL)"]
    Tunnel --> Gateway["Nginx Reverse Proxy (:8080)"]
    Gateway -->|"/"| Client["Next.js 16 Frontend (:3000)"]
    Gateway -->|"/api/*"| Server["NestJS 12 Backend (:3001)"]
    Server <--> Mongo[("MongoDB 8.2")]
    Server <--> Storage[("Document & Backup Vault")]
    Server <--> N8N["n8n Automation Engine (8 Workflows)"]
    Server <--> Google["Google Drive & Gmail API"]
    Server <--> Groq["Groq AI (Llama 3.3 70B)"]
```

---

## Tính năng cốt lõi (v2.0.0)

| Phân hệ | Mô tả chi tiết |
|---|---|
| **Document Vault & Integrity Watch** | Lưu trữ đa định dạng, xem nội dung trực tiếp trong ứng dụng (PDF, ảnh, text/Markdown/JSON/CSV), chỉnh sửa kiểm soát, tự động phát hiện sai lệch **SHA-256**, cách ly và xóa mềm. |
| **Strict RBAC & Session Security** | Phân quyền 3 cấp (`Admin` / `Reviewer` / `Viewer`), cơ chế deny-by-default cho toàn bộ workspace, allowlist quản trị viên duy nhất (`ADMIN_EMAILS`), xác thực vai trò trực tiếp từ MongoDB trên mỗi request. |
| **Health Scanner & Risk Radar** | Quét toàn bộ kho tài liệu 1-1 với MongoDB, chấm điểm sức khỏe (`healthScore`), tự động tạo sự cố cho tài liệu nguy cơ và tự động đóng sự cố cũ khi tài liệu được khôi phục nguyên vẹn. |
| **Incident Center & Audit Logs** | Trung tâm sự cố chống trùng lặp, nhật ký kiểm toán chi tiết (`AuditLog`), cảnh báo tức thời qua **Gmail** và **n8n** ngay khi phát hiện hành vi chỉnh sửa trái phép. |
| **Safe Recovery 1-Click** | Khôi phục an toàn từ bản sao lưu gốc đã xác thực SHA-256; hỗ trợ luồng phê duyệt **1-Click qua Gmail** đối với tài liệu mật. |
| **Google Workspace & Web Clipper AI** | Đăng nhập Google OAuth2, đồng bộ **Google Drive**, cùng tiện ích `chrome-extension/` thu thập bài viết Google/Facebook và phân loại tự động bằng **Groq AI**. |
| **Enterprise DevSecOps & Deployment** | CI/CD tích hợp Gitleaks, CodeQL SAST, Trivy CVE, SLSA provenance; triển khai 1 lệnh bằng Docker Compose + Nginx Gateway + Cloudflare Free HTTPS Tunnel. |

---

## 8 luồng tự động hóa n8n (`n8n/workflows/`)

| # | Workflow | Trigger | Vai trò |
|---|---|---|---|
| 1 | `document-health-scan.json` | Webhook `/document-health-scan` · Cron `0 2 * * *` | Đồng bộ Google Drive, quét SHA-256 & hạn hiệu lực, tạo sự cố & gửi cảnh báo Gmail |
| 2 | `incident-auto-resolution.json` | Webhook `/incident-resolution` | Truy vết audit log, cảnh báo Gmail và tự động phục hồi khi phát hiện sai lệch SHA-256 |
| 3 | `safe-recovery.json` | Webhook `/safe-recovery` | Phục hồi trực tiếp tài liệu thường; yêu cầu phê duyệt 1-Click Gmail cho tài liệu mật |
| 4 | `web-clipper-ai.json` | Webhook `/web-clipper` | Thu thập & chuẩn hóa dữ liệu web bằng Groq AI vào Kho tài liệu |
| 5 | `pdf-classification-rename.json` | Webhook `/pdf-classify-rename` | Phân loại PDF, trích xuất metadata và chuẩn hóa tên file bằng AI |
| 6 | `invoice-ai-audit.json` | Webhook `/invoice-audit` | Bóc tách hóa đơn & kiểm toán phát hiện dấu hiệu gian lận kế toán |
| 7 | `contract-expiry-sentinel.json` | Webhook `/contract-expiry-sentinel` · Cron `0 8 * * *` | Giám sát hợp đồng sắp hết hạn mỗi sáng và tạo cảnh báo gia hạn |
| 8 | `error-dead-letter-guard.json` | `Error Trigger` · Webhook `/error-dead-letter-guard` | Bắt lỗi toàn cục các luồng n8n và ghi nhận dead-letter về backend |

> Các mẫu n8n độc lập dùng tham khảo/mở rộng được lưu tại `n8n/templates/`.

---

## Cấu trúc dự án

```text
DocuGuard/
├── .github/                      # CI/CD, CodeQL, Dependabot, CODEOWNERS, PR & Issue Templates
├── backend/                      # NestJS 12 (TypeScript NodeNext ESM) + Mongoose + Vitest
│   ├── Dockerfile                # Multi-stage hardened production image
│   ├── .env.example              # Mẫu biến môi trường (MongoDB, JWT, n8n, Google OAuth2, Groq)
│   └── src/
│       ├── common/security/      # OWASP security headers & rate-limiting middleware
│       ├── config/               # Cấu hình tập trung (app.config.ts)
│       ├── database/             # Mongoose schemas & seed script
│       ├── integrations/n8n/     # N8nClient gọi 8 webhook có xác thực secret
│       └── modules/              # auth, dashboard, documents, health-scanner, incidents,
│                                 # recovery, audit, automation, google, web-clipper, settings
├── frontend/                     # Next.js 16 (App Router, Tailwind CSS v4, TypeScript)
│   ├── Dockerfile                # Multi-stage hardened production image
│   ├── proxy.ts                  # Deny-by-default route protection middleware
│   ├── app/                      # Landing, Login, Dashboard, Vault, Health Scanner, Incidents,
│   │                             # Recovery, Audit Logs, Automation, Drive & Clipper, Settings
│   ├── components/               # Reusable layout, data table, landing & UI components
│   └── lib/                      # Origin-aware API client (getApiBaseUrl) & auth helpers
├── n8n/
│   ├── workflows/                # 8 production workflow JSONs
│   ├── templates/                # Standalone workflow templates
│   └── test-workflows.mjs        # Automated workflow schema & webhook validator
├── deploy/
│   └── nginx/default.conf        # Single-domain reverse proxy (Frontend + Backend API)
├── chrome-extension/             # Smart Web Clipper Chrome Extension
├── docs/                         # Architecture, DevSecOps, Deployment & Postman collection
├── compose.yaml                  # Docker Compose: client, server, gateway, tunnel, mongo-express
├── CHANGELOG.md                  # Release notes (v1.0.0 → v2.0.0)
├── CONTRIBUTING.md               # GitFlow & Conventional Commits guide
├── SECURITY.md                   # Security policy & vulnerability disclosure
└── LICENSE                       # MIT License
```

---

## Khởi động nhanh với Docker (bao gồm tên miền HTTPS miễn phí)

### 1. Chuẩn bị môi trường

```bash
cp backend/.env.example backend/.env
# Cập nhật JWT_SECRET, ADMIN_EMAILS, GOOGLE_CLIENT_ID/SECRET, GROQ_API_KEY trong backend/.env
```

### 2. Khởi chạy toàn bộ stack

```bash
# Đảm bảo external network docuguard-network cùng mongodb (27017) & n8n (5678) đang chạy
docker network ls | grep docuguard-network

# Build và chạy client, server, nginx gateway, cloudflare tunnel & mongo-express
docker compose up -d --build
```

### 3. Truy cập hệ thống

- **Tên miền HTTPS miễn phí công khai (Cloudflare Tunnel)**:
  ```bash
  docker logs docuguard-tunnel 2>&1 | grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -n 1
  ```
- **Gateway nội bộ (Nginx)**: `http://localhost:8080`
- **Frontend trực tiếp**: `http://localhost:3000`
- **Backend API Health**: `http://localhost:3001/api/health`
- **Mongo Express**: `http://localhost:8081`

---

## Kiểm thử & Xác minh chất lượng

```bash
# Backend: type-check, unit tests (Vitest) và build
cd backend && npx tsc --noEmit && npm run test && npm run build

# Frontend: type-check và Next.js production build
cd frontend && npx tsc --noEmit && npm run build

# Validate toàn bộ 8 workflow n8n
node n8n/test-workflows.mjs
```

---

## Tài liệu chuyên sâu (`docs/`)

- [Kiến trúc hệ thống](./docs/ARCHITECTURE.md)
- [DevSecOps & CI/CD Enterprise](./docs/ENTERPRISE_DEVSECOPS.md)
- [Hướng dẫn triển khai tên miền miễn phí](./docs/FREE_DEPLOY_PLAN.md)
- [Hướng dẫn Docker](./docs/DOCKER_GUIDE.md)
- [Tích hợp n8n](./docs/N8N_INTEGRATION_GUIDE.md)
- [Postman Collection](./docs/DocuGuard.postman_collection.json)
- [Quy chuẩn đóng góp & GitFlow](./CONTRIBUTING.md) · [Chính sách bảo mật](./SECURITY.md) · [Nhật ký phát hành](./CHANGELOG.md)
