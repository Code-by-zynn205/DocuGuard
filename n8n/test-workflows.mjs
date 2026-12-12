import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const workflows = [
  {
    file: 'wf-01-intelligent-document-router.json',
    expectedWebhooks: ['document-auto-organize'],
    minNodes: 20,
  },
  {
    file: 'wf-02-incident-escalation-alerts.json',
    expectedWebhooks: ['incident-resolution'],
    minNodes: 18,
  },
  {
    file: 'wf-03-health-scan-contract-sentinel.json',
    expectedWebhooks: ['document-health-scan', 'contract-expiry-sentinel'],
    minNodes: 18,
  },
  {
    file: 'wf-04-safe-recovery-approval.json',
    expectedWebhooks: ['safe-recovery'],
    minNodes: 16,
  },
  {
    file: 'wf-05-ai-document-intelligence.json',
    expectedWebhooks: ['web-clipper', 'pdf-classify-rename', 'invoice-audit'],
    minNodes: 18,
  },
  {
    file: 'wf-06-global-error-dead-letter.json',
    expectedWebhooks: ['error-dead-letter-guard'],
    minNodes: 10,
  },
  {
    file: 'wf-07-rag-knowledge-agent.json',
    expectedWebhooks: ['rag-index-document', 'rag-query'],
    minNodes: 20,
  },
];

console.log('[INFO] Kiểm tra tính hợp lệ của 7 Flagship n8n Workflows (IDRAS-style + RAG)...\n');

let allPassed = true;
let totalNodes = 0;
let totalWebhooks = 0;

for (const wf of workflows) {
  const filePath = path.join(__dirname, 'workflows', wf.file);
  if (!fs.existsSync(filePath)) {
    console.error(`[ERROR] Không tìm thấy file: ${wf.file}`);
    allPassed = false;
    continue;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

    if (!parsed.id || !parsed.name || !Array.isArray(parsed.nodes) || !parsed.connections) {
      console.error(`[ERROR] Cấu trúc workflow không đúng chuẩn n8n: ${wf.file}`);
      allPassed = false;
      continue;
    }

    if (parsed.nodes.length < wf.minNodes) {
      console.error(`[ERROR] ${wf.file} chỉ có ${parsed.nodes.length} nodes (yêu cầu >= ${wf.minNodes})`);
      allPassed = false;
    }

    const webhookPaths = parsed.nodes
      .filter((n) => n.type === 'n8n-nodes-base.webhook')
      .map((n) => n.parameters?.path || n.webhookId);

    for (const expected of wf.expectedWebhooks) {
      if (!webhookPaths.includes(expected)) {
        console.error(`[ERROR] Thiếu Webhook '${expected}' trong ${wf.file}`);
        allPassed = false;
      } else {
        totalWebhooks += 1;
      }
    }

    const nodeNames = new Set(parsed.nodes.map((n) => n.name));
    for (const [source, mapping] of Object.entries(parsed.connections)) {
      if (!nodeNames.has(source)) {
        console.error(`[ERROR] Connection source không tồn tại: "${source}" trong ${wf.file}`);
        allPassed = false;
      }
      for (const branch of mapping.main || []) {
        for (const edge of branch || []) {
          if (!nodeNames.has(edge.node)) {
            console.error(`[ERROR] Connection target không tồn tại: "${edge.node}" trong ${wf.file}`);
            allPassed = false;
          }
        }
      }
    }

    totalNodes += parsed.nodes.length;
    console.log(`[PASS] ${wf.file} (${parsed.id}):`);
    console.log(`   - Tên: "${parsed.name}"`);
    console.log(`   - Số node: ${parsed.nodes.length} nodes | Webhooks: ${webhookPaths.map((p) => '/webhook/' + p).join(', ')}`);
  } catch (err) {
    console.error(`[ERROR] Lỗi JSON trong ${wf.file}:`, err.message);
    allPassed = false;
  }
}

console.log('\n-----------------------------------------------------');
if (allPassed) {
  console.log(`[PASS] 7/7 Flagship Workflows hợp lệ (${totalNodes} nodes, ${totalWebhooks}/11 webhook endpoints).`);
  process.exit(0);
} else {
  console.error('[FAIL] Phát hiện lỗi trong cấu hình workflow!');
  process.exit(1);
}
