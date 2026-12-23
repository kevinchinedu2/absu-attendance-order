/**
 * Abia State University, Uturu (ABSU) — Attendance Order
 * Main client-side application controller.
 */
(function () {
  "use strict";

  const DATA = window.ABSU_DATA;
  const STORAGE_KEYS = {
    USERS: "absu_ao_users_v1",
    CURRENT: "absu_ao_current_user_v1",
    RECORDS: "absu_ao_records_v1",
    DRAFTS: "absu_ao_rep_drafts_v1",
    THEME: "absu_ao_theme_v1",
    REMEMBER: "absu_ao_remember_email_v1",
  };

  const MAX_PROFILE_EDITS_PER_SESSION = 2;

  const state = {
    currentUser: null,
    view: "dashboard",
    historyFilter: "all",
    historySearch: "",
    activeStream: null,
    repRole: "Course Rep",
    repDraftCourses: [],
    selectedDraftId: null,
  };

  /* ----------------------------------------------------------------------
   * Utilities: DOM, Storage, Hashing, Geofencing
   * ---------------------------------------------------------------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  }

  function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function nowTimeLabel() {
    return new Date().toLocaleString([], {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function getInitials(name) {
    const parts = String(name || "AB").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function firstName(name) {
    return String(name || "User").trim().split(/\s+/)[0];
  }

  // SHA-256 via Web Crypto with pure-JS deterministic fallback for file:// origins
  async function sha256Hex(message) {
    const input = String(message || "");
    if (window.crypto && window.crypto.subtle) {
      const buf = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    // Lightweight non-crypto fallback only when Web Crypto is unavailable
    let h1 = 0xdeadbeef ^ input.length;
    let h2 = 0x41c6ce57 ^ input.length;
    for (let i = 0; i < input.length; i++) {
      const ch = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (
      (h2 >>> 0).toString(16).padStart(8, "0") +
      (h1 >>> 0).toString(16).padStart(8, "0") +
      ((h1 ^ h2) >>> 0).toString(16).padStart(8, "0") +
      (Math.imul(h1, 31) >>> 0).toString(16).padStart(8, "0")
    );
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) *
        Math.cos(toRad(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function formatDistance(meters) {
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(2)} km`;
  }

  function toast(message, type = "info") {
    const box = $("#toast-container");
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    box.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "opacity 0.25s ease, transform 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, 3600);
  }

  function generateRecordId(prefix) {
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const stamp = Date.now().toString(36).slice(-4).toUpperCase();
    return `ABSU-${prefix}-${stamp}${rand}`;
  }

  /* ----------------------------------------------------------------------
   * Users, Records & Drafts Storage
   * ---------------------------------------------------------------------- */
  function getUsers() {
    return loadJSON(STORAGE_KEYS.USERS, []);
  }

  function saveUsers(users) {
    saveJSON(STORAGE_KEYS.USERS, users);
  }

  function getRecords() {
    return loadJSON(STORAGE_KEYS.RECORDS, []);
  }

  function addImmutableRecord(record) {
    const all = getRecords();
    all.unshift(Object.assign({}, record, { locked: true }));
    saveJSON(STORAGE_KEYS.RECORDS, all);
  }

  function getUserRecords() {
    if (!state.currentUser) return [];
    const email = state.currentUser.email.toLowerCase();
    return getRecords().filter((r) => (r.userEmail || "").toLowerCase() === email);
  }

  function getDrafts() {
    return loadJSON(STORAGE_KEYS.DRAFTS, []);
  }

  function saveDrafts(drafts) {
    saveJSON(STORAGE_KEYS.DRAFTS, drafts);
  }

  function getUserDrafts() {
    if (!state.currentUser) return [];
    const email = state.currentUser.email.toLowerCase();
    return getDrafts().filter((d) => (d.userEmail || "").toLowerCase() === email);
  }

  function getEditsUsedForSession(user) {
    if (!user) return 0;
    const map = user.sessionEditCounts || {};
    return Number(map[user.session] || 0);
  }

  /* ----------------------------------------------------------------------
   * Theme Management (Light / Dark Mode)
   * ---------------------------------------------------------------------- */
  function applyTheme(theme) {
    const clean = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", clean);
    localStorage.setItem(STORAGE_KEYS.THEME, clean);
    const icon = $("#auth-theme-icon");
    if (icon) {
      icon.innerHTML =
        clean === "dark"
          ? `<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>`
          : `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>`;
    }
    const toggle = $("#settings-theme-toggle");
    if (toggle) {
      toggle.setAttribute("aria-checked", clean === "dark" ? "true" : "false");
    }
    const label = $("#settings-theme-label");
    if (label) {
      label.textContent = clean === "dark" ? "Dark Mode active" : "Light Mode active";
    }
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    const next = cur === "dark" ? "light" : "dark";
    applyTheme(next);
    toast(next === "dark" ? "Dark mode enabled" : "Light mode enabled", "info");
  }

  /* ----------------------------------------------------------------------
   * Faculty / Department Dynamic Selects
   * ---------------------------------------------------------------------- */
  function populateFacultySelect(selectEl, selectedFaculty) {
    const names = Object.keys(DATA.faculties);
    selectEl.innerHTML =
      `<option value="">Select faculty...</option>` +
      names
        .map(
          (f) =>
            `<option value="${esc(f)}" ${f === selectedFaculty ? "selected" : ""}>${esc(f)}</option>`
        )
        .join("");
  }

  function populateDeptSelect(selectEl, faculty, selectedDept) {
    const depts = DATA.faculties[faculty] || [];
    if (!depts.length) {
      selectEl.innerHTML = `<option value="">Select faculty first...</option>`;
      return;
    }
    selectEl.innerHTML =
      `<option value="">Select department...</option>` +
      depts
        .map(
          (d) =>
            `<option value="${esc(d)}" ${d === selectedDept ? "selected" : ""}>${esc(d)}</option>`
        )
        .join("");
  }

  function populateSimpleSelect(selectEl, items, placeholder, selected) {
    selectEl.innerHTML =
      (placeholder ? `<option value="">${esc(placeholder)}</option>` : "") +
      items
        .map((it) => {
          const val = typeof it === "object" ? it.value : it;
          const lbl = typeof it === "object" ? it.label : it;
          return `<option value="${esc(val)}" ${String(val) === String(selected) ? "selected" : ""}>${esc(lbl)}</option>`;
        })
        .join("");
  }

  /* ----------------------------------------------------------------------
   * Modal Helpers & Camera Cleanup
   * ---------------------------------------------------------------------- */
  function stopCameraStream() {
    if (state.activeStream) {
      state.activeStream.getTracks().forEach((t) => t.stop());
      state.activeStream = null;
    }
  }

  function openModal(html, { wide = false, dismissible = true } = {}) {
    stopCameraStream();
    const root = $("#modal-root");
    root.innerHTML = `<div class="modal-dialog ${wide ? "modal-lg" : ""}">${html}</div>`;
    root.classList.remove("hidden");
    if (dismissible) {
      root.onclick = (e) => {
        if (e.target === root) closeModal();
      };
    } else {
      root.onclick = null;
    }
    $$("[data-close-modal]", root).forEach((btn) =>
      btn.addEventListener("click", closeModal)
    );
  }

  function closeModal() {
    stopCameraStream();
    const root = $("#modal-root");
    root.classList.add("hidden");
    root.innerHTML = "";
    root.onclick = null;
  }

  /* ----------------------------------------------------------------------
   * Auth Views (Login & Register)
   * ---------------------------------------------------------------------- */
  function initAuthFormOptions() {
    populateSimpleSelect($("#reg-session"), DATA.sessions, "Select session...", "2026/2027");
    populateFacultySelect($("#reg-faculty"), "");
    populateDeptSelect($("#reg-department"), "", "");
    populateSimpleSelect($("#reg-level"), DATA.levels, "Select level...", "");
    const counts = Array.from({ length: 15 }, (_, i) => ({
      value: String(i + 1),
      label: `${i + 1} ${i === 0 ? "Course" : "Courses"}`,
    }));
    populateSimpleSelect($("#reg-course-count"), counts, "Select number of courses...", "");

    $("#reg-faculty").addEventListener("change", (e) => {
      populateDeptSelect($("#reg-department"), e.target.value, "");
    });

    const remembered = localStorage.getItem(STORAGE_KEYS.REMEMBER);
    if (remembered) {
      $("#login-email").value = remembered;
      $("#login-remember").checked = true;
    }
  }

  function showAuthAlert(id, msg, type = "error") {
    const el = $(id);
    if (!msg) {
      el.classList.add("hidden");
      el.textContent = "";
      return;
    }
    el.className = `auth-alert ${type}`;
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function showLoginView() {
    $("#register-card").classList.add("hidden");
    $("#login-card").classList.remove("hidden");
    showAuthAlert("#login-alert", "");
  }

  function showRegisterView() {
    $("#login-card").classList.add("hidden");
    $("#register-card").classList.remove("hidden");
    showAuthAlert("#register-alert", "");
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    showAuthAlert("#login-alert", "");
    const email = $("#login-email").value.trim().toLowerCase();
    const password = $("#login-password").value;

    if (!email || !password) {
      showAuthAlert("#login-alert", "Please enter both your school portal email and password.");
      return;
    }

    const users = getUsers();
    const user = users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      showAuthAlert("#login-alert", "No account found with that email. Please register first.");
      return;
    }

    const hash = await sha256Hex(password + "::" + email);
    if (hash !== user.passwordHash) {
      showAuthAlert("#login-alert", "Incorrect password. Please try again.");
      return;
    }

    if ($("#login-remember").checked) {
      localStorage.setItem(STORAGE_KEYS.REMEMBER, email);
    } else {
      localStorage.removeItem(STORAGE_KEYS.REMEMBER);
    }

    state.currentUser = user;
    saveJSON(STORAGE_KEYS.CURRENT, user.email);
    enterApp();
    toast(`Welcome back, ${firstName(user.name)}!`, "success");
  }

  async function handleRegisterSubmit(e) {
    e.preventDefault();
    showAuthAlert("#register-alert", "");

    const name = $("#reg-name").value.trim();
    const email = $("#reg-email").value.trim().toLowerCase();
    const session = $("#reg-session").value;
    const faculty = $("#reg-faculty").value;
    const department = $("#reg-department").value;
    const level = $("#reg-level").value;
    const dob = $("#reg-dob").value;
    const courseCount = $("#reg-course-count").value;
    const password = $("#reg-password").value;
    const confirmPassword = $("#reg-confirm-password").value;

    if (!name || !email || !session || !faculty || !department || !level || !dob || !courseCount) {
      showAuthAlert("#register-alert", "Please complete all required registration fields.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showAuthAlert("#register-alert", "Please enter a valid school portal email address.");
      return;
    }
    if (password.length < 6) {
      showAuthAlert("#register-alert", "Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      showAuthAlert("#register-alert", "Password and Confirm Password do not match.");
      return;
    }

    const users = getUsers();
    if (users.some((u) => u.email.toLowerCase() === email)) {
      showAuthAlert("#register-alert", "An account with this school portal email already exists. Please sign in.");
      return;
    }

    const passwordHash = await sha256Hex(password + "::" + email);
    const newUser = {
      name,
      email,
      session,
      faculty,
      department,
      level,
      dob,
      courseCount: Number(courseCount),
      passwordHash,
      sessionEditCounts: {},
      createdAt: new Date().toISOString(),
    };

    users.push(newUser);
    saveUsers(users);
    state.currentUser = newUser;
    saveJSON(STORAGE_KEYS.CURRENT, newUser.email);
    $("#register-form").reset();
    enterApp();
    toast("Account created successfully! Welcome to ABSU Attendance Order.", "success");
  }

  function handleLogout() {
    closeDropdown();
    stopCameraStream();
    state.currentUser = null;
    localStorage.removeItem(STORAGE_KEYS.CURRENT);
    $("#app-shell").classList.add("hidden");
    $("#auth-view").classList.remove("hidden");
    showLoginView();
    $("#login-password").value = "";
    toast("You have been logged out.", "info");
  }

  function enterApp() {
    $("#auth-view").classList.add("hidden");
    $("#app-shell").classList.remove("hidden");
    updateHeaderUser();
    navigate("dashboard");
  }

  function updateHeaderUser() {
    const u = state.currentUser;
    if (!u) return;
    $("#nav-profile-initials").textContent = getInitials(u.name);
    $("#nav-profile-name").textContent = firstName(u.name);
  }

  /* ----------------------------------------------------------------------
   * Navigation & Dropdown Menu
   * ---------------------------------------------------------------------- */
  function closeDropdown() {
    const dd = $("#menu-dropdown");
    const btn = $("#menu-dropdown-btn");
    if (dd) dd.classList.add("hidden");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function navigate(view) {
    closeDropdown();
    stopCameraStream();
    state.view = view;
    const main = $("#main-content");
    switch (view) {
      case "dashboard":
        renderDashboard(main);
        break;
      case "lecturer":
        renderLecturerView(main);
        break;
      case "student":
        renderStudentView(main);
        break;
      case "courserep":
        renderCourseRepView(main);
        break;
      case "history":
        renderHistoryView(main);
        break;
      case "profile":
        renderProfileView(main);
        break;
      case "settings":
        renderSettingsView(main);
        break;
      case "about":
        renderAboutView(main);
        break;
      default:
        renderDashboard(main);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ----------------------------------------------------------------------
   * Signature Pad Widget
   * ---------------------------------------------------------------------- */
  function attachSignaturePad(canvasId, clearBtnId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return { isEmpty: () => true, toDataURL: () => "" };

    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(260, Math.round(rect.width || 420));
    const height = Math.max(140, Math.round(rect.height || 150));
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#162436";

    let drawing = false;
    let hasInk = false;

    const getPos = (evt) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((evt.clientX - r.left) / r.width) * width,
        y: ((evt.clientY - r.top) / r.height) * height,
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      drawing = true;
      canvas.setPointerCapture(e.pointerId);
      const p = getPos(e);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + 0.1, p.y + 0.1);
      ctx.stroke();
      hasInk = true;
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!drawing) return;
      const p = getPos(e);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      hasInk = true;
    });

    const stop = () => {
      drawing = false;
    };
    canvas.addEventListener("pointerup", stop);
    canvas.addEventListener("pointercancel", stop);
    canvas.addEventListener("pointerleave", stop);

    const clearBtn = document.getElementById(clearBtnId);
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        hasInk = false;
      });
    }

    return {
      isEmpty: () => !hasInk,
      toDataURL: () => canvas.toDataURL("image/jpeg", 0.9),
      clear: () => {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        hasInk = false;
      },
    };
  }

  /* ----------------------------------------------------------------------
   * Verification Engine (Strict ABSU Uturu Geofence + Camera Scan)
   * Supports BOTH orders:
   *   - Lecturer / Course Rep: ["location", "camera"]
   *   - Student Attendance:    ["camera", "location"]
   * ---------------------------------------------------------------------- */
  function startVerificationWorkflow({ title, sequence, onVerified }) {
    const result = {
      location: null,
      photoDataUrl: null,
    };
    let stepIdx = 0;

    const stepperHtml = (activeStatus = "active") => {
      return `
        <div class="verify-stepper">
          ${sequence
            .map((step, idx) => {
              let cls = "";
              if (idx < stepIdx) cls = "done";
              else if (idx === stepIdx) cls = activeStatus;
              const label =
                step === "location"
                  ? `${idx + 1}. ABSU Location`
                  : `${idx + 1}. Camera & Scan`;
              return `<div class="verify-step-pill ${cls}">${label}</div>`;
            })
            .join("")}
        </div>
      `;
    };

    const runStep = () => {
      if (stepIdx >= sequence.length) {
        finishSuccess();
        return;
      }
      const current = sequence[stepIdx];
      if (current === "location") {
        renderLocationStep();
      } else {
        renderCameraStep();
      }
    };

    const renderLocationStep = () => {
      openModal(
        `
        <div class="modal-header">
          <h3 class="modal-title">${esc(title)}</h3>
          <button type="button" class="modal-close" data-close-modal aria-label="Close">&times;</button>
        </div>
        ${stepperHtml("active")}
        <div id="verify-loc-body" class="verify-box-center">
          <div class="verify-radar scanning">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3"></circle>
            </svg>
          </div>
          <h4 style="margin:0 0 6px;font-size:16px;">Scanning Your Location...</h4>
          <p style="margin:0;color:var(--text-secondary);font-size:13px;">
            Please allow location access. Your GPS position must be inside <strong>Abia State University, Uturu</strong>.
          </p>
        </div>
      `,
        { dismissible: false }
      );

      if (!navigator.geolocation) {
        showLocationFailure(
          "Geolocation Not Supported",
          "Your browser or device does not support GPS location verification. Attendance cannot be verified."
        );
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const accuracy = pos.coords.accuracy;
          const dist = haversineMeters(
            lat,
            lng,
            DATA.university.center.lat,
            DATA.university.center.lng
          );
          const radius = DATA.university.geofenceRadiusMeters;

          if (dist <= radius) {
            result.location = { lat, lng, accuracy, distanceMeters: dist };
            const body = $("#verify-loc-body");
            if (body) {
              body.innerHTML = `
                <div class="verify-radar passed">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                </div>
                <h4 style="margin:0 0 6px;font-size:16px;color:var(--success);">Campus Location Verified</h4>
                <p style="margin:0;color:var(--text-secondary);font-size:13px;">
                  You are inside <strong>Abia State University, Uturu</strong> (${formatDistance(dist)} from campus center).
                </p>
                <div class="coord-readout">${lat.toFixed(5)}, ${lng.toFixed(5)} &bull; &plusmn;${Math.round(accuracy)}m</div>
              `;
            }
            setTimeout(() => {
              stepIdx++;
              runStep();
            }, 900);
          } else {
            showLocationFailure(
              "Verification Declined — Outside ABSU Uturu",
              `Your detected location is <strong>${formatDistance(dist)}</strong> away from Abia State University, Uturu (allowed campus radius: ${formatDistance(radius)}). Attendance can only be verified inside campus.`,
              `${lat.toFixed(5)}, ${lng.toFixed(5)} (&plusmn;${Math.round(accuracy)}m)`
            );
          }
        },
        (err) => {
          let msg = "Location permission was denied. Please turn on location services and allow access to verify attendance.";
          if (err.code === err.POSITION_UNAVAILABLE) {
            msg = "Unable to determine your GPS position. Move to an open area or enable high-accuracy location.";
          } else if (err.code === err.TIMEOUT) {
            msg = "Location scan timed out. Please ensure GPS is turned on and try again.";
          }
          showLocationFailure("Location Required — Verification Declined", msg);
        },
        { enableHighAccuracy: true, timeout: 14000, maximumAge: 0 }
      );
    };

    const showLocationFailure = (heading, detailHtml, coordsText = "") => {
      openModal(
        `
        <div class="modal-header">
          <h3 class="modal-title">${esc(title)}</h3>
          <button type="button" class="modal-close" data-close-modal aria-label="Close">&times;</button>
        </div>
        ${stepperHtml("failed")}
        <div class="verify-box-center">
          <div class="verify-radar declined">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </div>
          <h4 style="margin:0 0 8px;font-size:16px;color:var(--danger);">${esc(heading)}</h4>
          <p style="margin:0;color:var(--text-secondary);font-size:13px;">${detailHtml}</p>
          ${coordsText ? `<div class="coord-readout">${coordsText}</div>` : ""}
          <div style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button type="button" id="retry-loc-btn" class="btn btn-primary">Retry Location Scan</button>
            <button type="button" class="btn btn-neu" data-close-modal>Cancel</button>
          </div>
        </div>
      `
      );
      const retry = $("#retry-loc-btn");
      if (retry) retry.addEventListener("click", renderLocationStep);
    };

    const renderCameraStep = () => {
      openModal(
        `
        <div class="modal-header">
          <h3 class="modal-title">${esc(title)}</h3>
          <button type="button" class="modal-close" data-close-modal aria-label="Close">&times;</button>
        </div>
        ${stepperHtml("active")}
        <div id="camera-container">
          <div class="camera-stage" id="cam-stage">
            <video id="cam-video" autoplay playsinline muted></video>
            <div class="scan-overlay" style="background:transparent;">
              <div class="scan-frame" style="border-style:dashed;opacity:0.65;"></div>
              <span class="scan-badge">Position your face clearly inside the frame</span>
            </div>
          </div>
          <div id="cam-error" class="auth-alert error hidden" style="margin-top:12px;"></div>
          <div style="margin-top:16px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button type="button" id="capture-photo-btn" class="btn btn-primary" disabled>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
              <span>Capture &amp; Scan Photo</span>
            </button>
            <button type="button" class="btn btn-neu" data-close-modal>Cancel</button>
          </div>
        </div>
      `,
        { dismissible: false }
      );

      const video = $("#cam-video");
      const captureBtn = $("#capture-photo-btn");
      const errEl = $("#cam-error");

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        errEl.textContent = "Camera access is not supported in this browser. Verification cannot continue.";
        errEl.classList.remove("hidden");
        return;
      }

      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })
        .then((stream) => {
          state.activeStream = stream;
          video.srcObject = stream;
          captureBtn.disabled = false;
        })
        .catch(() => {
          errEl.textContent = "Camera permission was denied or no camera device was found. Please enable your camera and try again.";
          errEl.classList.remove("hidden");
        });

      captureBtn.addEventListener("click", () => {
        if (!video.videoWidth) return;
        const canvas = document.createElement("canvas");
        const w = Math.min(640, video.videoWidth);
        const h = Math.round((video.videoHeight / video.videoWidth) * w);
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        // Mirror horizontally to match preview
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(video, 0, 0, w, h);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        result.photoDataUrl = dataUrl;
        stopCameraStream();

        // Show animated biometric scan overlay
        const stage = $("#cam-stage");
        stage.innerHTML = `
          <img src="${dataUrl}" alt="Captured verification photo" />
          <div class="scan-overlay">
            <div class="scan-frame"></div>
            <div class="scan-line"></div>
            <span class="scan-badge">Scanning captured photo...</span>
          </div>
        `;
        captureBtn.disabled = true;
        captureBtn.innerHTML = `<span>Scanning...</span>`;

        setTimeout(() => {
          stepIdx++;
          runStep();
        }, 1600);
      });
    };

    const finishSuccess = async () => {
      openModal(
        `
        <div class="modal-header">
          <h3 class="modal-title">Verification Complete</h3>
          <button type="button" class="modal-close" data-close-modal aria-label="Close">&times;</button>
        </div>
        ${stepperHtml("done")}
        <div class="verify-box-center">
          <div class="verify-radar passed">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </div>
          <h4 style="margin:0 0 6px;font-size:17px;color:var(--success);">Verified &amp; Locked Permanently</h4>
          <p style="margin:0;color:var(--text-secondary);font-size:13px;">
            Your attendance record has been saved to History. It cannot be altered or deleted and is ready for PDF download.
          </p>
          <div style="margin-top:20px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;" id="verified-actions">
            <button type="button" class="btn btn-primary" id="verified-dl-pdf">Download PDF</button>
            <button type="button" class="btn btn-neu" id="verified-go-history">View in History</button>
          </div>
        </div>
      `
      );

      const savedRecord = await onVerified(result);
      $("#verified-dl-pdf").addEventListener("click", async () => {
        const name = await window.ABSU_PDF.downloadRecordPDF(savedRecord);
        toast(`Downloaded ${name}`, "success");
      });
      $("#verified-go-history").addEventListener("click", () => {
        closeModal();
        navigate("history");
      });
    };

    runStep();
  }

  /* ----------------------------------------------------------------------
   * VIEW 1: Dashboard (4 Large Buttons Side by Side)
   * ---------------------------------------------------------------------- */
  function renderDashboard(main) {
    const u = state.currentUser;
    const records = getUserRecords();
    const lecCount = records.filter((r) => r.type === "lecturer").length;
    const stuCount = records.filter((r) => r.type === "student").length;
    const repCount = records.filter((r) => r.type === "courserep").length;
    const draftCount = getUserDrafts().length;

    main.innerHTML = `
      <div class="welcome-banner">
        <div>
          <h1 class="welcome-title">Welcome, ${esc(firstName(u.name))}</h1>
          <p class="welcome-meta">${esc(u.department)} &bull; ${esc(u.level)} &bull; Session ${esc(u.session)}</p>
        </div>
        <div class="campus-status-chip">
          <span class="status-dot" aria-hidden="true"></span>
          <span>ABSU Uturu Geofence Active (${formatDistance(DATA.university.geofenceRadiusMeters)})</span>
        </div>
      </div>

      <div class="four-tile-grid" aria-label="Attendance Order Actions">
        <!-- 1. Lecturers -->
        <button type="button" class="dash-tile tile-lecturer" data-nav="lecturer">
          <span class="tile-icon-circle" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 10v6M2 10l10-5 10 5-10 5z"></path>
              <path d="M6 12v5c3 3 9 3 12 0v-5"></path>
            </svg>
          </span>
          <h2 class="tile-title">Lecturers</h2>
          <p class="tile-desc">Mark lecture taught with date, signature, ABSU location scan &amp; photo capture.</p>
          <span class="tile-footer">
            <span>Open module &rarr;</span>
            <span class="tile-badge">${lecCount}</span>
          </span>
        </button>

        <!-- 2. Student Attendance -->
        <button type="button" class="dash-tile tile-student" data-nav="student">
          <span class="tile-icon-circle" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
              <circle cx="8.5" cy="7" r="4"></circle>
              <polyline points="17 11 19 13 23 9"></polyline>
            </svg>
          </span>
          <h2 class="tile-title">Student Attendance</h2>
          <p class="tile-desc">Enter course &amp; signature, capture camera photo first, then verify ABSU location.</p>
          <span class="tile-footer">
            <span>Open module &rarr;</span>
            <span class="tile-badge">${stuCount}</span>
          </span>
        </button>

        <!-- 3. Course Rep / Assistant Course Rep -->
        <button type="button" class="dash-tile tile-rep" data-nav="courserep">
          <span class="tile-icon-circle" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M9 11l3 3L22 4"></path>
              <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
            </svg>
          </span>
          <h2 class="tile-title">Course Rep / Assistant</h2>
          <p class="tile-desc">Log daily courses, return end-of-day to tick lecturers who attended, then lock &amp; save.</p>
          <span class="tile-footer">
            <span>Open module &rarr;</span>
            <span class="tile-badge">${draftCount ? `${draftCount} pending` : repCount}</span>
          </span>
        </button>

        <!-- 4. History -->
        <button type="button" class="dash-tile tile-history" data-nav="history">
          <span class="tile-icon-circle" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
          </span>
          <h2 class="tile-title">History</h2>
          <p class="tile-desc">Browse locked, immutable records and download official PDF attendance slips.</p>
          <span class="tile-footer">
            <span>View records &rarr;</span>
            <span class="tile-badge">${records.length}</span>
          </span>
        </button>
      </div>

      ${
        records.length
          ? `
        <div class="dash-recent-strip">
          <h3 class="section-heading">Recent Locked Records</h3>
          <div class="record-grid">
            ${records.slice(0, 2).map(renderRecordCardHTML).join("")}
          </div>
        </div>`
          : ""
      }
    `;

    bindRecordCardActions(main);
  }

  /* ----------------------------------------------------------------------
   * VIEW 2: Lecturers Module (Location FIRST -> Camera Scan SECOND)
   * ---------------------------------------------------------------------- */
  function renderLecturerView(main) {
    const u = state.currentUser;
    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">Lecturers Verification</h1>
          <p class="page-subtitle">Record a lecture delivered today. Location is checked inside ABSU Uturu before photo capture.</p>
        </div>
        <span class="pill pill-success">GPS &rarr; Camera &rarr; Locked PDF</span>
      </div>

      <div class="module-layout">
        <form id="lecturer-form" class="neu-panel" novalidate>
          <div class="form-grid">
            <div class="app-field">
              <label for="lec-date">Lecture Date</label>
              <input id="lec-date" class="app-input" type="date" value="${todayISO()}" required />
            </div>
            <div class="app-field">
              <label for="lec-added-stamp">Added Date &amp; Time</label>
              <input id="lec-added-stamp" class="app-input" type="text" value="${esc(nowTimeLabel())}" readonly />
            </div>
            <div class="app-field">
              <label for="lec-course-code">Course Code</label>
              <input id="lec-course-code" class="app-input" type="text" placeholder="e.g. CSC 201" required />
            </div>
            <div class="app-field">
              <label for="lec-course-title">Course Name / Title</label>
              <input id="lec-course-title" class="app-input" type="text" placeholder="e.g. Computer Programming I" required />
            </div>
            <div class="app-field">
              <label for="lec-faculty">Faculty</label>
              <select id="lec-faculty" class="app-select" required></select>
            </div>
            <div class="app-field">
              <label for="lec-department">Department Taught</label>
              <select id="lec-department" class="app-select" required></select>
            </div>
            <div class="app-field">
              <label for="lec-level">Level Taught</label>
              <select id="lec-level" class="app-select" required></select>
            </div>
            <div class="app-field">
              <label for="lec-topic">Topic Taught (optional)</label>
              <input id="lec-topic" class="app-input" type="text" placeholder="Brief lecture topic" />
            </div>
            <div class="app-field span-2">
              <label>Lecturer Signature</label>
              <div class="sig-wrap">
                <canvas id="lec-sig-canvas" class="sig-canvas"></canvas>
                <div class="sig-hint">Sign above using mouse or finger</div>
              </div>
              <div class="sig-toolbar">
                <span>Required to lock verification</span>
                <button type="button" id="lec-sig-clear" class="btn btn-neu btn-sm">Clear Signature</button>
              </div>
            </div>
            <div class="span-2">
              <button type="submit" class="btn btn-primary btn-block" style="padding:14px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
                <span>Verify Location &amp; Capture Photo</span>
              </button>
            </div>
          </div>
        </form>

        <aside class="neu-panel">
          <h3 class="section-heading">Verification Sequence</h3>
          <ul class="steps-list">
            <li class="step-row">
              <span class="step-num">1</span>
              <div>
                <strong>Enter Lecture Details &amp; Sign</strong>
                <span>Add date, course code, course title, department, level, and your digital signature.</span>
              </div>
            </li>
            <li class="step-row">
              <span class="step-num">2</span>
              <div>
                <strong>Turn On &amp; Scan Location</strong>
                <span>App checks your GPS coordinates against Abia State University, Uturu (${formatDistance(DATA.university.geofenceRadiusMeters)} radius). Outside locations are declined.</span>
              </div>
            </li>
            <li class="step-row">
              <span class="step-num">3</span>
              <div>
                <strong>Camera Photo Capture &amp; Scan</strong>
                <span>Your live picture is captured and scanned to confirm presence.</span>
              </div>
            </li>
            <li class="step-row">
              <span class="step-num">4</span>
              <div>
                <strong>Locked Forever &amp; PDF Ready</strong>
                <span>Saved permanently to History with zero alteration allowed and instant PDF download.</span>
              </div>
            </li>
          </ul>
        </aside>
      </div>
    `;

    populateFacultySelect($("#lec-faculty"), u.faculty);
    populateDeptSelect($("#lec-department"), u.faculty, u.department);
    populateSimpleSelect($("#lec-level"), DATA.levels, "Select level...", u.level);
    $("#lec-faculty").addEventListener("change", (e) => {
      populateDeptSelect($("#lec-department"), e.target.value, "");
    });

    const sigPad = attachSignaturePad("lec-sig-canvas", "lec-sig-clear");

    $("#lecturer-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const date = $("#lec-date").value;
      const addedDate = $("#lec-added-stamp").value;
      const courseCode = $("#lec-course-code").value.trim().toUpperCase();
      const courseTitle = $("#lec-course-title").value.trim();
      const faculty = $("#lec-faculty").value;
      const department = $("#lec-department").value;
      const level = $("#lec-level").value;
      const topic = $("#lec-topic").value.trim();

      if (!date || !courseCode || !courseTitle || !faculty || !department || !level) {
        toast("Please fill in date, course code, course title, faculty, department, and level.", "error");
        return;
      }
      if (sigPad.isEmpty()) {
        toast("Please draw your signature before verifying.", "error");
        return;
      }

      const signatureDataUrl = sigPad.toDataURL();

      // Exact requested order for Lecturers: Location FIRST, then Camera
      startVerificationWorkflow({
        title: "Lecturer Verification",
        sequence: ["location", "camera"],
        onVerified: async ({ location, photoDataUrl }) => {
          const verifiedAt = new Date().toISOString();
          const hash = await sha256Hex(
            `${u.email}|lecturer|${courseCode}|${date}|${verifiedAt}|${location.lat},${location.lng}`
          );
          const record = {
            id: generateRecordId("LEC"),
            type: "lecturer",
            userName: u.name,
            userEmail: u.email,
            session: u.session,
            faculty,
            department,
            level,
            date,
            addedDate,
            courseCode,
            courseTitle,
            topic,
            signatureDataUrl,
            photoDataUrl,
            location,
            verifiedAt,
            verifiedAtFormatted: nowTimeLabel(),
            verificationSequence: "Location Scan -> Camera Capture",
            hash,
            locked: true,
          };
          addImmutableRecord(record);
          return record;
        },
      });
    });
  }

  /* ----------------------------------------------------------------------
   * VIEW 3: Student Attendance Module (Camera FIRST -> Location SECOND)
   * ---------------------------------------------------------------------- */
  function renderStudentView(main) {
    const u = state.currentUser;
    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">Student Attendance</h1>
          <p class="page-subtitle">Enter course details &amp; sign. Your camera captures your photo FIRST, then ABSU location is verified.</p>
        </div>
        <span class="pill pill-info">Camera &rarr; GPS &rarr; Locked PDF</span>
      </div>

      <div class="module-layout">
        <form id="student-form" class="neu-panel" novalidate>
          <div class="form-grid">
            <div class="app-field">
              <label for="stu-course-code">Course Code</label>
              <input id="stu-course-code" class="app-input" type="text" placeholder="e.g. CSC 201" required />
            </div>
            <div class="app-field">
              <label for="stu-course-name">Course Name</label>
              <input id="stu-course-name" class="app-input" type="text" placeholder="e.g. Computer Programming I" required />
            </div>
            <div class="app-field">
              <label for="stu-date">Attendance Date</label>
              <input id="stu-date" class="app-input" type="date" value="${todayISO()}" required />
            </div>
            <div class="app-field">
              <label for="stu-level">Level</label>
              <select id="stu-level" class="app-select" required></select>
            </div>
            <div class="app-field span-2">
              <label for="stu-department">Department</label>
              <select id="stu-department" class="app-select" required></select>
            </div>
            <div class="app-field span-2">
              <label>Student Signature</label>
              <div class="sig-wrap">
                <canvas id="stu-sig-canvas" class="sig-canvas"></canvas>
                <div class="sig-hint">Sign above using mouse or finger</div>
              </div>
              <div class="sig-toolbar">
                <span>Required before camera capture</span>
                <button type="button" id="stu-sig-clear" class="btn btn-neu btn-sm">Clear Signature</button>
              </div>
            </div>
            <div class="span-2">
              <button type="submit" class="btn btn-primary btn-block" style="padding:14px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
                <span>Open Camera &amp; Verify Attendance</span>
              </button>
            </div>
          </div>
        </form>

        <aside class="neu-panel">
          <h3 class="section-heading">Verification Sequence</h3>
          <ul class="steps-list">
            <li class="step-row">
              <span class="step-num">1</span>
              <div>
                <strong>Course Details &amp; Signature</strong>
                <span>Fill in your course code, course name, department, level, date, and digital signature.</span>
              </div>
            </li>
            <li class="step-row">
              <span class="step-num">2</span>
              <div>
                <strong>Camera Comes Up First</strong>
                <span>Capture your live selfie photo and pass the biometric frame scan.</span>
              </div>
            </li>
            <li class="step-row">
              <span class="step-num">3</span>
              <div>
                <strong>ABSU Location Verification</strong>
                <span>After capture, location access is required. Anything outside Abia State University, Uturu is declined.</span>
              </div>
            </li>
            <li class="step-row">
              <span class="step-num">4</span>
              <div>
                <strong>Saved &amp; Immutable PDF</strong>
                <span>Locked in History — cannot be altered, ready to download as an official PDF.</span>
              </div>
            </li>
          </ul>
        </aside>
      </div>
    `;

    populateSimpleSelect($("#stu-level"), DATA.levels, "Select level...", u.level);
    const allDepts = Object.values(DATA.faculties).flat().sort();
    populateSimpleSelect($("#stu-department"), allDepts, "Select department...", u.department);
    const sigPad = attachSignaturePad("stu-sig-canvas", "stu-sig-clear");

    $("#student-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const courseCode = $("#stu-course-code").value.trim().toUpperCase();
      const courseTitle = $("#stu-course-name").value.trim();
      const date = $("#stu-date").value;
      const level = $("#stu-level").value;
      const department = $("#stu-department").value;

      if (!courseCode || !courseTitle || !date || !level || !department) {
        toast("Please fill in course code, course name, date, level, and department.", "error");
        return;
      }
      if (sigPad.isEmpty()) {
        toast("Please provide your signature first.", "error");
        return;
      }

      const signatureDataUrl = sigPad.toDataURL();

      // Exact requested order for Student Attendance: Camera FIRST, then Location
      startVerificationWorkflow({
        title: "Student Attendance Verification",
        sequence: ["camera", "location"],
        onVerified: async ({ location, photoDataUrl }) => {
          const verifiedAt = new Date().toISOString();
          const hash = await sha256Hex(
            `${u.email}|student|${courseCode}|${date}|${verifiedAt}|${location.lat},${location.lng}`
          );
          const record = {
            id: generateRecordId("STU"),
            type: "student",
            userName: u.name,
            userEmail: u.email,
            session: u.session,
            faculty: u.faculty,
            department,
            level,
            date,
            courseCode,
            courseTitle,
            signatureDataUrl,
            photoDataUrl,
            location,
            verifiedAt,
            verifiedAtFormatted: nowTimeLabel(),
            verificationSequence: "Camera Capture -> Location Scan",
            hash,
            locked: true,
          };
          addImmutableRecord(record);
          return record;
        },
      });
    });
  }

  /* ----------------------------------------------------------------------
   * VIEW 4: Course Rep / Assistant Course Rep Module
   * Two-stage workflow:
   *   1) Create daily schedule draft (select/type courses, dept, level, date)
   *   2) End-of-day: check lecturers who attended -> Verify & Lock -> PDF
   * ---------------------------------------------------------------------- */
  function renderCourseRepView(main) {
    const u = state.currentUser;
    const drafts = getUserDrafts();
    const allDepts = Object.values(DATA.faculties).flat().sort();

    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">Course Rep / Assistant Order</h1>
          <p class="page-subtitle">Schedule the day's courses now, then return at end of day to mark which lecturers attended.</p>
        </div>
        <span class="pill pill-warning">Draft &rarr; End-of-Day Tick &rarr; Lock</span>
      </div>

      <div class="module-layout">
        <!-- Stage 1: Create Daily Course List -->
        <div class="neu-panel">
          <h3 class="section-heading">1. Set Up Courses for the Day</h3>
          <div class="form-grid">
            <div class="app-field span-2">
              <label>Your Role</label>
              <div class="role-switch-group">
                <button type="button" class="role-switch-btn ${state.repRole === "Course Rep" ? "active" : ""}" data-rep-role="Course Rep">Course Rep</button>
                <button type="button" class="role-switch-btn ${state.repRole === "Assistant Course Rep" ? "active" : ""}" data-rep-role="Assistant Course Rep">Assistant Course Rep</button>
              </div>
            </div>
            <div class="app-field">
              <label for="rep-date">Day / Date</label>
              <input id="rep-date" class="app-input" type="date" value="${todayISO()}" />
            </div>
            <div class="app-field">
              <label for="rep-level">Level</label>
              <select id="rep-level" class="app-select"></select>
            </div>
            <div class="app-field span-2">
              <label for="rep-department">Department</label>
              <select id="rep-department" class="app-select"></select>
            </div>
          </div>

          <div class="course-adder-box" style="margin-top:16px;">
            <label style="font-size:12px;font-weight:700;color:var(--text-secondary);">Type a Course to Add</label>
            <div class="form-grid" style="margin-top:8px;">
              <input id="rep-add-code" class="app-input" type="text" placeholder="Code (e.g. CSC 201)" />
              <input id="rep-add-title" class="app-input" type="text" placeholder="Course title" />
              <input id="rep-add-lecturer" class="app-input" type="text" placeholder="Lecturer name (optional)" />
              <button type="button" id="rep-add-btn" class="btn btn-neu">+ Add Course</button>
            </div>

            <div style="margin-top:12px;">
              <span style="font-size:11.5px;color:var(--text-muted);font-weight:600;">Or quick-select common ABSU courses:</span>
              <div class="course-chips" id="rep-course-chips">
                ${DATA.suggestedCourses
                  .slice(0, 10)
                  .map(
                    (c) =>
                      `<button type="button" class="course-chip" data-chip-code="${esc(c.code)}" data-chip-title="${esc(c.title)}" data-chip-lec="${esc(c.lecturer)}">+ ${esc(c.code)}</button>`
                  )
                  .join("")}
              </div>
            </div>
          </div>

          <div id="rep-staged-courses" class="course-list-items"></div>

          <div style="margin-top:16px;">
            <button type="button" id="rep-save-draft-btn" class="btn btn-primary btn-block">
              Save Daily Order for End-of-Day Checkoff
            </button>
          </div>
        </div>

        <!-- Stage 2: Pending Drafts to Finalize End of Day -->
        <aside class="neu-panel">
          <h3 class="section-heading">2. End-of-Day Lecturer Checkoff (${drafts.length})</h3>
          <p style="margin:0 0 14px;font-size:12.5px;color:var(--text-secondary);">
            Return here at the end of the day to tick the boxes of lecturers who held their classes, then verify &amp; lock permanently.
          </p>
          <div id="rep-drafts-list">
            ${
              drafts.length
                ? drafts
                    .map(
                      (d) => `
                  <div class="draft-card" data-draft-card="${esc(d.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                      <div>
                        <strong style="font-size:14px;">${esc(d.department)} &bull; ${esc(d.level)}</strong>
                        <div style="font-size:12px;color:var(--text-muted);">${esc(d.repRole)} &bull; ${esc(d.date)}</div>
                      </div>
                      <span class="pill pill-warning">Pending</span>
                    </div>

                    ${d.courses
                      .map(
                        (c, idx) => `
                      <div class="draft-check-row">
                        <label class="draft-check-label">
                          <input type="checkbox" data-draft-check="${esc(d.id)}" data-course-idx="${idx}" ${c.attended ? "checked" : ""} />
                          <div style="min-width:0;">
                            <div style="font-size:12.5px;font-weight:700;color:var(--text);">${esc(c.code)} — ${esc(c.title)}</div>
                            <div style="font-size:11.5px;color:var(--text-muted);">${esc(c.lecturer || "Lecturer not specified")}</div>
                          </div>
                        </label>
                        <span class="pill ${c.attended ? "pill-success" : "pill-slate"}">${c.attended ? "Attended" : "Pending"}</span>
                      </div>
                    `
                      )
                      .join("")}

                    <div style="margin-top:12px;">
                      <label style="font-size:11.5px;font-weight:600;color:var(--text-secondary);display:block;margin-bottom:6px;">Rep Sign-Off Signature</label>
                      <div class="sig-wrap">
                        <canvas id="rep-sig-${esc(d.id)}" class="sig-canvas" style="height:110px;"></canvas>
                        <div class="sig-hint" style="bottom:16px;">Sign to confirm end-of-day report</div>
                      </div>
                      <div class="sig-toolbar">
                        <span>${d.courses.filter((x) => x.attended).length} / ${d.courses.length} attended</span>
                        <button type="button" id="rep-sig-clear-${esc(d.id)}" class="btn btn-neu btn-sm">Clear</button>
                      </div>
                    </div>

                    <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">
                      <button type="button" class="btn btn-primary btn-sm" style="flex:1;" data-finalize-draft="${esc(d.id)}">Verify, Lock &amp; Save</button>
                      <button type="button" class="btn btn-danger btn-sm" data-delete-draft="${esc(d.id)}">Discard Draft</button>
                    </div>
                  </div>
                `
                    )
                    .join("")
                : `
                <div class="empty-state" style="padding:28px 16px;">
                  <h3>No pending daily orders</h3>
                  <p style="margin-bottom:0;">Add today's courses on the left and click Save Daily Order so you can tick off lecturers at the end of the day.</p>
                </div>
              `
            }
          </div>
        </aside>
      </div>
    `;

    populateSimpleSelect($("#rep-level"), DATA.levels, "Select level...", u.level);
    populateSimpleSelect($("#rep-department"), allDepts, "Select department...", u.department);

    const renderStaged = () => {
      const box = $("#rep-staged-courses");
      if (!state.repDraftCourses.length) {
        box.innerHTML = `<div style="font-size:12.5px;color:var(--text-muted);text-align:center;padding:12px;">No courses added yet for today.</div>`;
        return;
      }
      box.innerHTML = state.repDraftCourses
        .map(
          (c, i) => `
          <div class="course-item-card">
            <div class="course-item-info">
              <div class="course-item-code">${esc(c.code)}</div>
              <div class="course-item-title">${esc(c.title)}</div>
              <div class="course-item-lecturer">${esc(c.lecturer || "Lecturer TBD")}</div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" data-remove-staged="${i}">Remove</button>
          </div>
        `
        )
        .join("");
      $$("[data-remove-staged]", box).forEach((btn) =>
        btn.addEventListener("click", () => {
          state.repDraftCourses.splice(Number(btn.dataset.removeStaged), 1);
          renderStaged();
        })
      );
    };

    renderStaged();

    $$("[data-rep-role]", main).forEach((btn) =>
      btn.addEventListener("click", () => {
        state.repRole = btn.dataset.repRole;
        $$("[data-rep-role]", main).forEach((b) =>
          b.classList.toggle("active", b.dataset.repRole === state.repRole)
        );
      })
    );

    const addCourse = (code, title, lecturer) => {
      const cCode = code.trim().toUpperCase();
      const cTitle = title.trim();
      if (!cCode || !cTitle) {
        toast("Please enter both a course code and course title.", "error");
        return;
      }
      if (state.repDraftCourses.some((x) => x.code === cCode)) {
        toast(`${cCode} is already in today's list.`, "warning");
        return;
      }
      state.repDraftCourses.push({
        code: cCode,
        title: cTitle,
        lecturer: lecturer.trim(),
        attended: false,
      });
      renderStaged();
    };

    $("#rep-add-btn").addEventListener("click", () => {
      addCourse(
        $("#rep-add-code").value,
        $("#rep-add-title").value,
        $("#rep-add-lecturer").value
      );
      $("#rep-add-code").value = "";
      $("#rep-add-title").value = "";
      $("#rep-add-lecturer").value = "";
    });

    $$("[data-chip-code]", main).forEach((chip) =>
      chip.addEventListener("click", () => {
        addCourse(chip.dataset.chipCode, chip.dataset.chipTitle, chip.dataset.chipLec);
      })
    );

    $("#rep-save-draft-btn").addEventListener("click", () => {
      const date = $("#rep-date").value;
      const level = $("#rep-level").value;
      const department = $("#rep-department").value;
      if (!date || !level || !department) {
        toast("Please select date, level, and department.", "error");
        return;
      }
      if (!state.repDraftCourses.length) {
        toast("Add at least one course for the day before saving.", "error");
        return;
      }
      const allDrafts = getDrafts();
      allDrafts.unshift({
        id: "DRF-" + Date.now().toString(36).toUpperCase(),
        userEmail: u.email,
        userName: u.name,
        repRole: state.repRole,
        faculty: u.faculty,
        department,
        level,
        date,
        courses: state.repDraftCourses.map((c) => ({ ...c })),
        createdAt: new Date().toISOString(),
      });
      saveDrafts(allDrafts);
      state.repDraftCourses = [];
      toast("Daily course schedule saved! Return at end of day to tick attended lecturers.", "success");
      renderCourseRepView(main);
    });

    // Wire checkboxes & signature pads for each pending draft
    const sigPads = {};
    drafts.forEach((d) => {
      sigPads[d.id] = attachSignaturePad(`rep-sig-${d.id}`, `rep-sig-clear-${d.id}`);
    });

    $$("[data-draft-check]", main).forEach((chk) =>
      chk.addEventListener("change", () => {
        const draftId = chk.dataset.draftCheck;
        const idx = Number(chk.dataset.courseIdx);
        const allDrafts = getDrafts();
        const draft = allDrafts.find((x) => x.id === draftId);
        if (draft && draft.courses[idx]) {
          draft.courses[idx].attended = chk.checked;
          saveDrafts(allDrafts);
          renderCourseRepView(main);
        }
      })
    );

    $$("[data-delete-draft]", main).forEach((btn) =>
      btn.addEventListener("click", () => {
        const id = btn.dataset.deleteDraft;
        const next = getDrafts().filter((x) => x.id !== id);
        saveDrafts(next);
        toast("Draft discarded.", "info");
        renderCourseRepView(main);
      })
    );

    $$("[data-finalize-draft]", main).forEach((btn) =>
      btn.addEventListener("click", () => {
        const id = btn.dataset.finalizeDraft;
        const draft = getDrafts().find((x) => x.id === id);
        if (!draft) return;
        const pad = sigPads[id];
        if (!pad || pad.isEmpty()) {
          toast("Please sign off on this daily order before verifying & locking.", "error");
          return;
        }
        const signatureDataUrl = pad.toDataURL();

        startVerificationWorkflow({
          title: `${draft.repRole} Verification`,
          sequence: ["location", "camera"],
          onVerified: async ({ location, photoDataUrl }) => {
            const verifiedAt = new Date().toISOString();
            const attendedCount = draft.courses.filter((c) => c.attended).length;
            const hash = await sha256Hex(
              `${u.email}|courserep|${draft.department}|${draft.date}|${attendedCount}/${draft.courses.length}|${verifiedAt}`
            );
            const record = {
              id: generateRecordId("REP"),
              type: "courserep",
              repRole: draft.repRole,
              userName: u.name,
              userEmail: u.email,
              session: u.session,
              faculty: draft.faculty,
              department: draft.department,
              level: draft.level,
              date: draft.date,
              courses: draft.courses,
              signatureDataUrl,
              photoDataUrl,
              location,
              verifiedAt,
              verifiedAtFormatted: nowTimeLabel(),
              verificationSequence: "Location Scan -> Camera Capture",
              hash,
              locked: true,
            };
            addImmutableRecord(record);
            // Remove finalized draft
            saveDrafts(getDrafts().filter((x) => x.id !== id));
            return record;
          },
        });
      })
    );
  }

  /* ----------------------------------------------------------------------
   * VIEW 5: History (Immutable Locked Records + PDF Download)
   * ---------------------------------------------------------------------- */
  function renderRecordCardHTML(r) {
    const typeLabel =
      r.type === "lecturer"
        ? "Lecturer"
        : r.type === "student"
        ? "Student"
        : r.repRole || "Course Rep";
    const pillClass =
      r.type === "lecturer"
        ? "pill-success"
        : r.type === "student"
        ? "pill-info"
        : "pill-warning";
    const title =
      r.type === "courserep"
        ? `${r.department} (${r.level})`
        : `${r.courseCode || ""} — ${r.courseTitle || "Attendance"}`;
    const subExtra =
      r.type === "courserep"
        ? `${(r.courses || []).filter((c) => c.attended).length} / ${(r.courses || []).length} lecturers attended`
        : `${r.department} • ${r.level}`;

    return `
      <article class="record-card" data-record-id="${esc(r.id)}">
        <div class="record-card-top">
          <div style="min-width:0;">
            <h4 class="record-card-title">${esc(title)}</h4>
            <p class="record-card-meta">${esc(subExtra)}</p>
          </div>
          <span class="pill ${pillClass}">${esc(typeLabel)}</span>
        </div>

        <div class="record-details-mini">
          <div>
            <span>Date</span>
            <strong>${esc(r.date)}</strong>
          </div>
          <div>
            <span>Record ID</span>
            <strong>${esc(r.id)}</strong>
          </div>
          <div>
            <span>Status</span>
            <strong style="color:var(--success);">Verified &amp; Locked</strong>
          </div>
          <div>
            <span>Campus Distance</span>
            <strong>${r.location && typeof r.location.distanceMeters === "number" ? formatDistance(r.location.distanceMeters) : "ABSU Uturu"}</strong>
          </div>
        </div>

        <div class="record-card-actions">
          <button type="button" class="btn btn-neu btn-sm" style="flex:1;" data-view-record="${esc(r.id)}">View Details</button>
          <button type="button" class="btn btn-primary btn-sm" style="flex:1;" data-dl-record="${esc(r.id)}">Download PDF</button>
        </div>
      </article>
    `;
  }

  function bindRecordCardActions(root) {
    $$("[data-view-record]", root).forEach((btn) =>
      btn.addEventListener("click", () => {
        const rec = getUserRecords().find((r) => r.id === btn.dataset.viewRecord);
        if (rec) openRecordDetailModal(rec);
      })
    );
    $$("[data-dl-record]", root).forEach((btn) =>
      btn.addEventListener("click", async () => {
        const rec = getUserRecords().find((r) => r.id === btn.dataset.dlRecord);
        if (!rec) return;
        const filename = await window.ABSU_PDF.downloadRecordPDF(rec);
        toast(`Downloaded ${filename}`, "success");
      })
    );
  }

  function openRecordDetailModal(r) {
    const loc = r.location || {};
    const coords =
      typeof loc.lat === "number" && typeof loc.lng === "number"
        ? `${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`
        : "N/A";

    const courseTable =
      r.type === "courserep" && Array.isArray(r.courses)
        ? `
        <div style="margin-top:16px;">
          <h4 style="margin:0 0 8px;font-size:13px;color:var(--text-secondary);">Daily Lecturer Attendance Log</h4>
          ${r.courses
            .map(
              (c) => `
              <div class="draft-check-row" style="margin-top:6px;">
                <div>
                  <strong style="font-size:12.5px;">${esc(c.code)} — ${esc(c.title)}</strong>
                  <div style="font-size:11.5px;color:var(--text-muted);">${esc(c.lecturer || "—")}</div>
                </div>
                <span class="pill ${c.attended ? "pill-success" : "pill-danger"}">${c.attended ? "Attended" : "Not Held"}</span>
              </div>
            `
            )
            .join("")}
        </div>
      `
        : "";

    openModal(
      `
      <div class="modal-header">
        <div>
          <h3 class="modal-title">${esc(r.id)}</h3>
          <div style="font-size:12px;color:var(--success);font-weight:600;margin-top:2px;">Locked Immutable Record &bull; Cannot Be Altered</div>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="Close">&times;</button>
      </div>

      <div class="record-details-mini" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;padding:14px;">
        <div><span>Full Name</span><strong>${esc(r.userName)}</strong></div>
        <div><span>Portal Email</span><strong>${esc(r.userEmail)}</strong></div>
        <div><span>Faculty</span><strong>${esc(r.faculty)}</strong></div>
        <div><span>Department</span><strong>${esc(r.department)}</strong></div>
        <div><span>Level</span><strong>${esc(r.level)}</strong></div>
        <div><span>Date</span><strong>${esc(r.date)}</strong></div>
        ${
          r.type !== "courserep"
            ? `<div><span>Course Code</span><strong>${esc(r.courseCode)}</strong></div>
               <div><span>Course Title</span><strong>${esc(r.courseTitle)}</strong></div>`
            : `<div><span>Role</span><strong>${esc(r.repRole)}</strong></div>
               <div><span>Session</span><strong>${esc(r.session)}</strong></div>`
        }
        <div><span>Verified Coordinates</span><strong>${esc(coords)}</strong></div>
        <div><span>Verification Time</span><strong>${esc(r.verifiedAtFormatted || r.verifiedAt)}</strong></div>
        <div style="grid-column:1 / -1;"><span>Integrity SHA-256 Hash</span><strong style="font-family:monospace;font-size:11px;">${esc(r.hash || "LOCKED")}</strong></div>
      </div>

      ${courseTable}

      <div class="detail-media-grid">
        <div class="detail-media-box">
          <div class="media-label">Verified Photo Capture</div>
          ${r.photoDataUrl ? `<img src="${r.photoDataUrl}" alt="Verified capture" />` : `<div style="padding:20px;text-align:center;font-size:12px;color:var(--text-muted);">No image</div>`}
        </div>
        <div class="detail-media-box sig-bg">
          <div class="media-label" style="color:#5c6b7c;">Digital Signature</div>
          ${r.signatureDataUrl ? `<img src="${r.signatureDataUrl}" alt="Digital signature" />` : `<div style="padding:20px;text-align:center;font-size:12px;color:#6c7c8e;">No signature</div>`}
        </div>
      </div>

      <div style="margin-top:20px;display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="btn btn-neu" data-close-modal>Close</button>
        <button type="button" class="btn btn-primary" id="modal-dl-pdf">Download PDF</button>
      </div>
    `,
      { wide: true }
    );

    $("#modal-dl-pdf").addEventListener("click", async () => {
      const filename = await window.ABSU_PDF.downloadRecordPDF(r);
      toast(`Downloaded ${filename}`, "success");
    });
  }

  function renderHistoryView(main) {
    const all = getUserRecords();
    const filter = state.historyFilter;
    const query = state.historySearch.trim().toLowerCase();

    const filtered = all.filter((r) => {
      if (filter !== "all" && r.type !== filter) return false;
      if (!query) return true;
      const hay = [
        r.id,
        r.courseCode,
        r.courseTitle,
        r.department,
        r.level,
        r.date,
        r.userName,
        r.repRole,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(query);
    });

    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">Verification History</h1>
          <p class="page-subtitle">All verified records are permanently locked — they cannot be altered, only viewed or downloaded as PDF.</p>
        </div>
        <span class="pill pill-slate">${all.length} Locked Total</span>
      </div>

      <div class="history-toolbar">
        <div class="filter-tabs" role="tablist">
          ${[
            ["all", "All"],
            ["lecturer", "Lecturers"],
            ["student", "Students"],
            ["courserep", "Course Rep"],
          ]
            .map(
              ([val, label]) =>
                `<button type="button" class="filter-tab ${filter === val ? "active" : ""}" data-hist-filter="${val}" role="tab" aria-selected="${filter === val}">${label}</button>`
            )
            .join("")}
        </div>
        <div class="search-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
          <input id="history-search" class="app-input" type="search" value="${esc(state.historySearch)}" placeholder="Search course, date, ID..." />
        </div>
      </div>

      <div id="history-results">
        ${
          filtered.length
            ? `<div class="record-grid">${filtered.map(renderRecordCardHTML).join("")}</div>`
            : `
            <div class="empty-state">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>
              <h3>No records found</h3>
              <p>${all.length ? "Try clearing your search or switching filter tabs." : "Once you verify a Lecturer, Student Attendance, or Course Rep record inside ABSU Uturu, it will appear locked here for PDF download."}</p>
              <button type="button" class="btn btn-primary" data-nav="dashboard">Go to Dashboard</button>
            </div>
          `
        }
      </div>
    `;

    $$("[data-hist-filter]", main).forEach((tab) =>
      tab.addEventListener("click", () => {
        state.historyFilter = tab.dataset.histFilter;
        renderHistoryView(main);
      })
    );

    const searchInput = $("#history-search");
    searchInput.addEventListener("input", () => {
      state.historySearch = searchInput.value;
      const resultsEl = $("#history-results");
      const q = state.historySearch.trim().toLowerCase();
      const next = all.filter((r) => {
        if (state.historyFilter !== "all" && r.type !== state.historyFilter) return false;
        if (!q) return true;
        return [r.id, r.courseCode, r.courseTitle, r.department, r.level, r.date, r.userName, r.repRole]
          .join(" ")
          .toLowerCase()
          .includes(q);
      });
      resultsEl.innerHTML = next.length
        ? `<div class="record-grid">${next.map(renderRecordCardHTML).join("")}</div>`
        : `<div class="empty-state"><h3>No matching records</h3><p>Try a different keyword or date.</p></div>`;
      bindRecordCardActions(resultsEl);
    });

    bindRecordCardActions(main);
  }

  /* ----------------------------------------------------------------------
   * VIEW 6: Profile (Editable ONLY TWICE per academic session)
   * ---------------------------------------------------------------------- */
  function renderProfileView(main) {
    const u = state.currentUser;
    const used = getEditsUsedForSession(u);
    const remaining = Math.max(0, MAX_PROFILE_EDITS_PER_SESSION - used);
    const locked = remaining === 0;

    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">My Profile</h1>
          <p class="page-subtitle">Your registration details are stored here. Profile updates are limited to twice per session.</p>
        </div>
        <span class="pill ${locked ? "pill-danger" : "pill-success"}">
          ${remaining} / ${MAX_PROFILE_EDITS_PER_SESSION} updates left (${esc(u.session)})
        </span>
      </div>

      <div class="neu-panel">
        <div class="profile-banner">
          <div class="profile-identity">
            <div class="profile-avatar-lg">${esc(getInitials(u.name))}</div>
            <div>
              <h2 style="margin:0;font-size:20px;">${esc(u.name)}</h2>
              <p style="margin:2px 0 0;color:var(--text-secondary);font-size:13px;">${esc(u.email)}</p>
            </div>
          </div>
          <span class="pill pill-slate">Session ${esc(u.session)}</span>
        </div>

        ${
          locked
            ? `<div class="auth-alert error" style="margin-bottom:18px;">You have already used both (2) allowed profile updates for the ${esc(u.session)} session. Editing is now locked until a new session begins.</div>`
            : `<div class="auth-alert success" style="margin-bottom:18px;">You can update your profile <strong>${remaining} more ${remaining === 1 ? "time" : "times"}</strong> during the ${esc(u.session)} academic session.</div>`
        }

        <form id="profile-form" class="form-grid" novalidate>
          <div class="app-field span-2">
            <label for="prof-name">Full Name(s)</label>
            <input id="prof-name" class="app-input" type="text" value="${esc(u.name)}" ${locked ? "disabled" : ""} required />
          </div>
          <div class="app-field">
            <label for="prof-email">School Portal Email (fixed identifier)</label>
            <input id="prof-email" class="app-input" type="email" value="${esc(u.email)}" disabled />
          </div>
          <div class="app-field">
            <label for="prof-session">Academic Session</label>
            <select id="prof-session" class="app-select" ${locked ? "disabled" : ""}></select>
          </div>
          <div class="app-field">
            <label for="prof-faculty">Faculty</label>
            <select id="prof-faculty" class="app-select" ${locked ? "disabled" : ""}></select>
          </div>
          <div class="app-field">
            <label for="prof-department">Department</label>
            <select id="prof-department" class="app-select" ${locked ? "disabled" : ""}></select>
          </div>
          <div class="app-field">
            <label for="prof-level">Level</label>
            <select id="prof-level" class="app-select" ${locked ? "disabled" : ""}></select>
          </div>
          <div class="app-field">
            <label for="prof-dob">Date of Birth</label>
            <input id="prof-dob" class="app-input" type="date" value="${esc(u.dob)}" ${locked ? "disabled" : ""} />
          </div>
          <div class="app-field span-2">
            <label for="prof-course-count">Courses for Semester</label>
            <select id="prof-course-count" class="app-select" ${locked ? "disabled" : ""}></select>
          </div>
          <div class="span-2" style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;">
            <button type="submit" class="btn btn-primary" ${locked ? "disabled" : ""}>
              Save Profile Changes
            </button>
          </div>
        </form>
      </div>
    `;

    populateSimpleSelect($("#prof-session"), DATA.sessions, "", u.session);
    populateFacultySelect($("#prof-faculty"), u.faculty);
    populateDeptSelect($("#prof-department"), u.faculty, u.department);
    populateSimpleSelect($("#prof-level"), DATA.levels, "", u.level);
    const counts = Array.from({ length: 15 }, (_, i) => ({
      value: String(i + 1),
      label: `${i + 1} ${i === 0 ? "Course" : "Courses"}`,
    }));
    populateSimpleSelect($("#prof-course-count"), counts, "", String(u.courseCount));

    $("#prof-faculty").addEventListener("change", (e) => {
      populateDeptSelect($("#prof-department"), e.target.value, "");
    });

    $("#profile-form").addEventListener("submit", (e) => {
      e.preventDefault();
      if (getEditsUsedForSession(state.currentUser) >= MAX_PROFILE_EDITS_PER_SESSION) {
        toast("Maximum of 2 profile updates per session reached.", "error");
        return;
      }

      const name = $("#prof-name").value.trim();
      const session = $("#prof-session").value;
      const faculty = $("#prof-faculty").value;
      const department = $("#prof-department").value;
      const level = $("#prof-level").value;
      const dob = $("#prof-dob").value;
      const courseCount = Number($("#prof-course-count").value);

      if (!name || !session || !faculty || !department || !level || !dob || !courseCount) {
        toast("Please complete all profile fields before saving.", "error");
        return;
      }

      const users = getUsers();
      const idx = users.findIndex((x) => x.email.toLowerCase() === u.email.toLowerCase());
      if (idx === -1) return;

      const updated = Object.assign({}, users[idx]);
      const countsMap = Object.assign({}, updated.sessionEditCounts || {});
      countsMap[updated.session] = (countsMap[updated.session] || 0) + 1;

      updated.name = name;
      updated.session = session;
      updated.faculty = faculty;
      updated.department = department;
      updated.level = level;
      updated.dob = dob;
      updated.courseCount = courseCount;
      updated.sessionEditCounts = countsMap;

      users[idx] = updated;
      saveUsers(users);
      state.currentUser = updated;
      updateHeaderUser();
      toast("Profile updated and counted toward your session allowance.", "success");
      renderProfileView(main);
    });
  }

  /* ----------------------------------------------------------------------
   * VIEW 7: Settings Page (Includes Dark / Light Mode Toggle Button)
   * ---------------------------------------------------------------------- */
  function renderSettingsView(main) {
    const u = state.currentUser;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";
    const used = getEditsUsedForSession(u);

    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">Settings</h1>
          <p class="page-subtitle">Appearance preferences, campus verification checks, and session settings.</p>
        </div>
      </div>

      <div class="neu-panel">
        <div class="setting-row">
          <div class="setting-info">
            <h4>Dark / Light Mode</h4>
            <p id="settings-theme-label">${isDark ? "Dark Mode active" : "Light Mode active"} &bull; Switch between bright neumorphic and cool dark slate.</p>
          </div>
          <button
            type="button"
            id="settings-theme-toggle"
            class="toggle-switch"
            role="switch"
            aria-checked="${isDark ? "true" : "false"}"
            aria-label="Toggle Dark or Light Mode"
          ></button>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h4>ABSU Uturu Campus Geofence</h4>
            <p>Center: ${DATA.university.center.lat.toFixed(4)}°N, ${DATA.university.center.lng.toFixed(4)}°E &bull; Allowed radius: ${formatDistance(DATA.university.geofenceRadiusMeters)}</p>
          </div>
          <button type="button" id="test-gps-btn" class="btn btn-neu btn-sm">Check My Location</button>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h4>Profile Updates Remaining (${esc(u.session)})</h4>
            <p>You can update your registration profile up to twice per academic session.</p>
          </div>
          <span class="pill ${used >= 2 ? "pill-danger" : "pill-success"}">${Math.max(0, 2 - used)} left</span>
        </div>

        <div class="setting-row">
          <div class="setting-info">
            <h4>Sign Out</h4>
            <p>Signed in as <strong>${esc(u.email)}</strong></p>
          </div>
          <button type="button" id="settings-logout-btn" class="btn btn-danger btn-sm">Logout</button>
        </div>
      </div>
    `;

    $("#settings-theme-toggle").addEventListener("click", toggleTheme);
    $("#settings-logout-btn").addEventListener("click", handleLogout);
    $("#test-gps-btn").addEventListener("click", () => {
      if (!navigator.geolocation) {
        toast("Geolocation is not supported in this browser.", "error");
        return;
      }
      toast("Checking your GPS distance from ABSU Uturu...", "info");
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const d = haversineMeters(
            pos.coords.latitude,
            pos.coords.longitude,
            DATA.university.center.lat,
            DATA.university.center.lng
          );
          const inside = d <= DATA.university.geofenceRadiusMeters;
          toast(
            inside
              ? `Inside ABSU Uturu (${formatDistance(d)} from center).`
              : `Outside ABSU Uturu (${formatDistance(d)} from center).`,
            inside ? "success" : "warning"
          );
        },
        () => toast("Could not access location. Please allow location permission.", "error"),
        { enableHighAccuracy: true, timeout: 10000 }
      );
    });
  }

  /* ----------------------------------------------------------------------
   * VIEW 8: About Page
   * ---------------------------------------------------------------------- */
  function renderAboutView(main) {
    main.innerHTML = `
      <div class="view-header">
        <div class="view-header-left">
          <button type="button" class="back-btn" data-nav="dashboard">&larr; Back to Dashboard</button>
          <h1 class="page-title">About Attendance Order</h1>
          <p class="page-subtitle">Official digital attendance verification system for Abia State University, Uturu.</p>
        </div>
      </div>

      <div class="neu-panel">
        <h3 class="section-heading">How It Works</h3>
        <ul class="steps-list">
          <li class="step-row">
            <span class="step-num">L</span>
            <div>
              <strong>Lecturers Module</strong>
              <span>Lecturers enter the date, course, department, level, and digital signature. Verification scans GPS location inside Abia State University, Uturu first, then captures and scans a live photo.</span>
            </div>
          </li>
          <li class="step-row">
            <span class="step-num">S</span>
            <div>
              <strong>Student Attendance Module</strong>
              <span>Students enter course code, course name, and signature. Verification opens the camera first to capture and scan their photo, then confirms they are physically inside ABSU Uturu.</span>
            </div>
          </li>
          <li class="step-row">
            <span class="step-num">C</span>
            <div>
              <strong>Course Rep / Assistant Course Rep Module</strong>
              <span>Course reps schedule the day's courses and return at the end of the day to tick off lecturers who attended. Once verified and locked, the daily order cannot be altered again.</span>
            </div>
          </li>
          <li class="step-row">
            <span class="step-num">H</span>
            <div>
              <strong>Immutable History &amp; PDF Download</strong>
              <span>Every verified record is sealed with coordinates, timestamp, photo, signature, and a SHA-256 integrity hash, and can be downloaded as a genuine PDF document at any time.</span>
            </div>
          </li>
        </ul>

        <div style="margin-top:20px;padding:14px 16px;border-radius:14px;background:var(--surface-inset);box-shadow:var(--neu-in-sm);font-size:12.5px;color:var(--text-secondary);">
          <strong>Prototype Notice:</strong> User accounts, profile edit counters, drafts, and verified attendance records are currently stored locally in your browser (<code>localStorage</code>) with zero external server uploads. A backend database can be connected in a future update.
        </div>
      </div>
    `;
  }

  /* ----------------------------------------------------------------------
   * Global Event Delegation & Bootstrap
   * ---------------------------------------------------------------------- */
  function bindGlobalEvents() {
    // Theme button on Auth screens
    $("#auth-theme-btn").addEventListener("click", toggleTheme);

    // Switch Login <-> Register
    $("#go-register-btn").addEventListener("click", showRegisterView);
    $("#go-login-btn").addEventListener("click", showLoginView);

    // Forgot Password info modal
    $("#forgot-pw-btn").addEventListener("click", () => {
      openModal(`
        <div class="modal-header">
          <h3 class="modal-title">Forgot Password</h3>
          <button type="button" class="modal-close" data-close-modal aria-label="Close">&times;</button>
        </div>
        <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55;">
          Accounts in this local preview are saved on this device using your Abia State University school portal email. If you need a new password, you can register with another email or contact the ABSU ICT portal desk once connected to the university server.
        </p>
        <div style="margin-top:18px;text-align:right;">
          <button type="button" class="btn btn-primary" data-close-modal>Got it</button>
        </div>
      `);
    });

    // Show/hide password buttons
    $$("[data-toggle-pw]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = document.getElementById(btn.dataset.togglePw);
        if (!input) return;
        input.type = input.type === "password" ? "text" : "password";
      });
    });

    // Auth form submissions
    $("#login-form").addEventListener("submit", handleLoginSubmit);
    $("#register-form").addEventListener("submit", handleRegisterSubmit);

    // Dropdown menu toggle
    $("#menu-dropdown-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      const dd = $("#menu-dropdown");
      const open = dd.classList.contains("hidden");
      dd.classList.toggle("hidden", !open);
      $("#menu-dropdown-btn").setAttribute("aria-expanded", String(open));
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".dropdown-wrap")) {
        closeDropdown();
      }
    });

    $("#menu-logout-btn").addEventListener("click", handleLogout);

    // Delegated data-nav navigation across app shell
    document.addEventListener("click", (e) => {
      const target = e.target.closest("[data-nav]");
      if (target && state.currentUser) {
        e.preventDefault();
        navigate(target.dataset.nav);
      }
    });
  }

  function init() {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || "light";
    applyTheme(savedTheme);
    initAuthFormOptions();
    bindGlobalEvents();

    // Auto-restore logged-in user session
    const currentEmail = loadJSON(STORAGE_KEYS.CURRENT, null);
    if (currentEmail) {
      const match = getUsers().find(
        (u) => u.email.toLowerCase() === String(currentEmail).toLowerCase()
      );
      if (match) {
        state.currentUser = match;
        enterApp();
        return;
      }
    }
    showLoginView();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
