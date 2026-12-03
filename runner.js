(() => {
  if (window.__vtopAddDropRunnerLoaded) return;
  window.__vtopAddDropRunnerLoaded = true;

  const CATEGORY_MAP = [
    { match: /compulsory/i, value: "COMP", label: "Compulsory Course" },
    { match: /basic sciences and mathematics/i, value: "FCBSM", label: "FC - BSM" },
    { match: /basic engineering sciences/i, value: "FCBES", label: "FC - BES" },
    { match: /humanities,\s*social sciences/i, value: "FCHSSM", label: "FC - HSSM" },
    { match: /discipline-linked engineering/i, value: "DLES", label: "DLES" },
    { match: /discipline core/i, value: "DC", label: "Discipline Core" },
    { match: /projects and internship/i, value: "PI", label: "Projects & Internship" },
    { match: /open elective/i, value: "OE", label: "Open Elective" },
    { match: /non-graded core/i, value: "NGCR", label: "NGCR" },
    { match: /bridge course/i, value: "BC", label: "Bridge Course" },
    { match: /specialization elective/i, value: "SPE", label: "Specialization Elective" },
    { match: /re\s*-\s*registration/i, value: "RR", label: "Re-Registration" },
    { match: /minor/i, value: "CBCSMIN", label: "Minor" },
  ];

  const COURSE_OPTION_MAP = [
    { match: /regular/i, value: "RGR" },
    { match: /minor/i, value: "MIN" },
    { match: /honou?r/i, value: "HON" },
    { match: /course substitution/i, value: "CS" },
    { match: /second major/i, value: "SM" },
  ];

  const state = {
    studentId: "DEFAULT",
    subjects: {},
    registeredMap: {},
    selectedCodes: new Set(),
    runStatus: {},
    lastSeatSig: {},
    running: false,
    watching: false,
    abortRequested: false,
    activeCourseCode: null,
    pageRenderSeq: 0,
    downloadSeq: 0,
    settings: {
      mode: "auto",
      pollMs: 250,
      maxRetries: 15,
      autoDismissSwal: true,
      saveSeatsTxt: true,
    },
    watchConfig: {
      courseCode: "__NEW__",
      newCourseCode: "",
      newCategory: "SPE",
      faculty: "",
      slot: "",
      labSlot: "",
      method: "modify-grab",
      intervalMs: 1500,
    },
  };

  function norm(text) {
    return (text || "").replace(/\s+/g, " ").trim();
  }

  function normUpper(text) {
    return norm(text).toUpperCase();
  }

  function detectStudentId() {
    const infoText = norm(document.querySelector(".top-info span")?.textContent || "");
    const m = infoText.match(/^([A-Z0-9]{5,15})\s*-/i);
    return m ? m[1].toUpperCase() : "DEFAULT";
  }

  function getSnapshotKey() {
    return `vtop_adddrop_snapshot_v4_${state.studentId}`;
  }

  function getConfigKey() {
    return `vtop_adddrop_config_v4_${state.studentId}`;
  }

  function loadPersistedState() {
    state.studentId = detectStudentId();
    state.subjects = {};
    state.selectedCodes = new Set();

    try {
      const savedSnap = JSON.parse(localStorage.getItem(getSnapshotKey()) || "{}");
      for (const [code, item] of Object.entries(savedSnap)) {
        if (item && item.courseCode) {
          state.subjects[code] = item;
        }
      }
    } catch (_) {}

    try {
      const savedCfg = JSON.parse(localStorage.getItem(getConfigKey()) || "{}");
      if (Array.isArray(savedCfg.selectedCodes)) {
        state.selectedCodes = new Set(
          savedCfg.selectedCodes.filter((c) => Boolean(state.subjects[c]))
        );
      }
      if (savedCfg.settings) {
        state.settings = { ...state.settings, ...savedCfg.settings };
      }
      if (savedCfg.watchConfig) {
        state.watchConfig = { ...state.watchConfig, ...savedCfg.watchConfig };
      }
    } catch (_) {}
  }

  function persistSnapshot() {
    try {
      localStorage.setItem(getSnapshotKey(), JSON.stringify(state.subjects));
    } catch (_) {}
  }

  function persistConfig() {
    try {
      localStorage.setItem(
        getConfigKey(),
        JSON.stringify({
          selectedCodes: Array.from(state.selectedCodes),
          settings: state.settings,
          watchConfig: state.watchConfig,
        })
      );
    } catch (_) {}
  }

  function mapCategory(text) {
    const clean = norm(text);
    for (const entry of CATEGORY_MAP) {
      if (entry.match.test(clean)) return { value: entry.value, label: entry.label };
    }
    return { value: "", label: clean };
  }

  function mapCourseOption(text) {
    const clean = norm(text);
    for (const entry of COURSE_OPTION_MAP) {
      if (entry.match.test(clean)) return entry.value;
    }
    return "RGR";
  }

  function cleanFacultyName(raw) {
    return norm(raw).replace(/\s*-\s*[A-Z0-9]+$/i, "").trim();
  }

  function parseCourseCode(col0Text) {
    const m = norm(col0Text).match(/^([A-Z]{2,6}\d{3,4}[A-Z]?)\s*(?:-|$|\s)/i);
    return m ? m[1].toUpperCase() : "";
  }

  function parseCourseTitle(col0Text) {
    const clean = norm(col0Text);
    const parts = clean.split("-").map((s) => s.trim());
    if (parts.length >= 2) return parts[1];
    return clean;
  }

  function getPageWrapper() {
    return document.getElementById("page-wrapper");
  }

  function detectScreen() {
    const pw = getPageWrapper();
    if (!pw) return "unknown";
    if (pw.querySelector('form[name="ModifySlot"], input[name="courseOption"], button[onclick*="UpdateSlots"]')) {
      return "modify-edit";
    }
    if (
      pw.querySelector(
        'form[name="DeleteConfirmation"], button[onclick*="processDeleteConfirmationCourseRegistration("], button[onclick*="processDeleteOTPCourseRegistration("], button[onclick*="deleteCourse("]'
      ) ||
      /Do you want to delete above mentioned course/i.test(pw.textContent || "")
    ) {
      return "delete-confirm";
    }
    if (pw.querySelector('#regForm input[name="courseCodehid"], #regForm button[onclick*="registerCourse"]')) {
      return "course-selection";
    }
    if (pw.querySelector('#courseListForm, button[onclick*="callCourseRegistration"]')) {
      return "category-list";
    }
    if (pw.querySelector('#registrationOptionForm, input[name="registrationOption"]')) {
      return "homepage";
    }
    const h3 = pw.querySelector("h3");
    if ((h3 && /Modify Slot\/Delete/i.test(h3.textContent)) || pw.querySelector('button[onclick*="editRegisteredSlots"]')) {
      return "modify-table";
    }
    return "unknown";
  }

  function findRegisteredTable(pw) {
    if (!pw) return null;
    const tables = pw.querySelectorAll("table");
    for (const t of tables) {
      const hdr = norm(t.querySelector("thead")?.textContent || "");
      if (/Course Details/i.test(hdr) && /Class Detail/i.test(hdr) && /Modify/i.test(hdr)) {
        return t;
      }
    }
    return null;
  }

  function scanRegisteredTable(replaceAll = true) {
    const pw = getPageWrapper();
    const table = findRegisteredTable(pw);
    if (!table) return false;

    const rows = Array.from(table.querySelectorAll("tbody tr"));
    const liveRows = [];
    const regMap = {};

    for (const row of rows) {
      const cells = row.querySelectorAll("td");
      if (cells.length < 10) continue;

      const col0 = norm(cells[0].textContent);
      const code = parseCourseCode(col0);
      if (!code) continue;

      const title = parseCourseTitle(col0);
      const cat = mapCategory(cells[2].textContent);
      const courseOption = mapCourseOption(cells[3].textContent);
      const classDetail = norm(cells[4].textContent);
      const slot = norm(cells[5].textContent);
      const facultyRaw = norm(cells[6].textContent);
      const facultyName = cleanFacultyName(facultyRaw);

      const modBtn = cells[8].querySelector('button[onclick*="editRegisteredSlots"]');
      const delBtn = cells[9].querySelector('button[onclick*="processDeleteCourseRegistration"]');

      const modParam = modBtn ? modBtn.getAttribute("data-parameter1") || "" : "";
      const modParts = modParam.split("/");
      const classIdFromMod = modParts[0] || "";
      const courseIdFromMod = modParts[1] || "";
      const genericType = modParts[2] || "";

      const delCourseId = delBtn ? delBtn.getAttribute("data-parameter1") || "" : "";
      const courseId = delCourseId || courseIdFromMod;

      const detailParts = classDetail.split("-").map((s) => s.trim());
      const classId = classIdFromMod || detailParts[0] || "";
      const erpId = detailParts[1] || "";

      const entry = {
        courseCode: code,
        title,
        categoryValue: cat.value,
        categoryLabel: cat.label,
        courseOption,
        courseId,
        classId,
        slot,
        erpId,
        facultyName,
        genericType,
        hasDeleteBtn: Boolean(delBtn),
      };
      liveRows.push(entry);
      regMap[code] = entry;
    }

    state.registeredMap = regMap;
    if (state.running || state.watching) {
      return true;
    }

    // Pair *L theory entries with matching *P lab entries; keep standalone LO/SS courses
    const pairedLabCodes = new Set();
    for (const item of liveRows) {
      if (item.genericType === "LO") continue;
      const base = item.courseCode.replace(/[A-Z]$/i, "");
      const labMatch = liveRows.find(
        (r) =>
          r.courseCode !== item.courseCode &&
          r.genericType === "LO" &&
          (r.courseCode === `${base}P` || r.courseCode.startsWith(base))
      );
      if (labMatch) pairedLabCodes.add(labMatch.courseCode);
    }

    const nextSubjects = replaceAll ? {} : { ...state.subjects };
    for (const item of liveRows) {
      if (pairedLabCodes.has(item.courseCode)) continue;
      const base = item.courseCode.replace(/[A-Z]$/i, "");
      const labMatch = liveRows.find(
        (r) =>
          r.courseCode !== item.courseCode &&
          r.genericType === "LO" &&
          (r.courseCode === `${base}P` || r.courseCode.startsWith(base))
      );

      nextSubjects[item.courseCode] = {
        courseCode: item.courseCode,
        title: item.title,
        categoryValue: item.categoryValue,
        categoryLabel: item.categoryLabel,
        courseOption: item.courseOption || "RGR",
        courseId: item.courseId,
        classId: item.classId,
        slot: item.slot,
        erpId: item.erpId,
        facultyName: item.facultyName,
        hasDeleteBtn: item.hasDeleteBtn,
        strategy: labMatch ? "drop-pick" : "modify-swap",
        labCourseCode: labMatch ? labMatch.courseCode : "",
        labCourseId: labMatch ? labMatch.courseId : "",
        labClassId: labMatch ? labMatch.classId : "",
        labSlot: labMatch ? labMatch.slot : "",
      };
    }

    const prevKeys = Object.keys(state.subjects);
    state.subjects = nextSubjects;

    const validSelected = Array.from(state.selectedCodes).filter((c) => Boolean(nextSubjects[c]));
    if (prevKeys.length === 0 || validSelected.length === 0) {
      state.selectedCodes = new Set(Object.keys(nextSubjects));
    } else {
      state.selectedCodes = new Set(validSelected);
    }

    if (!state.watchConfig.courseCode || !nextSubjects[state.watchConfig.courseCode]) {
      const firstCode = Object.keys(nextSubjects)[0] || "";
      state.watchConfig.courseCode = firstCode;
    }

    persistSnapshot();
    persistConfig();
    renderSubjectList();
    renderWatchCourseOptions();
    return true;
  }

  // ---------- Seat Scraping & Downloads Export ----------
  function downloadTextFile(filename, content) {
    state.downloadSeq += 1;
    const requestId = state.downloadSeq;
    window.postMessage(
      {
        source: "VTOP_EXT_RUNNER",
        type: "DOWNLOAD_TXT",
        requestId,
        filename,
        content,
      },
      "*"
    );
  }

  function padRight(str, len) {
    const s = String(str ?? "");
    return s.length >= len ? s : s + " ".repeat(len - s.length);
  }

  function formatSeatTableRows(rows, includeClassId = true) {
    if (!rows || rows.length === 0) return "(none found)\n";
    const lines = [];
    const header =
      padRight("Slot", 12) +
      " | " +
      padRight("Venue", 10) +
      " | " +
      padRight("Faculty", 34) +
      " | " +
      padRight("Seats Left", 10) +
      (includeClassId ? " | Class ID / Status" : " | Status");
    lines.push(header);
    lines.push("-".repeat(header.length));
    for (const r of rows) {
      const facText = r.erpId ? `${r.faculty} (${r.erpId})` : r.faculty;
      const tail = includeClassId ? r.classId || r.status || "-" : r.status || "-";
      lines.push(
        padRight(r.slot, 12) +
          " | " +
          padRight(r.venue, 10) +
          " | " +
          padRight(facText, 34) +
          " | " +
          padRight(r.seatsLeft, 10) +
          " | " +
          tail
      );
    }
    return lines.join("\n") + "\n";
  }

  function scrapeCourseSelectionSeats() {
    const pw = getPageWrapper();
    if (!pw) return { theory: [], lab: [] };
    const tables = Array.from(pw.querySelectorAll("#regForm table"));
    const theory = [];
    const lab = [];

    for (const table of tables) {
      const rows = Array.from(table.querySelectorAll("tr"));
      let section = "theory";
      for (const tr of rows) {
        const txt = norm(tr.textContent);
        if (/Theory Slots/i.test(txt)) {
          section = "theory";
          continue;
        }
        if (/Lab Slots/i.test(txt)) {
          section = "lab";
          continue;
        }
        const cells = tr.querySelectorAll("td");
        if (cells.length < 4) continue;
        // Skip summary/course-option rows
        if (tr.querySelector('input[name="CourseOption"], button[onclick*="registerCourse"]')) continue;

        const slot = norm(cells[0].textContent);
        const venue = norm(cells[1].textContent);
        const faculty = norm(cells[2].textContent);
        const availCell = cells[3];
        if (!slot && !faculty) continue;

        const radio = availCell.querySelector('input[type="radio"]');
        const seatsRaw = norm(availCell.textContent);
        const seatsLeft = seatsRaw || (radio ? "Available" : "Full");
        const classId = radio
          ? radio.getAttribute("data-parameter4") || radio.value.replace(/^GEN\//i, "")
          : "";
        const erpId = radio ? radio.getAttribute("data-parameter2") || "" : "";

        const item = {
          slot,
          venue,
          faculty,
          erpId,
          seatsLeft,
          classId,
          status: radio ? "Open" : "Full",
        };
        if (radio && radio.name === "classnbr2") {
          lab.push(item);
        } else if (radio && radio.name === "classnbr1") {
          theory.push(item);
        } else if (section === "lab") {
          lab.push(item);
        } else {
          theory.push(item);
        }
      }
    }
    return { theory, lab };
  }

  function scrapeModifySlotSeats() {
    const pw = getPageWrapper();
    if (!pw) return [];
    const tables = Array.from(pw.querySelectorAll("table"));
    const rowsOut = [];

    for (const table of tables) {
      const hdr = norm(table.textContent);
      if (!/Available/i.test(hdr) || !/Faculty/i.test(hdr)) continue;
      if (/Course Code/i.test(norm(table.querySelector("tr")?.textContent || ""))) continue;

      const trs = Array.from(table.querySelectorAll("tr"));
      for (const tr of trs) {
        const cells = tr.querySelectorAll("td");
        if (cells.length < 4) continue;
        const slot = norm(cells[0].textContent);
        const venue = norm(cells[1].textContent);
        const faculty = norm(cells[2].textContent);
        const availCell = cells[3];
        const radio = availCell.querySelector('input[type="radio"][name^="courseOption"]');
        const seatsLeft = norm(availCell.textContent) || (radio ? "Available" : "Full");
        const classDetail = radio ? radio.value : "";
        const isCurrent = Boolean(radio && radio.checked);
        rowsOut.push({
          slot,
          venue,
          faculty,
          erpId: "",
          seatsLeft,
          classId: classDetail,
          status: isCurrent ? "CURRENTLY REGISTERED" : radio && !radio.disabled ? "Open" : "Full",
        });
      }
      if (rowsOut.length > 0) break;
    }
    return rowsOut;
  }

  function exportCourseSeatsTxt(subject, sourceLabel, theoryRows, labRows, onlyIfChanged = false) {
    if (!state.settings.saveSeatsTxt) return;
    const sig = JSON.stringify({ sourceLabel, theoryRows, labRows });
    if (onlyIfChanged && state.lastSeatSig[subject.courseCode] === sig) {
      return;
    }
    state.lastSeatSig[subject.courseCode] = sig;

    const nowStr = new Date().toLocaleString("en-GB", { hour12: false });
    const lines = [
      `Student: ${state.studentId}`,
      `Course: ${subject.courseCode} - ${subject.title || ""}`,
      `Category: ${subject.categoryLabel || subject.categoryValue || "-"}`,
      `Captured At: ${nowStr}`,
      `Source: ${sourceLabel}`,
      `Registered/Target: ${subject.slot || "-"} | ${subject.facultyName || "-"} (${subject.erpId || "-"})` +
        (subject.labSlot ? ` | Lab: ${subject.labSlot}` : ""),
      "",
    ];

    if (theoryRows && theoryRows.length > 0) {
      lines.push("=== THEORY / COURSE SLOTS ===");
      lines.push(formatSeatTableRows(theoryRows, true));
    }
    if (labRows && labRows.length > 0) {
      lines.push("=== LAB SLOTS ===");
      lines.push(formatSeatTableRows(labRows, true));
    }

    const filename = `${subject.courseCode}_seats.txt`;
    downloadTextFile(filename, lines.join("\n"));
    addLog(`Saved seat report -> Downloads/${filename}`, "info");
  }

  // ---------- Logging & HUD ----------
  function addLog(msg, level = "info") {
    const logEl = document.getElementById("vtop-auto-log");
    const ts = new Date().toLocaleTimeString("en-GB", { hour12: false });
    if (logEl) {
      const line = document.createElement("div");
      line.className = `vtop-log-${level}`;
      line.textContent = `[${ts}] ${msg}`;
      logEl.appendChild(line);
      logEl.scrollTop = logEl.scrollHeight;
      while (logEl.children.length > 200) {
        logEl.removeChild(logEl.firstChild);
      }
    }
    console.log(`[VTOP-AUTO ${level.toUpperCase()}] ${msg}`);
  }

  function setBadge(text, cls = "") {
    const badge = document.getElementById("vtop-auto-badge");
    if (!badge) return;
    badge.textContent = text;
    badge.className = cls;
  }

  function setWatchStatus(text) {
    const el = document.getElementById("vtop-watch-status");
    if (el) el.textContent = text;
  }

  function updateControlsDisabled() {
    const busy = state.running || state.watching;
    const runSelBtn = document.getElementById("vtop-run-selected");
    const wholeBtn = document.getElementById("vtop-whole-run");
    const stopBtn = document.getElementById("vtop-stop-btn");
    const scanBtn = document.getElementById("vtop-scan-btn");
    const selAllBtn = document.getElementById("vtop-sel-all");
    const selNoneBtn = document.getElementById("vtop-sel-none");
    const watchStartBtn = document.getElementById("vtop-watch-start");
    const watchStopBtn = document.getElementById("vtop-watch-stop");

    if (runSelBtn) runSelBtn.disabled = busy;
    if (wholeBtn) wholeBtn.disabled = busy;
    if (scanBtn) scanBtn.disabled = busy;
    if (selAllBtn) selAllBtn.disabled = busy;
    if (selNoneBtn) selNoneBtn.disabled = busy;
    if (stopBtn) stopBtn.disabled = !busy;
    if (watchStartBtn) watchStartBtn.disabled = busy;
    if (watchStopBtn) watchStopBtn.disabled = !state.watching;

    document.querySelectorAll(".vtop-single-btn").forEach((b) => {
      b.disabled = busy;
    });
  }

  function getOrderedSubjectList() {
    return Object.keys(state.subjects)
      .sort()
      .map((code) => state.subjects[code]);
  }

  function updateWatchNewCourseVisibility() {
    const sel = document.getElementById("vtop-watch-course");
    const newCodeWrap = document.getElementById("vtop-watch-newcode-wrap");
    const newCatWrap = document.getElementById("vtop-watch-newcat-wrap");
    const methodEl = document.getElementById("vtop-watch-method");
    const isNew = Boolean(sel && sel.value === "__NEW__");
    if (newCodeWrap) newCodeWrap.classList.toggle("vtop-watch-hidden", !isNew);
    if (newCatWrap) newCatWrap.classList.toggle("vtop-watch-hidden", !isNew);
    if (methodEl) {
      methodEl.disabled = isNew;
      if (isNew) methodEl.title = "New unregistered courses always poll the Add Page";
      else methodEl.title = "";
    }
  }

  function renderWatchCourseOptions() {
    const sel = document.getElementById("vtop-watch-course");
    if (!sel) return;
    const items = getOrderedSubjectList();
    const prev = state.watchConfig.courseCode || sel.value;
    sel.innerHTML = "";

    const newOpt = document.createElement("option");
    newOpt.value = "__NEW__";
    newOpt.textContent = "+ New / Unregistered Course...";
    sel.appendChild(newOpt);

    for (const s of items) {
      const opt = document.createElement("option");
      opt.value = s.courseCode;
      opt.textContent = `${s.courseCode} (${s.slot})`;
      sel.appendChild(opt);
    }

    if (prev === "__NEW__" || (prev && state.subjects[prev])) {
      sel.value = prev;
    } else if (items.length > 0) {
      sel.value = items[0].courseCode;
      state.watchConfig.courseCode = items[0].courseCode;
    } else {
      sel.value = "__NEW__";
      state.watchConfig.courseCode = "__NEW__";
    }
    updateWatchNewCourseVisibility();
  }

  function renderSubjectList() {
    const container = document.getElementById("vtop-subject-list");
    if (!container) return;
    container.innerHTML = "";

    const items = getOrderedSubjectList();
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "vtop-empty-state";
      empty.textContent =
        'No courses loaded for this account yet. Open "View / Modify" or click "Scan Table" above to load your registered courses.';
      container.appendChild(empty);
      return;
    }

    for (const subj of items) {
      const card = document.createElement("div");
      card.className = "vtop-subject-card" + (state.activeCourseCode === subj.courseCode ? " active" : "");

      const top = document.createElement("div");
      top.className = "vtop-subject-top";

      const label = document.createElement("label");
      label.className = "vtop-subject-check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = state.selectedCodes.has(subj.courseCode);
      cb.addEventListener("change", () => {
        if (cb.checked) state.selectedCodes.add(subj.courseCode);
        else state.selectedCodes.delete(subj.courseCode);
        persistConfig();
      });

      const codeSpan = document.createElement("span");
      codeSpan.textContent = `${subj.courseCode}`;
      const catPill = document.createElement("span");
      catPill.className = "vtop-cat-pill";
      catPill.textContent = subj.categoryValue || "?";
      label.append(cb, codeSpan, catPill);

      const statusPill = document.createElement("span");
      const rs = state.runStatus[subj.courseCode];
      const isReg = Boolean(state.registeredMap[subj.courseCode]);
      if (rs === "running") {
        statusPill.className = "vtop-state-pill vtop-state-run";
        statusPill.textContent = "Running";
      } else if (rs === "done") {
        statusPill.className = "vtop-state-pill vtop-state-done";
        statusPill.textContent = "Done";
      } else if (rs === "error") {
        statusPill.className = "vtop-state-pill vtop-state-err";
        statusPill.textContent = "Error";
      } else if (Object.keys(state.registeredMap).length > 0) {
        statusPill.className = "vtop-state-pill " + (isReg ? "vtop-state-reg" : "vtop-state-drop");
        statusPill.textContent = isReg ? "Registered" : "Dropped";
      } else {
        statusPill.className = "vtop-state-pill vtop-state-reg";
        statusPill.textContent = "Ready";
      }

      top.append(label, statusPill);

      const meta = document.createElement("div");
      meta.className = "vtop-subject-meta";
      const labInfo = subj.labSlot ? ` | Lab: ${subj.labSlot}` : "";
      meta.textContent = `${subj.title} • ${subj.slot}${labInfo} • ${subj.facultyName} (${subj.erpId || "?"})`;

      const actions = document.createElement("div");
      actions.className = "vtop-subject-actions";

      const isDropPick = subj.strategy === "drop-pick";
      const primaryBtn = document.createElement("button");
      primaryBtn.type = "button";
      primaryBtn.className = "vtop-btn vtop-btn-primary vtop-btn-mini vtop-single-btn";
      primaryBtn.textContent = isDropPick ? "Drop & Pick" : "Modify Swap";
      primaryBtn.disabled = state.running || state.watching;
      primaryBtn.addEventListener("click", () =>
        runBatch([subj.courseCode], isDropPick ? "drop-and-pick" : "modify-swap")
      );

      const pickOnlyBtn = document.createElement("button");
      pickOnlyBtn.type = "button";
      pickOnlyBtn.className = "vtop-btn vtop-btn-muted vtop-btn-mini vtop-single-btn";
      pickOnlyBtn.textContent = "Pick Only";
      pickOnlyBtn.disabled = state.running || state.watching;
      pickOnlyBtn.addEventListener("click", () => runBatch([subj.courseCode], "pick-only"));

      const eyeBtn = document.createElement("button");
      eyeBtn.type = "button";
      eyeBtn.className = "vtop-btn vtop-btn-watch vtop-btn-mini vtop-single-btn";
      eyeBtn.textContent = "Watch";
      eyeBtn.title = "Load into Keep an Eye On watcher";
      eyeBtn.disabled = state.running || state.watching;
      eyeBtn.addEventListener("click", () => {
        const box = document.getElementById("vtop-watch-box");
        if (box) box.classList.remove("collapsed");
        const sel = document.getElementById("vtop-watch-course");
        if (sel) sel.value = subj.courseCode;
        state.watchConfig.courseCode = subj.courseCode;
        updateWatchNewCourseVisibility();
        persistConfig();
        document.getElementById("vtop-watch-faculty")?.focus();
      });

      const stratHint = document.createElement("span");
      stratHint.style.cssText = "font-size:10px;color:#64748b;";
      stratHint.textContent = isDropPick ? "Drop+Lab" : "Modify";

      actions.append(primaryBtn, pickOnlyBtn, eyeBtn, stratHint);
      card.append(top, meta, actions);
      container.appendChild(card);
    }
  }

  function createHud() {
    if (document.getElementById("vtop-auto-hud")) return;

    const hud = document.createElement("div");
    hud.id = "vtop-auto-hud";
    hud.innerHTML = `
      <div id="vtop-auto-header">
        <div id="vtop-auto-title">
          <span>VTOP Add/Drop (${state.studentId})</span>
          <span id="vtop-auto-badge">Idle</span>
        </div>
        <div class="vtop-hdr-btns">
          <button type="button" id="vtop-collapse-btn" class="vtop-icon-btn">_</button>
          <button type="button" id="vtop-hide-btn" class="vtop-icon-btn">×</button>
        </div>
      </div>
      <div id="vtop-auto-body">
        <div id="vtop-otp-banner"></div>
        <div class="vtop-controls-row">
          <button type="button" id="vtop-run-selected" class="vtop-btn vtop-btn-primary">Run Selected</button>
          <button type="button" id="vtop-whole-run" class="vtop-btn vtop-btn-whole">Whole Run (All)</button>
          <button type="button" id="vtop-scan-btn" class="vtop-btn vtop-btn-muted">Scan Table</button>
          <button type="button" id="vtop-sel-all" class="vtop-btn vtop-btn-muted">All</button>
          <button type="button" id="vtop-sel-none" class="vtop-btn vtop-btn-muted">None</button>
          <button type="button" id="vtop-stop-btn" class="vtop-btn vtop-btn-stop" disabled>Stop</button>
        </div>
        <div class="vtop-settings">
          <label>
            Mode
            <select id="vtop-opt-mode">
              <option value="auto">Auto (Lab/Modify)</option>
              <option value="pick-only">Pick Only</option>
            </select>
          </label>
          <label>
            Poll (ms)
            <input type="number" id="vtop-opt-poll" min="100" max="5000" step="50">
          </label>
          <label>
            Max Retries
            <input type="number" id="vtop-opt-retries" min="1" max="100" step="1">
          </label>
          <label>
            Save Seats .txt
            <input type="checkbox" id="vtop-opt-savetxt">
          </label>
        </div>
        <div id="vtop-subject-list" class="vtop-subject-list"></div>
        <div id="vtop-watch-box" class="vtop-watch-box collapsed">
          <div id="vtop-watch-hdr" class="vtop-watch-hdr">
            <span>Keep an Eye On (Faculty Watcher)</span>
            <span id="vtop-watch-toggle">[+]</span>
          </div>
          <div class="vtop-watch-body">
            <div class="vtop-watch-grid">
              <label>
                Course
                <select id="vtop-watch-course"></select>
              </label>
              <label>
                Target Faculty (part of name/ID)
                <input type="text" id="vtop-watch-faculty" placeholder="e.g. PANKAJA or 52866">
              </label>
              <label id="vtop-watch-newcode-wrap" class="vtop-watch-hidden">
                New Course Code
                <input type="text" id="vtop-watch-newcode" placeholder="e.g. BCSE427L" style="text-transform: uppercase;">
              </label>
              <label id="vtop-watch-newcat-wrap" class="vtop-watch-hidden">
                Category
                <select id="vtop-watch-newcat">
                  <option value="DC">Discipline Core (DC)</option>
                  <option value="SPE">Specialization Elective (SPE)</option>
                  <option value="OE">Open Elective (OE)</option>
                  <option value="FCHSSM">FC - HSSM (FCHSSM)</option>
                  <option value="DLES">DLES</option>
                  <option value="COMP">Compulsory Course (COMP)</option>
                  <option value="FCBSM">FC - BSM (FCBSM)</option>
                  <option value="FCBES">FC - BES (FCBES)</option>
                  <option value="PI">Projects &amp; Internship (PI)</option>
                  <option value="NGCR">NGCR</option>
                  <option value="BC">Bridge Course (BC)</option>
                  <option value="RR">Re-Registration (RR)</option>
                  <option value="CBCSMIN">Minor (CBCSMIN)</option>
                </select>
              </label>
              <label>
                Target Slot (optional)
                <input type="text" id="vtop-watch-slot" placeholder="Any or B2+TB2">
              </label>
              <label>
                Target Lab Slot (optional)
                <input type="text" id="vtop-watch-lab" placeholder="Any or L13+L14">
              </label>
              <label>
                Watch Method
                <select id="vtop-watch-method">
                  <option value="modify-grab">Modify Peek -> Grab via Modify</option>
                  <option value="modify-then-drop">Modify Peek -> Drop &amp; Add</option>
                  <option value="drop-poll">Drop First -> Poll Add Page</option>
                </select>
              </label>
              <label>
                Check Interval (ms)
                <input type="number" id="vtop-watch-interval" min="300" max="60000" step="100">
              </label>
            </div>
            <div class="vtop-watch-actions">
              <button type="button" id="vtop-watch-start" class="vtop-btn vtop-btn-watch vtop-btn-mini">Start Watching</button>
              <button type="button" id="vtop-watch-stop" class="vtop-btn vtop-btn-stop vtop-btn-mini" disabled>Stop Watch</button>
              <span id="vtop-watch-status" class="vtop-watch-status">Idle</span>
            </div>
          </div>
        </div>
        <div id="vtop-auto-log"></div>
      </div>
    `;
    document.body.appendChild(hud);

    // Drag support
    const header = document.getElementById("vtop-auto-header");
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startRight = 16;
    let startBottom = 16;

    header.addEventListener("mousedown", (e) => {
      if (e.target.closest("button")) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      const rect = hud.getBoundingClientRect();
      startRight = window.innerWidth - rect.right;
      startBottom = window.innerHeight - rect.bottom;
      e.preventDefault();
    });
    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      hud.style.right = Math.max(4, startRight - dx) + "px";
      hud.style.bottom = Math.max(4, startBottom - dy) + "px";
    });
    window.addEventListener("mouseup", () => {
      dragging = false;
    });

    document.getElementById("vtop-collapse-btn").addEventListener("click", () => {
      hud.classList.toggle("collapsed");
    });
    document.getElementById("vtop-hide-btn").addEventListener("click", () => {
      hud.classList.add("hidden");
    });

    const modeEl = document.getElementById("vtop-opt-mode");
    const pollEl = document.getElementById("vtop-opt-poll");
    const retriesEl = document.getElementById("vtop-opt-retries");
    const saveTxtEl = document.getElementById("vtop-opt-savetxt");

    modeEl.value = state.settings.mode;
    pollEl.value = String(state.settings.pollMs);
    retriesEl.value = String(state.settings.maxRetries);
    saveTxtEl.checked = Boolean(state.settings.saveSeatsTxt);

    modeEl.addEventListener("change", () => {
      state.settings.mode = modeEl.value;
      persistConfig();
    });
    pollEl.addEventListener("change", () => {
      state.settings.pollMs = Math.max(100, parseInt(pollEl.value, 10) || 250);
      persistConfig();
    });
    retriesEl.addEventListener("change", () => {
      state.settings.maxRetries = Math.max(1, parseInt(retriesEl.value, 10) || 15);
      persistConfig();
    });
    saveTxtEl.addEventListener("change", () => {
      state.settings.saveSeatsTxt = saveTxtEl.checked;
      persistConfig();
    });

    // Watcher UI bindings
    const watchBox = document.getElementById("vtop-watch-box");
    const watchToggle = document.getElementById("vtop-watch-toggle");
    document.getElementById("vtop-watch-hdr").addEventListener("click", () => {
      watchBox.classList.toggle("collapsed");
      watchToggle.textContent = watchBox.classList.contains("collapsed") ? "[+]" : "[-]";
    });

    const wCourseEl = document.getElementById("vtop-watch-course");
    const wNewCodeEl = document.getElementById("vtop-watch-newcode");
    const wNewCatEl = document.getElementById("vtop-watch-newcat");
    const wFacEl = document.getElementById("vtop-watch-faculty");
    const wSlotEl = document.getElementById("vtop-watch-slot");
    const wLabEl = document.getElementById("vtop-watch-lab");
    const wMethodEl = document.getElementById("vtop-watch-method");
    const wIntEl = document.getElementById("vtop-watch-interval");

    wNewCodeEl.value = state.watchConfig.newCourseCode || "";
    wNewCatEl.value = state.watchConfig.newCategory || "SPE";
    wFacEl.value = state.watchConfig.faculty || "";
    wSlotEl.value = state.watchConfig.slot || "";
    wLabEl.value = state.watchConfig.labSlot || "";
    wMethodEl.value = state.watchConfig.method || "modify-grab";
    wIntEl.value = String(state.watchConfig.intervalMs || 1500);

    const syncWatchCfg = () => {
      state.watchConfig.courseCode = wCourseEl.value;
      state.watchConfig.newCourseCode = normUpper(wNewCodeEl.value);
      state.watchConfig.newCategory = wNewCatEl.value;
      state.watchConfig.faculty = norm(wFacEl.value);
      state.watchConfig.slot = norm(wSlotEl.value);
      state.watchConfig.labSlot = norm(wLabEl.value);
      state.watchConfig.method = wMethodEl.value;
      state.watchConfig.intervalMs = Math.max(300, parseInt(wIntEl.value, 10) || 1500);
      updateWatchNewCourseVisibility();
      persistConfig();
    };
    [wCourseEl, wNewCodeEl, wNewCatEl, wFacEl, wSlotEl, wLabEl, wMethodEl, wIntEl].forEach((el) => {
      el.addEventListener("change", syncWatchCfg);
      el.addEventListener("input", syncWatchCfg);
    });

    document.getElementById("vtop-watch-start").addEventListener("click", () => {
      syncWatchCfg();
      startWatcher();
    });
    document.getElementById("vtop-watch-stop").addEventListener("click", () => {
      if (!state.watching) return;
      state.abortRequested = true;
      addLog("Stopping watcher...", "warn");
    });

    document.getElementById("vtop-run-selected").addEventListener("click", () => {
      const codes = getOrderedSubjectList()
        .map((s) => s.courseCode)
        .filter((c) => state.selectedCodes.has(c));
      if (codes.length === 0) {
        addLog("Select at least one subject checkbox (or click Scan Table first).", "warn");
        return;
      }
      runBatch(codes, state.settings.mode);
    });

    document.getElementById("vtop-whole-run").addEventListener("click", () => {
      const targets = getOrderedSubjectList().map((s) => s.courseCode);
      if (targets.length === 0) {
        addLog("No courses scanned yet — click Scan Table first.", "warn");
        return;
      }
      targets.forEach((c) => state.selectedCodes.add(c));
      persistConfig();
      renderSubjectList();
      runBatch(targets, state.settings.mode);
    });

    document.getElementById("vtop-sel-all").addEventListener("click", () => {
      getOrderedSubjectList().forEach((s) => state.selectedCodes.add(s.courseCode));
      persistConfig();
      renderSubjectList();
    });

    document.getElementById("vtop-sel-none").addEventListener("click", () => {
      state.selectedCodes.clear();
      persistConfig();
      renderSubjectList();
    });

    document.getElementById("vtop-scan-btn").addEventListener("click", async () => {
      if (detectScreen() !== "modify-table") {
        addLog("Opening View / Modify to scan table...", "info");
        try {
          await navigateToModifyTable(true);
        } catch (err) {
          addLog(`Scan failed: ${err.message}`, "err");
        }
      } else {
        const ok = scanRegisteredTable(true);
        addLog(
          ok ? `Scanned ${Object.keys(state.subjects).length} course(s) for ${state.studentId}.` : "Registered table not found.",
          ok ? "ok" : "warn"
        );
      }
    });

    document.getElementById("vtop-stop-btn").addEventListener("click", () => {
      if (!state.running && !state.watching) return;
      state.abortRequested = true;
      addLog("Stop requested — aborting...", "warn");
    });

    renderSubjectList();
    renderWatchCourseOptions();
    addLog(`Ready for student ${state.studentId}.`, "info");
  }

  // ---------- Async Wait & Sync Helpers ----------
  function checkAbort() {
    if (state.abortRequested) {
      const err = new Error("Stopped by user");
      err.isAbort = true;
      throw err;
    }
  }

  function sleep(ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          checkAbort();
          resolve();
        } catch (e) {
          reject(e);
        }
      }, ms);
      if (state.abortRequested) {
        clearTimeout(timer);
        const e = new Error("Stopped by user");
        e.isAbort = true;
        reject(e);
      }
    });
  }

  function isAjaxBusy() {
    const jqBusy = typeof window.jQuery === "function" && window.jQuery.active > 0;
    const blockEl = document.querySelector(".blockUI.blockMsg");
    return jqBusy || Boolean(blockEl);
  }

  async function waitUntil(predicate, timeoutMs = 15000, stepMs = 40, label = "condition") {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      checkAbort();
      const val = predicate();
      if (val) return val;
      await sleep(stepMs);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  async function waitForPageAction(actionFn, label = "AJAX update") {
    const seqBefore = state.pageRenderSeq;
    actionFn();
    await waitUntil(
      () =>
        !isAjaxBusy() &&
        (state.pageRenderSeq > seqBefore || Boolean(getVisibleSwal())),
      18000,
      35,
      label
    );
    await sleep(90);
  }

  function getVisibleSwal() {
    const box = document.querySelector(".sweet-alert.visible, .sweet-alert.showSweetAlert");
    if (!box) return null;
    const style = window.getComputedStyle(box);
    if (style.display === "none" || style.visibility === "hidden") return null;

    const title = norm(box.querySelector("h2")?.textContent || "");
    const body = norm(box.querySelector("p")?.textContent || "");
    const text = norm([title, body].filter(Boolean).join(" - "));
    const isErrorIcon = Boolean(box.querySelector(".sa-icon.sa-error[style*='block'], .sa-icon.sa-warning[style*='block']"));
    const isSuccessIcon = Boolean(box.querySelector(".sa-icon.sa-success[style*='block'], .sa-icon.sa-info[style*='block']"));
    const looksBad =
      isErrorIcon ||
      (!isSuccessIcon && /error|fail|cannot|clash|full|exceed|minimum|invalid|required|already|not allowed/i.test(text));
    const confirmBtn = box.querySelector("button.confirm");
    const cancelBtn = box.querySelector("button.cancel");
    return { box, text, isError: looksBad, confirmBtn, cancelBtn };
  }

  async function inspectAndHandleSwal(throwOnError = true) {
    const sw = getVisibleSwal();
    if (!sw) return null;
    if (sw.isError) {
      addLog(`VTOP Alert: ${sw.text}`, "err");
      if (sw.confirmBtn) sw.confirmBtn.click();
      if (throwOnError) {
        throw new Error(sw.text || "VTOP returned an error alert");
      }
      return sw;
    }
    addLog(`VTOP Notice: ${sw.text}`, "ok");
    if (state.settings.autoDismissSwal && sw.confirmBtn) {
      sw.confirmBtn.click();
      await sleep(80);
    }
    return sw;
  }

  // ---------- Navigation & Step Implementations ----------
  async function navigateToModifyTable(replaceAll = false) {
    if (detectScreen() === "modify-table") {
      scanRegisteredTable(replaceAll);
      return;
    }
    const btn = document.querySelector('span[onclick*="modifySlots"], [onclick*="goModifyPage"]');
    await waitForPageAction(() => {
      if (btn) btn.click();
      else if (typeof window.modifySlots === "function") window.modifySlots();
      else throw new Error("View / Modify button not found");
    }, "View / Modify table");
    await inspectAndHandleSwal(false);
    await waitUntil(() => detectScreen() === "modify-table", 10000, 40, "Modify Slot/Delete table");
    scanRegisteredTable(replaceAll);
  }

  async function navigateToHomepage() {
    if (detectScreen() === "homepage") return;
    const btn = document.querySelector('span[onclick*="viewRegOption"]');
    await waitForPageAction(() => {
      if (btn) btn.click();
      else if (typeof window.viewRegOption === "function") window.viewRegOption();
      else throw new Error("Home button not found");
    }, "Homepage");
    await inspectAndHandleSwal(false);
    await waitUntil(() => detectScreen() === "homepage", 10000, 40, "Course Registration Option");
  }

  async function selectCategoryAndProceed(categoryValue) {
    const pw = getPageWrapper();
    const radio = pw.querySelector(`input[name="registrationOption"][value="${categoryValue}"]`);
    if (!radio) {
      throw new Error(`Category radio "${categoryValue}" not found on Homepage`);
    }
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));

    const proceedBtn = pw.querySelector('button[onclick*="viewRegistrationOption"]');
    if (!proceedBtn) throw new Error("Proceed button not found on Homepage");

    await waitForPageAction(() => proceedBtn.click(), `Category ${categoryValue}`);
    await inspectAndHandleSwal(true);
    await waitUntil(() => detectScreen() === "category-list", 10000, 40, "Category course list");
  }

  function findCourseProceedButton(courseCode, courseId) {
    const pw = getPageWrapper();
    if (!pw) return { btn: null, registeredAlready: false };

    const buttons = Array.from(pw.querySelectorAll('button[onclick*="callCourseRegistration"]'));
    for (const btn of buttons) {
      const p1 = btn.getAttribute("data-parameter1") || "";
      if (courseId && p1 === courseId) return { btn, registeredAlready: false };
      const tr = btn.closest("tr");
      const rowCode = parseCourseCode(tr?.querySelector("td")?.textContent || "");
      if (rowCode === courseCode) return { btn, registeredAlready: false };
    }

    const rows = Array.from(pw.querySelectorAll("#courseListForm tbody tr"));
    for (const tr of rows) {
      const tds = tr.querySelectorAll("td");
      if (tds.length < 7) continue;
      const rowCode = parseCourseCode(tds[0].textContent || "");
      if (rowCode === courseCode) {
        const statusText = norm(tds[6].textContent || "");
        if (/Registered/i.test(statusText)) {
          return { btn: null, registeredAlready: true };
        }
      }
    }
    return { btn: null, registeredAlready: false };
  }

  async function openCourseSelection(subject) {
    let found = findCourseProceedButton(subject.courseCode, subject.courseId);

    if (!found.btn && !found.registeredAlready) {
      const pageLinks = Array.from(document.querySelectorAll('#page-wrapper #pagination a.pageLink'));
      const seenHrefs = new Set();
      for (const link of pageLinks) {
        const href = link.getAttribute("href") || "";
        if (!href || seenHrefs.has(href)) continue;
        seenHrefs.add(href);
        link.click();
        await sleep(120);
        if (isAjaxBusy()) {
          await waitUntil(() => !isAjaxBusy(), 10000, 40, "Pagination");
        }
        found = findCourseProceedButton(subject.courseCode, subject.courseId);
        if (found.btn || found.registeredAlready) break;
      }
    }

    if (found.registeredAlready) {
      throw new Error(`${subject.courseCode} is still marked Registered in category list`);
    }
    if (!found.btn) {
      throw new Error(`Proceed button for ${subject.courseCode} not found in ${subject.categoryValue}`);
    }

    await waitForPageAction(() => found.btn.click(), `Proceed ${subject.courseCode}`);
    await inspectAndHandleSwal(true);
    await waitUntil(() => detectScreen() === "course-selection", 10000, 40, "Course selection screen");
  }

  function findTheoryRadio(subject) {
    const pw = getPageWrapper();
    if (!pw) return null;
    const radios = Array.from(pw.querySelectorAll('#regForm input[type="radio"][name="classnbr1"]:not(:disabled)'));
    if (radios.length === 0) return null;

    if (subject.classId) {
      const byClass = radios.find(
        (r) =>
          r.value === `GEN/${subject.classId}` ||
          r.getAttribute("data-parameter4") === subject.classId
      );
      if (byClass) return byClass;
    }

    const targetSlot = normUpper(subject.slot);
    const targetErp = normUpper(subject.erpId);
    const targetFaculty = normUpper(subject.facultyName);

    return (
      radios.find((r) => {
        const tr = r.closest("tr");
        const cells = tr ? tr.querySelectorAll("td") : [];
        const rowSlot = normUpper(cells[0]?.textContent || "");
        const rowFaculty = normUpper(cells[2]?.textContent || "");
        const erp = normUpper(r.getAttribute("data-parameter2") || "");
        const slotMatches = !targetSlot || rowSlot === targetSlot;
        const facMatches =
          (!targetErp && !targetFaculty) ||
          (targetErp && erp === targetErp) ||
          (targetFaculty && (rowFaculty.includes(targetFaculty) || erp.includes(targetFaculty)));
        return slotMatches && facMatches;
      }) || null
    );
  }

  function findLabRadio(subject) {
    const pw = getPageWrapper();
    if (!pw) return { hasLabSection: false, radio: null };
    const allLabRadios = Array.from(
      pw.querySelectorAll('#regForm input[type="radio"][name="classnbr2"]:not(:disabled)')
    );
    const hasLabTypeInput = Boolean(
      pw.querySelector('#regForm input[name="courseType"][value="LO"], #regForm input[name="courseType"][value="ELA"], #regForm input[name="courseType"][value="EOP"]')
    );
    const hasLabHeader = /Lab Slots/i.test(pw.textContent || "");
    const hasLabSection = allLabRadios.length > 0 || hasLabTypeInput || hasLabHeader;

    if (!hasLabSection || allLabRadios.length === 0) {
      return { hasLabSection, radio: null };
    }

    if (subject.labClassId) {
      const byClass = allLabRadios.find((r) => r.value === `GEN/${subject.labClassId}`);
      if (byClass) return { hasLabSection: true, radio: byClass };
    }

    const targetLabSlot = normUpper(subject.labSlot);
    const targetFaculty = normUpper(subject.facultyName);

    const bySlotAndFac = allLabRadios.find((r) => {
      const tr = r.closest("tr");
      const cells = tr ? tr.querySelectorAll("td") : [];
      const rowSlot = normUpper(cells[0]?.textContent || "");
      const rowFaculty = normUpper(cells[2]?.textContent || "");
      const slotMatches = !targetLabSlot || rowSlot === targetLabSlot;
      const facMatches = !targetFaculty || rowFaculty.includes(targetFaculty);
      return slotMatches && facMatches;
    });

    if (bySlotAndFac) return { hasLabSection: true, radio: bySlotAndFac };

    // If watching without specifying exact labSlot or faculty, allow first open lab slot
    if (!targetLabSlot && targetFaculty) {
      const anyForFac = allLabRadios.find((r) => {
        const cells = r.closest("tr")?.querySelectorAll("td") || [];
        return normUpper(cells[2]?.textContent || "").includes(targetFaculty);
      });
      if (anyForFac) return { hasLabSection: true, radio: anyForFac };
    } else if (!targetLabSlot && !targetFaculty && allLabRadios.length > 0) {
      return { hasLabSection: true, radio: allLabRadios[0] };
    }

    return { hasLabSection: true, radio: null };
  }

  async function selectTheoryLabAndRegister(subject, exportOnlyOnChange = false) {
    const maxRetries = Math.max(1, state.settings.maxRetries);
    const pollMs = Math.max(100, state.settings.pollMs);

    let theoryRadio = null;
    let initialSnapshot = { theory: [], lab: [] };

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      checkAbort();
      initialSnapshot = scrapeCourseSelectionSeats();
      exportCourseSeatsTxt(
        subject,
        "Course Selection (Add/Drop)",
        initialSnapshot.theory,
        initialSnapshot.lab,
        exportOnlyOnChange || attempt > 1
      );

      theoryRadio = findTheoryRadio(subject);
      if (theoryRadio) break;

      addLog(
        `${subject.courseCode} slot ${subject.slot || "Any"} (${subject.facultyName || "Any"}) not open yet — retry ${attempt}/${maxRetries}`,
        "warn"
      );
      if (attempt === maxRetries) break;

      await sleep(pollMs);
      const backBtn = getPageWrapper()?.querySelector('button[onclick*="goBack"]');
      if (!backBtn) break;
      await waitForPageAction(() => backBtn.click(), "Go Back refresh");
      await openCourseSelection(subject);
    }

    if (!theoryRadio) {
      throw new Error(
        `Target theory slot ${subject.slot || "Any"} / ${subject.facultyName || "Any"} (${subject.classId || "?"}) not available or Full`
      );
    }

    addLog(`Selecting Theory: ${subject.slot || "matched"} - ${subject.facultyName || "matched"}`, "info");
    if (!theoryRadio.checked) {
      const onclickAttr = theoryRadio.getAttribute("onclick") || "";
      const triggersAjax = /viewCorrespondingCourse|getCorrespondingCourse/i.test(onclickAttr);
      if (triggersAjax) {
        await waitForPageAction(() => theoryRadio.click(), "viewCorrespondingCourse");
        await inspectAndHandleSwal(true);
        await waitUntil(() => detectScreen() === "course-selection", 10000, 40, "Corresponding lab slots");
        const matchedSnapshot = scrapeCourseSelectionSeats();
        exportCourseSeatsTxt(
          subject,
          "Course Selection (With Matched Lab Slots)",
          initialSnapshot.theory.length ? initialSnapshot.theory : matchedSnapshot.theory,
          matchedSnapshot.lab.length ? matchedSnapshot.lab : initialSnapshot.lab,
          true
        );
      } else {
        theoryRadio.checked = true;
        theoryRadio.dispatchEvent(new Event("click", { bubbles: true }));
        theoryRadio.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    const labCheck = findLabRadio(subject);
    if (labCheck.hasLabSection) {
      if (!labCheck.radio) {
        throw new Error(
          `Target lab slot ${subject.labSlot || "Any"} (${subject.labClassId || "?"}) not available or Full`
        );
      }
      addLog(`Selecting Lab: ${subject.labSlot || labCheck.radio.value}`, "info");
      labCheck.radio.checked = true;
      labCheck.radio.dispatchEvent(new Event("click", { bubbles: true }));
      labCheck.radio.dispatchEvent(new Event("change", { bubbles: true }));
    }

    const courseOptRadios = Array.from(
      getPageWrapper().querySelectorAll('#regForm input[type="radio"][name="CourseOption"]')
    );
    if (courseOptRadios.length > 0) {
      const targetOpt =
        courseOptRadios.find((r) => r.value === (subject.courseOption || "RGR")) ||
        courseOptRadios[0];
      if (!targetOpt.checked) {
        targetOpt.click();
      }
    }

    const pw = getPageWrapper();
    const allButtons = Array.from(
      pw.querySelectorAll("#regForm button, #regForm input[type='button'], #regForm input[type='submit']")
    );
    const registerBtn =
      pw.querySelector('#regForm button[onclick*="registerCourse"]') ||
      allButtons.find((b) => /^register$/i.test(norm(b.textContent || b.value)));
    const submitBtn =
      registerBtn ||
      allButtons.find((b) => /^submit$/i.test(norm(b.textContent || b.value))) ||
      pw.querySelector("#regForm button.btn-success");

    if (!submitBtn) {
      throw new Error("Neither Register nor Submit button found on course selection page");
    }

    const btnLabel = norm(submitBtn.textContent || submitBtn.value || "Register");
    addLog(`Clicking ${btnLabel} for ${subject.courseCode}...`, "info");

    await waitForPageAction(() => submitBtn.click(), `Submit ${subject.courseCode}`);
    await sleep(120);
    await inspectAndHandleSwal(true);
  }

  async function deleteCourseAndHandleConfirm(subject) {
    if (subject.hasDeleteBtn === false) {
      throw new Error(`${subject.courseCode} has no Delete button (-NA-)`);
    }
    await navigateToModifyTable();

    const pw = getPageWrapper();
    let delBtn = pw.querySelector(
      `button[data-parameter1="${subject.courseId}"][onclick*="processDeleteCourseRegistration"]`
    );
    if (!delBtn) {
      const table = findRegisteredTable(pw);
      const rows = table ? Array.from(table.querySelectorAll("tbody tr")) : [];
      for (const row of rows) {
        const code = parseCourseCode(row.querySelector("td")?.textContent || "");
        if (code === subject.courseCode) {
          delBtn = row.querySelector('button[onclick*="processDeleteCourseRegistration"]');
          break;
        }
      }
    }

    if (!delBtn) {
      addLog(`${subject.courseCode} is already not in registered table — proceeding straight to pick.`, "warn");
      return;
    }

    addLog(`Dropping ${subject.courseCode} (${subject.facultyName}, ${subject.slot})...`, "info");
    await waitForPageAction(() => delBtn.click(), `Delete ${subject.courseCode}`);
    await inspectAndHandleSwal(true);

    for (let guard = 0; guard < 4; guard++) {
      checkAbort();
      const scr = detectScreen();

      if (scr === "delete-confirm") {
        const curPw = getPageWrapper();
        const btns = Array.from(
          curPw.querySelectorAll('button, input[type="button"], input[type="submit"], a.btn, span.btn')
        );
        const confirmBtn =
          curPw.querySelector(
            'button[onclick*="processDeleteConfirmationCourseRegistration("], button[onclick*="deleteCourse("], button[onclick*="processDeleteOTPCourseRegistration("]'
          ) ||
          btns.find((b) => /\byes\b/i.test(norm(b.textContent || b.value))) ||
          curPw.querySelector("button.btn-success");
        if (confirmBtn) {
          addLog(`Confirming delete (${norm(confirmBtn.textContent || confirmBtn.value || "Yes")})...`, "info");
          await waitForPageAction(() => confirmBtn.click(), "Delete confirm Yes");
          await inspectAndHandleSwal(true);
          continue;
        }
      }

      break;
    }

    await navigateToModifyTable();
    if (state.registeredMap[subject.courseCode]) {
      throw new Error(`${subject.courseCode} is still present after Delete`);
    }
    if (subject.labCourseCode && state.registeredMap[subject.labCourseCode]) {
      const labDelBtn = getPageWrapper().querySelector(
        `button[data-parameter1="${subject.labCourseId}"][onclick*="processDeleteCourseRegistration"]`
      );
      if (labDelBtn) {
        addLog(`Paired lab ${subject.labCourseCode} still registered — dropping it too...`, "warn");
        await waitForPageAction(() => labDelBtn.click(), `Delete ${subject.labCourseCode}`);
        await inspectAndHandleSwal(true);
        await navigateToModifyTable();
      }
    }
    addLog(`Dropped ${subject.courseCode} successfully.`, "ok");
  }

  // ---------- Modify & Switch Back Flow ----------
  function findModifyButtonForCourse(orig) {
    const pw = getPageWrapper();
    if (!pw) return null;
    const table = findRegisteredTable(pw);
    const rows = table ? Array.from(table.querySelectorAll("tbody tr")) : [];
    for (const row of rows) {
      const code = parseCourseCode(row.querySelector("td")?.textContent || "");
      if (code === orig.courseCode) {
        const btn = row.querySelector('button[onclick*="editRegisteredSlots"]');
        if (btn) return btn;
      }
    }
    if (orig.courseId) {
      return pw.querySelector(
        `button[onclick*="editRegisteredSlots"][data-parameter1*="/${orig.courseId}/"]`
      );
    }
    return null;
  }

  function parseModifyOptions(orig) {
    const pw = getPageWrapper();
    if (!pw) return { all: [], ours: null, sameSlotOthers: [] };

    const radios = Array.from(
      pw.querySelectorAll('input[type="radio"][name="courseOption"]:not(:disabled)')
    );
    const targetSlot = normUpper(orig.slot);
    const targetErp = normUpper(orig.erpId);
    const targetFaculty = normUpper(orig.facultyName);

    const parsed = radios.map((radio) => {
      const tr = radio.closest("tr");
      const cells = tr ? Array.from(tr.querySelectorAll("td")).map((td) => norm(td.textContent)) : [];
      const rowTextUpper = normUpper(tr ? tr.textContent : radio.value);
      const val = radio.value || "";

      const slotMatches =
        !targetSlot ||
        targetSlot === "NIL" ||
        cells.some((c) => normUpper(c) === targetSlot) ||
        rowTextUpper.split(/\s+/).includes(targetSlot);

      const matchesClassId = Boolean(orig.classId && val.includes(orig.classId));
      const matchesFaculty =
        (targetErp && rowTextUpper.includes(targetErp)) ||
        (targetFaculty && rowTextUpper.includes(targetFaculty));
      const isOurs = matchesClassId || (slotMatches && matchesFaculty) || radio.checked;

      return {
        radio,
        val,
        cells,
        slot: cells[0] || "",
        venue: cells[1] || "",
        faculty: cells[2] || "",
        seatsLeft: cells[3] || "",
        summary: cells.slice(0, 3).filter(Boolean).join(" | ") || val,
        slotMatches,
        isOurs,
      };
    });

    const ours = parsed.find((o) => o.isOurs) || null;
    const sameSlotOthers = parsed.filter((o) => !o.isOurs && o.slotMatches);
    return { all: parsed, ours, sameSlotOthers };
  }

  async function submitModifySlotForm(label, preferredLabSlot = "", preferredFaculty = "") {
    const pw = getPageWrapper();
    const labFlag = pw.querySelector("#labSlotVal");
    if (labFlag && String(labFlag.value) === "1") {
      const labRadios = Array.from(
        pw.querySelectorAll('input[type="radio"][name="courseOption3"]:not(:disabled)')
      );
      if (labRadios.length > 0 && !labRadios.some((r) => r.checked)) {
        const tgtLab = normUpper(preferredLabSlot);
        const tgtFac = normUpper(preferredFaculty);
        const matched =
          labRadios.find((r) => {
            const rowTxt = normUpper(r.closest("tr")?.textContent || r.value);
            return (!tgtLab || rowTxt.includes(tgtLab)) && (!tgtFac || rowTxt.includes(tgtFac));
          }) || labRadios[0];
        matched.checked = true;
      }
    }

    const form = pw.querySelector('form[name="ModifySlot"]') || pw;
    const buttons = Array.from(
      form.querySelectorAll('button, input[type="button"], input[type="submit"]')
    );
    const updateBtn =
      pw.querySelector('button[onclick*="UpdateSlots"]') ||
      buttons.find((b) => /^(update|modify|submit)$/i.test(norm(b.textContent || b.value))) ||
      form.querySelector("button.btn-success");

    if (!updateBtn) {
      throw new Error("Update / Modify submit button not found on Modify Slot page");
    }

    await waitForPageAction(() => updateBtn.click(), label);
    await sleep(120);
    await inspectAndHandleSwal(true);
  }

  async function openModifyScreenForCourse(orig) {
    await navigateToModifyTable();
    const modBtn = findModifyButtonForCourse(orig);
    if (!modBtn) {
      throw new Error(`Modify button not found for ${orig.courseCode}`);
    }
    await waitForPageAction(() => modBtn.click(), `Open Modify ${orig.courseCode}`);
    await inspectAndHandleSwal(true);
    await waitUntil(() => detectScreen() === "modify-edit", 10000, 40, "Modify Slot page");
  }

  async function runDropAndPickCycle(subject, includeDelete) {
    if (includeDelete) {
      await deleteCourseAndHandleConfirm(subject);
    }

    addLog(`Navigating to Homepage -> ${subject.categoryLabel || subject.categoryValue}...`, "info");
    await navigateToHomepage();
    await selectCategoryAndProceed(subject.categoryValue);
    await openCourseSelection(subject);
    await selectTheoryLabAndRegister(subject);

    await navigateToModifyTable();
    const verified = state.registeredMap[subject.courseCode];
    if (!verified) {
      throw new Error(`Post-check failed: ${subject.courseCode} not found in registered table after Submit`);
    }
    state.runStatus[subject.courseCode] = "done";
    addLog(
      `SUCCESS: ${subject.courseCode} re-picked -> ${verified.slot} / ${verified.facultyName}`,
      "ok"
    );
  }

  async function runModifySwapCourse(subject) {
    await navigateToModifyTable();
    const orig = { ...(state.subjects[subject.courseCode] || subject) };

    addLog(`Opening Modify for ${orig.courseCode} (${orig.slot} / ${orig.facultyName})...`, "info");
    await openModifyScreenForCourse(orig);

    const modRows = scrapeModifySlotSeats();
    exportCourseSeatsTxt(orig, "Modify Slot Page", modRows, [], false);

    const firstOpts = parseModifyOptions(orig);
    if (firstOpts.sameSlotOthers.length === 0) {
      await navigateToModifyTable();
      if (orig.hasDeleteBtn === false) {
        throw new Error(
          `No other faculty in same slot (${orig.slot}) and Delete is -NA- for ${orig.courseCode}`
        );
      }
      addLog(
        `No other faculty in same slot (${orig.slot}) for ${orig.courseCode} — falling back to Drop & Re-Pick...`,
        "warn"
      );
      await runDropAndPickCycle(orig, true);
      return;
    }

    const tempPick =
      firstOpts.sameSlotOthers[Math.floor(Math.random() * firstOpts.sameSlotOthers.length)];
    addLog(`Temp Modify ${orig.courseCode} -> ${tempPick.summary}`, "info");
    tempPick.radio.checked = true;
    tempPick.radio.dispatchEvent(new Event("click", { bubbles: true }));
    tempPick.radio.dispatchEvent(new Event("change", { bubbles: true }));

    await submitModifySlotForm(`Temp UpdateSlots ${orig.courseCode}`);

    const maxRetries = Math.max(1, state.settings.maxRetries);
    const pollMs = Math.max(100, state.settings.pollMs);
    let restored = false;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      checkAbort();
      await openModifyScreenForCourse(orig);
      const backOpts = parseModifyOptions(orig);
      if (backOpts.ours) {
        addLog(`Switching ${orig.courseCode} back -> ${orig.slot} / ${orig.facultyName}`, "info");
        backOpts.ours.radio.checked = true;
        backOpts.ours.radio.dispatchEvent(new Event("click", { bubbles: true }));
        backOpts.ours.radio.dispatchEvent(new Event("change", { bubbles: true }));
        await submitModifySlotForm(`Restore UpdateSlots ${orig.courseCode}`);
        restored = true;
        break;
      }
      addLog(
        `Original faculty ${orig.facultyName} not visible yet — retry ${attempt}/${maxRetries}`,
        "warn"
      );
      if (attempt < maxRetries) await sleep(pollMs);
    }

    if (!restored) {
      throw new Error(`Could not restore ${orig.courseCode} back to ${orig.facultyName} (${orig.slot})`);
    }

    await navigateToModifyTable();
    const verified = state.registeredMap[orig.courseCode];
    if (!verified) {
      throw new Error(`Post-check failed: ${orig.courseCode} missing from table after Modify back`);
    }
    state.runStatus[orig.courseCode] = "done";
    addLog(`SUCCESS: ${orig.courseCode} modified & switched back -> ${verified.slot} / ${verified.facultyName}`, "ok");
  }

  async function runSingleCourse(courseCode, mode) {
    const subject = state.subjects[courseCode];
    if (!subject) throw new Error(`Unknown course ${courseCode}`);

    const effectiveMode =
      mode === "auto"
        ? subject.strategy === "drop-pick"
          ? "drop-and-pick"
          : "modify-swap"
        : mode;

    state.activeCourseCode = courseCode;
    state.runStatus[courseCode] = "running";
    renderSubjectList();

    try {
      if (effectiveMode === "modify-swap") {
        await runModifySwapCourse(subject);
      } else {
        await runDropAndPickCycle(subject, effectiveMode === "drop-and-pick");
      }
    } catch (err) {
      if (!err.isAbort) {
        state.runStatus[courseCode] = "error";
        addLog(`FAILED (${courseCode}): ${err.message}`, "err");
      } else {
        state.runStatus[courseCode] = "";
      }
      throw err;
    } finally {
      state.activeCourseCode = null;
      renderSubjectList();
    }
  }

  async function runBatch(courseCodes, mode) {
    if (state.running || state.watching) return;
    if (!courseCodes || courseCodes.length === 0) return;

    state.running = true;
    state.abortRequested = false;
    updateControlsDisabled();
    setBadge("Running", "running");

    for (const c of courseCodes) {
      state.runStatus[c] = "";
    }
    renderSubjectList();

    addLog(`Starting ${mode} for [${courseCodes.join(", ")}]...`, "info");
    let completed = 0;

    try {
      if (detectScreen() === "modify-table") {
        scanRegisteredTable(true);
      }

      for (const code of courseCodes) {
        checkAbort();
        await runSingleCourse(code, mode);
        completed++;
      }

      setBadge("Completed", "");
      addLog(`Batch finished (${completed}/${courseCodes.length} succeeded).`, "ok");
    } catch (err) {
      if (err.isAbort) {
        setBadge("Stopped", "");
        addLog(`Run stopped by user (${completed}/${courseCodes.length} completed).`, "warn");
      } else {
        setBadge("Error", "error");
        addLog(`Batch halted on error: ${err.message}`, "err");
      }
    } finally {
      state.running = false;
      state.abortRequested = false;
      state.activeCourseCode = null;
      updateControlsDisabled();
      renderSubjectList();
    }
  }

  // ---------- Keep an Eye On (Watcher) ----------
  function findModifyWatcherMatch(targetFac, targetSlot) {
    const pw = getPageWrapper();
    if (!pw) return null;
    const radios = Array.from(
      pw.querySelectorAll('input[type="radio"][name="courseOption"]:not(:disabled)')
    );
    const facQ = normUpper(targetFac);
    const slotQ = normUpper(targetSlot);

    for (const radio of radios) {
      const tr = radio.closest("tr");
      const cells = tr ? Array.from(tr.querySelectorAll("td")).map((td) => norm(td.textContent)) : [];
      const rowSlot = normUpper(cells[0] || "");
      const rowFaculty = normUpper(cells[2] || "");
      const rowAll = normUpper(tr?.textContent || radio.value);

      const slotOk = !slotQ || rowSlot === slotQ;
      const facOk = !facQ || rowFaculty.includes(facQ) || rowAll.includes(facQ);
      if (slotOk && facOk) {
        return {
          radio,
          slot: cells[0] || "",
          venue: cells[1] || "",
          faculty: cells[2] || "",
          seatsLeft: cells[3] || "",
        };
      }
    }
    return null;
  }

  async function startWatcher() {
    if (state.running || state.watching) return;

    const cfg = state.watchConfig;
    const isNewCourse = cfg.courseCode === "__NEW__";
    let subj = null;

    if (isNewCourse) {
      const newCode = normUpper(cfg.newCourseCode);
      if (!newCode) {
        addLog("Enter New Course Code (e.g. BCSE427L) to watch.", "warn");
        return;
      }
      if (!cfg.newCategory) {
        addLog("Select Category for the new course.", "warn");
        return;
      }
      const catEntry = CATEGORY_MAP.find((c) => c.value === cfg.newCategory);
      subj = {
        courseCode: newCode,
        title: newCode,
        categoryValue: cfg.newCategory,
        categoryLabel: catEntry ? catEntry.label : cfg.newCategory,
        courseOption: "RGR",
        courseId: "",
        classId: "",
        slot: "",
        erpId: "",
        facultyName: "",
        labCourseCode: "",
        labCourseId: "",
        labClassId: "",
        labSlot: "",
        hasDeleteBtn: true,
        strategy: "drop-pick",
      };
    } else {
      subj = state.subjects[cfg.courseCode];
      if (!subj) {
        addLog("Pick a course in Keep an Eye On (or choose + New / Unregistered Course).", "warn");
        return;
      }
      if (!cfg.faculty && !cfg.slot) {
        addLog("Enter Target Faculty or Target Slot to watch for.", "warn");
        return;
      }
    }

    state.watching = true;
    state.abortRequested = false;
    state.activeCourseCode = subj.courseCode;
    updateControlsDisabled();
    setBadge("Watching", "otp");
    renderSubjectList();

    const intervalMs = Math.max(300, cfg.intervalMs || 1500);
    const desired = {
      ...subj,
      classId: "",
      erpId: "",
      facultyName: cfg.faculty || "",
      slot: cfg.slot || "",
      labClassId: "",
      labSlot: cfg.labSlot || "",
    };

    const effectiveMethod = isNewCourse ? "new-add-poll" : cfg.method;
    addLog(
      `Watcher started [${effectiveMethod}] for ${subj.courseCode} -> Faculty="${cfg.faculty || "Any"}", Slot="${cfg.slot || "Any"}" every ${intervalMs}ms`,
      "info"
    );

    try {
      if (isNewCourse || cfg.method === "drop-poll") {
        // For existing courses in drop-poll, drop first if registered; for new courses, go straight to Add flow
        if (!isNewCourse) {
          await navigateToModifyTable();
          if (state.registeredMap[subj.courseCode]) {
            await deleteCourseAndHandleConfirm(subj);
          }
        }

        await navigateToHomepage();
        await selectCategoryAndProceed(subj.categoryValue);
        await openCourseSelection(subj);

        let checkCount = 0;
        while (true) {
          checkAbort();
          checkCount++;
          const snap = scrapeCourseSelectionSeats();
          exportCourseSeatsTxt(
            subj,
            isNewCourse ? "Watcher (New Course Add Page)" : "Watcher (Add Page)",
            snap.theory,
            snap.lab,
            true
          );

          const matchRadio = findTheoryRadio(desired);
          if (matchRadio) {
            setWatchStatus(`Check #${checkCount}: FOUND! Grabbing...`);
            addLog(`Watcher HIT (#${checkCount}) on ${subj.courseCode}! Picking now...`, "ok");
            await selectTheoryLabAndRegister(desired, true);
            await navigateToModifyTable(isNewCourse);
            const verified = state.registeredMap[subj.courseCode];
            if (!verified) {
              throw new Error(`Post-check failed: ${subj.courseCode} not in registered table`);
            }
            state.runStatus[subj.courseCode] = "done";
            addLog(
              `WATCHER GRABBED: ${subj.courseCode} -> ${verified.slot} / ${verified.facultyName}`,
              "ok"
            );
            setWatchStatus(`Grabbed: ${verified.slot} / ${verified.facultyName}`);
            break;
          }

          setWatchStatus(`Check #${checkCount}: Full (${new Date().toLocaleTimeString("en-GB", { hour12: false })})`);
          await sleep(intervalMs);
          const backBtn = getPageWrapper()?.querySelector('button[onclick*="goBack"]');
          if (!backBtn) {
            await navigateToHomepage();
            await selectCategoryAndProceed(subj.categoryValue);
          } else {
            await waitForPageAction(() => backBtn.click(), "Watcher Go Back");
          }
          await openCourseSelection(subj);
        }
      } else {
        // modify-grab or modify-then-drop (Modify Peek — keeps current seat while polling!)
        let checkCount = 0;
        while (true) {
          checkAbort();
          checkCount++;
          await openModifyScreenForCourse(subj);
          const modRows = scrapeModifySlotSeats();
          exportCourseSeatsTxt(subj, "Watcher (Modify Peek)", modRows, [], true);

          const match = findModifyWatcherMatch(cfg.faculty, cfg.slot);
          const isAlreadyOurs = Boolean(match && match.radio.checked);

          if (match && !isAlreadyOurs) {
            setWatchStatus(`Check #${checkCount}: OPEN (${match.seatsLeft})! Grabbing...`);
            addLog(
              `Watcher HIT (#${checkCount}): ${match.slot} | ${match.faculty} (${match.seatsLeft} left)!`,
              "ok"
            );

            if (cfg.method === "modify-grab") {
              match.radio.checked = true;
              match.radio.dispatchEvent(new Event("click", { bubbles: true }));
              match.radio.dispatchEvent(new Event("change", { bubbles: true }));
              await submitModifySlotForm(`Watcher Modify ${subj.courseCode}`, cfg.labSlot, cfg.faculty);
            } else {
              await navigateToModifyTable();
              await runDropAndPickCycle(desired, true);
            }

            await navigateToModifyTable();
            const verified = state.registeredMap[subj.courseCode];
            if (verified) {
              state.runStatus[subj.courseCode] = "done";
              addLog(
                `WATCHER GRABBED: ${subj.courseCode} -> ${verified.slot} / ${verified.facultyName}`,
                "ok"
              );
              setWatchStatus(`Grabbed: ${verified.slot} / ${verified.facultyName}`);
            }
            break;
          }

          if (isAlreadyOurs) {
            addLog(`Watcher stopped: ${match.faculty} (${match.slot}) is already your registered slot.`, "ok");
            setWatchStatus("Already registered in target!");
            break;
          }

          setWatchStatus(`Check #${checkCount}: Full (${new Date().toLocaleTimeString("en-GB", { hour12: false })})`);
          await sleep(intervalMs);
        }
      }

      setBadge("Completed", "");
    } catch (err) {
      if (err.isAbort) {
        setBadge("Stopped", "");
        setWatchStatus("Stopped by user");
        addLog("Watcher stopped by user.", "warn");
      } else {
        setBadge("Error", "error");
        setWatchStatus(`Error: ${err.message}`);
        addLog(`Watcher error: ${err.message}`, "err");
      }
    } finally {
      state.watching = false;
      state.abortRequested = false;
      state.activeCourseCode = null;
      if (detectScreen() === "modify-table") {
        scanRegisteredTable(true);
      }
      updateControlsDisabled();
      renderSubjectList();
    }
  }

  // ---------- Observers & Message Listeners ----------
  function attachObservers() {
    const pw = getPageWrapper();
    if (pw) {
      const obs = new MutationObserver(() => {
        state.pageRenderSeq++;
        if (!state.running && !state.watching && detectScreen() === "modify-table") {
          scanRegisteredTable(true);
        }
      });
      obs.observe(pw, { childList: true, subtree: true });
    }

    if (typeof window.jQuery === "function") {
      window.jQuery(document).ajaxComplete(() => {
        if (!state.running && !state.watching && detectScreen() === "modify-table") {
          setTimeout(() => scanRegisteredTable(true), 60);
        }
      });
    }

    window.addEventListener("message", (ev) => {
      if (ev.source !== window || !ev.data || ev.data.source !== "VTOP_EXT_BRIDGE") return;
      const hud = document.getElementById("vtop-auto-hud");
      if (ev.data.type === "TOGGLE_HUD" && hud) {
        hud.classList.remove("collapsed");
        hud.classList.toggle("hidden");
      } else if (ev.data.type === "SCAN_TABLE") {
        if (hud) hud.classList.remove("hidden", "collapsed");
        document.getElementById("vtop-scan-btn")?.click();
      } else if (ev.data.type === "DOWNLOAD_TXT_RESULT" && !ev.data.ok && ev.data.error) {
        addLog(`Download failed (${ev.data.filename}): ${ev.data.error}`, "warn");
      }
    });
  }

  loadPersistedState();
  createHud();
  attachObservers();
  if (detectScreen() === "modify-table") {
    scanRegisteredTable(true);
  }
})();
