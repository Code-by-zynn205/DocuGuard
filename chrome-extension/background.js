const DEFAULT_SETTINGS = {
  apiBaseUrl: 'http://localhost:3001',
  saveToDrive: true,
  notifyGmail: false,
};

const EMPTY_AUTH = {
  accessToken: '',
  refreshToken: '',
  userEmail: '',
  userName: '',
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

function normalizeBaseUrl(url) {
  return String(url || 'http://localhost:3001').trim().replace(/\/+$/, '') || 'http://localhost:3001';
}

function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (items) => {
      resolve({
        apiBaseUrl: normalizeBaseUrl(items.apiBaseUrl),
        saveToDrive: items.saveToDrive !== false,
        notifyGmail: Boolean(items.notifyGmail),
      });
    });
  });
}

function saveSettings(partial) {
  return new Promise((resolve) => {
    chrome.storage.sync.set(partial, () => resolve());
  });
}

function getAuthState() {
  return new Promise((resolve) => {
    chrome.storage.local.get(EMPTY_AUTH, (items) => {
      resolve({
        accessToken: items.accessToken || '',
        refreshToken: items.refreshToken || '',
        userEmail: items.userEmail || '',
        userName: items.userName || '',
      });
    });
  });
}

function saveAuthState(auth) {
  return new Promise((resolve) => {
    chrome.storage.local.set(
      {
        accessToken: auth.accessToken || '',
        refreshToken: auth.refreshToken || '',
        userEmail: auth.userEmail || '',
        userName: auth.userName || '',
      },
      () => resolve(),
    );
  });
}

function clearAuthState() {
  return new Promise((resolve) => {
    chrome.storage.local.remove(['accessToken', 'refreshToken', 'userEmail', 'userName'], () =>
      resolve(),
    );
  });
}

async function parseJsonSafely(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function extractErrorMessage(json, status) {
  const raw = json?.message;
  if (Array.isArray(raw) && raw.length > 0) return raw.join(', ');
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  if (status === 401) return 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.';
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status >= 500) return 'Máy chủ DocuGuard đang bận, vui lòng thử lại sau.';
  return `Không thể kết nối máy chủ (mã ${status}).`;
}

async function verifyProfile(baseUrl, accessToken) {
  const res = await fetch(`${normalizeBaseUrl(baseUrl)}/api/auth/profile`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  const json = await parseJsonSafely(res);
  if (!res.ok) {
    const err = new Error(extractErrorMessage(json, res.status));
    err.status = res.status;
    throw err;
  }

  return json?.data ?? json;
}

async function refreshAccessToken(baseUrl, refreshToken, fallbackUser = {}) {
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${normalizeBaseUrl(baseUrl)}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ refreshToken }),
    });

    const json = await parseJsonSafely(res);
    if (!res.ok) return null;

    const data = json?.data ?? json;
    if (!data?.accessToken) return null;

    const nextAuth = {
      accessToken: data.accessToken,
      refreshToken: data.refreshToken || refreshToken,
      userEmail: data.user?.email || fallbackUser.userEmail || '',
      userName: data.user?.fullName || fallbackUser.userName || '',
    };
    await saveAuthState(nextAuth);
    return nextAuth;
  } catch {
    return null;
  }
}

async function loginWithPassword(baseUrlOverride, email, password) {
  const settings = await getSettings();
  const baseUrl = normalizeBaseUrl(baseUrlOverride || settings.apiBaseUrl);

  const cleanEmail = String(email || '').trim();
  const cleanPassword = String(password || '');
  if (!cleanEmail || !cleanPassword) {
    throw new Error('Vui lòng nhập đầy đủ Email và Mật khẩu.');
  }

  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      email: cleanEmail,
      password: cleanPassword,
    }),
  });

  const json = await parseJsonSafely(res);
  if (!res.ok) {
    throw new Error(extractErrorMessage(json, res.status));
  }

  const data = json?.data ?? json;
  if (!data?.accessToken) {
    throw new Error('Phản hồi đăng nhập không hợp lệ từ máy chủ.');
  }

  const nextAuth = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken || '',
    userEmail: data.user?.email || cleanEmail,
    userName: data.user?.fullName || '',
  };

  await saveAuthState(nextAuth);
  if (baseUrl !== settings.apiBaseUrl) {
    await saveSettings({ apiBaseUrl: baseUrl });
  }

  return { auth: nextAuth, apiBaseUrl: baseUrl };
}

function isScriptableTabUrl(url) {
  if (!url) return false;
  return url.startsWith('http://') || url.startsWith('https://');
}

function resolveApiUrlFromTab(tabOrigin, tabHostname, tabPort, fallbackApiUrl) {
  const isDirectLocalFrontend =
    (tabHostname === 'localhost' || tabHostname === '127.0.0.1') && tabPort === '3000';
  if (isDirectLocalFrontend) {
    return normalizeBaseUrl(fallbackApiUrl || 'http://localhost:3001');
  }
  if (tabOrigin && (tabOrigin.startsWith('http://') || tabOrigin.startsWith('https://'))) {
    return normalizeBaseUrl(tabOrigin);
  }
  return normalizeBaseUrl(fallbackApiUrl || 'http://localhost:3001');
}

async function verifyAndPersistTokens({ accessToken, refreshToken, apiBaseUrl, userEmail, userName }) {
  const settings = await getSettings();
  const baseUrl = normalizeBaseUrl(apiBaseUrl || settings.apiBaseUrl);

  let activeAccessToken = String(accessToken || '').trim();
  let activeRefreshToken = String(refreshToken || '').trim();
  let resolvedEmail = String(userEmail || '').trim();
  let resolvedName = String(userName || '').trim();

  if (!activeAccessToken && !activeRefreshToken) {
    throw new Error('Không tìm thấy mã xác thực hợp lệ.');
  }

  let profile = null;
  if (activeAccessToken) {
    try {
      profile = await verifyProfile(baseUrl, activeAccessToken);
    } catch (err) {
      if (err?.status === 401 && activeRefreshToken) {
        const refreshed = await refreshAccessToken(baseUrl, activeRefreshToken, {
          userEmail: resolvedEmail,
          userName: resolvedName,
        });
        if (refreshed?.accessToken) {
          activeAccessToken = refreshed.accessToken;
          activeRefreshToken = refreshed.refreshToken;
          profile = await verifyProfile(baseUrl, activeAccessToken);
        } else {
          throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại trên DocuGuard Web.');
        }
      } else {
        throw err;
      }
    }
  } else if (activeRefreshToken) {
    const refreshed = await refreshAccessToken(baseUrl, activeRefreshToken, {
      userEmail: resolvedEmail,
      userName: resolvedName,
    });
    if (!refreshed?.accessToken) {
      throw new Error('Mã làm mới phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }
    activeAccessToken = refreshed.accessToken;
    activeRefreshToken = refreshed.refreshToken;
    profile = await verifyProfile(baseUrl, activeAccessToken);
  }

  const nextAuth = {
    accessToken: activeAccessToken,
    refreshToken: activeRefreshToken,
    userEmail: profile?.email || resolvedEmail,
    userName: profile?.fullName || resolvedName,
  };

  await saveAuthState(nextAuth);
  if (baseUrl !== settings.apiBaseUrl) {
    await saveSettings({ apiBaseUrl: baseUrl });
  }

  return { auth: nextAuth, apiBaseUrl: baseUrl };
}

async function syncFromDocuGuardTab(baseUrlOverride) {
  const settings = await getSettings();
  const fallbackBaseUrl = normalizeBaseUrl(baseUrlOverride || settings.apiBaseUrl);

  const [knownTabs, activeTabs] = await Promise.all([
    chrome.tabs.query({
      url: [
        'http://localhost:3000/*',
        'http://127.0.0.1:3000/*',
        'http://localhost:8080/*',
        'http://127.0.0.1:8080/*',
        'https://*.trycloudflare.com/*',
      ],
    }),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);

  const orderedTabs = [];
  const seenIds = new Set();
  for (const tab of [...knownTabs, ...activeTabs]) {
    if (!tab?.id || seenIds.has(tab.id) || !isScriptableTabUrl(tab.url)) continue;
    seenIds.add(tab.id);
    orderedTabs.push(tab);
  }

  let foundSession = null;

  for (const tab of orderedTabs) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          try {
            const accessToken = window.localStorage.getItem('docuguard_access_token') || '';
            const refreshToken = window.localStorage.getItem('docuguard_refresh_token') || '';
            const rawUser = window.localStorage.getItem('docuguard_user') || '';
            let user = null;
            if (rawUser) {
              try {
                user = JSON.parse(rawUser);
              } catch {
                user = null;
              }
            }
            return {
              accessToken,
              refreshToken,
              user,
              origin: window.location.origin,
              hostname: window.location.hostname,
              port: window.location.port,
            };
          } catch {
            return null;
          }
        },
      });

      const data = results?.[0]?.result;
      if (data && (data.accessToken || data.refreshToken)) {
        foundSession = data;
        break;
      }
    } catch {
      // Bỏ qua tab không cho phép đọc script
    }
  }

  if (!foundSession) {
    throw new Error(
      'Không tìm thấy phiên đăng nhập DocuGuard trên các tab đang mở. Hãy mở DocuGuard Web, đăng nhập rồi bấm đồng bộ lại.',
    );
  }

  const resolvedApiBaseUrl = resolveApiUrlFromTab(
    foundSession.origin,
    foundSession.hostname,
    foundSession.port,
    fallbackBaseUrl,
  );

  return verifyAndPersistTokens({
    accessToken: foundSession.accessToken,
    refreshToken: foundSession.refreshToken,
    apiBaseUrl: resolvedApiBaseUrl,
    userEmail: foundSession.user?.email || '',
    userName: foundSession.user?.fullName || '',
  });
}

async function performClipRequest(baseUrl, accessToken, clipPayload, settings, userEmail) {
  const res = await fetch(`${baseUrl}/api/web-clipper/clip`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      selectedText: clipPayload.selectedText,
      pageTitle: clipPayload.pageTitle,
      sourceUrl: clipPayload.sourceUrl,
      sourcePlatform: clipPayload.sourcePlatform,
      userEmail: userEmail || undefined,
      saveToDrive: settings.saveToDrive,
      notifyGmail: settings.notifyGmail,
    }),
  });

  const json = await parseJsonSafely(res);
  return { res, json };
}

async function sendClipToBackend(clipPayload) {
  const [settings, auth] = await Promise.all([getSettings(), getAuthState()]);
  const baseUrl = normalizeBaseUrl(settings.apiBaseUrl);

  let currentAuth = auth;
  if (!currentAuth.accessToken && currentAuth.refreshToken) {
    const refreshed = await refreshAccessToken(baseUrl, currentAuth.refreshToken, currentAuth);
    if (refreshed?.accessToken) {
      currentAuth = refreshed;
    }
  }

  if (!currentAuth.accessToken) {
    throw new Error(
      'Bạn chưa kết nối tài khoản DocuGuard. Hãy bấm vào biểu tượng tiện ích để kết nối 1 chạm.',
    );
  }

  let { res, json } = await performClipRequest(
    baseUrl,
    currentAuth.accessToken,
    clipPayload,
    settings,
    currentAuth.userEmail,
  );

  if (res.status === 401 && currentAuth.refreshToken) {
    const refreshed = await refreshAccessToken(baseUrl, currentAuth.refreshToken, currentAuth);
    if (refreshed?.accessToken) {
      currentAuth = refreshed;
      ({ res, json } = await performClipRequest(
        baseUrl,
        currentAuth.accessToken,
        clipPayload,
        settings,
        currentAuth.userEmail,
      ));
    }
  }

  if (res.status === 401) {
    await clearAuthState();
    throw new Error(
      'Phiên đăng nhập đã hết hạn. Hãy bấm vào biểu tượng tiện ích DocuGuard để kết nối lại.',
    );
  }

  if (!res.ok) {
    throw new Error(extractErrorMessage(json, res.status));
  }

  const data = json?.data ?? json;
  return {
    document: data?.document,
    classification: data?.classification,
    driveSynced: Boolean(data?.driveSynced),
    driveWebViewLink: data?.driveWebViewLink,
    gmailNotified: Boolean(data?.gmailNotified),
  };
}

function registerContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'docuguard-clip-selection',
      title: '🛡️ Lưu & Phân loại vào DocuGuard AI',
      contexts: ['selection'],
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  registerContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  registerContextMenu();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'docuguard-clip-selection' || !info.selectionText) return;

  try {
    const result = await sendClipToBackend({
      selectedText: info.selectionText,
      pageTitle: tab?.title || 'Đoạn trích từ trình duyệt',
      sourceUrl: info.pageUrl || tab?.url || '',
    });

    const catKey = result.classification?.category || 'other';
    const catLabel = CATEGORY_LABELS[catKey] || catKey;
    const title = result.document?.title || 'Tài liệu mới';
    const driveSuffix = result.driveSynced ? ' + Drive' : '';

    if (tab?.id) {
      chrome.tabs.sendMessage(
        tab.id,
        {
          type: 'DOCUGUARD_TOAST',
          success: true,
          isConfidential: Boolean(result.classification?.isConfidential),
          message: `Đã lưu [${catLabel}]${driveSuffix}: ${title}`,
        },
        () => void chrome.runtime.lastError,
      );
    }
  } catch (err) {
    if (tab?.id) {
      chrome.tabs.sendMessage(
        tab.id,
        {
          type: 'DOCUGUARD_TOAST',
          success: false,
          message: err?.message || 'Không thể lưu vào DocuGuard.',
        },
        () => void chrome.runtime.lastError,
      );
    }
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'DOCUGUARD_CLIP_TEXT') {
    sendClipToBackend(message.payload)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Không thể lưu nội dung.' }));
    return true;
  }

  if (message?.type === 'DOCUGUARD_SYNC_FROM_TAB') {
    syncFromDocuGuardTab(message.payload?.apiBaseUrl)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) =>
        sendResponse({ ok: false, error: err?.message || 'Không thể đồng bộ từ tab DocuGuard.' }),
      );
    return true;
  }

  if (message?.type === 'DOCUGUARD_LOGIN') {
    loginWithPassword(
      message.payload?.apiBaseUrl,
      message.payload?.email,
      message.payload?.password,
    )
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) =>
        sendResponse({ ok: false, error: err?.message || 'Đăng nhập không thành công.' }),
      );
    return true;
  }

  if (message?.type === 'DOCUGUARD_CONNECT_TOKENS') {
    verifyAndPersistTokens(message.payload || {})
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err) =>
        sendResponse({ ok: false, error: err?.message || 'Mã kết nối không hợp lệ.' }),
      );
    return true;
  }

  if (message?.type === 'DOCUGUARD_LOGOUT') {
    clearAuthState()
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Lỗi đăng xuất.' }));
    return true;
  }

  if (message?.type === 'DOCUGUARD_GET_STATE') {
    Promise.all([getAuthState(), getSettings()])
      .then(([auth, settings]) => sendResponse({ ok: true, data: { auth, settings } }))
      .catch((err) => sendResponse({ ok: false, error: err?.message || 'Lỗi tải trạng thái.' }));
    return true;
  }

  return false;
});
