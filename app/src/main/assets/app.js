/* Gyani Baba (જ્ઞાની બાબા) Mock Test Application Logic
 * Offline-first, AndroidBridge-backed persistent storage with localStorage fallback
 */
(function () {
  "use strict";

  const STORAGE_KEY = "gyani_baba_mocktest_v1";
  const SESSION_KEY = "gyani_baba_session_v1";
  const hasBridge = () => typeof window.AndroidBridge === "object" && window.AndroidBridge !== null;

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Safely render text while applying exact original PDF embedded @font-face tags (⟦pf_N⟧...⟦/pf_N⟧)
  function renderRich(str) {
    return esc(str)
      .replace(/⟦(pf_\d+)⟧/g, '<span class="pdf-font-run" style="font-family:\'$1\',sans-serif;">')
      .replace(/⟦\/pf_\d+⟧/g, "</span>");
  }

  function syncEmbeddedFonts() {
    try {
      let styleEl = document.getElementById("gyani-pdf-fonts");
      if (!styleEl) {
        styleEl = document.createElement("style");
        styleEl.id = "gyani-pdf-fonts";
        if (document.head) document.head.appendChild(styleEl);
      }
      const map = (db && db.embeddedFonts) || {};
      const css = Object.keys(map).map((k) => {
        if (!/^pf_\d+$/.test(k)) return "";
        const src = String(map[k] || "").replace(/['"()\\]/g, "");
        return `@font-face{font-family:'${k}';src:url(${src});font-display:swap;}`;
      }).join("\n");
      styleEl.textContent = css;
    } catch (_) {}
  }

  function vibrate(ms) {
    try {
      if (hasBridge() && window.AndroidBridge.vibrate) window.AndroidBridge.vibrate(ms || 20);
      else if (navigator.vibrate) navigator.vibrate(ms || 20);
    } catch (_) {}
  }

  function fmtNum(n) {
    const v = Number(n || 0);
    if (Number.isInteger(v)) return String(v);
    return v.toFixed(2).replace(/\.?0+$/, "");
  }

  function fmtDate(ts) {
    try {
      const d = new Date(ts);
      return d.toLocaleDateString("gu-IN", { day: "2-digit", month: "short", year: "numeric" }) +
        " • " + d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    } catch (_) {
      return "";
    }
  }

  function fmtTimer(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
  }

  function loadDb() {
    try {
      let raw = "";
      if (hasBridge() && window.AndroidBridge.loadState) {
        raw = window.AndroidBridge.loadState() || "";
      }
      if (!raw) {
        raw = localStorage.getItem(STORAGE_KEY) || "";
      }
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.folders) && Array.isArray(parsed.tests)) {
          parsed.settings = Object.assign(window.GYANI_SEED_DATA().settings, parsed.settings || {});
          parsed.results = Array.isArray(parsed.results) ? parsed.results : [];
          parsed.lastCorrectLetterMap = parsed.lastCorrectLetterMap || {};
          parsed.embeddedFonts = parsed.embeddedFonts || {};
          return parsed;
        }
      }
    } catch (e) {
      console.error("loadDb error:", e);
    }
    const seed = window.GYANI_SEED_DATA();
    saveDb(seed);
    return seed;
  }

  function saveDb(data) {
    try {
      const json = JSON.stringify(data);
      if (hasBridge() && window.AndroidBridge.saveState) {
        window.AndroidBridge.saveState(json);
      }
      try {
        localStorage.setItem(STORAGE_KEY, json);
      } catch (_) {}
    } catch (e) {
      console.error("saveDb error:", e);
    }
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    try {
      if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }

  // ---------- App State ----------
  let db = loadDb();
  let session = loadSession(); // { role: 'admin'|'student', method: 'gmail'|'mobile', identifier, name, loginAt }
  let adminPreviewAsStudent = false;

  // Navigation state
  // screen: 'splash' | 'login' | 'home' | 'folder' | 'exam' | 'result' | 'upload' | 'results' | 'settings' | 'profile'
  let state = {
    screen: "splash",
    selectedFolderId: null,
    searchQuery: "",
    // Login UI state
    loginRoleTab: "student", // 'student' | 'admin'
    loginAuthTab: "gmail",   // 'gmail' | 'mobile'
    loginEmail: "",
    loginName: "",
    loginPhone: "",
    loginPin: "",
    otpSentCode: null,
    otpInput: "",
    // Upload UI state
    uploadRawText: "",
    uploadFileName: "",
    uploadTopicOverride: "",
    uploadTitlePrefix: "",
    uploadDuration: 10,
    uploadNegMark: null,
    uploadPreviewGroups: null,
    uploadExpandedGroups: {},
    uploadError: "",
    uploadInfo: "",
    uploadIsPdf: false,
    uploadPdfPageCount: 0,
    uploadStartPage: 1,
    uploadEndPage: 5,
    aiOcrRunning: false,
    aiOcrStatus: "",
    pdfViewerPage: 0,
    pdfViewerDataUrl: "",
    pdfViewerLoading: false,
    // Active Exam state
    exam: null, // { testId, folderId, title, questions, answers, currentIndex, remainingSec, totalSec, marksPerQuestion, negativeMarking, rotatedCount }
    // Last Result state
    activeResult: null,
    // Modal state
    modal: null, // { type, ... }
    toast: ""
  };

  let timerHandle = null;
  let toastHandle = null;

  function isAdminReal() {
    return session && session.role === "admin";
  }

  function isAdminUi() {
    return isAdminReal() && !adminPreviewAsStudent;
  }

  function requireAdmin() {
    if (!isAdminReal()) {
      showToast("ફક્ત Admin જ સુધારા-વધારા કરી શકે છે!");
      return false;
    }
    return true;
  }

  function getLogoSrc() {
    return (db.settings && db.settings.customLogoDataUrl) ? db.settings.customLogoDataUrl : "logo.png";
  }

  function showToast(msg) {
    state.toast = msg;
    renderToastOnly();
    if (toastHandle) clearTimeout(toastHandle);
    toastHandle = setTimeout(() => {
      state.toast = "";
      renderToastOnly();
    }, 2600);
  }

  function renderToastOnly() {
    const existing = document.getElementById("gyani-toast");
    if (!state.toast) {
      if (existing) existing.remove();
      return;
    }
    if (existing) {
      existing.textContent = state.toast;
    } else {
      const el = document.createElement("div");
      el.id = "gyani-toast";
      el.className = "toast";
      el.textContent = state.toast;
      document.body.appendChild(el);
    }
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function startTimer() {
    stopTimer();
    timerHandle = setInterval(() => {
      if (state.screen !== "exam" || !state.exam) {
        stopTimer();
        return;
      }
      state.exam.remainingSec--;
      const pill = document.getElementById("exam-timer-pill");
      if (pill) {
        pill.textContent = "⏱ " + fmtTimer(state.exam.remainingSec);
        pill.classList.toggle("low", state.exam.remainingSec <= 60);
      }
      if (state.exam.remainingSec <= 0) {
        stopTimer();
        showToast("સમય પૂરો! ટેસ્ટ આપમેળે સબમિટ થઈ રહી છે...");
        submitCurrentExam();
      }
    }, 1000);
  }

  // ---------- Native Bridge Callbacks ----------
  window.__onDocumentExtracted = function (payload) {
    if (!requireAdmin()) return;
    if (!payload) return;
    if (payload.ok && payload.text) {
      if (payload.embeddedFonts && typeof payload.embeddedFonts === "object") {
        db.embeddedFonts = Object.assign({}, db.embeddedFonts || {}, payload.embeddedFonts);
        saveDb(db);
        syncEmbeddedFonts();
      }
      state.uploadFileName = payload.fileName || "uploaded_file";
      state.uploadIsPdf = !!payload.isPdf;
      state.uploadPdfPageCount = parseInt(payload.pageCount, 10) || 0;
      state.uploadStartPage = 1;
      state.uploadEndPage = state.uploadPdfPageCount > 0 ? Math.min(5, state.uploadPdfPageCount) : 1;
      state.uploadRawText = payload.text;
      state.uploadError = "";
      state.uploadInfo = payload.info || "";
      // Auto-suggest topic name from filename if no Topic: header found
      const baseName = state.uploadFileName.replace(/\.(pdf|txt)$/i, "").replace(/[_-]+/g, " ").trim();
      const parsed = window.GyaniParser.parseTextToTopicGroups(payload.text, baseName || "નવો ટોપિક");
      state.uploadPreviewGroups = parsed;
      state.uploadExpandedGroups = { 0: true };
      if (parsed.length === 0) {
        state.uploadInfo = state.uploadInfo || "ફાઇલમાંથી લખાણ સફળતાપૂર્વક લોડ થયું છે! 100% સચોટ ગુજરાતી/English માટે ઉપરના '🤖 AI થી 100% સચોટ વાંચો' બટનનો ઉપયોગ કરો.";
      } else {
        const totalQ = parsed.reduce((acc, g) => acc + g.questions.length, 0);
        showToast(`સફળ! ${parsed.length} ટોપિક અને ${totalQ} પ્રશ્નો મળ્યા.`);
      }
    } else {
      state.uploadFileName = payload.fileName || "";
      state.uploadIsPdf = !!payload.isPdf;
      state.uploadPdfPageCount = parseInt(payload.pageCount, 10) || 0;
      state.uploadStartPage = 1;
      state.uploadEndPage = state.uploadPdfPageCount > 0 ? Math.min(5, state.uploadPdfPageCount) : 1;
      state.uploadRawText = "";
      state.uploadInfo = "";
      state.uploadError = (payload && payload.error) || "ફાઇલ વાંચી શકાઈ નથી.";
      state.uploadPreviewGroups = null;
      showToast("PDF માંથી લખાણ મળ્યું નથી — AI OCR વાપરો.");
    }
    render();
  };

  window.__onPdfPageRendered = function (payload) {
    state.pdfViewerLoading = false;
    if (payload && payload.ok && payload.dataUrl) {
      state.pdfViewerPage = payload.pageIndex || 0;
      if (payload.pageCount) state.uploadPdfPageCount = payload.pageCount;
      state.pdfViewerDataUrl = payload.dataUrl;
    } else {
      showToast("PDF પેજ લોડ થઈ શક્યું નથી.");
    }
    render();
  };

  window.__onAiOcrProgress = function (payload) {
    if (!payload) return;
    state.aiOcrRunning = true;
    state.aiOcrStatus = payload.statusText || `પેજ ${payload.done}/${payload.total}...`;
    const statusEl = document.getElementById("ai-ocr-status-text");
    if (statusEl) statusEl.textContent = state.aiOcrStatus;
    else render();
  };

  window.__onAiOcrComplete = function (payload) {
    state.aiOcrRunning = false;
    state.aiOcrStatus = "";
    if (payload && payload.ok && payload.text) {
      state.uploadRawText = payload.text;
      state.uploadError = "";
      const baseName = state.uploadFileName.replace(/\.(pdf|txt)$/i, "").replace(/[_-]+/g, " ").trim();
      const parsed = window.GyaniParser.parseTextToTopicGroups(payload.text, baseName || "નવો ટોપિક");
      state.uploadPreviewGroups = parsed;
      state.uploadExpandedGroups = { 0: true };
      const totalQ = parsed.reduce((acc, g) => acc + g.questions.length, 0);
      state.uploadInfo = `🤖 AI થી 100% સચોટ વાંચન પૂર્ણ! (${parsed.length} ટોપિક • ${totalQ} પ્રશ્નો)`;
      showToast(`સફળ! ${parsed.length} ટોપિક, ${totalQ} પ્રશ્નો તૈયાર!`);
      vibrate(35);
    } else {
      state.uploadError = (payload && payload.error) || "AI PDF વાંચવામાં ભૂલ આવી.";
      showToast(state.uploadError);
    }
    render();
  };

  window.__onLogoPicked = function (payload) {
    if (!requireAdmin()) return;
    if (payload && payload.ok && payload.dataUrl) {
      db.settings.customLogoDataUrl = payload.dataUrl;
      saveDb(db);
      showToast("નવો લોગો સેવ થઈ ગયો!");
      render();
    } else {
      showToast((payload && payload.error) || "લોગો બદલી શકાયો નથી.");
    }
  };

  window.__onBackupPicked = function (payload) {
    if (!requireAdmin()) return;
    if (!payload || !payload.ok || !payload.content) {
      showToast((payload && payload.error) || "બેકઅપ વાંચી શકાયો નથી.");
      return;
    }
    try {
      const imported = JSON.parse(payload.content);
      if (!imported || !Array.isArray(imported.folders) || !Array.isArray(imported.tests)) {
        showToast("આ માન્ય Gyani Baba બેકઅપ ફાઇલ નથી.");
        return;
      }
      // Keep current admin PIN/email safe while merging/updating content
      const keepSettings = Object.assign({}, db.settings, imported.settings || {});
      db.folders = imported.folders;
      db.tests = imported.tests;
      if (Array.isArray(imported.results)) db.results = imported.results;
      db.settings = keepSettings;
      saveDb(db);
      showToast(`બેકઅપ ઇમ્પોર્ટ થયો (${db.folders.length} ફોલ્ડર, ${db.tests.length} ટેસ્ટ)!`);
      render();
    } catch (_) {
      showToast("JSON ફોર્મેટ ખોટું છે.");
    }
  };

  window.__gyaniHandleBack = function () {
    if (state.modal) {
      state.modal = null;
      render();
      return true;
    }
    if (state.screen === "exam") {
      state.modal = { type: "confirmExitExam" };
      render();
      return true;
    }
    if (state.screen === "result") {
      state.screen = state.activeResult && state.activeResult.folderId ? "folder" : "home";
      state.selectedFolderId = state.activeResult ? state.activeResult.folderId : null;
      render();
      return true;
    }
    if (state.screen === "folder" || state.screen === "upload" || state.screen === "results" || state.screen === "settings" || state.screen === "profile") {
      state.screen = "home";
      render();
      return true;
    }
    return false;
  };

  // ---------- Exam Actions ----------
  function startTest(testId) {
    const testObj = db.tests.find((t) => t.id === testId);
    if (!testObj || !testObj.questions || testObj.questions.length === 0) {
      showToast("આ ટેસ્ટમાં કોઈ પ્રશ્ન નથી.");
      return;
    }

    const { preparedQuestions, updatedLetterMap } = window.GyaniParser.buildShuffledAttempt(
      testObj,
      db.lastCorrectLetterMap
    );
    db.lastCorrectLetterMap = updatedLetterMap;
    saveDb(db);

    const rotatedCount = preparedQuestions.filter(
      (q) => q.previousCorrectLetter && q.previousCorrectLetter !== q.correctLetter
    ).length;

    const totalSec = Math.max(60, Math.round((testObj.durationMinutes || 10) * 60));
    state.exam = {
      testId: testObj.id,
      folderId: testObj.folderId,
      title: testObj.title,
      questions: preparedQuestions,
      answers: {},
      currentIndex: 0,
      remainingSec: totalSec,
      totalSec: totalSec,
      marksPerQuestion: testObj.marksPerQuestion || db.settings.defaultMarksPerQuestion || 1,
      negativeMarking: testObj.negativeMarking !== undefined ? testObj.negativeMarking : (db.settings.defaultNegativeMarking || 0.25),
      rotatedCount,
      startedAt: Date.now()
    };
    state.screen = "exam";
    vibrate(25);
    startTimer();
    render();
    window.scrollTo(0, 0);
  }

  function submitCurrentExam() {
    if (!state.exam) return;
    stopTimer();
    const ex = state.exam;
    const calc = window.GyaniParser.calculateResult(
      ex.questions,
      ex.answers,
      ex.marksPerQuestion,
      ex.negativeMarking
    );
    const timeTakenSec = Math.max(1, ex.totalSec - Math.max(0, ex.remainingSec));
    const folder = db.folders.find((f) => f.id === ex.folderId);

    const resultRecord = Object.assign({}, calc, {
      id: window.GyaniParser.genId("res"),
      testId: ex.testId,
      testTitle: ex.title,
      folderId: ex.folderId,
      folderName: folder ? folder.name : "ટોપિક",
      userName: session ? (session.name || session.identifier) : "Student",
      userIdentifier: session ? session.identifier : "",
      userRole: session ? session.role : "student",
      timeTakenSec,
      completedAt: Date.now()
    });

    db.results.unshift(resultRecord);
    if (db.results.length > 150) db.results = db.results.slice(0, 150);
    saveDb(db);

    state.activeResult = resultRecord;
    state.exam = null;
    state.modal = null;
    state.screen = "result";
    vibrate(45);
    render();
    window.scrollTo(0, 0);
  }

  // ---------- Render Helpers ----------
  function renderTopBar(opts) {
    const title = opts.title || db.settings.gujaratiTitle || "જ્ઞાની બાબા";
    const sub = opts.sub || `Builder: ${db.settings.ownerName || "Gyani Baba"}`;
    const showBack = !!opts.showBack;
    const pillClass = isAdminUi() ? "admin" : "student";
    const pillText = isAdminUi() ? "ADMIN" : "STUDENT";

    return `
      <header class="topbar">
        ${showBack
          ? `<button class="topbar-back" data-action="go-back" aria-label="પાછા">←</button>`
          : `<img class="topbar-logo" src="${esc(getLogoSrc())}" alt="Logo" />`
        }
        <div class="topbar-info">
          <h1 class="topbar-title">${esc(title)}</h1>
          <div class="topbar-sub">${esc(sub)}</div>
        </div>
        <span class="role-pill ${pillClass}">${pillText}</span>
      </header>
    `;
  }

  function renderBottomNav() {
    const items = isAdminUi()
      ? [
          { id: "home", icon: "📁", label: "ફોલ્ડર્સ" },
          { id: "upload", icon: "📄", label: "PDF/Text" },
          { id: "results", icon: "📊", label: "રિઝલ્ટ" },
          { id: "settings", icon: "⚙️", label: "સેટિંગ્સ" }
        ]
      : [
          { id: "home", icon: "📁", label: "ફોલ્ડર્સ" },
          { id: "results", icon: "📊", label: "રિઝલ્ટ" },
          { id: "profile", icon: "👤", label: "પ્રોફાઇલ" }
        ];

    return `
      <nav class="bottom-nav">
        ${items.map((it) => `
          <button class="nav-item ${state.screen === it.id || (it.id === "home" && state.screen === "folder") ? "active" : ""}" data-action="nav" data-tab="${it.id}">
            <span class="nav-ic">${it.icon}</span>
            <span>${it.label}</span>
          </button>
        `).join("")}
      </nav>
    `;
  }

  function renderSplash() {
    return `
      <div class="splash-screen">
        <div class="logo-halo">
          <img src="${esc(getLogoSrc())}" alt="Gyani Baba" />
        </div>
        <h1 class="splash-title">${esc(db.settings.gujaratiTitle || "જ્ઞાની બાબા")}</h1>
        <p class="splash-sub">${esc(db.settings.tagline || "જ્ઞાનની જ્યોત, સફળતાનો માર્ગ")}</p>
        <div class="splash-owner">Builder &amp; Owner: ${esc(db.settings.ownerName || "Gyani Baba")}</div>
        <div class="splash-loader"></div>
      </div>
    `;
  }

  function renderLogin() {
    const isAdminTab = state.loginRoleTab === "admin";
    return `
      <div class="login-screen">
        <div class="login-brand">
          <div class="logo-ring">
            <img src="${esc(getLogoSrc())}" alt="Gyani Baba" />
          </div>
          <h1>${esc(db.settings.gujaratiTitle || "જ્ઞાની બાબા")} Mock Test</h1>
          <p>${esc(db.settings.tagline || "જ્ઞાનની જ્યોત, સફળતાનો માર્ગ")}</p>
        </div>

        <div class="role-toggle">
          <button class="${!isAdminTab ? "active" : ""}" data-action="set-login-role" data-role="student">🎓 વિદ્યાર્થી (Student)</button>
          <button class="${isAdminTab ? "active" : ""}" data-action="set-login-role" data-role="admin">🛡️ એડમિન (Admin)</button>
        </div>

        <div class="login-card">
          <div class="auth-tabs">
            <button class="auth-tab ${state.loginAuthTab === "gmail" ? "active" : ""}" data-action="set-auth-tab" data-tab="gmail">
              <span>📧</span> Gmail લોગિન
            </button>
            <button class="auth-tab ${state.loginAuthTab === "mobile" ? "active" : ""}" data-action="set-auth-tab" data-tab="mobile">
              <span>📱</span> Mobile OTP
            </button>
          </div>

          ${state.loginAuthTab === "gmail" ? `
            <div class="field-group">
              <label class="field-label">તમારું નામ</label>
              <input class="field-input" id="login-name-input" type="text" placeholder="દા.ત. રાહુલ પટેલ" value="${esc(state.loginName)}" />
            </div>
            <div class="field-group">
              <label class="field-label">Gmail સરનામું</label>
              <input class="field-input" id="login-email-input" type="email" inputmode="email" placeholder="${isAdminTab ? "admin@gmail.com" : "student@gmail.com"}" value="${esc(state.loginEmail)}" />
            </div>
            ${isAdminTab ? `
              <div class="field-group">
                <label class="field-label">Admin સુરક્ષા PIN (4 અંક)</label>
                <input class="field-input" id="login-pin-input" type="password" inputmode="numeric" maxlength="6" placeholder="••••" value="${esc(state.loginPin)}" />
              </div>
            ` : ""}
            <button class="btn btn-gold btn-block" data-action="submit-gmail-login">
              ${isAdminTab ? "Admin તરીકે લોગિન કરો" : "Gmail થી આગળ વધો →"}
            </button>
          ` : `
            <div class="field-group">
              <label class="field-label">તમારું નામ</label>
              <input class="field-input" id="login-name-input" type="text" placeholder="દા.ત. પ્રિયા શાહ" value="${esc(state.loginName)}" />
            </div>
            <div class="field-group">
              <label class="field-label">મોબાઇલ નંબર (10 અંક)</label>
              <div class="phone-row">
                <div class="phone-prefix">+91</div>
                <input class="field-input" id="login-phone-input" type="tel" inputmode="numeric" maxlength="10" placeholder="98XXXXXXXX" value="${esc(state.loginPhone)}" />
              </div>
            </div>
            ${state.otpSentCode ? `
              <div class="otp-banner">
                📩 <strong>Demo SMS OTP:</strong> તમારો કોડ છે <strong style="font-size:16px;letter-spacing:2px;">${esc(state.otpSentCode)}</strong> (ઓફલાઇન મોડ)
              </div>
              <div class="field-group">
                <label class="field-label">OTP દાખલ કરો</label>
                <input class="field-input" id="login-otp-input" type="text" inputmode="numeric" maxlength="6" placeholder="6 અંકનો OTP" value="${esc(state.otpInput)}" />
              </div>
            ` : ""}
            ${isAdminTab && state.otpSentCode ? `
              <div class="field-group">
                <label class="field-label">Admin સુરક્ષા PIN</label>
                <input class="field-input" id="login-pin-input" type="password" inputmode="numeric" maxlength="6" placeholder="••••" value="${esc(state.loginPin)}" />
              </div>
            ` : ""}
            ${state.otpSentCode
              ? `<button class="btn btn-gold btn-block" data-action="verify-otp-login">OTP ચકાસો અને લોગિન કરો ✓</button>
                 <button class="btn btn-outline-gold btn-block btn-sm" style="margin-top:8px;" data-action="send-otp">ફરીથી OTP મોકલો</button>`
              : `<button class="btn btn-gold btn-block" data-action="send-otp">OTP મેળવો →</button>`
            }
          `}

          ${!isAdminTab ? `
            <div class="quick-demo-box">
              <div class="quick-demo-title">ઝડપી વિદ્યાર્થી પ્રવેશ</div>
              <button class="btn btn-outline-gold btn-block btn-sm" data-action="quick-student">🎓 વિદ્યાર્થી ડેમો તરીકે દાખલ થાઓ</button>
            </div>
          ` : ""}

          <div class="login-hint">
            ${isAdminTab
              ? `🔒 <strong>Admin નોંધ:</strong> ફક્ત માન્ય Admin Gmail / Mobile અને PIN વડે જ PDF અપલોડ, ફોલ્ડર, પ્રશ્નો અને સેટિંગ્સ બદલી શકાય છે.`
              : `✅ <strong>વિદ્યાર્થી મોડ:</strong> વિદ્યાર્થીઓ માત્ર લોગિન કરી ટોપિક વાઇસ મોક ટેસ્ટ આપી અને પરિણામ જોઈ શકશે. કોઈપણ સુધારા-વધારા લોક રહેશે.`
            }
          </div>
        </div>

        <div class="login-footer">
          Builder &amp; Owner: <strong>${esc(db.settings.ownerName || "Gyani Baba")}</strong>
        </div>
      </div>
    `;
  }

  function renderHome() {
    const q = (state.searchQuery || "").trim().toLowerCase();
    const totalTests = db.tests.length;
    const totalQuestions = db.tests.reduce((acc, t) => acc + (t.questions ? t.questions.length : 0), 0);
    const filteredFolders = db.folders.filter((f) => {
      if (!q) return true;
      if (f.name.toLowerCase().includes(q) || (f.description || "").toLowerCase().includes(q)) return true;
      return db.tests.some((t) => t.folderId === f.id && t.title.toLowerCase().includes(q));
    });

    return `
      ${renderTopBar({ title: db.settings.gujaratiTitle || "જ્ઞાની બાબા", sub: `Builder: ${db.settings.ownerName || "Gyani Baba"}` })}
      <main class="page-body">
        ${adminPreviewAsStudent ? `
          <div class="preview-strip">
            <span>👁️ વિદ્યાર્થી વ્યૂ ચાલુ છે</span>
            <button class="btn btn-navy btn-sm" data-action="toggle-student-preview">Admin પર પાછા</button>
          </div>
        ` : ""}

        <section class="hero-banner">
          <h2>નમસ્તે, ${esc((session && session.name) || "મિત્ર")}! 🙏</h2>
          <p>${isAdminUi() ? "PDF/Text અપલોડ કરો અને ટોપિક વાઇસ મોક ટેસ્ટ ફોલ્ડર બનાવો." : "તમારો ટોપિક ફોલ્ડર ખોલો અને ઓટો-શફલ મોક ટેસ્ટ આપો."}</p>
          <div class="hero-stats">
            <div class="hero-stat">
              <strong>${db.folders.length}</strong>
              <span>ટોપિક ફોલ્ડર</span>
            </div>
            <div class="hero-stat">
              <strong>${totalTests}</strong>
              <span>મોક ટેસ્ટ</span>
            </div>
            <div class="hero-stat">
              <strong>-${fmtNum(db.settings.defaultNegativeMarking)}</strong>
              <span>માઇનસ પદ્ધતિ</span>
            </div>
          </div>
        </section>

        ${isAdminUi() ? `
          <div class="row-gap" style="margin-bottom:13px;">
            <button class="btn btn-gold" style="flex:1;" data-action="nav" data-tab="upload">📄 PDF/Text થી ટેસ્ટ</button>
            <button class="btn btn-navy" style="flex:1;" data-action="open-new-folder">➕ નવું ફોલ્ડર</button>
          </div>
        ` : ""}

        <div class="search-box">
          <span class="search-icon">🔍</span>
          <input id="folder-search-input" type="search" placeholder="ટોપિક અથવા ટેસ્ટ શોધો... (દા.ત. સર્વનામ)" value="${esc(state.searchQuery)}" />
        </div>

        <div class="section-header">
          <h3 class="section-title">📂 ટોપિક વાઇસ ફોલ્ડર્સ</h3>
          <span class="meta-chip gold">${totalQuestions} પ્રશ્નો</span>
        </div>

        ${filteredFolders.length === 0 ? `
          <div class="empty-state">
            <div class="empty-ic">📭</div>
            <p>કોઈ ફોલ્ડર મળ્યું નથી.</p>
          </div>
        ` : `
          <div class="folder-grid">
            ${filteredFolders.map((f) => {
              const fTests = db.tests.filter((t) => t.folderId === f.id);
              const fQCount = fTests.reduce((a, t) => a + (t.questions ? t.questions.length : 0), 0);
              const fResults = db.results.filter((r) => r.folderId === f.id);
              const bestPct = fResults.length > 0 ? Math.max(...fResults.map((r) => r.percentage)) : null;
              return `
                <div class="folder-card" style="flex-direction:column;align-items:stretch;">
                  <div style="display:flex;align-items:center;gap:12px;cursor:pointer;" data-action="open-folder" data-folder-id="${esc(f.id)}">
                    <div class="folder-icon-wrap">📁</div>
                    <div class="folder-body">
                      <h4 class="folder-name">${renderRich(f.name)}</h4>
                      <div class="folder-meta">
                        <span class="meta-chip">${fTests.length} ટેસ્ટ</span>
                        <span class="meta-chip">${fQCount} પ્રશ્નો</span>
                        ${bestPct !== null ? `<span class="meta-chip green">શ્રેષ્ઠ: ${fmtNum(bestPct)}%</span>` : ""}
                      </div>
                    </div>
                    <div class="folder-arrow">›</div>
                  </div>
                  ${isAdminUi() ? `
                    <div class="admin-row-actions">
                      <button class="btn btn-outline btn-sm" style="flex:1;" data-action="open-edit-folder" data-folder-id="${esc(f.id)}">✏️ નામ બદલો</button>
                      <button class="btn btn-outline btn-sm" style="flex:1;" data-action="open-new-test" data-folder-id="${esc(f.id)}">➕ ટેસ્ટ</button>
                      <button class="btn btn-danger btn-sm" data-action="delete-folder" data-folder-id="${esc(f.id)}">🗑️</button>
                    </div>
                  ` : ""}
                </div>
              `;
            }).join("")}
          </div>
        `}

        <div class="owner-credit">
          Built by <strong>${esc(db.settings.ownerName || "Gyani Baba")}</strong> • ${esc(db.settings.gujaratiTitle || "જ્ઞાની બાબા")}
        </div>
      </main>
      ${renderBottomNav()}
    `;
  }

  function renderFolder() {
    const folder = db.folders.find((f) => f.id === state.selectedFolderId);
    if (!folder) {
      state.screen = "home";
      return renderHome();
    }
    const tests = db.tests.filter((t) => t.folderId === folder.id);

    return `
      ${renderTopBar({ title: `📁 ${folder.name}`, sub: folder.description || `${tests.length} મોક ટેસ્ટ ઉપલબ્ધ`, showBack: true })}
      <main class="page-body">
        <div class="shuffle-note">
          <span>🔀</span>
          <span>દરેક વખતે ટેસ્ટ આપતા <strong>A, B, C, D વિકલ્પ રોટેટ</strong> થશે — પણ સાચો જવાબ તે જ રહેશે!</span>
        </div>

        ${isAdminUi() ? `
          <div class="row-gap" style="margin-bottom:13px;">
            <button class="btn btn-gold" style="flex:1;" data-action="open-upload-for-folder" data-folder-id="${esc(folder.id)}">📄 PDF/Text અપલોડ</button>
            <button class="btn btn-navy" style="flex:1;" data-action="open-new-test" data-folder-id="${esc(folder.id)}">➕ ખાલી ટેસ્ટ</button>
          </div>
        ` : ""}

        ${tests.length === 0 ? `
          <div class="empty-state">
            <div class="empty-ic">📝</div>
            <p>આ ફોલ્ડરમાં હજી કોઈ મોક ટેસ્ટ નથી.</p>
            ${isAdminUi() ? `<button class="btn btn-gold btn-sm" data-action="open-upload-for-folder" data-folder-id="${esc(folder.id)}">PDF/Text થી ટેસ્ટ ઉમેરો</button>` : ""}
          </div>
        ` : tests.map((t) => {
          const lastRes = db.results.find((r) => r.testId === t.id);
          const neg = t.negativeMarking !== undefined ? t.negativeMarking : db.settings.defaultNegativeMarking;
          const mpq = t.marksPerQuestion || db.settings.defaultMarksPerQuestion || 1;
          return `
            <div class="card">
              <h3 class="test-title">📝 ${esc(t.title)}</h3>
              <div class="test-chips">
                <span class="meta-chip gold">${t.questions.length} પ્રશ્નો</span>
                <span class="meta-chip">⏱ ${t.durationMinutes || 10} મિનિટ</span>
                <span class="meta-chip green">+${fmtNum(mpq)} સાચો</span>
                <span class="meta-chip red">-${fmtNum(neg)} ખોટો</span>
                ${lastRes ? `<span class="meta-chip">છેલ્લો સ્કોર: ${fmtNum(lastRes.finalScore)}/${fmtNum(lastRes.maxMarks)}</span>` : ""}
              </div>
              <button class="btn btn-gold btn-block" data-action="start-test" data-test-id="${esc(t.id)}">
                🚀 ${lastRes ? "ફરીથી ટેસ્ટ આપો (વિકલ્પ રોટેટ)" : "ટેસ્ટ શરૂ કરો"}
              </button>
              ${isAdminUi() ? `
                <div class="admin-row-actions">
                  <button class="btn btn-outline btn-sm" style="flex:1;" data-action="open-manage-questions" data-test-id="${esc(t.id)}">✏️ પ્રશ્નો (${t.questions.length})</button>
                  <button class="btn btn-outline btn-sm" data-action="open-edit-test" data-test-id="${esc(t.id)}">⚙️</button>
                  <button class="btn btn-danger btn-sm" data-action="delete-test" data-test-id="${esc(t.id)}">🗑️</button>
                </div>
              ` : ""}
            </div>
          `;
        }).join("")}
      </main>
      ${renderBottomNav()}
    `;
  }

  function renderExam() {
    const ex = state.exam;
    if (!ex) {
      state.screen = "home";
      return renderHome();
    }
    const q = ex.questions[ex.currentIndex];
    const total = ex.questions.length;
    const chosenId = ex.answers[q.id] || null;
    const answeredCount = Object.keys(ex.answers).length;
    const pct = Math.round(((ex.currentIndex + 1) / total) * 100);

    return `
      ${renderTopBar({ title: ex.title, sub: `+${fmtNum(ex.marksPerQuestion)} સાચો • -${fmtNum(ex.negativeMarking)} ખોટો`, showBack: true })}
      <main class="page-body no-nav">
        <div class="exam-top-meta">
          <span class="meta-chip gold">પ્રશ્ન ${ex.currentIndex + 1} / ${total}</span>
          <span class="meta-chip">આપેલા: ${answeredCount}/${total}</span>
          <span id="exam-timer-pill" class="timer-pill ${ex.remainingSec <= 60 ? "low" : ""}">⏱ ${fmtTimer(ex.remainingSec)}</span>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>

        ${ex.rotatedCount > 0 ? `
          <div class="shuffle-note" style="padding:6px 10px;font-size:11.5px;margin-bottom:10px;">
            <span>🔀</span>
            <span>આ પ્રયાસમાં ${ex.rotatedCount}/${total} પ્રશ્નોના સાચા જવાબનો વિકલ્પ ક્રમ (A/B/C/D) બદલાયો છે.</span>
          </div>
        ` : ""}

        <div class="question-card">
          <span class="q-number-badge">પ્રશ્ન ${ex.currentIndex + 1}</span>
          <p class="q-text">${renderRich(q.text)}</p>
          <div class="option-list">
            ${q.options.map((opt) => `
              <button class="option-btn ${chosenId === opt.id ? "selected" : ""}" data-action="select-option" data-qid="${esc(q.id)}" data-oid="${esc(opt.id)}">
                <span class="option-letter">${esc(opt.letter)}</span>
                <span class="option-text">${renderRich(opt.text)}</span>
              </button>
            `).join("")}
          </div>
          ${chosenId ? `
            <div style="margin-top:11px;text-align:right;">
              <button class="btn btn-outline btn-sm" data-action="clear-option" data-qid="${esc(q.id)}">✖ જવાબ સાફ કરો (Skip)</button>
            </div>
          ` : ""}
        </div>

        <div class="exam-nav-row">
          <button class="btn btn-outline" ${ex.currentIndex === 0 ? "disabled style='opacity:0.5'" : ""} data-action="prev-q">← પાછલો</button>
          ${ex.currentIndex + 1 < total
            ? `<button class="btn btn-navy" data-action="next-q">આગળનો →</button>`
            : `<button class="btn btn-gold" data-action="confirm-submit">✅ સબમિટ કરો</button>`
          }
        </div>

        <button class="btn btn-gold btn-block" style="margin-bottom:12px;" data-action="confirm-submit">
          🏁 ટેસ્ટ પૂર્ણ કરો અને રિઝલ્ટ જુઓ (${answeredCount}/${total})
        </button>

        <div class="palette-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:13px;color:var(--navy-900);">પ્રશ્ન પેલેટ</strong>
            <span style="font-size:11.5px;color:var(--ink-500);">ઘાટો રંગ = આપેલ જવાબ</span>
          </div>
          <div class="palette-grid">
            ${ex.questions.map((item, idx) => `
              <button class="palette-dot ${ex.answers[item.id] ? "answered" : ""} ${idx === ex.currentIndex ? "current" : ""}" data-action="jump-q" data-idx="${idx}">
                ${idx + 1}
              </button>
            `).join("")}
          </div>
        </div>
      </main>
    `;
  }

  function renderResult() {
    const r = state.activeResult;
    if (!r) {
      state.screen = "home";
      return renderHome();
    }
    const ringPct = Math.max(0, Math.min(100, r.percentage));
    let grade = "વધુ પ્રેક્ટિસ કરો! 💪";
    if (r.percentage >= 85) grade = "અદ્ભુત! શાબાશ! 🏆";
    else if (r.percentage >= 65) grade = "ખૂબ સરસ પ્રદર્શન! 🌟";
    else if (r.percentage >= 40) grade = "સારું છે, આગળ વધો! 👍";

    return `
      ${renderTopBar({ title: "📊 મોક ટેસ્ટ પરિણામ", sub: r.testTitle, showBack: true })}
      <main class="page-body no-nav">
        <section class="result-hero">
          <div class="score-ring" style="--pct:${ringPct}">
            <div class="score-ring-inner">
              <strong>${fmtNum(r.finalScore)}</strong>
              <span>/ ${fmtNum(r.maxMarks)} ગુણ</span>
            </div>
          </div>
          <h2 class="result-grade">${grade}</h2>
          <div style="font-size:15px;font-weight:700;color:#fff;">ટકાવારી: ${fmtNum(r.percentage)}% &nbsp;•&nbsp; સમય: ${fmtTimer(r.timeTakenSec)}</div>
          <p class="result-formula">
            ગણતરી: (${r.correct} × ${fmtNum(r.marksPerQuestion)}) − (${r.wrong} × ${fmtNum(r.negativeMarking)}) =
            <strong>${fmtNum(r.positiveMarks)} − ${fmtNum(r.negativeMarks)} = ${fmtNum(r.finalScore)}</strong>
          </p>
        </section>

        <div class="result-grid">
          <div class="stat-tile green">
            <strong>${r.correct}</strong>
            <span>સાચા જવાબ (+${fmtNum(r.positiveMarks)})</span>
          </div>
          <div class="stat-tile red">
            <strong>${r.wrong}</strong>
            <span>ખોટા જવાબ (-${fmtNum(r.negativeMarks)})</span>
          </div>
          <div class="stat-tile amber">
            <strong>${r.skipped}</strong>
            <span>છોડેલા પ્રશ્નો (0)</span>
          </div>
          <div class="stat-tile navy">
            <strong>${r.totalQuestions}</strong>
            <span>કુલ પ્રશ્નો</span>
          </div>
        </div>

        <div class="row-gap" style="margin-bottom:14px;">
          <button class="btn btn-gold" style="flex:1;" data-action="start-test" data-test-id="${esc(r.testId)}">🔀 ફરીથી ટેસ્ટ (રોટેટ)</button>
          <button class="btn btn-navy" style="flex:1;" data-action="share-result">📤 શેર કરો</button>
        </div>

        <div class="section-header">
          <h3 class="section-title">📝 સાચા જવાબોની સમીક્ષા</h3>
        </div>

        ${(r.details || []).map((d, idx) => {
          const badge = d.status === "correct"
            ? `<span class="meta-chip green">✓ સાચો (+${fmtNum(r.marksPerQuestion)})</span>`
            : d.status === "wrong"
              ? `<span class="meta-chip red">✗ ખોટો (-${fmtNum(r.negativeMarking)})</span>`
              : `<span class="meta-chip">− છોડેલો (0)</span>`;
          return `
            <div class="review-card ${d.status}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
                <strong style="font-size:13px;color:var(--navy-900);">પ્રશ્ન ${idx + 1}</strong>
                ${badge}
              </div>
              <div style="font-size:14.5px;font-weight:700;color:var(--ink-900);margin-bottom:6px;">${renderRich(d.questionText)}</div>
              ${d.options.map((o) => {
                let cls = "review-opt";
                let tag = "";
                if (o.isCorrect) { cls += " is-correct"; tag = " ✓ સાચો જવાબ"; }
                else if (d.chosenOptionId === o.id && d.status === "wrong") { cls += " is-user-wrong"; tag = " (તમારો જવાબ)"; }
                return `<div class="${cls}"><strong>${esc(o.letter)})</strong> ${renderRich(o.text)}${tag}</div>`;
              }).join("")}
              ${d.explanation ? `<div class="explain-box">💡 <strong>સમજૂતી:</strong> ${renderRich(d.explanation)}</div>` : ""}
            </div>
          `;
        }).join("")}

        <button class="btn btn-outline btn-block" data-action="open-folder" data-folder-id="${esc(r.folderId)}">← ફોલ્ડરમાં પાછા જાઓ</button>
      </main>
    `;
  }

  function renderUpload() {
    if (!isAdminUi()) {
      state.screen = "home";
      return renderHome();
    }
    const negVal = state.uploadNegMark !== null ? state.uploadNegMark : db.settings.defaultNegativeMarking;

    return `
      ${renderTopBar({ title: "📄 PDF / Text અપલોડ", sub: "ઓટો ટોપિક ફોલ્ડર & મોક ટેસ્ટ જનરેટર" })}
      <main class="page-body">
        <div class="drop-zone">
          <div class="drop-zone-icon">📚</div>
          <h3>PDF અથવા TXT ફાઇલ પસંદ કરો</h3>
          <p>તમારા ફોનમાંથી પ્રશ્નોની PDF અથવા TXT ફાઇલ લોડ કરો — ટોપિક વાઇસ ફોલ્ડર આપોઆપ બની જશે!</p>
          <div class="row-gap" style="justify-content:center;">
            <button class="btn btn-gold" data-action="pick-doc">📂 PDF / TXT ફાઇલ પસંદ કરો</button>
            <button class="btn btn-outline btn-sm" data-action="load-sample-text">✨ નમૂનો લોડ કરો</button>
          </div>
          ${state.uploadFileName ? `<div class="meta-chip green" style="margin-top:10px;">📎 ${esc(state.uploadFileName)}${state.uploadPdfPageCount > 0 ? ` (${state.uploadPdfPageCount} પેજ)` : ""}</div>` : ""}
        </div>

        ${state.uploadIsPdf && state.uploadPdfPageCount > 0 ? `
          <div class="card" style="border:2px solid var(--gold-400);background:#FFFBF0;">
            <h3 class="test-title">🤖 100% સચોટ PDF રીડર (કોઈપણ ફોન્ટ!)</h3>
            <p style="font-size:12.5px;color:var(--ink-700);margin:0 0 10px;line-height:1.5;">
              <strong>LMG-Arun, LMG-Rupen, Gopika, Shree-Guj, Unicode, કે સ્કેન કરેલી PDF</strong> — બધી PDF ના શબ્દો અને વાક્યો બિલકુલ <strong>મૂળ PDF જેવા જ</strong> વાંચવા માટે આ વિકલ્પ વાપરો:
            </p>
            <div class="row-gap" style="margin-bottom:9px;">
              <button class="btn btn-outline btn-block btn-sm" data-action="open-pdf-viewer">👁️ મૂળ PDF પેજ જુઓ (100% Original View)</button>
            </div>
            <div class="row-gap" style="margin-bottom:9px;">
              <div style="flex:1;">
                <label class="field-label" style="font-size:12px;">પેજ થી</label>
                <input class="field-input-light" id="upload-start-page" type="number" min="1" max="${state.uploadPdfPageCount}" value="${esc(state.uploadStartPage)}" />
              </div>
              <div style="flex:1;">
                <label class="field-label" style="font-size:12px;">પેજ સુધી (મહત્તમ 20)</label>
                <input class="field-input-light" id="upload-end-page" type="number" min="1" max="${state.uploadPdfPageCount}" value="${esc(state.uploadEndPage)}" />
              </div>
            </div>
            ${state.aiOcrRunning ? `
              <div class="shuffle-note" style="margin-bottom:8px;">
                <span>⏳</span>
                <span id="ai-ocr-status-text">${esc(state.aiOcrStatus || "AI PDF વાંચી રહ્યું છે...")}</span>
              </div>
              <button class="btn btn-danger btn-block btn-sm" data-action="cancel-ai-ocr">✖ રદ કરો</button>
            ` : (db.settings.geminiApiKey ? `
              <button class="btn btn-gold btn-block" data-action="start-ai-ocr">🤖 AI થી 100% સચોટ PDF વાંચો</button>
            ` : `
              <button class="btn btn-navy btn-block btn-sm" data-action="go-ai-settings">🔑 Gemini API Key ઉમેરો (મફત — સેટિંગ્સમાં)</button>
            `)}
          </div>
        ` : ""}

        ${state.uploadInfo ? `
          <div class="card" style="background:#EFF6FF;border-color:#93C5FD;color:#1E40AF;font-size:13px;">
            ℹ️ ${esc(state.uploadInfo)}
          </div>
        ` : ""}

        ${state.uploadError ? `
          <div class="card" style="background:var(--danger-bg);border-color:#FCA5A5;color:var(--danger-text);font-size:13px;">
            ⚠️ ${esc(state.uploadError)}
          </div>
        ` : ""}

        <div class="card">
          <div class="field-group">
            <label class="field-label">અથવા અહીં Text પેસ્ટ કરો (ગુજરાતી / English)</label>
            <textarea class="field-input-light" id="upload-text-input" placeholder="Topic: સર્વનામ&#10;1. પ્રશ્ન અહીં લખો?&#10;A) વિકલ્પ 1&#10;B) વિકલ્પ 2&#10;C) વિકલ્પ 3&#10;D) વિકલ્પ 4&#10;જવાબ: B">${esc(state.uploadRawText)}</textarea>
          </div>

          <div class="row-gap">
            <div class="field-group" style="flex:1;min-width:140px;">
              <label class="field-label">ફોલ્ડરનું નામ (જો ન હોય તો)</label>
              <input class="field-input-light" id="upload-topic-input" type="text" placeholder="દા.ત. સર્વનામ" value="${esc(state.uploadTopicOverride)}" />
            </div>
            <div class="field-group" style="flex:1;min-width:140px;">
              <label class="field-label">ટેસ્ટનું નામ (વૈકલ્પિક)</label>
              <input class="field-input-light" id="upload-title-input" type="text" placeholder="દા.ત. મોક ટેસ્ટ 1" value="${esc(state.uploadTitlePrefix)}" />
            </div>
          </div>

          <div class="row-gap">
            <div class="field-group" style="flex:1;">
              <label class="field-label">સમય (મિનિટ)</label>
              <input class="field-input-light" id="upload-duration-input" type="number" min="1" max="180" value="${esc(state.uploadDuration)}" />
            </div>
            <div class="field-group" style="flex:1;">
              <label class="field-label">માઇનસ માર્કિંગ</label>
              <input class="field-input-light" id="upload-neg-input" type="number" step="0.05" min="0" max="2" value="${esc(negVal)}" />
            </div>
          </div>

          <button class="btn btn-navy btn-block" data-action="parse-upload-text">🔍 પ્રશ્નો ચકાસો અને પ્રિવ્યૂ બનાવો</button>
        </div>

        ${state.uploadPreviewGroups && state.uploadPreviewGroups.length > 0 ? (() => {
          const totalAllQ = state.uploadPreviewGroups.reduce((a, g) => a + g.questions.length, 0);
          return `
          <div class="card" style="border-color:var(--gold-400);">
            <h3 class="test-title">✅ પ્રિવ્યૂ (${state.uploadPreviewGroups.length} ટોપિક • ${totalAllQ} પ્રશ્નો)</h3>
            <p style="font-size:12.5px;color:var(--ink-500);margin:0 0 10px;">
              પ્રશ્નો જોવા માટે ટોપિક પર ટેપ કરો. સાચો જવાબ બદલવા વિકલ્પ પર ટેપ કરો:
            </p>
            ${state.uploadPreviewGroups.map((g, gIdx) => {
              const isOpen = !!state.uploadExpandedGroups[gIdx] || state.uploadPreviewGroups.length === 1;
              return `
              <div style="margin-bottom:10px;border:1.5px solid var(--cream-200);border-radius:12px;padding:9px;background:#FFFDF8;">
                <button class="btn btn-outline btn-sm btn-block" style="justify-content:space-between;background:#FFF7DF;border-color:#F3C45A;color:var(--navy-900);" data-action="toggle-preview-group" data-gidx="${gIdx}">
                  <span style="text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">📁 ${renderRich(g.topicName)}</span>
                  <span style="flex-shrink:0;">${g.questions.length} પ્રશ્નો ${isOpen ? "▲" : "▼"}</span>
                </button>
                ${isOpen ? `
                  <div style="margin-top:8px;">
                    ${g.questions.map((q, qIdx) => `
                      <div class="preview-q-item">
                        <div style="font-weight:700;font-size:13.5px;margin-bottom:5px;">
                          ${qIdx + 1}. ${renderRich(q.text)}
                          ${q.answerMissing ? `<span class="meta-chip red" style="margin-left:4px;">જવાબ ચકાસો</span>` : ""}
                        </div>
                        ${q.options.map((opt, oIdx) => `
                          <div class="preview-opt ${opt.isCorrect ? "ok" : ""}" style="cursor:pointer;" data-action="preview-set-correct" data-gidx="${gIdx}" data-qidx="${qIdx}" data-oidx="${oIdx}">
                            <strong>${["A", "B", "C", "D"][oIdx]})</strong> ${renderRich(opt.text)} ${opt.isCorrect ? "✓ (સાચો)" : ""}
                          </div>
                        `).join("")}
                      </div>
                    `).join("")}
                  </div>
                ` : ""}
              </div>
              `;
            }).join("")}

            <button class="btn btn-gold btn-block" data-action="save-parsed-groups">💾 બધા ${state.uploadPreviewGroups.length} ફોલ્ડર &amp; ${totalAllQ} પ્રશ્નો સેવ કરો</button>
          </div>
          `;
        })() : ""}
      </main>
      ${renderBottomNav()}
    `;
  }

  function renderResultsHistory() {
    const list = isAdminUi()
      ? db.results
      : db.results.filter((r) => !session || r.userIdentifier === session.identifier || r.userName === session.name);

    return `
      ${renderTopBar({ title: "📊 રિઝલ્ટ હિસ્ટ્રી", sub: `${list.length} ટેસ્ટ પ્રયાસો` })}
      <main class="page-body">
        ${list.length === 0 ? `
          <div class="empty-state">
            <div class="empty-ic">🏆</div>
            <p>હજી સુધી કોઈ ટેસ્ટ પૂર્ણ કરી નથી. ટોપિક ફોલ્ડર ખોલીને મોક ટેસ્ટ આપો!</p>
            <button class="btn btn-gold btn-sm" data-action="nav" data-tab="home">ફોલ્ડર્સ પર જાઓ</button>
          </div>
        ` : list.map((r) => `
          <div class="card" style="cursor:pointer;" data-action="open-saved-result" data-res-id="${esc(r.id)}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
              <div>
                <h4 class="test-title" style="margin-bottom:2px;">${esc(r.testTitle)}</h4>
                <div style="font-size:12px;color:var(--ink-500);">📁 ${esc(r.folderName)} • ${esc(fmtDate(r.completedAt))}</div>
                ${isAdminUi() ? `<div style="font-size:11.5px;color:var(--navy-700);font-weight:700;margin-top:2px;">👤 ${esc(r.userName)} (${esc(r.userIdentifier)})</div>` : ""}
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <strong style="font-size:18px;color:var(--navy-900);">${fmtNum(r.finalScore)}/${fmtNum(r.maxMarks)}</strong>
                <div class="meta-chip ${r.percentage >= 50 ? "green" : "red"}">${fmtNum(r.percentage)}%</div>
              </div>
            </div>
            <div class="test-chips" style="margin-top:8px;margin-bottom:0;">
              <span class="meta-chip green">સાચા: ${r.correct}</span>
              <span class="meta-chip red">ખોટા: ${r.wrong} (-${fmtNum(r.negativeMarks)})</span>
              <span class="meta-chip">છોડેલા: ${r.skipped}</span>
            </div>
          </div>
        `).join("")}
      </main>
      ${renderBottomNav()}
    `;
  }

  function renderAdminSettings() {
    if (!isAdminUi()) {
      state.screen = "home";
      return renderHome();
    }
    return `
      ${renderTopBar({ title: "⚙️ Admin સેટિંગ્સ", sub: `માલિક: ${db.settings.ownerName}` })}
      <main class="page-body">
        <div class="card" style="text-align:center;">
          <img src="${esc(getLogoSrc())}" alt="Logo" style="width:92px;height:92px;border-radius:50%;border:3px solid var(--gold-400);object-fit:cover;margin-bottom:8px;" />
          <div style="font-weight:800;font-size:16px;color:var(--navy-900);">${esc(db.settings.gujaratiTitle)}</div>
          <div style="font-size:12.5px;color:var(--ink-500);margin-bottom:10px;">Builder &amp; Owner: ${esc(db.settings.ownerName)}</div>
          <div class="row-gap" style="justify-content:center;">
            <button class="btn btn-gold btn-sm" data-action="pick-logo">🖼️ લોગો બદલો</button>
            ${db.settings.customLogoDataUrl ? `<button class="btn btn-outline btn-sm" data-action="reset-logo">મૂળ લોગો રાખો</button>` : ""}
          </div>
        </div>

        <div class="card">
          <h3 class="test-title">🛡️ Admin સુરક્ષા અને બ્રાન્ડિંગ</h3>
          <div class="field-group">
            <label class="field-label">App માલિક / Builder નામ</label>
            <input class="field-input-light" id="set-owner" type="text" value="${esc(db.settings.ownerName)}" />
          </div>
          <div class="field-group">
            <label class="field-label">ડિફોલ્ટ માઇનસ માર્કિંગ (દા.ત. 0.25)</label>
            <input class="field-input-light" id="set-neg" type="number" step="0.05" min="0" max="2" value="${esc(db.settings.defaultNegativeMarking)}" />
          </div>
          <div class="field-group">
            <label class="field-label">Admin Gmail (ફક્ત આ Gmail Admin બની શકે)</label>
            <input class="field-input-light" id="set-email" type="email" value="${esc(db.settings.adminEmail)}" />
          </div>
          <div class="field-group">
            <label class="field-label">Admin મોબાઇલ નંબર</label>
            <input class="field-input-light" id="set-mobile" type="tel" maxlength="10" value="${esc(db.settings.adminMobile)}" />
          </div>
          <div class="field-group">
            <label class="field-label">Admin સુરક્ષા PIN (4-6 અંક)</label>
            <input class="field-input-light" id="set-pin" type="text" inputmode="numeric" maxlength="6" value="${esc(db.settings.adminPin)}" />
          </div>
          <div class="field-group">
            <label class="field-label">🤖 Gemini API Key (કોઈપણ ફોન્ટની PDF 100% સચોટ વાંચવા)</label>
            <input class="field-input-light" id="set-gemini-key" type="password" placeholder="AIza..." value="${esc(db.settings.geminiApiKey || "")}" />
            <div style="font-size:11.5px;color:var(--ink-500);margin-top:4px;">મફત Key મેળવો: <strong>aistudio.google.com/apikey</strong> (ફક્ત તમારા ફોનમાં સુરક્ષિત રહેશે)</div>
          </div>
          <button class="btn btn-gold btn-block" data-action="save-settings">💾 સેટિંગ્સ સેવ કરો</button>
        </div>

        <div class="card">
          <h3 class="test-title">👁️ વિદ્યાર્થી વ્યૂ &amp; બેકઅપ</h3>
          <div class="row-gap" style="margin-bottom:8px;">
            <button class="btn btn-navy btn-block" data-action="toggle-student-preview">🎓 વિદ્યાર્થી વ્યૂમાં જુઓ (Student Preview)</button>
          </div>
          <div class="row-gap">
            <button class="btn btn-outline btn-sm" style="flex:1;" data-action="export-backup">⬇️ બેકઅપ Export</button>
            <button class="btn btn-outline btn-sm" style="flex:1;" data-action="import-backup">⬆️ બેકઅપ Import</button>
          </div>
        </div>

        <div class="card">
          <button class="btn btn-danger btn-block" data-action="logout">🚪 લોગઆઉટ કરો</button>
        </div>
      </main>
      ${renderBottomNav()}
    `;
  }

  function renderProfile() {
    const myRes = db.results.filter((r) => !session || r.userIdentifier === session.identifier || r.userName === session.name);
    const avg = myRes.length ? Math.round(myRes.reduce((a, r) => a + r.percentage, 0) / myRes.length) : 0;

    return `
      ${renderTopBar({ title: "👤 વિદ્યાર્થી પ્રોફાઇલ", sub: db.settings.gujaratiTitle })}
      <main class="page-body">
        <div class="card" style="text-align:center;">
          <img src="${esc(getLogoSrc())}" alt="Logo" style="width:88px;height:88px;border-radius:50%;border:3px solid var(--gold-400);object-fit:cover;margin-bottom:8px;" />
          <h3 style="margin:0 0 2px;color:var(--navy-900);">${esc((session && session.name) || "વિદ્યાર્થી")}</h3>
          <div style="font-size:13px;color:var(--ink-500);margin-bottom:8px;">
            ${session && session.method === "mobile" ? "📱 +91 " : "📧 "}${esc((session && session.identifier) || "")}
          </div>
          <span class="meta-chip">વિદ્યાર્થી મોડ (Read-Only)</span>
          <div class="result-grid" style="margin-top:14px;margin-bottom:0;">
            <div class="stat-tile navy">
              <strong>${myRes.length}</strong>
              <span>આપેલી ટેસ્ટ</span>
            </div>
            <div class="stat-tile green">
              <strong>${avg}%</strong>
              <span>સરેરાશ સ્કોર</span>
            </div>
          </div>
        </div>

        <div class="card">
          <p style="margin:0;font-size:13px;color:var(--ink-700);line-height:1.55;">
            🔒 આ એપ <strong>${esc(db.settings.ownerName || "Gyani Baba")}</strong> દ્વારા બનાવવામાં આવી છે.
            વિદ્યાર્થી તરીકે તમે ફક્ત ટોપિક વાઇસ મોક ટેસ્ટ આપી અને પરિણામ જોઈ શકો છો. કોઈપણ સુધારા-વધારા ફક્ત Admin કરી શકે છે.
          </p>
        </div>

        ${adminPreviewAsStudent ? `
          <button class="btn btn-gold btn-block" style="margin-bottom:10px;" data-action="toggle-student-preview">🛡️ Admin મોડ પર પાછા જાઓ</button>
        ` : ""}
        <button class="btn btn-danger btn-block" data-action="logout">🚪 લોગઆઉટ કરો</button>
      </main>
      ${renderBottomNav()}
    `;
  }

  function renderModal() {
    const m = state.modal;
    if (!m) return "";

    if (m.type === "confirmExitExam") {
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet">
            <h3 class="modal-title">ટેસ્ટ અધૂરી છોડવી છે? <button class="modal-close" data-action="close-modal">✕</button></h3>
            <p style="font-size:14px;color:var(--ink-700);">જો તમે બહાર જશો તો આ પ્રયાસનો ડેટા સેવ થશે નહીં.</p>
            <div class="row-gap">
              <button class="btn btn-outline" style="flex:1;" data-action="close-modal">ટેસ્ટ ચાલુ રાખો</button>
              <button class="btn btn-danger" style="flex:1;" data-action="exit-exam-confirmed">બહાર નીકળો</button>
            </div>
          </div>
        </div>
      `;
    }

    if (m.type === "confirmSubmit") {
      const answered = state.exam ? Object.keys(state.exam.answers).length : 0;
      const total = state.exam ? state.exam.questions.length : 0;
      const left = total - answered;
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet">
            <h3 class="modal-title">ટેસ્ટ સબમિટ કરો? <button class="modal-close" data-action="close-modal">✕</button></h3>
            <p style="font-size:14px;color:var(--ink-700);">
              તમે <strong>${answered} / ${total}</strong> પ્રશ્નોના જવાબ આપ્યા છે.${left > 0 ? ` <strong>${left}</strong> પ્રશ્નો છોડેલા છે (તેનો 0 ગુણ ગણાશે).` : ""}
            </p>
            <div class="row-gap">
              <button class="btn btn-outline" style="flex:1;" data-action="close-modal">ફરી ચકાસો</button>
              <button class="btn btn-gold" style="flex:1;" data-action="submit-exam-now">✅ હા, રિઝલ્ટ બનાવો</button>
            </div>
          </div>
        </div>
      `;
    }

    if (m.type === "folderForm" && isAdminUi()) {
      const editing = m.folderId ? db.folders.find((f) => f.id === m.folderId) : null;
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet">
            <h3 class="modal-title">${editing ? "ફોલ્ડર સુધારો" : "નવું ટોપિક ફોલ્ડર"} <button class="modal-close" data-action="close-modal">✕</button></h3>
            <div class="field-group">
              <label class="field-label">ટોપિક / ફોલ્ડરનું નામ</label>
              <input class="field-input-light" id="modal-folder-name" type="text" placeholder="દા.ત. સર્વનામ" value="${esc(editing ? editing.name : "")}" />
            </div>
            <div class="field-group">
              <label class="field-label">ટૂંકું વર્ણન (વૈકલ્પિક)</label>
              <input class="field-input-light" id="modal-folder-desc" type="text" placeholder="દા.ત. ગુજરાતી વ્યાકરણ" value="${esc(editing ? (editing.description || "") : "")}" />
            </div>
            <button class="btn btn-gold btn-block" data-action="save-folder" data-folder-id="${esc(m.folderId || "")}">💾 સેવ કરો</button>
          </div>
        </div>
      `;
    }

    if (m.type === "testForm" && isAdminUi()) {
      const editing = m.testId ? db.tests.find((t) => t.id === m.testId) : null;
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet">
            <h3 class="modal-title">${editing ? "ટેસ્ટ સેટિંગ્સ" : "નવી મોક ટેસ્ટ"} <button class="modal-close" data-action="close-modal">✕</button></h3>
            <div class="field-group">
              <label class="field-label">ટેસ્ટનું નામ</label>
              <input class="field-input-light" id="modal-test-title" type="text" placeholder="દા.ત. સર્વનામ - મોક ટેસ્ટ 2" value="${esc(editing ? editing.title : "")}" />
            </div>
            <div class="row-gap">
              <div class="field-group" style="flex:1;">
                <label class="field-label">સમય (મિનિટ)</label>
                <input class="field-input-light" id="modal-test-dur" type="number" min="1" max="180" value="${esc(editing ? editing.durationMinutes : 10)}" />
              </div>
              <div class="field-group" style="flex:1;">
                <label class="field-label">માઇનસ માર્કિંગ</label>
                <input class="field-input-light" id="modal-test-neg" type="number" step="0.05" min="0" max="2" value="${esc(editing ? editing.negativeMarking : db.settings.defaultNegativeMarking)}" />
              </div>
            </div>
            <button class="btn btn-gold btn-block" data-action="save-test" data-folder-id="${esc(m.folderId || (editing && editing.folderId) || "")}" data-test-id="${esc(m.testId || "")}">💾 સેવ કરો</button>
          </div>
        </div>
      `;
    }

    if (m.type === "manageQuestions" && isAdminUi()) {
      const testObj = db.tests.find((t) => t.id === m.testId);
      if (!testObj) return "";
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet">
            <h3 class="modal-title">પ્રશ્નો (${testObj.questions.length}) <button class="modal-close" data-action="close-modal">✕</button></h3>
            <button class="btn btn-gold btn-block btn-sm" style="margin-bottom:10px;" data-action="open-add-question" data-test-id="${esc(testObj.id)}">➕ નવો પ્રશ્ન ઉમેરો</button>
            ${testObj.questions.map((q, idx) => `
              <div class="preview-q-item">
                <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;">${idx + 1}. ${renderRich(q.text)}</div>
                ${q.options.map((o, oi) => `<div class="preview-opt ${o.isCorrect ? "ok" : ""}">${["A", "B", "C", "D"][oi]}) ${renderRich(o.text)} ${o.isCorrect ? "✓" : ""}</div>`).join("")}
                <div class="admin-row-actions">
                  <button class="btn btn-outline btn-sm" style="flex:1;" data-action="open-edit-question" data-test-id="${esc(testObj.id)}" data-qid="${esc(q.id)}">✏️ સુધારો</button>
                  <button class="btn btn-danger btn-sm" data-action="delete-question" data-test-id="${esc(testObj.id)}" data-qid="${esc(q.id)}">🗑️</button>
                </div>
              </div>
            `).join("")}
          </div>
        </div>
      `;
    }

    if (m.type === "questionForm" && isAdminUi()) {
      const testObj = db.tests.find((t) => t.id === m.testId);
      const q = (testObj && m.qid) ? testObj.questions.find((x) => x.id === m.qid) : null;
      const correctIdx = q ? Math.max(0, q.options.findIndex((o) => o.isCorrect)) : 0;
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet">
            <h3 class="modal-title">${q ? "પ્રશ્ન સુધારો" : "નવો પ્રશ્ન ઉમેરો"} <button class="modal-close" data-action="close-modal">✕</button></h3>
            <div class="field-group">
              <label class="field-label">પ્રશ્ન</label>
              <textarea class="field-input-light" id="modal-q-text" style="min-height:80px;">${esc(q ? q.text : "")}</textarea>
            </div>
            ${[0, 1, 2, 3].map((i) => `
              <div class="field-group">
                <label class="field-label" style="display:flex;align-items:center;gap:6px;">
                  <input type="radio" name="modal-q-correct" value="${i}" ${correctIdx === i ? "checked" : ""} />
                  વિકલ્પ ${["A", "B", "C", "D"][i]} ${correctIdx === i ? "(સાચો જવાબ)" : ""}
                </label>
                <input class="field-input-light" id="modal-q-opt-${i}" type="text" value="${esc(q && q.options[i] ? q.options[i].text : "")}" />
              </div>
            `).join("")}
            <div class="field-group">
              <label class="field-label">સમજૂતી (વૈકલ્પિક)</label>
              <input class="field-input-light" id="modal-q-exp" type="text" value="${esc(q ? (q.explanation || "") : "")}" />
            </div>
            <button class="btn btn-gold btn-block" data-action="save-question" data-test-id="${esc(m.testId)}" data-qid="${esc(m.qid || "")}">💾 પ્રશ્ન સેવ કરો</button>
          </div>
        </div>
      `;
    }

    if (m.type === "pdfViewer") {
      const p = state.pdfViewerPage || 0;
      const total = state.uploadPdfPageCount || 1;
      return `
        <div class="modal-backdrop">
          <div class="modal-sheet" style="max-height:92vh;">
            <h3 class="modal-title">📄 મૂળ PDF પેજ ${p + 1} / ${total} <button class="modal-close" data-action="close-modal">✕</button></h3>
            <div style="background:#F3F4F6;border-radius:12px;padding:6px;min-height:260px;display:flex;align-items:center;justify-content:center;overflow:auto;margin-bottom:10px;">
              ${state.pdfViewerLoading
                ? `<div style="color:var(--navy-900);font-weight:700;">⏳ પેજ લોડ થઈ રહ્યું છે...</div>`
                : (state.pdfViewerDataUrl
                  ? `<img src="${esc(state.pdfViewerDataUrl)}" alt="PDF Page" style="width:100%;height:auto;border-radius:6px;display:block;" />`
                  : `<div style="color:var(--ink-500);">પેજ ઉપલબ્ધ નથી.</div>`)
              }
            </div>
            <div class="row-gap">
              <button class="btn btn-outline btn-sm" style="flex:1;" ${p <= 0 ? "disabled style='opacity:0.45'" : ""} data-action="pdf-prev-page">← પાછલું પેજ</button>
              <button class="btn btn-navy btn-sm" style="flex:1;" ${p + 1 >= total ? "disabled style='opacity:0.45'" : ""} data-action="pdf-next-page">આગલું પેજ →</button>
            </div>
          </div>
        </div>
      `;
    }

    return "";
  }

  // ---------- Main Render ----------
  function render() {
    const root = document.getElementById("app");
    if (!root) return;
    const isDark = state.screen === "splash" || state.screen === "login";
    root.className = "app-root" + (isDark ? " dark-surface" : "");

    let html = "";
    switch (state.screen) {
      case "splash": html = renderSplash(); break;
      case "login": html = renderLogin(); break;
      case "home": html = renderHome(); break;
      case "folder": html = renderFolder(); break;
      case "exam": html = renderExam(); break;
      case "result": html = renderResult(); break;
      case "upload": html = renderUpload(); break;
      case "results": html = renderResultsHistory(); break;
      case "settings": html = renderAdminSettings(); break;
      case "profile": html = renderProfile(); break;
      default: html = renderHome();
    }
    html += renderModal();
    root.innerHTML = html;
    renderToastOnly();
  }

  // ---------- Sync Inputs Before Action ----------
  function syncInputFields() {
    const getVal = (id) => {
      const el = document.getElementById(id);
      return el ? el.value : undefined;
    };
    if (getVal("login-name-input") !== undefined) state.loginName = getVal("login-name-input");
    if (getVal("login-email-input") !== undefined) state.loginEmail = getVal("login-email-input");
    if (getVal("login-phone-input") !== undefined) state.loginPhone = getVal("login-phone-input");
    if (getVal("login-pin-input") !== undefined) state.loginPin = getVal("login-pin-input");
    if (getVal("login-otp-input") !== undefined) state.otpInput = getVal("login-otp-input");
    if (getVal("upload-text-input") !== undefined) state.uploadRawText = getVal("upload-text-input");
    if (getVal("upload-topic-input") !== undefined) state.uploadTopicOverride = getVal("upload-topic-input");
    if (getVal("upload-title-input") !== undefined) state.uploadTitlePrefix = getVal("upload-title-input");
    if (getVal("upload-duration-input") !== undefined) state.uploadDuration = getVal("upload-duration-input");
    if (getVal("upload-neg-input") !== undefined) state.uploadNegMark = getVal("upload-neg-input");
    if (getVal("upload-start-page") !== undefined) state.uploadStartPage = parseInt(getVal("upload-start-page"), 10) || 1;
    if (getVal("upload-end-page") !== undefined) state.uploadEndPage = parseInt(getVal("upload-end-page"), 10) || 1;
  }

  // ---------- Event Delegation ----------
  document.addEventListener("input", (e) => {
    const id = e.target.id;
    if (id === "folder-search-input") {
      state.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const input = document.getElementById("folder-search-input");
      if (input) {
        input.focus();
        try { input.setSelectionRange(pos, pos); } catch (_) {}
      }
    }
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    syncInputFields();

    switch (action) {
      case "go-back":
        window.__gyaniHandleBack();
        break;
      case "nav": {
        const tab = btn.getAttribute("data-tab");
        if ((tab === "upload" || tab === "settings") && !isAdminUi()) {
          showToast("ફક્ત Admin માટે જ ઉપલબ્ધ!");
          return;
        }
        state.screen = tab;
        render();
        window.scrollTo(0, 0);
        break;
      }
      case "set-login-role":
        state.loginRoleTab = btn.getAttribute("data-role");
        state.otpSentCode = null;
        state.otpInput = "";
        render();
        break;
      case "set-auth-tab":
        state.loginAuthTab = btn.getAttribute("data-tab");
        state.otpSentCode = null;
        state.otpInput = "";
        render();
        break;
      case "quick-student":
        session = {
          role: "student",
          method: "gmail",
          identifier: "student@gmail.com",
          name: "વિદ્યાર્થી",
          loginAt: Date.now()
        };
        adminPreviewAsStudent = false;
        saveSession(session);
        state.screen = "home";
        showToast("વિદ્યાર્થી તરીકે લોગિન થયું!");
        render();
        break;
      case "fill-admin":
        state.loginRoleTab = "admin";
        state.loginAuthTab = "gmail";
        state.loginName = db.settings.ownerName || "Gyani Baba";
        state.loginEmail = db.settings.adminEmail;
        state.loginPin = "";
        showToast("Admin Gmail ભરાયું — હવે PIN નાખીને લોગિન કરો.");
        render();
        break;
      case "submit-gmail-login": {
        const email = (state.loginEmail || "").trim().toLowerCase();
        const name = (state.loginName || "").trim() || (state.loginRoleTab === "admin" ? db.settings.ownerName : "વિદ્યાર્થી");
        if (!email || !email.includes("@")) {
          showToast("કૃપા કરીને માન્ય Gmail સરનામું દાખલ કરો.");
          return;
        }
        if (state.loginRoleTab === "admin") {
          if (email !== db.settings.adminEmail.toLowerCase()) {
            showToast("આ Gmail Admin માટે માન્ય નથી.");
            return;
          }
          if (String(state.loginPin || "").trim() !== String(db.settings.adminPin)) {
            showToast("Admin PIN ખોટો છે!");
            return;
          }
          session = { role: "admin", method: "gmail", identifier: email, name, loginAt: Date.now() };
          adminPreviewAsStudent = false;
          showToast("સ્વાગત છે, Admin " + name + "!");
        } else {
          session = { role: "student", method: "gmail", identifier: email, name, loginAt: Date.now() };
          adminPreviewAsStudent = false;
          showToast("સ્વાગત છે, " + name + "!");
        }
        saveSession(session);
        state.screen = "home";
        vibrate(25);
        render();
        break;
      }
      case "send-otp": {
        const phone = String(state.loginPhone || "").replace(/\D/g, "");
        if (phone.length !== 10) {
          showToast("કૃપા કરીને 10 અંકનો મોબાઇલ નંબર દાખલ કરો.");
          return;
        }
        if (state.loginRoleTab === "admin" && phone !== String(db.settings.adminMobile).replace(/\D/g, "")) {
          showToast("આ મોબાઇલ નંબર Admin માટે માન્ય નથી.");
          return;
        }
        state.otpSentCode = String(Math.floor(100000 + Math.random() * 900000));
        state.otpInput = "";
        showToast("Demo OTP મોકલાયો: " + state.otpSentCode);
        render();
        break;
      }
      case "verify-otp-login": {
        const phone = String(state.loginPhone || "").replace(/\D/g, "");
        const name = (state.loginName || "").trim() || (state.loginRoleTab === "admin" ? db.settings.ownerName : "વિદ્યાર્થી");
        if (String(state.otpInput || "").trim() !== state.otpSentCode) {
          showToast("OTP ખોટો છે! ફરી પ્રયાસ કરો.");
          return;
        }
        if (state.loginRoleTab === "admin") {
          if (String(state.loginPin || "").trim() !== String(db.settings.adminPin)) {
            showToast("Admin PIN ખોટો છે!");
            return;
          }
          session = { role: "admin", method: "mobile", identifier: phone, name, loginAt: Date.now() };
          adminPreviewAsStudent = false;
          showToast("સ્વાગત છે, Admin " + name + "!");
        } else {
          session = { role: "student", method: "mobile", identifier: phone, name, loginAt: Date.now() };
          adminPreviewAsStudent = false;
          showToast("સ્વાગત છે, " + name + "!");
        }
        state.otpSentCode = null;
        saveSession(session);
        state.screen = "home";
        vibrate(25);
        render();
        break;
      }
      case "logout":
        stopTimer();
        session = null;
        adminPreviewAsStudent = false;
        saveSession(null);
        state.loginPin = "";
        state.otpSentCode = null;
        state.screen = "login";
        render();
        break;
      case "toggle-student-preview":
        if (!requireAdmin()) return;
        adminPreviewAsStudent = !adminPreviewAsStudent;
        state.screen = "home";
        showToast(adminPreviewAsStudent ? "વિદ્યાર્થી વ્યૂ ચાલુ થયો" : "Admin મોડ ફરી ચાલુ થયો");
        render();
        break;
      case "open-folder":
        state.selectedFolderId = btn.getAttribute("data-folder-id");
        state.screen = "folder";
        render();
        window.scrollTo(0, 0);
        break;
      case "start-test":
        startTest(btn.getAttribute("data-test-id"));
        break;
      case "select-option": {
        if (!state.exam) return;
        const qid = btn.getAttribute("data-qid");
        const oid = btn.getAttribute("data-oid");
        state.exam.answers[qid] = oid;
        vibrate(14);
        render();
        break;
      }
      case "clear-option": {
        if (!state.exam) return;
        delete state.exam.answers[btn.getAttribute("data-qid")];
        render();
        break;
      }
      case "prev-q":
        if (state.exam && state.exam.currentIndex > 0) {
          state.exam.currentIndex--;
          render();
        }
        break;
      case "next-q":
        if (state.exam && state.exam.currentIndex + 1 < state.exam.questions.length) {
          state.exam.currentIndex++;
          render();
        }
        break;
      case "jump-q":
        if (state.exam) {
          state.exam.currentIndex = parseInt(btn.getAttribute("data-idx"), 10) || 0;
          render();
        }
        break;
      case "confirm-submit":
        state.modal = { type: "confirmSubmit" };
        render();
        break;
      case "submit-exam-now":
        submitCurrentExam();
        break;
      case "exit-exam-confirmed":
        stopTimer();
        state.exam = null;
        state.modal = null;
        state.screen = state.selectedFolderId ? "folder" : "home";
        render();
        break;
      case "open-saved-result": {
        const res = db.results.find((x) => x.id === btn.getAttribute("data-res-id"));
        if (res) {
          state.activeResult = res;
          state.screen = "result";
          render();
          window.scrollTo(0, 0);
        }
        break;
      }
      case "share-result": {
        const r = state.activeResult;
        if (!r) return;
        const msg = `🏆 ${db.settings.gujaratiTitle} (${db.settings.ownerName}) - મોક ટેસ્ટ રિઝલ્ટ\n` +
          `📁 ટોપિક: ${r.folderName}\n` +
          `📝 ટેસ્ટ: ${r.testTitle}\n` +
          `✅ સાચા: ${r.correct}\n` +
          `❌ ખોટા: ${r.wrong} (-${fmtNum(r.negativeMarks)})\n` +
          `➖ છોડેલા: ${r.skipped}\n` +
          `🎯 અંતિમ સ્કોર: ${fmtNum(r.finalScore)} / ${fmtNum(r.maxMarks)} (${fmtNum(r.percentage)}%)`;
        if (hasBridge() && window.AndroidBridge.shareText) {
          window.AndroidBridge.shareText("Gyani Baba Result", msg);
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(msg);
          showToast("રિઝલ્ટ કોપી થઈ ગયું!");
        }
        break;
      }
      case "close-modal":
        state.modal = null;
        render();
        break;

      // ---------- Admin Upload ----------
      case "pick-doc":
        if (!requireAdmin()) return;
        if (hasBridge() && window.AndroidBridge.pickDocument) {
          window.AndroidBridge.pickDocument();
        } else {
          const fi = document.getElementById("fallback-file-input");
          if (fi) fi.click();
        }
        break;
      case "open-pdf-viewer":
        if (!requireAdmin()) return;
        if (hasBridge() && window.AndroidBridge.renderPdfPage) {
          state.modal = { type: "pdfViewer" };
          state.pdfViewerLoading = true;
          render();
          window.AndroidBridge.renderPdfPage(0);
        } else {
          showToast("આ ફીચર Android App માં ઉપલબ્ધ છે.");
        }
        break;
      case "pdf-prev-page":
        if (state.pdfViewerPage > 0 && hasBridge() && window.AndroidBridge.renderPdfPage) {
          state.pdfViewerLoading = true;
          render();
          window.AndroidBridge.renderPdfPage(state.pdfViewerPage - 1);
        }
        break;
      case "pdf-next-page":
        if (state.pdfViewerPage + 1 < state.uploadPdfPageCount && hasBridge() && window.AndroidBridge.renderPdfPage) {
          state.pdfViewerLoading = true;
          render();
          window.AndroidBridge.renderPdfPage(state.pdfViewerPage + 1);
        }
        break;
      case "go-ai-settings":
        if (!requireAdmin()) return;
        state.screen = "settings";
        render();
        break;
      case "start-ai-ocr": {
        if (!requireAdmin()) return;
        const apiKey = (db.settings.geminiApiKey || "").trim();
        if (!apiKey) {
          showToast("પહેલા સેટિંગ્સ (⚙️) માં Gemini API Key ઉમેરો.");
          state.screen = "settings";
          render();
          return;
        }
        const s = Math.max(1, parseInt(state.uploadStartPage, 10) || 1);
        const e = Math.min(state.uploadPdfPageCount || s, Math.max(s, parseInt(state.uploadEndPage, 10) || s));
        state.uploadStartPage = s;
        state.uploadEndPage = e;
        if (hasBridge() && window.AndroidBridge.startAiPdfRead) {
          state.aiOcrRunning = true;
          state.aiOcrStatus = `AI પેજ ${s}–${e} શરૂ કરી રહ્યું છે...`;
          state.uploadError = "";
          render();
          window.AndroidBridge.startAiPdfRead(apiKey, s, e);
        } else {
          showToast("આ ફીચર Android App માં ઉપલબ્ધ છે.");
        }
        break;
      }
      case "cancel-ai-ocr":
        if (hasBridge() && window.AndroidBridge.cancelAiPdfRead) {
          window.AndroidBridge.cancelAiPdfRead();
        }
        state.aiOcrRunning = false;
        state.aiOcrStatus = "";
        showToast("રદ કરવામાં આવ્યું.");
        render();
        break;
      case "load-sample-text":
        if (!requireAdmin()) return;
        state.uploadRawText = window.GYANI_SAMPLE_UPLOAD_TEXT;
        state.uploadFileName = "sample_gujarati_topics.txt";
        state.uploadError = "";
        state.uploadInfo = "";
        state.uploadExpandedGroups = { 0: true };
        state.uploadPreviewGroups = window.GyaniParser.parseTextToTopicGroups(state.uploadRawText, "સર્વનામ");
        showToast("નમૂના પ્રશ્નો લોડ થયા!");
        render();
        break;
      case "parse-upload-text": {
        if (!requireAdmin()) return;
        const raw = (state.uploadRawText || "").trim();
        if (!raw) {
          showToast("પહેલા PDF/TXT અપલોડ કરો અથવા Text પેસ્ટ કરો.");
          return;
        }
        const fallbackTopic = (state.uploadTopicOverride || "").trim() || "નવો ટોપિક";
        const parsed = window.GyaniParser.parseTextToTopicGroups(raw, fallbackTopic);
        state.uploadPreviewGroups = parsed;
        state.uploadExpandedGroups = { 0: true };
        if (parsed.length === 0) {
          state.uploadError = `લખાણના ${raw.length} અક્ષરો મળ્યા, પણ પ્રશ્નોનું ફોર્મેટ ઓળખાયું નથી. માન્ય ફોર્મેટ: 1. / ૧. / પ્રશ્ન ૧, વિકલ્પ (A)(B)(C)(D) અથવા (અ)(બ)(ક)(ડ) અથવા (ક)(ખ)(ગ)(ઘ), અને ઉત્તર: / જવાબ:. નીચેના ટેક્સ્ટ બોક્સમાં થોડું સ્ક્રોલ કરીને પ્રશ્ન કેવો દેખાય છે તે ચકાસો.`;
        } else {
          state.uploadError = "";
          const totalQ = parsed.reduce((acc, g) => acc + g.questions.length, 0);
          showToast(`${parsed.length} ટોપિક, ${totalQ} પ્રશ્નો તૈયાર!`);
        }
        render();
        break;
      }
      case "toggle-preview-group": {
        const gIdx = parseInt(btn.getAttribute("data-gidx"), 10);
        state.uploadExpandedGroups = state.uploadExpandedGroups || {};
        state.uploadExpandedGroups[gIdx] = !state.uploadExpandedGroups[gIdx];
        render();
        break;
      }
      case "preview-set-correct": {
        if (!requireAdmin() || !state.uploadPreviewGroups) return;
        const gIdx = parseInt(btn.getAttribute("data-gidx"), 10);
        const qIdx = parseInt(btn.getAttribute("data-qidx"), 10);
        const oIdx = parseInt(btn.getAttribute("data-oidx"), 10);
        const q = state.uploadPreviewGroups[gIdx] && state.uploadPreviewGroups[gIdx].questions[qIdx];
        if (q) {
          q.options.forEach((o, i) => { o.isCorrect = i === oIdx; });
          q.answerMissing = false;
          render();
        }
        break;
      }
      case "save-parsed-groups": {
        if (!requireAdmin() || !state.uploadPreviewGroups || state.uploadPreviewGroups.length === 0) return;
        const duration = Math.max(1, parseInt(state.uploadDuration, 10) || 10);
        const neg = state.uploadNegMark !== null && state.uploadNegMark !== ""
          ? Math.max(0, parseFloat(state.uploadNegMark) || 0)
          : db.settings.defaultNegativeMarking;
        const customTitle = (state.uploadTitlePrefix || "").trim();
        let lastFolderId = null;
        let testsAdded = 0;

        state.uploadPreviewGroups.forEach((g) => {
          const finalTopicName = (state.uploadTopicOverride && state.uploadPreviewGroups.length === 1)
            ? state.uploadTopicOverride.trim()
            : g.topicName.trim();
          let folder = db.folders.find((f) => f.name.toLowerCase() === finalTopicName.toLowerCase());
          if (!folder) {
            folder = {
              id: window.GyaniParser.genId("folder"),
              name: finalTopicName,
              description: `${finalTopicName} — PDF/Text માંથી ઓટો બનાવેલ ફોલ્ડર`,
              createdAt: Date.now()
            };
            db.folders.unshift(folder);
          }
          const existingCount = db.tests.filter((t) => t.folderId === folder.id).length;
          const title = customTitle
            ? (state.uploadPreviewGroups.length === 1 ? customTitle : `${finalTopicName} - ${customTitle}`)
            : `${finalTopicName} - મોક ટેસ્ટ ${existingCount + 1}`;
          db.tests.unshift({
            id: window.GyaniParser.genId("test"),
            folderId: folder.id,
            title,
            durationMinutes: duration,
            marksPerQuestion: db.settings.defaultMarksPerQuestion || 1,
            negativeMarking: neg,
            createdAt: Date.now(),
            questions: g.questions.map((q) => ({
              id: q.id || window.GyaniParser.genId("q"),
              text: q.text,
              options: q.options.map((o) => ({
                id: o.id || window.GyaniParser.genId("opt"),
                text: o.text,
                isCorrect: !!o.isCorrect
              })),
              explanation: q.explanation || ""
            }))
          });
          lastFolderId = folder.id;
          testsAdded++;
        });

        saveDb(db);
        state.uploadRawText = "";
        state.uploadFileName = "";
        state.uploadTopicOverride = "";
        state.uploadTitlePrefix = "";
        state.uploadPreviewGroups = null;
        state.uploadError = "";
        state.selectedFolderId = lastFolderId;
        state.screen = lastFolderId ? "folder" : "home";
        showToast(`${testsAdded} મોક ટેસ્ટ ફોલ્ડરમાં સેવ થઈ ગઈ!`);
        vibrate(35);
        render();
        window.scrollTo(0, 0);
        break;
      }

      // ---------- Admin Folder/Test/Question CRUD ----------
      case "open-new-folder":
        if (!requireAdmin()) return;
        state.modal = { type: "folderForm", folderId: null };
        render();
        break;
      case "open-edit-folder":
        if (!requireAdmin()) return;
        state.modal = { type: "folderForm", folderId: btn.getAttribute("data-folder-id") };
        render();
        break;
      case "save-folder": {
        if (!requireAdmin()) return;
        const name = (document.getElementById("modal-folder-name").value || "").trim();
        const desc = (document.getElementById("modal-folder-desc").value || "").trim();
        if (!name) { showToast("ફોલ્ડરનું નામ લખો."); return; }
        const fid = btn.getAttribute("data-folder-id");
        if (fid) {
          const f = db.folders.find((x) => x.id === fid);
          if (f) { f.name = name; f.description = desc; }
          showToast("ફોલ્ડર અપડેટ થયું!");
        } else {
          db.folders.unshift({ id: window.GyaniParser.genId("folder"), name, description: desc, createdAt: Date.now() });
          showToast("નવું ફોલ્ડર બન્યું!");
        }
        saveDb(db);
        state.modal = null;
        render();
        break;
      }
      case "delete-folder": {
        if (!requireAdmin()) return;
        const fid = btn.getAttribute("data-folder-id");
        const f = db.folders.find((x) => x.id === fid);
        if (f && confirm(`"${f.name}" ફોલ્ડર અને તેની અંદરની બધી ટેસ્ટ ડિલીટ કરવી છે?`)) {
          db.folders = db.folders.filter((x) => x.id !== fid);
          db.tests = db.tests.filter((t) => t.folderId !== fid);
          saveDb(db);
          showToast("ફોલ્ડર ડિલીટ થયું.");
          render();
        }
        break;
      }
      case "open-upload-for-folder": {
        if (!requireAdmin()) return;
        const f = db.folders.find((x) => x.id === btn.getAttribute("data-folder-id"));
        state.uploadTopicOverride = f ? f.name : "";
        state.screen = "upload";
        render();
        break;
      }
      case "open-new-test":
        if (!requireAdmin()) return;
        state.modal = { type: "testForm", folderId: btn.getAttribute("data-folder-id"), testId: null };
        render();
        break;
      case "open-edit-test":
        if (!requireAdmin()) return;
        state.modal = { type: "testForm", testId: btn.getAttribute("data-test-id") };
        render();
        break;
      case "save-test": {
        if (!requireAdmin()) return;
        const title = (document.getElementById("modal-test-title").value || "").trim();
        const dur = Math.max(1, parseInt(document.getElementById("modal-test-dur").value, 10) || 10);
        const neg = Math.max(0, parseFloat(document.getElementById("modal-test-neg").value) || 0);
        if (!title) { showToast("ટેસ્ટનું નામ લખો."); return; }
        const tid = btn.getAttribute("data-test-id");
        const fid = btn.getAttribute("data-folder-id");
        if (tid) {
          const t = db.tests.find((x) => x.id === tid);
          if (t) { t.title = title; t.durationMinutes = dur; t.negativeMarking = neg; }
          showToast("ટેસ્ટ અપડેટ થઈ!");
        } else {
          db.tests.unshift({
            id: window.GyaniParser.genId("test"),
            folderId: fid,
            title,
            durationMinutes: dur,
            marksPerQuestion: db.settings.defaultMarksPerQuestion || 1,
            negativeMarking: neg,
            createdAt: Date.now(),
            questions: []
          });
          showToast("નવી ટેસ્ટ બની!");
        }
        saveDb(db);
        state.modal = null;
        render();
        break;
      }
      case "delete-test": {
        if (!requireAdmin()) return;
        const tid = btn.getAttribute("data-test-id");
        const t = db.tests.find((x) => x.id === tid);
        if (t && confirm(`"${t.title}" ડિલીટ કરવી છે?`)) {
          db.tests = db.tests.filter((x) => x.id !== tid);
          saveDb(db);
          showToast("ટેસ્ટ ડિલીટ થઈ.");
          render();
        }
        break;
      }
      case "open-manage-questions":
        if (!requireAdmin()) return;
        state.modal = { type: "manageQuestions", testId: btn.getAttribute("data-test-id") };
        render();
        break;
      case "open-add-question":
        if (!requireAdmin()) return;
        state.modal = { type: "questionForm", testId: btn.getAttribute("data-test-id"), qid: null };
        render();
        break;
      case "open-edit-question":
        if (!requireAdmin()) return;
        state.modal = { type: "questionForm", testId: btn.getAttribute("data-test-id"), qid: btn.getAttribute("data-qid") };
        render();
        break;
      case "save-question": {
        if (!requireAdmin()) return;
        const tid = btn.getAttribute("data-test-id");
        const qid = btn.getAttribute("data-qid");
        const testObj = db.tests.find((x) => x.id === tid);
        if (!testObj) return;
        const qText = (document.getElementById("modal-q-text").value || "").trim();
        const opts = [0, 1, 2, 3].map((i) => (document.getElementById("modal-q-opt-" + i).value || "").trim());
        const checkedRadio = document.querySelector('input[name="modal-q-correct"]:checked');
        const cIdx = checkedRadio ? parseInt(checkedRadio.value, 10) : 0;
        const exp = (document.getElementById("modal-q-exp").value || "").trim();
        if (!qText || opts.some((t) => !t)) {
          showToast("પ્રશ્ન અને ચારેય વિકલ્પ (A-D) ભરવા જરૂરી છે.");
          return;
        }
        const newQ = {
          id: qid || window.GyaniParser.genId("q"),
          text: qText,
          options: opts.map((txt, i) => ({
            id: window.GyaniParser.genId("opt"),
            text: txt,
            isCorrect: i === cIdx
          })),
          explanation: exp
        };
        if (qid) {
          const idx = testObj.questions.findIndex((x) => x.id === qid);
          if (idx >= 0) testObj.questions[idx] = newQ;
        } else {
          testObj.questions.push(newQ);
        }
        saveDb(db);
        state.modal = { type: "manageQuestions", testId: tid };
        showToast("પ્રશ્ન સેવ થયો!");
        render();
        break;
      }
      case "delete-question": {
        if (!requireAdmin()) return;
        const tid = btn.getAttribute("data-test-id");
        const qid = btn.getAttribute("data-qid");
        const testObj = db.tests.find((x) => x.id === tid);
        if (testObj) {
          testObj.questions = testObj.questions.filter((x) => x.id !== qid);
          saveDb(db);
          showToast("પ્રશ્ન ડિલીટ થયો.");
          render();
        }
        break;
      }

      // ---------- Admin Settings ----------
      case "pick-logo":
        if (!requireAdmin()) return;
        if (hasBridge() && window.AndroidBridge.pickLogo) window.AndroidBridge.pickLogo();
        else showToast("આ ફીચર Android App માં ઉપલબ્ધ છે.");
        break;
      case "reset-logo":
        if (!requireAdmin()) return;
        db.settings.customLogoDataUrl = "";
        saveDb(db);
        showToast("મૂળ Gyani Baba લોગો સેટ થયો!");
        render();
        break;
      case "save-settings": {
        if (!requireAdmin()) return;
        const owner = (document.getElementById("set-owner").value || "").trim() || "Gyani Baba";
        const neg = Math.max(0, parseFloat(document.getElementById("set-neg").value));
        const email = (document.getElementById("set-email").value || "").trim().toLowerCase();
        const mobile = String(document.getElementById("set-mobile").value || "").replace(/\D/g, "");
        const pin = String(document.getElementById("set-pin").value || "").trim();
        const geminiKeyEl = document.getElementById("set-gemini-key");
        const geminiKey = geminiKeyEl ? geminiKeyEl.value.trim() : (db.settings.geminiApiKey || "");
        if (!email.includes("@")) { showToast("માન્ય Admin Gmail લખો."); return; }
        if (mobile.length !== 10) { showToast("10 અંકનો Admin મોબાઇલ નંબર લખો."); return; }
        if (pin.length < 4) { showToast("PIN ઓછામાં ઓછો 4 અંકનો રાખો."); return; }
        db.settings.ownerName = owner;
        db.settings.defaultNegativeMarking = isNaN(neg) ? 0.25 : neg;
        db.settings.adminEmail = email;
        db.settings.adminMobile = mobile;
        db.settings.adminPin = pin;
        db.settings.geminiApiKey = geminiKey;
        saveDb(db);
        showToast("બધા Admin સેટિંગ્સ સેવ થઈ ગયા!");
        render();
        break;
      }
      case "export-backup": {
        if (!requireAdmin()) return;
        const json = JSON.stringify(db, null, 2);
        const fname = "gyani_baba_backup.json";
        if (hasBridge() && window.AndroidBridge.exportBackupFile) {
          window.AndroidBridge.exportBackupFile(fname, json);
        } else {
          const blob = new Blob([json], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url; a.download = fname; a.click();
          URL.revokeObjectURL(url);
        }
        break;
      }
      case "import-backup":
        if (!requireAdmin()) return;
        if (hasBridge() && window.AndroidBridge.pickBackupJson) {
          window.AndroidBridge.pickBackupJson();
        } else {
          showToast("આ ફીચર Android App માં ઉપલબ્ધ છે.");
        }
        break;
    }
  });

  // Fallback file input for browser preview testing
  document.addEventListener("change", (e) => {
    if (e.target.id === "fallback-file-input" && e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        window.__onDocumentExtracted({
          ok: true,
          fileName: file.name,
          isPdf: file.name.toLowerCase().endsWith(".pdf"),
          text: String(reader.result || "")
        });
      };
      reader.readAsText(file, "UTF-8");
    }
  });

  // ---------- Boot ----------
  syncEmbeddedFonts();
  render();
  setTimeout(() => {
    state.screen = session ? "home" : "login";
    render();
  }, 1450);
})();
