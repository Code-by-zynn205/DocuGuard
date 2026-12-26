const DEFAULT_SETTINGS = {
  apiBaseUrl: 'http://localhost:3001',
  saveToDrive: true,
  notifyGmail: false,
};

const CATEGORY_LABELS = {
  contract: 'Hợp đồng',
  financial: 'Tài chính',
  hr: 'Nhân sự',
  legal: 'Pháp chế',
  technical: 'Kỹ thuật',
  operational: 'Vận hành',
  other: 'Khác',
};

const statusDotEl = document.getElementById('statusDot');
const connectionTitleEl = document.getElementById('connectionTitle');
const connectionSubEl = document.getElementById('connectionSub');
const logoutBtn = document.getElementById('logoutBtn');
const toggleAuthPanelBtn = document.getElementById('toggleAuthPanelBtn');
const authSectionEl = document.getElementById('authSection');

const syncTabBtn = document.getElementById('syncTabBtn');
const connectCodeInput = document.getElementById('connectCodeInput');
const connectCodeBtn = document.getElementById('connectCodeBtn');
const loginForm = document.getElementById('loginForm');
const loginEmailEl = document.getElementById('loginEmail');
const loginPasswordEl = document.getElementById('loginPassword');
const loginSubmitBtn = document.getElementById('loginSubmitBtn');

const clipActiveBtn = document.getElementById('clipActiveBtn');
const apiEl = document.getElementById('apiBaseUrl');
const driveEl = document.getElementById('saveToDrive');
const gmailEl = document.getElementById('notifyGmail');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const statusEl = document.getElementById('status');

let currentAuth = {
  accessToken: '',
  refreshToken: '',
  userEmail: '',
  userName: '',
};
let forceShowAuthSection = false;

function setStatus(message, tone = 'info') {
  if (!message) {
    statusEl.className = '';
    statusEl.textContent = '';
    return;
  }
  statusEl.className = `visible ${tone}`;
  statusEl.textContent = message;
}

function sendRuntimeMessage(message) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, error: 'Không nhận được phản hồi từ tiện ích.' });
    });
  });
}

function renderConnectionState() {
  const isConnected = Boolean(currentAuth.accessToken);

  if (isConnected) {
    statusDotEl.className = 'dot connected';
    connectionTitleEl.textContent = `Đã kết nối: ${currentAuth.userEmail || 'Tài khoản DocuGuard'}`;
    connectionSubEl.textContent = currentAuth.userName
      ? `${currentAuth.userName} · Sẵn sàng lưu nhanh`
      : 'Sẵn sàng phân loại & lưu tự động';
    logoutBtn.classList.remove('hidden');
    toggleAuthPanelBtn.classList.remove('hidden');
    toggleAuthPanelBtn.textContent = forceShowAuthSection
      ? 'Ẩn tùy chọn kết nối lại'
      : 'Đổi tài khoản hoặc đồng bộ lại';
    authSectionEl.classList.toggle('hidden', !forceShowAuthSection);
  } else {
    statusDotEl.className = 'dot disconnected';
    connectionTitleEl.textContent = 'Chưa đăng nhập';
    connectionSubEl.textContent = 'Chọn 1 trong 3 cách kết nối nhanh bên dưới';
    logoutBtn.classList.add('hidden');
    toggleAuthPanelBtn.classList.add('hidden');
    authSectionEl.classList.remove('hidden');
  }
}

function decodeBase64Utf8(input) {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function parseConnectionCode(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Vui lòng dán mã kết nối hoặc mã truy cập trước.');
  }

  let candidate = trimmed;
  if (candidate.startsWith('dg_ext_')) {
    candidate = candidate.slice('dg_ext_'.length).trim();
  }

  // Trường hợp dán JSON trực tiếp
  if (candidate.startsWith('{')) {
    const parsed = JSON.parse(candidate);
    return {
      accessToken: parsed.accessToken || parsed.token || '',
      refreshToken: parsed.refreshToken || '',
      apiBaseUrl: parsed.apiBaseUrl || '',
      userEmail: parsed.user?.email || parsed.email || '',
      userName: parsed.user?.fullName || parsed.fullName || '',
    };
  }

  // Trường hợp mã Base64 chứa JSON (từ trang Drive & Lưu web)
  if (!candidate.includes('.') || trimmed.startsWith('dg_ext_')) {
    try {
      const decoded = decodeBase64Utf8(candidate);
      if (decoded.trim().startsWith('{')) {
        const parsed = JSON.parse(decoded);
        return {
          accessToken: parsed.accessToken || parsed.token || '',
          refreshToken: parsed.refreshToken || '',
          apiBaseUrl: parsed.apiBaseUrl || '',
          userEmail: parsed.user?.email || parsed.email || '',
          userName: parsed.user?.fullName || parsed.fullName || '',
        };
      }
    } catch {
      // Nếu không phải base64 JSON thì tiếp tục kiểm tra JWT thuần
    }
  }

  // Trường hợp JWT thuần (header.payload.signature)
  const jwtParts = trimmed.replace(/^Bearer\s+/i, '').split('.');
  if (jwtParts.length === 3) {
    return {
      accessToken: trimmed.replace(/^Bearer\s+/i, ''),
      refreshToken: '',
      apiBaseUrl: '',
      userEmail: '',
      userName: '',
    };
  }

  throw new Error('Mã kết nối không đúng định dạng. Hãy sao chép lại từ mục Drive & Lưu web.');
}

async function persistSettings(showToast = false) {
  const nextSettings = {
    apiBaseUrl: (apiEl.value.trim() || DEFAULT_SETTINGS.apiBaseUrl).replace(/\/+$/, ''),
    saveToDrive: driveEl.checked,
    notifyGmail: gmailEl.checked,
  };
  apiEl.value = nextSettings.apiBaseUrl;

  await new Promise((resolve) => chrome.storage.sync.set(nextSettings, resolve));
  if (showToast) {
    setStatus('Đã lưu cài đặt tiện ích.', 'success');
  }
}

async function init() {
  const res = await sendRuntimeMessage({ type: 'DOCUGUARD_GET_STATE' });
  if (res.ok && res.data) {
    currentAuth = res.data.auth || currentAuth;
    const settings = res.data.settings || DEFAULT_SETTINGS;
    apiEl.value = settings.apiBaseUrl || DEFAULT_SETTINGS.apiBaseUrl;
    driveEl.checked = settings.saveToDrive !== false;
    gmailEl.checked = Boolean(settings.notifyGmail);
  }
  renderConnectionState();
}

toggleAuthPanelBtn.addEventListener('click', () => {
  forceShowAuthSection = !forceShowAuthSection;
  renderConnectionState();
});

logoutBtn.addEventListener('click', async () => {
  logoutBtn.disabled = true;
  await sendRuntimeMessage({ type: 'DOCUGUARD_LOGOUT' });
  currentAuth = { accessToken: '', refreshToken: '', userEmail: '', userName: '' };
  forceShowAuthSection = false;
  renderConnectionState();
  setStatus('Đã đăng xuất tài khoản khỏi tiện ích.', 'info');
  logoutBtn.disabled = false;
});

syncTabBtn.addEventListener('click', async () => {
  syncTabBtn.disabled = true;
  setStatus('Đang tìm phiên đăng nhập trên tab DocuGuard...', 'info');
  try {
    const res = await sendRuntimeMessage({
      type: 'DOCUGUARD_SYNC_FROM_TAB',
      payload: { apiBaseUrl: apiEl.value.trim() },
    });
    if (!res.ok) {
      setStatus(res.error || 'Không tìm thấy phiên đăng nhập DocuGuard.', 'warning');
      return;
    }
    currentAuth = res.data.auth;
    if (res.data.apiBaseUrl) {
      apiEl.value = res.data.apiBaseUrl;
    }
    forceShowAuthSection = false;
    renderConnectionState();
    setStatus(`Kết nối thành công: ${currentAuth.userEmail}`, 'success');
  } finally {
    syncTabBtn.disabled = false;
  }
});

connectCodeBtn.addEventListener('click', async () => {
  connectCodeBtn.disabled = true;
  setStatus('Đang xác thực mã kết nối...', 'info');
  try {
    const parsed = parseConnectionCode(connectCodeInput.value);
    const res = await sendRuntimeMessage({
      type: 'DOCUGUARD_CONNECT_TOKENS',
      payload: {
        ...parsed,
        apiBaseUrl: parsed.apiBaseUrl || apiEl.value.trim(),
      },
    });

    if (!res.ok) {
      setStatus(res.error || 'Không thể kết nối bằng mã này.', 'error');
      return;
    }

    currentAuth = res.data.auth;
    if (res.data.apiBaseUrl) {
      apiEl.value = res.data.apiBaseUrl;
    }
    connectCodeInput.value = '';
    forceShowAuthSection = false;
    renderConnectionState();
    setStatus(`Đã kết nối thành công: ${currentAuth.userEmail}`, 'success');
  } catch (err) {
    setStatus(err?.message || 'Mã kết nối không hợp lệ.', 'error');
  } finally {
    connectCodeBtn.disabled = false;
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginSubmitBtn.disabled = true;
  setStatus('Đang đăng nhập vào DocuGuard...', 'info');

  try {
    const res = await sendRuntimeMessage({
      type: 'DOCUGUARD_LOGIN',
      payload: {
        apiBaseUrl: apiEl.value.trim(),
        email: loginEmailEl.value.trim(),
        password: loginPasswordEl.value,
      },
    });

    if (!res.ok) {
      setStatus(res.error || 'Sai email hoặc mật khẩu.', 'error');
      return;
    }

    currentAuth = res.data.auth;
    loginPasswordEl.value = '';
    forceShowAuthSection = false;
    renderConnectionState();
    setStatus(`Đăng nhập thành công: ${currentAuth.userEmail}`, 'success');
  } finally {
    loginSubmitBtn.disabled = false;
  }
});

saveSettingsBtn.addEventListener('click', () => void persistSettings(true));
driveEl.addEventListener('change', () => void persistSettings(false));
gmailEl.addEventListener('change', () => void persistSettings(false));

clipActiveBtn.addEventListener('click', async () => {
  if (!currentAuth.accessToken) {
    setStatus('Bạn chưa kết nối tài khoản DocuGuard. Hãy bấm đồng bộ ở trên trước.', 'warning');
    return;
  }

  clipActiveBtn.disabled = true;
  setStatus('Đang đọc đoạn văn bản bạn đã bôi đen...', 'info');

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
      setStatus('Không thể đọc nội dung trên trang hệ thống của trình duyệt.', 'warning');
      return;
    }

    const injected = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString() || '',
    });

    const selectedText = injected?.[0]?.result?.trim() || '';
    if (selectedText.length < 10) {
      setStatus('Hãy bôi đen ít nhất 10 ký tự trên trang web trước khi lưu.', 'warning');
      return;
    }

    setStatus('Đang gửi AI phân loại & niêm phong SHA-256...', 'info');
    const res = await sendRuntimeMessage({
      type: 'DOCUGUARD_CLIP_TEXT',
      payload: {
        selectedText,
        pageTitle: tab.title || 'Đoạn trích từ trình duyệt',
        sourceUrl: tab.url || '',
      },
    });

    if (!res.ok) {
      if (String(res.error || '').includes('hết hạn')) {
        currentAuth = { accessToken: '', refreshToken: '', userEmail: '', userName: '' };
        renderConnectionState();
      }
      setStatus(res.error || 'Không thể lưu đoạn nội dung.', 'error');
      return;
    }

    const catKey = res.data?.classification?.category || 'other';
    const catLabel = CATEGORY_LABELS[catKey] || catKey;
    const title = res.data?.document?.title || 'Tài liệu mới';
    const driveSuffix = res.data?.driveSynced ? ' + Drive' : '';
    const sensitiveNote = res.data?.classification?.isConfidential
      ? ' · ⚠️ Phát hiện dữ liệu nhạy cảm'
      : '';
    setStatus(`Đã lưu [${catLabel}]${driveSuffix}: ${title}${sensitiveNote}`, 'success');
  } catch (err) {
    setStatus(err?.message || 'Không thể đọc đoạn đang bôi đen trên trang này.', 'error');
  } finally {
    clipActiveBtn.disabled = false;
  }
});

void init();
