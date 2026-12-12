import { DocumentCategory } from '../../database/schemas/document.schema.js';
import { appConfig } from '../../config/app.config.js';

export const SMART_FOLDERS = [
  'Học tập & Nghiên cứu',
  'Tài chính & Hóa đơn',
  'Hợp đồng & Pháp lý',
  'Nhân sự & Hồ sơ',
  'Dự án & Kỹ thuật',
  'Kiến thức AI & Lưu web',
  'Hình ảnh & Media',
  'Tài liệu chung',
] as const;

export type SmartFolderName = (typeof SMART_FOLDERS)[number];

export interface FolderClassificationResult {
  folderPath: SmartFolderName;
  category: DocumentCategory;
  department: string;
  tags: string[];
  reason: string;
}

function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export function classifyDocumentByRules(input: {
  title: string;
  originalFileName?: string;
  description?: string;
  mimeType?: string;
  category?: string;
  contentSnippet?: string;
}): FolderClassificationResult {
  const mime = (input.mimeType || '').toLowerCase();
  const combined = normalizeText(
    `${input.title} ${input.originalFileName || ''} ${input.description || ''} ${(input.contentSnippet || '').slice(0, 600)}`,
  );

  // 1. Hình ảnh & Media
  if (
    mime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg)$/i.test(input.originalFileName || '') ||
    /\b(poster|mat tien nha|banner|anh chup)\b/.test(combined)
  ) {
    return {
      folderPath: 'Hình ảnh & Media',
      category: DocumentCategory.OTHER,
      department: 'Truyền thông & Media',
      tags: ['hinh-anh', 'media'],
      reason: 'Phân loại theo định dạng hình ảnh/media',
    };
  }

  // 2. Hợp đồng & Pháp lý
  if (
    /\b(hop dong|hopdong|contract|nda|phap ly|phap che|chinh sach|quy che|dieu khoan|bien ban)\b/.test(
      combined,
    ) ||
    input.category === DocumentCategory.CONTRACT ||
    input.category === DocumentCategory.LEGAL
  ) {
    // Tránh nhầm file JSON workflow kỹ thuật gắn nhãn contract cũ
    if (!/\.json$/i.test(input.originalFileName || '')) {
      return {
        folderPath: 'Hợp đồng & Pháp lý',
        category: DocumentCategory.CONTRACT,
        department: 'Pháp Chế',
        tags: ['hop-dong', 'phap-ly'],
        reason: 'Phát hiện từ khóa hợp đồng / tài liệu pháp lý',
      };
    }
  }

  // 3. Tài chính & Hóa đơn
  if (
    /\b(hoa don|hoa_don|invoice|vat|nha dau tu|tai chinh|ke toan|chi tieu|van chuyen|don tu|300k|vi kheo|ngan sach|thu chi|bao gia)\b/.test(
      combined,
    ) &&
    !/\b(khao sat.*sinh vien)\b/.test(combined)
  ) {
    return {
      folderPath: 'Tài chính & Hóa đơn',
      category: DocumentCategory.FINANCIAL,
      department: 'Tài Chính Kế Toán',
      tags: ['tai-chinh', 'hoa-don'],
      reason: 'Phát hiện chứng từ tài chính / hóa đơn / đầu tư',
    };
  }

  // 4. Nhân sự & Hồ sơ cá nhân
  if (
    /\b(nhan su|ds nv|part-time|part time|can cuoc|cccd|cmnd|ho so|tuyen dung|luong|cham cong|hotmail|cv_|resume)\b/.test(
      combined,
    )
  ) {
    return {
      folderPath: 'Nhân sự & Hồ sơ',
      category: DocumentCategory.HR,
      department: 'Nhân Sự',
      tags: ['nhan-su', 'ho-so'],
      reason: 'Phát hiện danh sách nhân sự hoặc giấy tờ cá nhân',
    };
  }

  // 5. Dự án & Kỹ thuật
  if (
    /\b(docuguard|tech tasks|project charter|qlda|ux\/ui|ux_ui|colab|shrimpchain|workflow|incident-auto|architecture|api|code|sprint)\b/.test(
      combined,
    ) ||
    /\.(ipynb|json|yml|yaml|ts|tsx|js|py)$/i.test(input.originalFileName || '')
  ) {
    return {
      folderPath: 'Dự án & Kỹ thuật',
      category: DocumentCategory.TECHNICAL,
      department: 'Công Nghệ & Dự Án',
      tags: ['du-an', 'ky-thuat'],
      reason: 'Phát hiện tài liệu dự án, thiết kế hoặc mã nguồn kỹ thuật',
    };
  }

  // 6. Kiến thức AI & Lưu web (ưu tiên bài viết kiến thức AI / Markdown Web Clipper)
  if (
    /\b(tri tue nhan tao|thuat toan ai|super ai|artificial superintelligence|web clipper|clipped)\b/.test(
      combined,
    ) ||
    (mime === 'text/markdown' && /\bai\b/.test(combined) && !/\b(doi thi|vong so loai)\b/.test(combined))
  ) {
    return {
      folderPath: 'Kiến thức AI & Lưu web',
      category: DocumentCategory.TECHNICAL,
      department: 'Nghiên cứu AI',
      tags: ['ai', 'kien-thuc', 'web'],
      reason: 'Phát hiện bài viết kiến thức AI / tài liệu lưu từ web',
    };
  }

  // 7. Học tập & Nghiên cứu
  if (
    /\b(bmvathttt|diem|hk1|hk i|hki|lich thi|kthp|de tai|do an|chuyen de|de cuong|ke hoach phat trien ban than|lab|dap an|danh-tinh-trang|tinh-trang|sinh vien|vong so loai|doi thi|bai giang|giao trinh|bai tap|23it)\b/.test(
      combined,
    )
  ) {
    return {
      folderPath: 'Học tập & Nghiên cứu',
      category: DocumentCategory.OPERATIONAL,
      department: 'Học Tập & Đào Tạo',
      tags: ['hoc-tap', 'nghien-cuu'],
      reason: 'Phát hiện tài liệu học tập, điểm số, đề tài hoặc lịch thi',
    };
  }

  // Fallback
  return {
    folderPath: 'Tài liệu chung',
    category: DocumentCategory.OTHER,
    department: 'Lưu trữ chung',
    tags: ['tai-lieu-chung'],
    reason: 'Phân loại vào thư mục lưu trữ chung',
  };
}

/**
 * Kết hợp AI (Groq) + Quy tắc thông minh để phân loại tài liệu chính xác.
 * Nếu gọi AI vượt quá timeout hoặc chưa có key, dùng ngay kết quả quy tắc đáng tin cậy.
 */
export async function classifyDocumentSmart(
  input: {
    title: string;
    originalFileName?: string;
    description?: string;
    mimeType?: string;
    category?: string;
    contentSnippet?: string;
  },
  useAi = true,
): Promise<FolderClassificationResult> {
  const ruleResult = classifyDocumentByRules(input);

  // Nếu quy tắc đã khớp rõ vào nhóm cụ thể (không phải fallback 'Tài liệu chung'), trả luôn nhanh & ổn định
  if (!useAi || ruleResult.folderPath !== 'Tài liệu chung' || !appConfig.groqApiKey) {
    return ruleResult;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${appConfig.groqApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: appConfig.groqModel || 'llama-3.3-70b-versatile',
          temperature: 0.1,
          max_tokens: 180,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: `Bạn là hệ thống phân loại tài liệu. Chọn ĐÚNG 1 thư mục từ danh sách: ${JSON.stringify(SMART_FOLDERS)}. Trả về JSON: {"folderPath":"...","reason":"..."}`,
            },
            {
              role: 'user',
              content: `Tiêu đề: ${input.title}\nTên file: ${input.originalFileName || ''}\nMô tả: ${input.description || ''}\nTrích đoạn: ${(input.contentSnippet || '').slice(0, 400)}`,
            },
          ],
        }),
      });

      if (!response.ok) return ruleResult;
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) return ruleResult;
      const parsed = JSON.parse(rawContent) as { folderPath?: string; reason?: string };
      if (parsed.folderPath && (SMART_FOLDERS as readonly string[]).includes(parsed.folderPath)) {
        const folderPath = parsed.folderPath as SmartFolderName;
        const categoryByFolder: Record<SmartFolderName, DocumentCategory> = {
          'Học tập & Nghiên cứu': DocumentCategory.OPERATIONAL,
          'Tài chính & Hóa đơn': DocumentCategory.FINANCIAL,
          'Hợp đồng & Pháp lý': DocumentCategory.CONTRACT,
          'Nhân sự & Hồ sơ': DocumentCategory.HR,
          'Dự án & Kỹ thuật': DocumentCategory.TECHNICAL,
          'Kiến thức AI & Lưu web': DocumentCategory.TECHNICAL,
          'Hình ảnh & Media': DocumentCategory.OTHER,
          'Tài liệu chung': DocumentCategory.OTHER,
        };
        return {
          folderPath,
          category: categoryByFolder[folderPath],
          department: folderPath,
          tags: [normalizeText(folderPath).replace(/[^a-z0-9]+/g, '-')],
          reason: parsed.reason || 'Phân loại tự động bằng AI',
        };
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fallback an toàn về ruleResult
  }

  return ruleResult;
}
