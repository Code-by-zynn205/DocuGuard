import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKFLOWS_DIR = path.join(__dirname, 'workflows');

const expectedWorkflows = [
  {
    file: 'wf-01-intelligent-document-router.json',
    id: 'DocuGuardWF0001',
    expectedWebhooks: ['document-auto-organize', 'pdf-classify-rename', 'invoice-audit'],
    requireErrorWorkflow: true,
    minNodes: 22,
    maxNodes: 28,
  },
  {
    file: 'wf-02-smart-web-facebook-clipper.json',
    id: 'DocuGuardWF0002',
    expectedWebhooks: ['web-clipper'],
    requireErrorWorkflow: true,
    minNodes: 10,
    maxNodes: 13,
  },
  {
    file: 'wf-03-integrity-security-lifecycle.json',
    id: 'DocuGuardWF0003',
    expectedWebhooks: [
      'continuous-integrity-watch',
      'document-health-scan',
      'incident-resolution',
      'safe-recovery',
      'contract-expiry-sentinel',
    ],
    requireErrorWorkflow: true,
    minNodes: 28,
    maxNodes: 35,
  },
  {
    file: 'wf-04-rag-knowledge-agent.json',
    id: 'DocuGuardWF0004',
    expectedWebhooks: ['rag-index-document', 'rag-query'],
    requireErrorWorkflow: true,
    minNodes: 18,
    maxNodes: 22,
  },
  {
    file: 'wf-05-global-error-dead-letter.json',
    id: 'DocuGuardWF0005',
    expectedWebhooks: ['error-dead-letter-guard'],
    requireErrorWorkflow: false,
    minNodes: 6,
    maxNodes: 8,
  },
  {
    file: 'wf-06-drive-inbox-ocr-ingestion.json',
    id: 'DocuGuardWF0006',
    expectedWebhooks: ['drive-inbox-ingest'],
    requireErrorWorkflow: true,
    minNodes: 13,
    maxNodes: 16,
  },
];

// Patterns that indicate hardcoded secrets/API keys
const SECRET_PATTERNS = [
  /gsk_[A-Za-z0-9]{20,}/,
  /sk-[A-Za-z0-9]{20,}/,
  /AIza[0-9A-Za-z\-_]{30,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /xox[baprs]-[A-Za-z0-9-]{15,}/,
  /"apiKey"\s*:\s*"[^"]{12,}"/i,
  /"authorization"\s*:\s*"Bearer\s+[^"{]{12,}"/i,
];

console.log('[INFO] Kiểm tra tính hợp lệ & độ gọn gàng của 6 Canonical Flagship n8n Workflows...\n');

let allPassed = true;
let totalNodes = 0;
let totalWebhooks = 0;

// 1. Verify EXACTLY 6 JSON files exist in n8n/workflows/
const actualJsonFiles = fs
  .readdirSync(WORKFLOWS_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort();
const expectedFileNames = expectedWorkflows.map((w) => w.file).sort();

if (actualJsonFiles.length !== 6) {
  console.error(
    `[ERROR] Phải có ĐÚNG 6 tệp JSON trong n8n/workflows/, hiện tại có ${actualJsonFiles.length}: ${actualJsonFiles.join(', ')}`,
  );
  allPassed = false;
}
for (const actual of actualJsonFiles) {
  if (!expectedFileNames.includes(actual)) {
    console.error(`[ERROR] Phát hiện tệp workflow thừa/lỗi thời: ${actual}`);
    allPassed = false;
  }
}

const allWebhookPaths = new Set();

for (const wf of expectedWorkflows) {
  const filePath = path.join(WORKFLOWS_DIR, wf.file);
  if (!fs.existsSync(filePath)) {
    console.error(`[ERROR] Không tìm thấy file: ${wf.file}`);
    allPassed = false;
    continue;
  }

  try {
    const rawContent = fs.readFileSync(filePath, 'utf-8');

    // Secret leak check
    for (const pat of SECRET_PATTERNS) {
      if (pat.test(rawContent)) {
        console.error(`[ERROR] Phát hiện khóa bí mật/API key hardcoded khớp ${pat} trong ${wf.file}`);
        allPassed = false;
      }
    }

    const parsed = JSON.parse(rawContent);

    if (!parsed.id || !parsed.name || !Array.isArray(parsed.nodes) || !parsed.connections) {
      console.error(`[ERROR] Cấu trúc workflow không đúng chuẩn n8n: ${wf.file}`);
      allPassed = false;
      continue;
    }

    if (parsed.id !== wf.id) {
      console.error(`[ERROR] ${wf.file} có id="${parsed.id}", yêu cầu "${wf.id}"`);
      allPassed = false;
    }

    if (parsed.nodes.length < wf.minNodes || parsed.nodes.length > wf.maxNodes) {
      console.error(
        `[ERROR] ${wf.file} có ${parsed.nodes.length} nodes (yêu cầu gọn trong khoảng ${wf.minNodes}–${wf.maxNodes})`,
      );
      allPassed = false;
    }

    // Settings check
    if (parsed.settings?.executionOrder !== 'v1') {
      console.error(`[ERROR] ${wf.file} thiếu settings.executionOrder = "v1"`);
      allPassed = false;
    }
    if (wf.requireErrorWorkflow) {
      if (parsed.settings?.errorWorkflow !== 'DocuGuardWF0005') {
        console.error(
          `[ERROR] ${wf.file} phải đặt settings.errorWorkflow = "DocuGuardWF0005" (hiện tại: ${parsed.settings?.errorWorkflow})`,
        );
        allPassed = false;
      }
    }

    // Duplicate node ID / name check & coordinate overlap check (non-sticky)
    const nodeIds = new Set();
    const nodeNames = new Set();
    const nonStickyPositions = [];
    for (const n of parsed.nodes) {
      if (nodeIds.has(n.id)) {
        console.error(`[ERROR] Trùng node id "${n.id}" trong ${wf.file}`);
        allPassed = false;
      }
      nodeIds.add(n.id);

      if (nodeNames.has(n.name)) {
        console.error(`[ERROR] Trùng node name "${n.name}" trong ${wf.file}`);
        allPassed = false;
      }
      nodeNames.add(n.name);

      if (n.type !== 'n8n-nodes-base.stickyNote' && Array.isArray(n.position)) {
        const [x, y] = n.position;
        for (const prev of nonStickyPositions) {
          if (Math.abs(prev.x - x) < 40 && Math.abs(prev.y - y) < 40) {
            console.error(
              `[ERROR] Node chồng lấn tọa độ trong ${wf.file}: "${prev.name}" [${prev.x},${prev.y}] và "${n.name}" [${x},${y}]`,
            );
            allPassed = false;
          }
        }
        nonStickyPositions.push({ name: n.name, x, y });
      }

      // Check NO 02:00 schedule trigger anywhere
      if (n.type === 'n8n-nodes-base.scheduleTrigger') {
        const intervals = n.parameters?.rule?.interval || [];
        for (const rule of intervals) {
          const expr = String(rule.expression || '').trim();
          const atHour = rule.triggerAtHour;
          if (/^0\s+2\s+\*\s+\*\s+\*$/.test(expr) || atHour === 2) {
            console.error(
              `[ERROR] Phát hiện lịch 02:00 bị cấm trong ${wf.file} (node "${n.name}")`,
            );
            allPassed = false;
          }
        }
      }

      // Check Groq model & credential
      if (n.type === '@n8n/n8n-nodes-langchain.lmChatGroq') {
        if (n.parameters?.model !== 'qwen/qwen3.8-27b') {
          console.error(
            `[ERROR] Groq model sai trong ${wf.file} (node "${n.name}"): ${n.parameters?.model}`,
          );
          allPassed = false;
        }
        if (
          n.credentials?.groqApi?.id !== 'DocuGuardGroq001' ||
          n.credentials?.groqApi?.name !== 'DocuGuard Groq API'
        ) {
          console.error(
            `[ERROR] Groq credential sai trong ${wf.file} (node "${n.name}")`,
          );
          allPassed = false;
        }
      }
    }

    // Webhook endpoints check
    const webhookPaths = parsed.nodes
      .filter((n) => n.type === 'n8n-nodes-base.webhook')
      .map((n) => n.parameters?.path || n.webhookId);

    for (const expected of wf.expectedWebhooks) {
      if (!webhookPaths.includes(expected)) {
        console.error(`[ERROR] Thiếu Webhook '${expected}' trong ${wf.file}`);
        allPassed = false;
      } else {
        totalWebhooks += 1;
        allWebhookPaths.add(expected);
      }
    }

    // Connections check (both main and ai_languageModel)
    for (const [source, mapping] of Object.entries(parsed.connections)) {
      if (!nodeNames.has(source)) {
        console.error(`[ERROR] Connection source không tồn tại: "${source}" trong ${wf.file}`);
        allPassed = false;
      }
      for (const connType of ['main', 'ai_languageModel']) {
        for (const branch of mapping[connType] || []) {
          for (const edge of branch || []) {
            if (!nodeNames.has(edge.node)) {
              console.error(
                `[ERROR] Connection (${connType}) target không tồn tại: "${edge.node}" từ "${source}" trong ${wf.file}`,
              );
              allPassed = false;
            }
          }
        }
      }
    }

    // Verify all $('Node Name') / $("Node Name") references inside parameters point to existing nodes
    const refRegex = /\$\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (const n of parsed.nodes) {
      if (n.type === 'n8n-nodes-base.stickyNote') continue;
      const serialized = JSON.stringify(n.parameters || {});
      let m;
      while ((m = refRegex.exec(serialized)) !== null) {
        const refName = m[1];
        if (!nodeNames.has(refName)) {
          console.error(
            `[ERROR] Biểu thức tham chiếu node không tồn tại "$('${refName}')" trong node "${n.name}" (${wf.file})`,
          );
          allPassed = false;
        }
      }
    }

    // Verify all non-sticky nodes sit cleanly inside sticky frames
    const stickies = parsed.nodes.filter((n) => n.type === 'n8n-nodes-base.stickyNote');
    for (const n of parsed.nodes) {
      if (n.type === 'n8n-nodes-base.stickyNote') continue;
      const [x, y] = n.position;
      const inside = stickies.some((s) => {
        const [sx, sy] = s.position;
        return x >= sx && x <= sx + s.parameters.width - 40 && y >= sy + 30 && y <= sy + s.parameters.height - 30;
      });
      if (!inside) {
        console.error(
          `[ERROR] Node "${n.name}" [${x},${y}] nằm ngoài khung stickyNote trong ${wf.file}`,
        );
        allPassed = false;
      }
    }

    const scheduleDesc = parsed.nodes
      .filter((n) => n.type === 'n8n-nodes-base.scheduleTrigger')
      .map((n) => n.name);

    totalNodes += parsed.nodes.length;
    console.log(`[PASS] ${wf.file} (${parsed.id}):`);
    console.log(`   - Tên: "${parsed.name}"`);
    console.log(
      `   - Số node: ${parsed.nodes.length} nodes (mục tiêu ${wf.minNodes}–${wf.maxNodes}) | Webhooks (${webhookPaths.length}): ${webhookPaths.map((p) => '/webhook/' + p).join(', ')}`,
    );
    if (scheduleDesc.length > 0) {
      console.log(`   - Schedules: ${scheduleDesc.join(', ')}`);
    }
  } catch (err) {
    console.error(`[ERROR] Lỗi JSON trong ${wf.file}:`, err.message);
    allPassed = false;
  }
}

if (allWebhookPaths.size !== 13) {
  console.error(`[ERROR] Tổng số webhook endpoints duy nhất phải là 13, hiện tại là ${allWebhookPaths.size}`);
  allPassed = false;
}

console.log('\n-----------------------------------------------------');
if (allPassed) {
  console.log(
    `[PASS] 6/6 Compact Flagship Workflows hợp lệ (${totalNodes} nodes tổng cộng, ${totalWebhooks}/13 webhook endpoints, 0 cron 02:00, 0 secret leaks).`,
  );
  process.exit(0);
} else {
  console.error('[FAIL] Phát hiện lỗi trong cấu hình workflow!');
  process.exit(1);
}
