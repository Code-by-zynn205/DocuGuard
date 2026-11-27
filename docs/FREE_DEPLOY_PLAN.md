# Kế Hoạch Triển Khai DocuGuard Lên Tên Miền Miễn Phí (0đ / tháng)

Tài liệu này hướng dẫn triển khai toàn bộ hệ thống **DocuGuard** (Next.js 16 Frontend + NestJS 12 Backend + MongoDB Atlas + n8n Orchestrator) lên Internet với **HTTPS miễn phí** và **tên miền miễn phí**.

---

## 1. Kiến trúc Deploy Miễn Phí Đề Xuất

| Thành phần | Nền tảng đề xuất (Free Tier) | Hạn mức miễn phí | URL mẫu |
|---|---|---|---|
| **Frontend (Next.js 16)** | **Vercel Hobby** | 100GB bandwidth/tháng, HTTPS tự động, Edge CDN | `https://docuguard.vercel.app` |
| **Backend (NestJS 12)** | **Render Free Web Service** hoặc **Koyeb Free** | 512MB RAM, Docker/Node 22, HTTPS tự động | `https://docuguard-api.onrender.com` |
| **Database** | **MongoDB Atlas M0** | 512MB storage, Cluster cloud vĩnh viễn | `mongodb+srv://...` |
| **n8n Orchestrator** | **Hugging Face Spaces (Docker)** hoặc **Cloudflare Tunnel** từ máy local | 16GB RAM (HF Spaces) hoặc chạy trực tiếp Docker local không tốn phí | `https://your-n8n.hf.space` |
| **DNS & SSL** | **Cloudflare Free** | Full (Strict) SSL, DDoS protection, custom DNS | `https://docuguard.is-a.dev` |

---

## 2. Chọn Tên Miền Miễn Phí (3 Lựa Chọn Thực Tế Nhất)

### Lựa chọn A — Miễn phí vĩnh viễn cho Developer: `*.is-a.dev` hoặc `*.dpdns.org`
1. **is-a.dev** (chuyên cho dự án cá nhân / portfolio):
   - Fork repo `is-a-dev/register` trên GitHub.
   - Tạo file `domains/docuguard.json` trỏ `CNAME` về `cname.vercel-dns.com`.
   - Mở Pull Request — thường được duyệt trong vài giờ đến 1 ngày.
   - Kết quả: `https://docuguard.is-a.dev` (miễn phí vĩnh viễn, có SSL từ Vercel).
2. **DigitalPlat (`*.dpdns.org` / `*.qzz.io`)**:
   - Đăng ký tại `dash.domain.digitalplat.org`, trỏ Nameserver về **Cloudflare** để quản lý toàn bộ bản ghi `A / CNAME / TXT` như domain thật.

### Lựa chọn B — Miễn phí 1 năm tên miền top-level (`.me` / `.tech` / `.live`) nếu có email sinh viên
- Đăng ký **GitHub Student Developer Pack** bằng email `.edu` / trường đại học.
- Nhận miễn phí 1 năm tên miền `.me` tại **Namecheap** hoặc `.tech` tại **.TECH**, sau đó trỏ Nameserver về **Cloudflare Free**.

### Lựa chọn C — Nhanh nhất (5 phút, không cần duyệt)
- Dùng trực tiếp `https://<ten-du-an>.vercel.app` cho Frontend và `https://<ten-api>.onrender.com` cho Backend.

---

## 3. Các Bước Triển Khai Chi Tiết

### Bước 1: Chuẩn bị MongoDB Atlas (M0 Free)
1. Tạo Cluster M0 miễn phí tại [cloud.mongodb.com](https://cloud.mongodb.com).
2. Tạo Database User mới với mật khẩu mạnh (**lưu ý**: xoay/đổi ngay mật khẩu cũ từng lộ trong lịch sử `compose.yaml` trước đó).
3. Trong **Network Access**, thêm `0.0.0.0/0` để Render/Koyeb có thể kết nối.
4. Lấy connection string:
   ```env
   MONGODB_URI=mongodb+srv://<user>:<strong-password>@<cluster>.mongodb.net/docuguard?retryWrites=true&w=majority
   ```

### Bước 2: Deploy Backend (NestJS 12) lên Render Free
1. Vào [render.com](https://render.com) → **New +** → **Web Service** → chọn repo GitHub `DocuGuard`.
2. Cấu hình:
   - **Root Directory**: `backend`
   - **Runtime**: `Node` (hoặc `Docker` dùng `backend/Dockerfile`)
   - **Build Command**: `npm ci && npm run build`
   - **Start Command**: `node dist/main`
   - **Health Check Path**: `/api/health`
3. Thêm các biến môi trường (**Environment Variables**):
   ```env
   NODE_ENV=production
   PORT=3001
   MONGODB_URI=<MongoDB Atlas URI>
   JWT_SECRET=<tạo bằng: openssl rand -hex 32>
   JWT_REFRESH_SECRET=<tạo bằng: openssl rand -hex 32>
   N8N_BASE_URL=<URL n8n của bạn, VD: https://your-n8n.hf.space>
   N8N_WEBHOOK_SECRET=<tạo bằng: openssl rand -hex 32>
   FRONTEND_ORIGIN=https://docuguard.vercel.app,https://docuguard.is-a.dev
   GOOGLE_CLIENT_ID=<Google OAuth Client ID>
   GOOGLE_CLIENT_SECRET=<Google OAuth Client Secret>
   GOOGLE_REDIRECT_URI=https://docuguard-api.onrender.com/api/auth/google/callback
   GROQ_API_KEY=<Groq API Key>
   GROQ_MODEL=llama-3.3-70b-versatile
   ```
4. **Mẹo chống ngủ (Cold Start) trên Render Free**:
   - Đăng ký tài khoản miễn phí tại [cron-job.org](https://cron-job.org) hoặc UptimeRobot.
   - Tạo job `GET https://docuguard-api.onrender.com/api/health` mỗi **10 phút**.

### Bước 3: Deploy Frontend (Next.js 16) lên Vercel Hobby
1. Vào [vercel.com](https://vercel.com) → **Add New Project** → import repo `DocuGuard`.
2. Cấu hình:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Next.js`
   - **Build Command**: `npm run build`
3. Thêm Environment Variable:
   ```env
   NEXT_PUBLIC_API_URL=https://docuguard-api.onrender.com
   ```
4. Bấm **Deploy** → kiểm tra trang sản phẩm tại `https://<project>.vercel.app`.

### Bước 4: Gắn Tên Miền Miễn Phí (Vercel + Cloudflare)
1. Trong Vercel Project → **Settings → Domains** → nhập tên miền của bạn (VD: `docuguard.is-a.dev`).
2. Cấu hình DNS tại nhà cung cấp / Cloudflare:
   - Subdomain (`docuguard.is-a.dev`): `CNAME` → `cname.vercel-dns.com`
   - Root domain (`yourdomain.me`): `A` → `76.76.21.21`
3. Cập nhật biến `FRONTEND_ORIGIN` trên Render để thêm domain mới, sau đó redeploy Backend.

### Bước 5: Cập nhật Google OAuth2 Console
Vào [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials):
- **Authorized JavaScript origins**:
  - `https://docuguard.vercel.app`
  - `https://docuguard.is-a.dev`
- **Authorized redirect URIs**:
  - `https://docuguard-api.onrender.com/api/auth/google/callback`

### Bước 6: Import 8 n8n Workflows & Bật Global Error Trigger
1. Mở giao diện n8n và import toàn bộ 8 file trong `n8n/workflows/`:
   - `document-health-scan.json`
   - `incident-auto-resolution.json`
   - `safe-recovery.json`
   - `web-clipper-ai.json`
   - `pdf-classification-rename.json`
   - `invoice-ai-audit.json`
   - `contract-expiry-sentinel.json`
   - `error-dead-letter-guard.json`
2. Thiết lập biến môi trường trên n8n:
   - `BACKEND_INTERNAL_URL=https://docuguard-api.onrender.com`
   - `N8N_WEBHOOK_SECRET=<trùng với secret trên Render>`
3. Bật **Active** cho tất cả 8 workflow và gắn **Error Workflow** của 7 workflow chính trỏ về `DocuGuard - Global Error Trigger & Dead-Letter Guard`.

---

## 4. Checklist Kiểm Tra Sau Deploy

```bash
# 1. Kiểm tra API Health
curl -i https://docuguard-api.onrender.com/api/health

# 2. Kiểm tra danh sách 8 workflow automation
curl -s https://docuguard-api.onrender.com/api/automation | head -c 300

# 3. Kiểm tra trang Landing Page & Workspace
curl -I https://docuguard.is-a.dev
```
