# syntax=docker/dockerfile:1.7
# Multi-stage Hardened Production Dockerfile — DocuGuard Backend (NestJS 12)

FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

# Cài đặt công cụ OCR cục bộ (Tesseract tiếng Việt + Anh) và Poppler chuyển PDF sang ảnh
RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-vie tesseract-ocr-data-eng poppler-utils

# Tạo thư mục lưu trữ tài liệu & sao lưu thuộc quyền non-root user 'node'
RUN mkdir -p /app/storage/documents /app/storage/backups && chown -R node:node /app

COPY --from=builder --chown=node:node /app/package*.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist

USER node

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3001/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Chạy trực tiếp Node PID 1 để nhận SIGTERM và thực hiện Graceful Shutdown
CMD ["node", "dist/main.js"]
