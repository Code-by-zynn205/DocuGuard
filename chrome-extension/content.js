(() => {
  const CATEGORY_LABELS = {
    contract: 'Hợp đồng',
    financial: 'Tài chính',
    hr: 'Nhân sự',
    legal: 'Pháp chế',
    technical: 'Kỹ thuật',
    operational: 'Vận hành',
    other: 'Khác',
  };

  let floatingBtn = null;
  let toastEl = null;
  let toastTimer = null;
  let selectionTimer = null;

  function detectPlatform(url) {
    const lower = String(url || '').toLowerCase();
    if (lower.includes('facebook.com') || lower.includes('fb.com') || lower.includes('fb.watch')) {
      return 'facebook';
    }
    if (lower.includes('google.com') || lower.includes('docs.google.com')) {
      return 'google';
    }
    return 'web';
  }

  function getMountRoot() {
    return document.body || document.documentElement;
  }

  function removeFloatingButton() {
    if (floatingBtn) {
      try {
        floatingBtn.remove();
      } catch {
        // Bỏ qua nếu Facebook DOM đã tự gỡ node
      }
      floatingBtn = null;
    }
  }

  function showToast(message, isSuccess = true, options = {}) {
    try {
      if (toastTimer) {
        clearTimeout(toastTimer);
        toastTimer = null;
      }
      if (toastEl) {
        toastEl.remove();
        toastEl = null;
      }

      const root = getMountRoot();
      if (!root) return;

      toastEl = document.createElement('div');
      toastEl.setAttribute('data-docuguard-ui', 'toast');
      Object.assign(toastEl.style, {
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: '2147483647',
        background: isSuccess ? '#0f172a' : '#7f1d1d',
        color: '#f8fafc',
        border: isSuccess ? '1px solid #0ea5e9' : '1px solid #fb7185',
        borderRadius: '12px',
        padding: '12px 15px',
        fontSize: '13px',
        lineHeight: '1.45',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        boxShadow: '0 12px 32px rgba(15, 23, 42, 0.35)',
        maxWidth: '370px',
        wordBreak: 'break-word',
      });

      const textLine = document.createElement('div');
      textLine.textContent = isSuccess ? `🛡️ ${message}` : `⚠️ ${message}`;
      toastEl.appendChild(textLine);

      if (isSuccess && options.isConfidential) {
        const badge = document.createElement('div');
        badge.textContent = '⚠️ Phát hiện dữ liệu nhạy cảm';
        Object.assign(badge.style, {
          display: 'inline-block',
          marginTop: '7px',
          padding: '3px 8px',
          borderRadius: '999px',
          background: '#fef3c7',
          color: '#92400e',
          fontSize: '11px',
          fontWeight: '700',
        });
        toastEl.appendChild(badge);
      }

      root.appendChild(toastEl);
      toastTimer = setTimeout(() => {
        if (toastEl) {
          toastEl.remove();
          toastEl = null;
        }
        toastTimer = null;
      }, isSuccess ? 4500 : 5200);
    } catch {
      // Bỏ qua lỗi render trên trang đặc thù
    }
  }

  function isEditableElement(node) {
    if (!node) return false;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (!el) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' && el.type === 'password') return true;
    return false;
  }

  function computeButtonPosition(selection, fallbackEvent) {
    let top = (fallbackEvent?.clientY ?? 80) + 12;
    let left = fallbackEvent?.clientX ?? 80;

    try {
      if (selection && selection.rangeCount > 0) {
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (rect && (rect.width > 0 || rect.height > 0)) {
          top = rect.bottom + 8;
          left = rect.left;
        }
      }
    } catch {
      // Dùng tọa độ chuột dự phòng nếu DOM động không trả về rect hợp lệ
    }

    const btnWidth = 178;
    const btnHeight = 36;
    const maxLeft = Math.max(8, window.innerWidth - btnWidth - 8);
    const clampedLeft = Math.min(maxLeft, Math.max(8, left));
    let clampedTop = top;
    if (clampedTop + btnHeight > window.innerHeight - 8) {
      clampedTop = Math.max(8, (fallbackEvent?.clientY ?? window.innerHeight - 50) - btnHeight - 12);
    }

    return { top: Math.max(8, clampedTop), left: clampedLeft };
  }

  function showFloatingButton(selectedText, selection, mouseEvent) {
    try {
      const root = getMountRoot();
      if (!root) return;

      removeFloatingButton();
      const { top, left } = computeButtonPosition(selection, mouseEvent);

      floatingBtn = document.createElement('button');
      floatingBtn.type = 'button';
      floatingBtn.setAttribute('data-docuguard-ui', 'clip-button');
      floatingBtn.textContent = '🛡️ Lưu vào DocuGuard';
      Object.assign(floatingBtn.style, {
        position: 'fixed',
        top: `${top}px`,
        left: `${left}px`,
        zIndex: '2147483647',
        background: 'linear-gradient(135deg, #0284c7, #0ea5e9)',
        color: '#ffffff',
        border: '1px solid rgba(255,255,255,0.22)',
        borderRadius: '999px',
        padding: '7px 14px',
        fontSize: '12px',
        fontWeight: '700',
        lineHeight: '1.2',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        cursor: 'pointer',
        boxShadow: '0 8px 22px rgba(2, 132, 199, 0.4)',
        transition: 'transform 0.12s ease',
      });

      floatingBtn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });

      floatingBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();

        const textToSave = selectedText;
        removeFloatingButton();
        showToast('Đang phân loại AI & lưu vào DocuGuard...', true);

        chrome.runtime.sendMessage(
          {
            type: 'DOCUGUARD_CLIP_TEXT',
            payload: {
              selectedText: textToSave,
              pageTitle: document.title || 'Đoạn trích từ trình duyệt',
              sourceUrl: window.location.href,
              sourcePlatform: detectPlatform(window.location.href),
            },
          },
          (response) => {
            if (chrome.runtime.lastError || !response?.ok) {
              showToast(
                response?.error ||
                  chrome.runtime.lastError?.message ||
                  'Bạn chưa kết nối tài khoản DocuGuard. Hãy bấm vào biểu tượng tiện ích để kết nối 1 chạm.',
                false,
              );
              return;
            }

            const catKey = response.data?.classification?.category || 'other';
            const catLabel = CATEGORY_LABELS[catKey] || catKey;
            const title = response.data?.document?.title || 'Tài liệu mới';
            const driveSuffix = response.data?.driveSynced ? ' + Drive' : '';
            const isConfidential = Boolean(response.data?.classification?.isConfidential);

            showToast(`Đã lưu [${catLabel}]${driveSuffix}: ${title}`, true, {
              isConfidential,
            });
          },
        );
      });

      root.appendChild(floatingBtn);
    } catch {
      removeFloatingButton();
    }
  }

  document.addEventListener('mouseup', (event) => {
    if (floatingBtn && floatingBtn.contains(event.target)) return;
    if (isEditableElement(event.target)) {
      removeFloatingButton();
      return;
    }

    if (selectionTimer) {
      clearTimeout(selectionTimer);
    }

    selectionTimer = setTimeout(() => {
      try {
        const selection = window.getSelection();
        const selectedText = selection ? selection.toString().trim() : '';

        if (!selectedText || selectedText.length < 10) {
          removeFloatingButton();
          return;
        }

        showFloatingButton(selectedText, selection, event);
      } catch {
        removeFloatingButton();
      }
    }, 30);
  });

  document.addEventListener(
    'mousedown',
    (event) => {
      if (floatingBtn && !floatingBtn.contains(event.target)) {
        removeFloatingButton();
      }
    },
    true,
  );

  window.addEventListener(
    'scroll',
    () => {
      if (floatingBtn) removeFloatingButton();
    },
    { passive: true, capture: true },
  );

  window.addEventListener('resize', () => {
    if (floatingBtn) removeFloatingButton();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && floatingBtn) {
      removeFloatingButton();
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'DOCUGUARD_TOAST') {
      showToast(message.message, message.success !== false, {
        isConfidential: Boolean(message.isConfidential),
      });
    }
  });
})();
