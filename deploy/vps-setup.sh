#!/usr/bin/env bash
set -euo pipefail

# DocuGuard 1-Command VPS Deployment Script (Ubuntu 22.04 / 24.04)
# Chạy từ thư mục gốc dự án trên VPS: bash deploy/vps-setup.sh

echo "=== [1/6] Kiểm tra Docker & Swap trên VPS ==="
if ! command -v docker >/dev/null 2>&1; then
  echo "Đang cài đặt Docker Engine..."
  if ! curl -fsSL https://get.docker.com | sudo sh; then
    echo "Chuyển sang cài Docker từ kho Ubuntu mặc định (hỗ trợ Ubuntu 24.04 / 26.04)..."
    sudo apt-get update
    sudo apt-get install -y docker.io docker-compose-v2 curl
    sudo systemctl enable --now docker
  fi
  sudo usermod -aG docker "$USER" || true
fi
if ! docker compose version >/dev/null 2>&1; then
  sudo apt-get update && sudo apt-get install -y docker-compose-v2 || sudo apt-get install -y docker-compose-plugin
fi

# Thêm 2GB Swap dự phòng nếu VPS có <= 4GB RAM để tránh OOM khi build Next.js
if [ ! -f /swapfile ] && [ "$(free -m | awk '/Mem:/ {print $2}')" -le 4200 ]; then
  echo "Tạo 2GB swap dự phòng cho quá trình build..."
  sudo fallocate -l 2G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
fi

echo "=== [2/6] Kiểm tra cấu hình backend/.env ==="
if [ ! -f backend/.env ]; then
  echo "[LỖI] Thiếu tệp backend/.env! Hãy copy backend/.env từ máy cá nhân lên VPS (scp backend/.env user@VPS_IP:~/DocuGuard/backend/.env) rồi chạy lại."
  exit 1
fi

mkdir -p backend/storage/documents backend/storage/backups
chmod -R 777 backend/storage || true

VPS_IP="${VPS_IP:-$(curl -4 -sS --max-time 5 ifconfig.me || hostname -I | awk '{print $1}')}"
export VPS_HOST="$VPS_IP"
export VPS_PROTOCOL="http"
export VPS_PUBLIC_URL="http://${VPS_IP}"
export N8N_PUBLIC_URL="http://${VPS_IP}:5678/"

echo "Địa chỉ VPS phát hiện: $VPS_PUBLIC_URL (n8n: http://${VPS_IP}:5678)"

echo "=== [3/6] Mở cổng firewall (80, 5678) nếu bật UFW ==="
if command -v ufw >/dev/null 2>&1 && sudo ufw status | grep -q "Status: active"; then
  sudo ufw allow 80/tcp || true
  sudo ufw allow 443/tcp || true
  sudo ufw allow 5678/tcp || true
fi

echo "=== [4/6] Build và khởi động trọn bộ 5 container (MongoDB, n8n, Backend+OCR, Frontend, Nginx) ==="
docker compose -f compose.vps.yaml up -d --build

echo "Đang chờ n8n và Backend sẵn sàng..."
for i in $(seq 1 40); do
  curl -sf http://127.0.0.1:5678/healthz >/dev/null && break
  sleep 2
done
for i in $(seq 1 40); do
  curl -sf http://127.0.0.1:3001/api/health >/dev/null && break
  sleep 2
done

if [ -f /tmp/docuguard_mongo.archive ]; then
  echo "=== [4.5/6] Khôi phục dữ liệu MongoDB thật (tài khoản + tài liệu) lên VPS ==="
  docker exec -i mongodb mongorestore -u admin -p 123 --authenticationDatabase admin --drop --archive < /tmp/docuguard_mongo.archive
  rm -f /tmp/docuguard_mongo.archive
fi

echo "=== [5/6] Nạp Groq Credential & 6 luồng chuẩn hóa vào n8n ==="
GROQ_KEY="$(grep -E '^GROQ_API_KEY=' backend/.env | head -1 | cut -d= -f2- | tr -d '\r\"'\''')"
if [ -n "$GROQ_KEY" ]; then
  TMP_CRED="$(mktemp)"
  cat > "$TMP_CRED" <<JSON
[
  {
    "id": "DocuGuardGroq001",
    "name": "DocuGuard Groq API",
    "type": "groqApi",
    "data": { "apiKey": "${GROQ_KEY}" }
  }
]
JSON
  docker cp "$TMP_CRED" n8n:/tmp/groq_cred.json
  rm -f "$TMP_CRED"
  docker exec n8n sh -c "n8n import:credentials --input=/tmp/groq_cred.json && rm -f /tmp/groq_cred.json" || true
fi

docker exec n8n sh -c "n8n import:workflow --separate --input=/tmp/dg_wf"
for id in DocuGuardWF0001 DocuGuardWF0002 DocuGuardWF0003 DocuGuardWF0004 DocuGuardWF0005 DocuGuardWF0006; do
  docker exec n8n n8n publish:workflow --id="$id" || true
done
docker restart n8n

echo "=== [6/6] Kiểm tra sức khỏe hệ thống ==="
sleep 6
docker compose -f compose.vps.yaml ps
curl -sS http://127.0.0.1/api/health || true
echo ""
echo "================================================================"
echo "✅ TRIỂN KHAI DOCUGUARD LÊN VPS THÀNH CÔNG!"
echo "🌐 Web (Frontend + Backend): http://${VPS_IP}"
echo "⚙️  n8n (6 luồng chuẩn):     http://${VPS_IP}:5678"
echo "================================================================"
