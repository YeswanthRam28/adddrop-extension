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

  // ---------- FFCS timetable grid + slot clash helpers ----------
  // Edit GRID if the timetable changes. Each cell is "THEORY/LAB" for that day + period;
  // an empty theory part means the period is lab-only. Periods 1-6 morning, 7-12 evening.
  const FFCS = (() => {
    const DAYS = ["MON", "TUE", "WED", "THU", "FRI"];
    const GRID = {
      MON: ["A1/L1", "F1/L2", "D1/L3", "TB1/L4", "TG1/L5", "S11/L6", "A2/L31", "F2/L32", "D2/L33", "TB2/L34", "TG2/L35", "S3/L36"],
      TUE: ["B1/L7", "G1/L8", "E1/L9", "TC1/L10", "TAA1/L11", "/L12", "B2/L37", "G2/L38", "E2/L39", "TC2/L40", "TAA2/L41", "S1/L42"],
      WED: ["C1/L13", "A1/L14", "F1/L15", "TD1/L16", "TBB1/L17", "/L18", "C2/L43", "A2/L44", "F2/L45", "TD2/L46", "TBB2/L47", "S4/L48"],
      THU: ["D1/L19", "B1/L20", "G1/L21", "TE1/L22", "TCC1/L23", "/L24", "D2/L49", "B2/L50", "G2/L51", "TE2/L52", "TCC2/L53", "S2/L54"],
      FRI: ["E1/L25", "C1/L26", "TA1/L27", "TF1/L28", "TDD1/L29", "S15/L30", "E2/L55", "C2/L56", "TA2/L57", "TF2/L58", "TDD2/L59", "/L60"],
    };

    // slot token -> [{ day, period }]
    const SLOT_CELLS = {};
    for (const day of DAYS) {
      GRID[day].forEach((pair, i) => {
        const cell = { day, period: i + 1 };
        for (const token of pair.split("/")) {
          if (!token) continue;
          (SLOT_CELLS[token] = SLOT_CELLS[token] || []).push(cell);
        }
      });
    }

    const cellId = (c) => `${c.day}-${c.period}`;

    function splitSlots(str) {
      return String(str || "")
        .toUpperCase()
        .split(/[^A-Z0-9]+/)
        .filter(Boolean);
    }

    function isKnownSlot(token) {
      return Object.prototype.hasOwnProperty.call(SLOT_CELLS, token);
    }

    function isLabSlot(str) {
      const tokens = splitSlots(str);
      return tokens.length > 0 && tokens.every((t) => /^L\d+$/.test(t) && isKnownSlot(t));
    }

    function isSlotString(str) {
      const tokens = splitSlots(str);
      return tokens.length > 0 && tokens.every(isKnownSlot);
    }

    // "Morning" / "Evening" / "Mixed" / "" for a slot string like "B2+TB2" or "L13+L14".
    function sessionOf(str) {
      const periods = splitSlots(str).flatMap((t) => (SLOT_CELLS[t] || []).map((c) => c.period));
      if (!periods.length) return "";
      if (periods.every((p) => p <= 6)) return "Morning";
      if (periods.every((p) => p >= 7)) return "Evening";
      return "Mixed";
    }

    // occupied: [{ code, slot }]. Returns [{ code, tokens: [...] }] for every occupied
    // course that shares at least one day+period cell with slotStr.
    function findClashes(slotStr, occupied) {
      const owners = {};
      for (const occ of occupied || []) {
        for (const token of splitSlots(occ.slot)) {
          for (const cell of SLOT_CELLS[token] || []) {
            (owners[cellId(cell)] = owners[cellId(cell)] || []).push({ code: occ.code, token });
          }
        }
      }
      const byCode = new Map();
      for (const token of splitSlots(slotStr)) {
        for (const cell of SLOT_CELLS[token] || []) {
          for (const hit of owners[cellId(cell)] || []) {
            if (!byCode.has(hit.code)) byCode.set(hit.code, new Set());
            byCode.get(hit.code).add(hit.token);
          }
        }
      }
      return Array.from(byCode, ([code, tokens]) => ({ code, tokens: Array.from(tokens) }));
    }

    function formatClashes(clashes) {
      return clashes.map((c) => `${c.code}: ${c.tokens.join("+")}`).join(", ");
    }

    return {
      GRID,
      SLOT_CELLS,
      splitSlots,
      isKnownSlot,
      isLabSlot,
      isSlotString,
      sessionOf,
      findClashes,
      formatClashes,
    };
})();

  const state = {
    studentId: "DEFAULT",
    subjects: {},
    registeredMap: {},
    selectedCodes: new Set(),
    runStatus: {},
    lastSeatSig: {},
    running: false,
    watching: false,
    riskAck: false, // ticked per run for the risky Drop & check mode; never saved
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
      soundOn: true,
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
      keepUpgrading: true,
      fetched: {}, // courseCode -> { at, source, options: [...] }
      priorities: {}, // courseCode -> { "1": { key, slot, faculty, erpId }, ... }
      labPrefs: {}, // courseCode -> { optionKey: "L13+L14" }
      forced: {}, // courseCode -> { optionKey: true } (clashing options the user force-allowed)
    },
  };

  // ---------- Sound alerts (Web Audio, no files needed) ----------
  let audioCtx = null;

  // Browsers only allow audio after a user click, so this is called from HUD clicks.
  function ensureAudio() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (_) {
      audioCtx = null;
    }
    return audioCtx;
  }

  // notes: [[frequencyHz, seconds, waveType, volume], ...] played one after another.
  function playTones(notes, force = false) {
    if (!state.settings.soundOn && !force) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    let t = ctx.currentTime + 0.03;
    for (const [freq, dur, type = "sine", vol = 0.25] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.03);
      t += dur + 0.05;
    }
  }

  const SOUND = {
    // two short beeps: something in the seat list changed
    change: (force) => playTones([[880, 0.11, "square", 0.12], [880, 0.11, "square", 0.12]], force),
    // rising chime: a priority was grabbed / swapped successfully
    success: (force) =>
      playTones([[523, 0.13], [659, 0.13], [784, 0.13], [1047, 0.45, "sine", 0.3]], force),
    // low buzz: watcher stopped because of an error / logout
    error: (force) => playTones([[220, 0.3, "sawtooth", 0.12], [165, 0.45, "sawtooth", 0.12]], force),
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
        if (state.watchConfig.method === "drop-poll") state.watchConfig.method = "modify-grab";
        // Older versions keyed options by slot+faculty only (no venue), which merged
        // several classes of one vendor. Drop those saved lists and priorities.
        const oldKey = (k) => typeof k === "string" && k.split("|").length < 3;
        const wc = state.watchConfig;
        for (const code of Object.keys(wc.fetched || {})) {
          if ((wc.fetched[code].options || []).some((o) => oldKey(o.key))) delete wc.fetched[code];
        }
        for (const code of Object.keys(wc.priorities || {})) {
          const pm = wc.priorities[code];
          for (const r of Object.keys(pm)) if (pm[r] && oldKey(pm[r].key)) delete pm[r];
        }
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
    // Newer curricula use other names (e.g. "Programme Core Courses"): keep the name and
    // match it against the Home page radio labels later.
    return { value: clean ? `LABEL:${clean}` : "", label: clean };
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
      const venue = detailParts.slice(2).join("-");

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
        venue,
        facultyName,
        genericType,
        hasDeleteBtn: Boolean(delBtn),
        // Lab component: old codes end in P (BCSE302P); new batches reuse the theory code
        // and say "Embedded Lab" in the title (BACSE203 ... - Embedded Lab).
        isLab:
          genericType === "LO" ||
          FFCS.isLabSlot(slot) ||
          /-\s*(embedded\s+)?lab(\s+only)?\s*$/i.test(col0),
      };
      liveRows.push(entry);
    }

    // Store every row: a lab that shares its theory's code is kept under "CODE/LAB"
    // so it does not overwrite the theory row.
    for (const entry of liveRows) {
      const sharesTheoryCode =
        entry.isLab && liveRows.some((r) => r !== entry && !r.isLab && r.courseCode === entry.courseCode);
      entry.mapKey = sharesTheoryCode ? `${entry.courseCode}/LAB` : entry.courseCode;
      entry.label = sharesTheoryCode ? `${entry.courseCode} lab` : entry.courseCode;
      regMap[entry.mapKey] = entry;
    }

    state.registeredMap = regMap;
    if (state.running || state.watching) {
      return true;
    }

    // Pair each theory row with its lab: same code ("Embedded Lab") or the old *L / *P pair.
    const findLabFor = (item) => {
      const base = item.courseCode.replace(/[A-Z]$/i, "");
      return (
        liveRows.find((r) => r !== item && r.isLab && r.courseCode === item.courseCode) ||
        liveRows.find(
          (r) =>
            r !== item &&
            r.isLab &&
            r.courseCode !== item.courseCode &&
            (r.courseCode === `${base}P` || r.courseCode.startsWith(base))
        ) ||
        null
      );
    };
    const pairedLabs = new Set();
    for (const item of liveRows) {
      if (item.isLab) continue;
      const labMatch = findLabFor(item);
      if (labMatch) pairedLabs.add(labMatch);
    }

    const nextSubjects = replaceAll ? {} : { ...state.subjects };
    for (const item of liveRows) {
      if (pairedLabs.has(item)) continue;
      const labMatch = item.isLab ? null : findLabFor(item);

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
        labCourseCode: labMatch ? labMatch.mapKey : "", // registeredMap key of the paired lab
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
    renderFacultyOptions();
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
    if (watchStartBtn) {
      watchStartBtn.disabled = busy || (state.watchConfig.method === "drop-cycle" && !state.riskAck);
    }
    if (watchStopBtn) watchStopBtn.disabled = !(state.watching || state.watchConfig.active);
    const fetchBtn = document.getElementById("vtop-watch-fetch");
    if (fetchBtn) fetchBtn.disabled = busy;
    const watchCourseSel = document.getElementById("vtop-watch-course");
    if (watchCourseSel) watchCourseSel.disabled = busy;
    document.querySelectorAll(".vtop-fac-prio, .vtop-fac-labsel").forEach((s) => {
      s.disabled = busy;
    });

    document.querySelectorAll(".vtop-single-btn").forEach((b) => {
      b.disabled = busy;
    });
  }

  function getOrderedSubjectList() {
    return Object.keys(state.subjects)
      .sort()
      .map((code) => state.subjects[code]);
  }

  function setRiskAck(on) {
    state.riskAck = Boolean(on);
    const box = document.getElementById("vtop-risk-ack");
    if (box) box.checked = state.riskAck;
    updateControlsDisabled();
  }

  function switchTab(name) {
    document.querySelectorAll("#vtop-auto-hud .vtop-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.tab === name);
    });
    document.querySelectorAll("#vtop-auto-hud .vtop-pane").forEach((p) => {
      p.classList.toggle("active", p.dataset.pane === name);
    });
  }

  function updateWatchNewCourseVisibility() {
    const sel = document.getElementById("vtop-watch-course");
    const newRow = document.getElementById("vtop-watch-new-row");
    const methodEl = document.getElementById("vtop-watch-method");
    const isNew = Boolean(sel && sel.value === "__NEW__");
    if (newRow) newRow.classList.toggle("vtop-hidden", !isNew);
    const riskBox = document.getElementById("vtop-risk-box");
    if (riskBox) riskBox.classList.toggle("vtop-hidden", isNew || state.watchConfig.method !== "drop-cycle");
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
        'No courses loaded yet. Open "View / Modify" on VTOP or click "Scan table" above.';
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
      primaryBtn.className = "vtop-btn vtop-btn-primary vtop-btn-sm vtop-single-btn";
      primaryBtn.textContent = isDropPick ? "Drop & Pick" : "Modify Swap";
      primaryBtn.disabled = state.running || state.watching;
      primaryBtn.addEventListener("click", () =>
        runBatch([subj.courseCode], isDropPick ? "drop-and-pick" : "modify-swap")
      );

      const pickOnlyBtn = document.createElement("button");
      pickOnlyBtn.type = "button";
      pickOnlyBtn.className = "vtop-btn vtop-btn-ghost vtop-btn-sm vtop-single-btn";
      pickOnlyBtn.textContent = "Pick Only";
      pickOnlyBtn.disabled = state.running || state.watching;
      pickOnlyBtn.addEventListener("click", () => runBatch([subj.courseCode], "pick-only"));

      const eyeBtn = document.createElement("button");
      eyeBtn.type = "button";
      eyeBtn.className = "vtop-btn vtop-btn-secondary vtop-btn-sm vtop-single-btn";
      eyeBtn.textContent = "Watch";
      eyeBtn.title = "Open this course in the Watcher tab";
      eyeBtn.disabled = state.running || state.watching;
      eyeBtn.addEventListener("click", () => {
        switchTab("watch");
        const sel = document.getElementById("vtop-watch-course");
        if (sel) sel.value = subj.courseCode;
        state.watchConfig.courseCode = subj.courseCode;
        updateWatchNewCourseVisibility();
        persistConfig();
        renderFacultyOptions();
        fetchFacultiesForWatch();
      });

      const stratHint = document.createElement("span");
      stratHint.className = "vtop-subject-hint";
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
          <span class="vtop-brand">Add/Drop</span>
          <span class="vtop-student">${state.studentId}</span>
          <span id="vtop-auto-badge">Idle</span>
        </div>
        <div class="vtop-hdr-btns">
          <button type="button" id="vtop-collapse-btn" class="vtop-icon-btn" title="Minimise">–</button>
          <button type="button" id="vtop-hide-btn" class="vtop-icon-btn" title="Hide (reopen from the toolbar icon)">×</button>
        </div>
      </div>
      <div id="vtop-auto-body">
        <div id="vtop-otp-banner"></div>
        <nav class="vtop-tabs">
          <button type="button" class="vtop-tab active" data-tab="watch">Watcher</button>
          <button type="button" class="vtop-tab" data-tab="courses">My Courses</button>
          <button type="button" class="vtop-tab" data-tab="settings">Settings</button>
        </nav>

        <section class="vtop-pane active" data-pane="watch">
          <div class="vtop-row">
            <label class="vtop-field vtop-grow">
              <span>Course</span>
              <select id="vtop-watch-course"></select>
            </label>
            <label class="vtop-field vtop-narrow">
              <span>Slot filter</span>
              <input type="text" id="vtop-watch-slot" placeholder="Any · e.g. B2">
            </label>
          </div>
          <div class="vtop-row" id="vtop-watch-new-row">
            <label class="vtop-field vtop-grow">
              <span>New course code</span>
              <input type="text" id="vtop-watch-newcode" placeholder="e.g. BCSE427L" style="text-transform: uppercase;">
            </label>
            <label class="vtop-field vtop-grow">
              <span>Category</span>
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
          </div>
          <button type="button" id="vtop-watch-fetch" class="vtop-btn vtop-btn-secondary vtop-btn-block">Fetch faculties</button>
          <div id="vtop-fac-summary" class="vtop-fac-summary"></div>
          <div id="vtop-fac-list" class="vtop-fac-list"></div>
          <div id="vtop-risk-box" class="vtop-risk vtop-hidden">
            <div class="vtop-risk-title">Security warning — Drop &amp; check mode</div>
            <p>Every check <b>deletes your registered course</b> and enrolls it again. For a second or two each cycle your seat is free, and anyone registering at that moment can take it.</p>
            <p>If that happens, the extension keeps retrying your old seat and your priorities, but it <b>cannot guarantee</b> you get any seat back. Fetching faculties for this course also drops it briefly.</p>
            <p>Repeated delete / enroll is visible to VTOP and may be flagged. Use it only for co-requisite courses, at your own risk.</p>
            <label class="vtop-risk-ack"><input type="checkbox" id="vtop-risk-ack"> I understand and accept the risk for this run</label>
          </div>
          <div class="vtop-row">
            <button type="button" id="vtop-watch-start" class="vtop-btn vtop-btn-primary vtop-grow">Start watching</button>
            <button type="button" id="vtop-watch-stop" class="vtop-btn vtop-btn-danger" disabled>Stop</button>
          </div>
          <div id="vtop-watch-status" class="vtop-watch-status">Idle</div>
        </section>

        <section class="vtop-pane" data-pane="courses">
          <div class="vtop-row vtop-wrap">
            <button type="button" id="vtop-run-selected" class="vtop-btn vtop-btn-primary">Run selected</button>
            <button type="button" id="vtop-whole-run" class="vtop-btn vtop-btn-secondary">Run all</button>
            <button type="button" id="vtop-scan-btn" class="vtop-btn vtop-btn-ghost">Scan table</button>
            <button type="button" id="vtop-sel-all" class="vtop-btn vtop-btn-ghost">All</button>
            <button type="button" id="vtop-sel-none" class="vtop-btn vtop-btn-ghost">None</button>
            <button type="button" id="vtop-stop-btn" class="vtop-btn vtop-btn-danger" disabled>Stop</button>
          </div>
          <div id="vtop-subject-list" class="vtop-subject-list"></div>
        </section>

        <section class="vtop-pane" data-pane="settings">
          <div class="vtop-group">
            <div class="vtop-group-title">Watcher</div>
            <label class="vtop-setting">
              <span>Method</span>
              <select id="vtop-watch-method">
                <option value="modify-grab">Modify (safe: keeps your seat)</option>
                <option value="modify-then-drop">Peek Modify, then Drop &amp; Add (risky)</option>
                <option value="drop-cycle">Drop &amp; check — co-requisite courses (risky)</option>
              </select>
            </label>
            <label class="vtop-setting">
              <span>Check every (ms)</span>
              <input type="number" id="vtop-watch-interval" min="300" max="60000" step="100">
            </label>
            <label class="vtop-setting">
              <span>Drop &amp; check every (s, min 5)</span>
              <input type="number" id="vtop-watch-dropsec" min="5" max="900" step="1">
            </label>
            <label class="vtop-setting">
              <span>Keep upgrading to a higher priority</span>
              <input type="checkbox" id="vtop-watch-upgrade">
            </label>
            <label class="vtop-setting">
              <span>Sound alerts</span>
              <input type="checkbox" id="vtop-opt-sound">
            </label>
            <div class="vtop-setting">
              <span>Test sounds</span>
              <span class="vtop-row">
                <button type="button" class="vtop-btn vtop-btn-ghost vtop-btn-sm" data-sound="change">Change</button>
                <button type="button" class="vtop-btn vtop-btn-ghost vtop-btn-sm" data-sound="success">Success</button>
                <button type="button" class="vtop-btn vtop-btn-ghost vtop-btn-sm" data-sound="error">Error</button>
              </span>
            </div>
          </div>
          <div class="vtop-group">
            <div class="vtop-group-title">My Courses runs</div>
            <label class="vtop-setting">
              <span>Mode</span>
              <select id="vtop-opt-mode">
                <option value="auto">Auto (Lab / Modify)</option>
                <option value="pick-only">Pick only</option>
              </select>
            </label>
            <label class="vtop-setting">
              <span>Retry poll (ms)</span>
              <input type="number" id="vtop-opt-poll" min="100" max="5000" step="50">
            </label>
            <label class="vtop-setting">
              <span>Max retries</span>
              <input type="number" id="vtop-opt-retries" min="1" max="100" step="1">
            </label>
            <label class="vtop-setting">
              <span>Save seat reports (.txt)</span>
              <input type="checkbox" id="vtop-opt-savetxt">
            </label>
          </div>
        </section>

        <details id="vtop-log-wrap" class="vtop-log-wrap" open>
          <summary>Activity log</summary>
          <div id="vtop-auto-log"></div>
        </details>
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
    hud.querySelectorAll(".vtop-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchTab(tab.dataset.tab));
    });

    // Any click inside the panel unlocks audio for later alerts.
    hud.addEventListener("pointerdown", ensureAudio, true);

    const soundEl = document.getElementById("vtop-opt-sound");
    soundEl.checked = state.settings.soundOn !== false;
    soundEl.addEventListener("change", () => {
      state.settings.soundOn = soundEl.checked;
      persistConfig();
    });
    hud.querySelectorAll("[data-sound]").forEach((btn) => {
      btn.addEventListener("click", () => SOUND[btn.dataset.sound](true));
    });

    const wCourseEl = document.getElementById("vtop-watch-course");
    const wNewCodeEl = document.getElementById("vtop-watch-newcode");
    const wNewCatEl = document.getElementById("vtop-watch-newcat");
    const wSlotEl = document.getElementById("vtop-watch-slot");
    const wMethodEl = document.getElementById("vtop-watch-method");
    const wIntEl = document.getElementById("vtop-watch-interval");
    const wUpgradeEl = document.getElementById("vtop-watch-upgrade");
    const wDropSecEl = document.getElementById("vtop-watch-dropsec");
    const riskAckEl = document.getElementById("vtop-risk-ack");
    riskAckEl.addEventListener("change", () => setRiskAck(riskAckEl.checked));

    wNewCodeEl.value = state.watchConfig.newCourseCode || "";
    wNewCatEl.value = state.watchConfig.newCategory || "SPE";
    wSlotEl.value = state.watchConfig.slot || "";
    wMethodEl.value = state.watchConfig.method || "modify-grab";
    wIntEl.value = String(state.watchConfig.intervalMs || 1500);
    wUpgradeEl.checked = state.watchConfig.keepUpgrading !== false;
    wDropSecEl.value = String(state.watchConfig.dropCycleSec || 15);

    const syncWatchCfg = () => {
      state.watchConfig.courseCode = wCourseEl.value;
      state.watchConfig.newCourseCode = normUpper(wNewCodeEl.value);
      state.watchConfig.newCategory = wNewCatEl.value;
      state.watchConfig.slot = norm(wSlotEl.value);
      state.watchConfig.method = wMethodEl.value;
      state.watchConfig.intervalMs = Math.max(300, parseInt(wIntEl.value, 10) || 1500);
      state.watchConfig.keepUpgrading = wUpgradeEl.checked;
      state.watchConfig.dropCycleSec = Math.max(5, parseInt(wDropSecEl.value, 10) || 15);
      updateWatchNewCourseVisibility();
      updateControlsDisabled();
      persistConfig();
      renderFacultyOptions();
    };
    [wCourseEl, wNewCodeEl, wNewCatEl, wSlotEl, wMethodEl, wIntEl, wUpgradeEl, wDropSecEl].forEach((el) => {
      el.addEventListener("change", syncWatchCfg);
      el.addEventListener("input", syncWatchCfg);
    });

    // Picking a registered course fetches its faculties straight away.
    wCourseEl.addEventListener("change", () => {
      if (wCourseEl.value !== "__NEW__") fetchFacultiesForWatch();
    });
    wNewCodeEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        syncWatchCfg();
        fetchFacultiesForWatch();
      }
    });
    document.getElementById("vtop-watch-fetch").addEventListener("click", () => {
      syncWatchCfg();
      fetchFacultiesForWatch();
    });

    document.getElementById("vtop-watch-start").addEventListener("click", () => {
      syncWatchCfg();
      startWatcher();
    });
    document.getElementById("vtop-watch-stop").addEventListener("click", () => {
      state.watchConfig.active = null;
      persistConfig();
      updateControlsDisabled();
      if (!state.watching) {
        addLog("Auto-resume cancelled.", "warn");
        return;
      }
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
          ok
            ? `Scanned ${Object.keys(state.subjects).length} course(s) (${Object.keys(state.registeredMap).length} rows incl. labs) for ${state.studentId}.`
            : "Registered table not found.",
          ok ? "ok" : "warn"
        );
      }
    });

    document.getElementById("vtop-stop-btn").addEventListener("click", () => {
      state.watchConfig.active = null;
      persistConfig();
      if (!state.running && !state.watching) return;
      state.abortRequested = true;
      addLog("Stop requested — aborting...", "warn");
    });

    renderSubjectList();
    renderWatchCourseOptions();
    renderFacultyOptions();
    addLog(`Ready for student ${state.studentId}.`, "info");
  }

  // ---------- Async Wait & Sync Helpers ----------
  function checkAbort() {
    if (state.abortRequested && !state.critical) {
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
      if (state.abortRequested && !state.critical) {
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

  function findCategoryRadio(categoryValue) {
    const pw = getPageWrapper();
    if (!pw || !categoryValue) return null;
    const radios = Array.from(pw.querySelectorAll('input[name="registrationOption"]'));
    if (!categoryValue.startsWith("LABEL:")) {
      return radios.find((r) => r.value === categoryValue) || null;
    }
    const squash = (t) => normUpper(t).replace(/[^A-Z]/g, "");
    const want = squash(categoryValue.slice(6));
    const textOf = (r) => {
      const lbl = r.closest("label") || (r.id ? pw.querySelector(`label[for="${r.id}"]`) : null);
      return squash((lbl || r.parentElement || r).textContent || r.value);
    };
    return (
      radios.find((r) => textOf(r) === want) ||
      radios.find((r) => {
        const t = textOf(r);
        return t.length > 3 && (t.includes(want) || want.includes(t));
      }) ||
      null
    );
  }

  function categoryName(categoryValue) {
    return String(categoryValue || "").replace(/^LABEL:/, "") || "(unknown)";
  }

  // Before ANY drop: make sure the course's category can be opened on the Home page,
  // otherwise the course could be deleted with no way to add it back.
  async function verifyCategoryReachable(subject) {
    const cat = subject.categoryValue;
    state.verifiedCats = state.verifiedCats || new Set();
    if (cat && state.verifiedCats.has(cat)) return;
    let ok = false;
    if (cat) {
      await navigateToHomepage();
      ok = Boolean(findCategoryRadio(cat));
    }
    await navigateToModifyTable();
    if (!ok) {
      const err = new Error(
        `NOT dropping ${subject.courseCode}: category "${categoryName(cat)}" was not found on the Home page, so it could not be added back. Your seat is unchanged.`
      );
      err.fatal = true;
      throw err;
    }
    state.verifiedCats.add(cat);
  }

  async function selectCategoryAndProceed(categoryValue) {
    const pw = getPageWrapper();
    const radio = findCategoryRadio(categoryValue);
    if (!radio) {
      throw new Error(`Category "${categoryName(categoryValue)}" not found on Homepage`);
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

    await finishRegistration(subject);
  }

  // Course option (RGR...) + Register/Submit on an already-filled Course Selection form.
  async function finishRegistration(subject) {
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
    await verifyCategoryReachable(subject);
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
    const sw = await inspectAndHandleSwal(false);
    if (sw && /co-?requisite|not allowed to modify|delete and enroll/i.test(sw.text)) {
      markCoRequisite(orig.courseCode);
      const err = new Error(
        `${orig.courseCode} has a co-requisite lab — VTOP blocks Modify for it. Use Settings → Method → "Drop & check" (risky) to watch it.`
      );
      err.coreq = true;
      err.fatal = true;
      throw err;
    }
    if (sw && sw.isError) throw new Error(sw.text || "VTOP returned an error alert");
    await waitUntil(() => detectScreen() === "modify-edit", 25000, 40, "Modify Slot page");
  }

  // Courses VTOP refuses to Modify (theory + co-requisite lab), remembered per student.
  function markCoRequisite(code) {
    const all = state.watchConfig.coreq || (state.watchConfig.coreq = {});
    if (!all[code]) {
      all[code] = true;
      persistConfig();
    }
  }

  function isCoRequisite(code) {
    return Boolean(state.watchConfig.coreq && state.watchConfig.coreq[code]);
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
  // ---------- Priority Faculty Watcher ----------
  const MAX_PRIORITY = 5;

  function slotKey(slot) {
    return FFCS.splitSlots(slot).sort().join("+");
  }

  function sameSlot(a, b) {
    const ka = slotKey(a);
    return Boolean(ka) && ka === slotKey(b);
  }

  function facKey(name) {
    return normUpper(name).replace(/[^A-Z]/g, "");
  }

  function facultyMatches(a, b) {
    const ka = facKey(a);
    const kb = facKey(b);
    if (!ka || !kb) return false;
    return ka === kb || ka.includes(kb) || kb.includes(ka);
  }

  function venueKey(venue) {
    return normUpper(venue).replace(/[^A-Z0-9]/g, "");
  }

  // Same vendor/faculty can run several classes in one slot (e.g. ETHNUS in F2+TF2 at
  // AB3-513, AB3-608 ...); the venue tells them apart.
  function sameVenue(a, b) {
    return !venueKey(a) || !venueKey(b) || venueKey(a) === venueKey(b);
  }

  function optionKey(slot, faculty, venue = "") {
    return `${slotKey(slot)}|${facKey(faculty)}|${venueKey(venue)}`;
  }

  function courseBase(code) {
    return normUpper(code).replace(/[A-Z]$/, "");
  }

  function getWatchCourseCode() {
    const cfg = state.watchConfig;
    return cfg.courseCode === "__NEW__" ? normUpper(cfg.newCourseCode) : cfg.courseCode || "";
  }

  // Slots taken by every registered course except the watched one (and its paired lab/theory).
  function occupiedSlots(excludeCode) {
    const base = courseBase(excludeCode);
    const out = [];
    const reg = Object.values(state.registeredMap);
    if (reg.length) {
      for (const r of reg) {
        if (courseBase(r.courseCode) !== base) out.push({ code: r.label || r.courseCode, slot: r.slot });
      }
    } else {
      for (const s of Object.values(state.subjects)) {
        if (courseBase(s.courseCode) === base) continue;
        out.push({ code: s.courseCode, slot: s.slot });
        if (s.labCourseCode && s.labSlot) out.push({ code: s.labCourseCode, slot: s.labSlot });
      }
    }
    return out;
  }

  // Reads every slot row on the Course Selection or Modify Slot screen.
  function readSlotRows() {
    const out = { theory: [], lab: [] };
    const pw = getPageWrapper();
    if (!pw) return out;
    for (const tr of pw.querySelectorAll("tr")) {
      const cells = tr.querySelectorAll("td");
      if (cells.length < 4) continue;
      const slot = norm(cells[0].textContent);
      if (!FFCS.isSlotString(slot)) continue;
      const radio = tr.querySelector('input[type="radio"]');
      const row = {
        slot,
        venue: norm(cells[1].textContent),
        faculty: norm(cells[2].textContent),
        seats: norm(cells[3].textContent) || (radio && !radio.disabled ? "Available" : "Full"),
        radio,
        open: Boolean(radio && !radio.disabled),
        current: Boolean(radio && radio.checked),
        erpId: radio ? radio.getAttribute("data-parameter2") || "" : "",
        classId: radio ? radio.getAttribute("data-parameter4") || radio.value.replace(/^GEN\//i, "") : "",
      };
      (FFCS.isLabSlot(slot) ? out.lab : out.theory).push(row);
    }
    return out;
  }

  // Clicks a radio and waits for any AJAX it fires (e.g. VTOP loading the matching lab slots).
  async function clickAndSettle(radio, label) {
    const before = state.pageRenderSeq;
    radio.click();
    await sleep(160);
    if (isAjaxBusy() || state.pageRenderSeq !== before) {
      await waitUntil(() => !isAjaxBusy(), 15000, 40, label);
      await sleep(140);
    }
    return inspectAndHandleSwal(false);
  }

  function labSectionPresent() {
    const pw = getPageWrapper();
    if (!pw) return false;
    const flag = pw.querySelector("#labSlotVal");
    if (flag) return String(flag.value) === "1";
    return (
      readSlotRows().lab.length > 0 ||
      Boolean(
        pw.querySelector(
          '#regForm input[name="courseType"][value="LO"], #regForm input[name="courseType"][value="ELA"], #regForm input[name="courseType"][value="EOP"]'
        )
      )
    );
  }

  function slotFilterPasses(filter, slot) {
    const want = FFCS.splitSlots(filter);
    if (!want.length) return true;
    const have = FFCS.splitSlots(slot);
    return want.every((t) => have.includes(t));
  }

  function labKeySet(labs) {
    return labs.map((l) => optionKey(l.slot, l.faculty, l.venue)).sort().join(",");
  }

  // On the open selection screen: list every theory faculty and, by clicking each open
  // theory option (read-only, never submitted), the lab slots VTOP offers with it.
  async function collectFacultyOptions(slotFilter, quick = false) {
    const first = readSlotRows();
    const staticLabs = first.lab;
    const staticSig = labKeySet(staticLabs);
    const options = first.theory.map((r) => ({
      key: optionKey(r.slot, r.faculty, r.venue),
      slot: r.slot,
      venue: r.venue,
      faculty: r.faculty,
      erpId: r.erpId,
      seats: r.seats,
      open: r.open,
      current: r.current,
      labs: [],
      labsLoaded: false,
      note: "",
    }));

    for (const opt of options) {
      checkAbort();
      if (!slotFilterPasses(slotFilter, opt.slot)) continue;

      let labs = staticLabs;
      let fromClick = false;
      if (opt.open && !quick) {
        const live = readSlotRows().theory.find((r) => r.open && optionKey(r.slot, r.faculty, r.venue) === opt.key);
        if (live) {
          setWatchStatus(`Loading labs: ${opt.faculty} (${opt.slot})...`);
          const sw = await clickAndSettle(live.radio, `lab slots for ${opt.slot}`);
          if (sw && sw.isError) opt.note = sw.text;
          labs = readSlotRows().lab;
          fromClick = labKeySet(labs) !== staticSig;
        }
      }

      const own = labs.filter((l) => facultyMatches(l.faculty, opt.faculty));
      const chosen = own.length ? own : fromClick ? labs : [];
      opt.labs = chosen.map((l) => ({
        slot: l.slot,
        venue: l.venue,
        faculty: l.faculty,
        seats: l.seats,
        open: l.open,
      }));
      opt.labsLoaded = opt.open || chosen.length > 0;
    }
    return options;
  }

  async function fetchFacultiesForWatch() {
    if (state.running || state.watching) {
      addLog("Busy — stop the current run/watch before fetching faculties.", "warn");
      return;
    }
    const cfg = state.watchConfig;
    const code = getWatchCourseCode();
    if (!code) {
      addLog("Pick a course (or type a New Course Code) first.", "warn");
      return;
    }

    state.running = true;
    state.abortRequested = false;
    updateControlsDisabled();
    setBadge("Fetching", "running");
    setWatchStatus(`Fetching faculties for ${code}...`);
    addLog(`Fetching faculties + lab slots for ${code}...`, "info");

    try {
      await navigateToModifyTable();
      const reg = state.registeredMap[code];
      if (reg && isCoRequisite(code)) {
        if (cfg.method !== "drop-cycle" || !state.riskAck) {
          throw new Error(
            `${code} has a co-requisite lab; its faculty list is only visible after dropping it. Choose Settings → Method → "Drop & check" and tick the risk box to fetch it.`
          );
        }
        const cat = reg.categoryValue || state.subjects[code]?.categoryValue;
        const fb = captureSeat(code);
        let options = [];
        addLog(`Dropping ${code} briefly to read its faculty list (old seat: ${fb.faculty}, ${fb.slot}).`, "warn");
        state.critical = true;
        try {
          await dropForCycle(code);
          await openAddPageFor(code, cat);
          options = await collectFacultyOptions(cfg.slot, true);
          const back = await tryFillPriority([fb], Infinity, occupiedSlots(code));
          if (back) await finishRegistration({ courseCode: code, courseOption: "RGR" });
        } catch (e) {
          if (e.fatal) throw e;
          addLog(`Problem during the brief drop: ${e.message}`, "err");
        } finally {
          await navigateToModifyTable();
          if (!state.registeredMap[code] && !(await restoreSeat(code, fb, cat))) {
            addLog(`NOT REGISTERED in ${code}! Old seat was ${fb.faculty} (${fb.slot}). Register it manually now.`, "err");
          }
          state.critical = false;
        }
        cfg.fetched[code] = { at: Date.now(), source: "add-drop", options };
        persistConfig();
        addLog(`Found ${options.length} faculty option(s) for ${code} (labs are picked when a seat is grabbed).`, "ok");
        setWatchStatus(`Fetched ${options.length} option(s) for ${code}`);
        return;
      }
      if (reg) {
        await openModifyScreenForCourse({ courseCode: code, courseId: reg.courseId });
      } else {
        const cat = cfg.courseCode === "__NEW__" ? cfg.newCategory : state.subjects[code]?.categoryValue;
        if (!cat) throw new Error(`Category unknown for ${code}`);
        await navigateToHomepage();
        await selectCategoryAndProceed(cat);
        await openCourseSelection({ courseCode: code, courseId: "", categoryValue: cat });
      }

      const options = await collectFacultyOptions(cfg.slot);
      cfg.fetched[code] = { at: Date.now(), source: reg ? "modify" : "add", options };
      persistConfig();
      const withLabs = options.filter((o) => o.labs.length).length;
      addLog(
        `Found ${options.length} faculty option(s) for ${code}` + (withLabs ? ` (${withLabs} with lab slots).` : "."),
        options.length ? "ok" : "warn"
      );
      setWatchStatus(`Fetched ${options.length} option(s) for ${code}`);
    } catch (err) {
      if (err.isAbort) {
        addLog("Faculty fetch stopped.", "warn");
        setWatchStatus("Fetch stopped");
      } else {
        addLog(`Faculty fetch failed: ${err.message}`, "err");
        if (err.coreq) {
          addLog("VTOP only shows this course's faculties on the Add page, which needs the course dropped first.", "warn");
        }
        setWatchStatus(`Fetch failed: ${err.message}`);
      }
    } finally {
      state.running = false;
      state.abortRequested = false;
      try {
        await navigateToModifyTable(true);
      } catch (_) {}
      setBadge("Idle", "");
      updateControlsDisabled();
      renderSubjectList();
      renderFacultyOptions();
    }
  }

  function getPriorityMap(code) {
    const all = state.watchConfig.priorities;
    if (!all[code]) all[code] = {};
    return all[code];
  }

  function getLabPrefs(code) {
    const all = state.watchConfig.labPrefs;
    if (!all[code]) all[code] = {};
    return all[code];
  }

  function getForcedMap(code) {
    const all = state.watchConfig.forced || (state.watchConfig.forced = {});
    if (!all[code]) all[code] = {};
    return all[code];
  }

  function getOrderedPriorities(code) {
    const pm = state.watchConfig.priorities[code] || {};
    const prefs = state.watchConfig.labPrefs[code] || {};
    const forced = (state.watchConfig.forced || {})[code] || {};
    const out = [];
    for (let r = 1; r <= MAX_PRIORITY; r++) {
      if (pm[r]) {
        out.push({ rank: r, ...pm[r], labPref: prefs[pm[r].key] || "", forced: Boolean(forced[pm[r].key]) });
      }
    }
    return out;
  }

  // Clash info for one fetched option against the current timetable.
  function analyseOption(opt, occupied) {
    const theory = FFCS.findClashes(opt.slot, occupied);
    const labOcc = occupied.concat([{ code: "this theory", slot: opt.slot }]);
    const labs = opt.labs.map((lab) => ({ lab, clashes: FFCS.findClashes(lab.slot, labOcc) }));
    const allLabsClash = labs.length > 0 && labs.every((l) => l.clashes.length > 0);
    return { theory, labs, allLabsClash, clashes: theory.length > 0 || allLabsClash };
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderFacultyOptions() {
    const box = document.getElementById("vtop-fac-list");
    const summary = document.getElementById("vtop-fac-summary");
    if (!box || !summary) return;
    box.innerHTML = "";

    const code = getWatchCourseCode();
    const data = code ? state.watchConfig.fetched[code] : null;
    const queue = code ? getOrderedPriorities(code) : [];
    summary.textContent = queue.length
      ? "Queue: " +
        queue
          .map((q) => `P${q.rank} ${q.faculty} (${q.slot}${q.labPref ? " / " + q.labPref : ""})`)
          .join("  →  ")
      : "No priorities yet — pick P1…P5 on the faculties below.";

    if (!data) {
      box.appendChild(
        el(
          "div",
          "vtop-fac-empty",
          !code
            ? "Pick a course above."
            : isCoRequisite(code) && state.registeredMap[code]
            ? `${code} has a co-requisite lab, so VTOP won't open Modify for it. Its faculty list is only visible on the Add page after dropping the course.`
            : `Click "Fetch faculties" to load ${code}.`
        )
      );
      return;
    }

    const occupied = occupiedSlots(code);
    const pm = getPriorityMap(code);
    const prefs = getLabPrefs(code);
    const rankOfKey = {};
    for (const [r, v] of Object.entries(pm)) if (v) rankOfKey[v.key] = Number(r);
    const busy = state.running || state.watching;
    const courseHasLabs = data.options.some((o) => o.labs.length);

    const shown = data.options.filter((o) => slotFilterPasses(state.watchConfig.slot, o.slot));
    if (!shown.length) {
      box.appendChild(el("div", "vtop-fac-empty", "No faculty matches the slot filter."));
    }

    for (const opt of shown) {
      const info = analyseOption(opt, occupied);
      const forcedMap = getForcedMap(code);
      const isForced = Boolean(forcedMap[opt.key]);
      const locked = info.clashes && !isForced;
      const rank = rankOfKey[opt.key] || 0;

      const row = el("div", "vtop-fac-row");
      if (info.clashes) row.classList.add("clash");
      if (opt.current) row.classList.add("current");
      if (rank) row.classList.add("queued");

      // line 1: priority · name · seats
      const head = el("div", "vtop-fac-head");
      const sel = el("select", "vtop-fac-prio");
      sel.disabled = busy;
      sel.title = locked ? "Clashes with your timetable — tick Force to allow" : "Priority";
      sel.appendChild(new Option("—", ""));
      for (let r = 1; r <= MAX_PRIORITY; r++) {
        const o = new Option(`P${r}`, String(r));
        o.disabled = locked;
        sel.appendChild(o);
      }
      sel.value = rank ? String(rank) : "";
      sel.addEventListener("change", () => {
        for (const r of Object.keys(pm)) if (pm[r] && pm[r].key === opt.key) delete pm[r];
        const v = Number(sel.value);
        if (v) pm[v] = { key: opt.key, slot: opt.slot, faculty: opt.faculty, erpId: opt.erpId, venue: opt.venue || "" };
        persistConfig();
        renderFacultyOptions();
      });

      const name = el("span", "vtop-fac-name", opt.faculty || "(no name)");
      name.title = opt.faculty || "";
      const seats = el(
        "span",
        "vtop-fac-seats " + (opt.current ? "cur" : opt.open ? "open" : "full"),
        opt.current ? "Current" : opt.open ? `${opt.seats} left` : "Full"
      );
      head.append(sel, name, seats);
      row.appendChild(head);

      // line 2: theory slot + session
      const session = FFCS.sessionOf(opt.slot);
      const meta = el("div", "vtop-fac-meta");
      meta.append(el("span", "vtop-fac-slot", opt.slot), el("span", "vtop-fac-session", session));
      if (opt.venue) meta.append(el("span", "vtop-fac-venue", opt.venue));
      row.appendChild(meta);

      // line 3: labs
      if (info.labs.length) {
        const chips = el("div", "vtop-fac-labs");
        for (const { lab, clashes } of info.labs) {
          const chip = el(
            "span",
            "vtop-lab-chip " + (clashes.length ? "clash" : lab.open ? "ok" : "full"),
            `${lab.slot}${lab.open ? "" : " · full"}`
          );
          chip.title = clashes.length ? `Clashes with ${FFCS.formatClashes(clashes)}` : `${FFCS.sessionOf(lab.slot)} lab · ${lab.seats}`;
          if (clashes.length) chip.append(el("span", "vtop-chip-why", ` (${FFCS.formatClashes(clashes)})`));
          chips.appendChild(chip);
        }
        row.appendChild(chips);

        if (rank) {
          const labSel = el("select", "vtop-fac-labsel");
          labSel.disabled = busy;
          labSel.appendChild(new Option("Lab: any free, non-clashing", ""));
          for (const { lab, clashes } of info.labs) {
            const o = new Option(`Lab: only ${lab.slot}${clashes.length ? " (clashes)" : ""}`, lab.slot);
            o.disabled = clashes.length > 0 && !isForced;
            labSel.appendChild(o);
          }
          labSel.value = prefs[opt.key] || "";
          labSel.addEventListener("change", () => {
            if (labSel.value) prefs[opt.key] = labSel.value;
            else delete prefs[opt.key];
            persistConfig();
            renderFacultyOptions();
          });
          row.appendChild(labSel);
        }
      } else if (courseHasLabs && !opt.labsLoaded) {
        row.appendChild(el("div", "vtop-fac-note", "Labs hidden while theory is full — a free lab is picked when it opens."));
      }

      // clash warning + force toggle
      if (info.clashes) {
        const warn = el("div", "vtop-fac-clash");
        const why = info.theory.length
          ? `Theory clashes with ${FFCS.formatClashes(info.theory)}`
          : "Every lab slot clashes with your timetable";
        warn.append(el("span", "", `⚠ ${why}`));
        const force = el("label", "vtop-force");
        const cb = el("input");
        cb.type = "checkbox";
        cb.checked = isForced;
        cb.disabled = busy;
        cb.addEventListener("change", () => {
          if (cb.checked) forcedMap[opt.key] = true;
          else {
            delete forcedMap[opt.key];
            for (const r of Object.keys(pm)) if (pm[r] && pm[r].key === opt.key) delete pm[r];
          }
          persistConfig();
          renderFacultyOptions();
        });
        force.append(cb, document.createTextNode(" Force add"));
        warn.append(force);
        row.appendChild(warn);
      }
      if (opt.note) row.appendChild(el("div", "vtop-fac-note", `VTOP: ${opt.note}`));

      box.appendChild(row);
    }
  }

  // Rank (1..5) of the current registration in the queue; Infinity if registered
  // outside the queue; null if not registered.
  function rankOfRegistration(code, queue) {
    const reg = state.registeredMap[code];
    if (!reg) return null;
    const hit = queue.find(
      (q) =>
        sameSlot(q.slot, reg.slot) &&
        sameVenue(q.venue, reg.venue) &&
        (facultyMatches(q.faculty, reg.facultyName) ||
          (q.erpId && reg.erpId && normUpper(q.erpId) === normUpper(reg.erpId)))
    );
    return hit ? hit.rank : Infinity;
  }

  function pickLabFor(prio, theorySlot, theoryFaculty, occupied) {
    const labs = readSlotRows().lab.filter((l) => l.open && !l.current);
    const own = labs.filter((l) => facultyMatches(l.faculty, theoryFaculty));
    const pool = own.length ? own : labs;
    if (prio.labPref) {
      return pool.find((l) => sameSlot(l.slot, prio.labPref)) || null;
    }
    const occ = occupied.concat([{ code: "theory", slot: theorySlot }]);
    const free = pool.find((l) => !FFCS.findClashes(l.slot, occ).length);
    if (free) return free;
    // Force-added options may take a clashing lab when nothing else is open.
    return prio.forced ? pool[0] || null : null;
  }

  // Looks for the best open priority ranked above `belowRank` on the current screen and
  // fills its theory + lab radios (does not submit). Returns { prio, row, lab } or null.
  function prioTag(prio) {
    return prio.fallback ? "OLD SEAT" : `P${prio.rank}`;
  }

  async function tryFillPriority(queue, belowRank, occupied) {
    for (const prio of queue) {
      if (prio.rank >= belowRank) break;
      checkAbort();
      const row = readSlotRows().theory.find(
        (r) =>
          r.open &&
          !r.current &&
          sameSlot(r.slot, prio.slot) &&
          facultyMatches(r.faculty, prio.faculty) &&
          sameVenue(r.venue, prio.venue)
      );
      if (!row) continue;

      const clash = FFCS.findClashes(row.slot, occupied);
      if (clash.length && !prio.forced) {
        addLog(`${prioTag(prio)} ${row.faculty} is open but clashes (${FFCS.formatClashes(clash)}) — skipped.`, "warn");
        continue;
      }
      if (clash.length) {
        addLog(`${prioTag(prio)} clashes (${FFCS.formatClashes(clash)}) but was force-added — trying anyway.`, "warn");
      }

      addLog(`${prioTag(prio)} OPEN: ${row.faculty} (${row.slot}, ${row.seats})`, "ok");
      const sw = await clickAndSettle(row.radio, `${prioTag(prio)} theory`);
      if (sw && sw.isError) continue;

      let lab = null;
      if (labSectionPresent()) {
        lab = pickLabFor(prio, row.slot, row.faculty, occupied);
        if (!lab) {
          addLog(
            `${prioTag(prio)}: theory open but no free non-clashing lab${prio.labPref ? " in " + prio.labPref : ""} — trying next.`,
            "warn"
          );
          continue;
        }
        lab.radio.checked = true;
        lab.radio.dispatchEvent(new Event("click", { bubbles: true }));
        lab.radio.dispatchEvent(new Event("change", { bubbles: true }));
        addLog(`${prioTag(prio)}: lab ${lab.slot} (${lab.seats})`, "info");
      }
      return { prio, row, lab };
    }
    return null;
  }

  // Your current seat (theory + paired lab), used as a fallback before any drop.
  function captureSeat(code) {
    const reg = state.registeredMap[code];
    if (!reg) return null;
    const lab = Object.values(state.registeredMap).find(
      (r) => r !== reg && r.isLab && courseBase(r.courseCode) === courseBase(code)
    );
    return {
      rank: 99,
      key: optionKey(reg.slot, reg.facultyName, reg.venue),
      venue: reg.venue || "",
      slot: reg.slot,
      faculty: reg.facultyName,
      erpId: reg.erpId,
      labPref: lab ? lab.slot : "",
      forced: true,
      fallback: true,
    };
  }

  async function openAddPageFor(code, catValue) {
    await navigateToHomepage();
    await selectCategoryAndProceed(catValue);
    await openCourseSelection({ courseCode: code, courseId: "", categoryValue: catValue });
  }

  // Re-register a saved old seat right away. Returns true if the course is registered afterwards.
  async function restoreSeat(code, fb, catValue) {
    if (!fb || state.registeredMap[code]) return Boolean(state.registeredMap[code]);
    addLog(`FAIL-SAFE: re-registering old seat ${fb.faculty} (${fb.slot}${fb.labPref ? " / " + fb.labPref : ""})...`, "warn");
    try {
      await openAddPageFor(code, catValue);
      const back = await tryFillPriority([fb], Infinity, occupiedSlots(code));
      if (back) await finishRegistration({ courseCode: code, courseOption: "RGR" });
    } catch (e) {
      addLog(`Old seat restore attempt failed: ${e.message}`, "err");
    }
    await navigateToModifyTable();
    if (state.registeredMap[code]) {
      addLog(`FAIL-SAFE OK: back on ${state.registeredMap[code].facultyName} (${state.registeredMap[code].slot}).`, "warn");
      SOUND.change();
      return true;
    }
    addLog(`FAIL-SAFE: old seat not available right now — will keep trying it (and your priorities).`, "err");
    SOUND.error();
    return false;
  }

  // Drop a course for drop-based flows; stops cleanly if VTOP refuses (e.g. asks for an OTP).
  async function dropForCycle(code) {
    try {
      await deleteCourseAndHandleConfirm({ ...(state.subjects[code] || {}), ...state.registeredMap[code] });
    } catch (e) {
      if (state.registeredMap[code]) {
        const f = new Error(
          `Could not drop ${code} (${e.message}). VTOP may want an OTP for deletes — Drop & check can't run automatically. Your seat is unchanged.`
        );
        f.fatal = true;
        throw f;
      }
      throw e;
    }
  }

  function describeHolding(rank) {
    if (rank === null) return "not registered";
    if (rank === Infinity) return "holding a seat outside the queue";
    return `holding P${rank}`;
  }

  // Remembers the last seat list seen by the watcher so any change can beep.
  const seatWatch = { code: "", source: "", map: null };

  function noteSeatChanges(code, source) {
    const rows = readSlotRows();
    const map = new Map();
    for (const r of rows.theory) map.set(`${r.slot} · ${r.faculty} · ${r.venue}`, r.open ? r.seats : "Full");
    for (const r of rows.lab) map.set(`Lab ${r.slot} · ${r.faculty} · ${r.venue}`, r.open ? r.seats : "Full");

    const prev = seatWatch.code === code && seatWatch.source === source ? seatWatch.map : null;
    seatWatch.code = code;
    seatWatch.source = source;
    seatWatch.map = map;
    if (!prev) return;

    const changes = [];
    for (const [k, v] of map) {
      const old = prev.get(k);
      if (old === undefined) changes.push(`${k}: new (${v})`);
      else if (old !== v) changes.push(`${k}: ${old} → ${v}`);
    }
    for (const k of prev.keys()) if (!map.has(k)) changes.push(`${k}: gone`);
    if (!changes.length) return;

    SOUND.change();
    addLog(
      `Seat change: ${changes.slice(0, 4).join(" | ")}${changes.length > 4 ? ` (+${changes.length - 4} more)` : ""}`,
      "warn"
    );

    // Keep the faculty list on screen in sync with what VTOP shows now.
    const data = state.watchConfig.fetched[code];
    if (data) {
      for (const opt of data.options) {
        const r = rows.theory.find((x) => optionKey(x.slot, x.faculty, x.venue) === opt.key);
        if (r) {
          opt.seats = r.seats;
          opt.open = r.open;
          opt.current = r.current;
        }
      }
      persistConfig();
      renderFacultyOptions();
    }
  }

  function looksLoggedOut() {
    return (
      !getPageWrapper() ||
      !/AddDrop/i.test(location.pathname) ||
      Boolean(document.querySelector('input[type="password"]'))
    );
  }

  const MAX_CONSECUTIVE_ERRORS = 6;

  async function startWatcher() {
    if (state.running || state.watching) return;

    const cfg = state.watchConfig;
    const code = getWatchCourseCode();
    if (!code) {
      addLog("Pick a course (or type a New Course Code) to watch.", "warn");
      return;
    }
    const queue = getOrderedPriorities(code);
    if (!queue.length) {
      addLog(`Set at least one priority (P1–P5) for ${code} — fetch faculties first.`, "warn");
      return;
    }
    if (cfg.method === "drop-cycle" && !state.riskAck) {
      addLog('Drop & check is risky — tick "I understand and accept the risk" first.', "warn");
      return;
    }
    if (cfg.method === "drop-cycle") {
      addLog(
        `RISK: Drop & check deletes ${code} every cycle; your seat is open to others for a moment each time.`,
        "err"
      );
    }

    state.watching = true;
    state.abortRequested = false;
    state.activeCourseCode = code;
    cfg.active = { code, startedAt: Date.now() }; // lets the watcher resume after a page reload
    persistConfig();
    seatWatch.map = null;
    updateControlsDisabled();
    setBadge("Watching", "otp");
    renderSubjectList();
    renderFacultyOptions();

    const intervalMs = Math.max(300, cfg.intervalMs || 1500);
    const method = cfg.method;
    addLog(
      `Watching ${code} [${method}]: ` +
        queue
          .map((q) => `P${q.rank} ${q.faculty} (${q.slot}${q.labPref ? " / " + q.labPref : ""})${q.forced ? " [forced]" : ""}`)
          .join(", "),
      "info"
    );

    let checkCount = 0;
    let onAddPage = false;
    let consecutiveErrors = 0;
    let keepActive = false; // true when we stop because of logout, so a reload can resume
    const ts = () => new Date().toLocaleTimeString("en-GB", { hour12: false });

    const openAddPage = async (catValue) => {
      await navigateToHomepage();
      await selectCategoryAndProceed(catValue);
      await openCourseSelection({ courseCode: code, courseId: "", categoryValue: catValue });
    };

    const reportGrab = (before) => {
      const got = rankOfRegistration(code, queue);
      const reg = state.registeredMap[code];
      if (got !== null && got !== before && reg) {
        addLog(`GOT ${got === Infinity ? "a seat" : "P" + got}: ${code} -> ${reg.slot} / ${reg.facultyName}`, "ok");
        state.runStatus[code] = "done";
        SOUND.success();
        seatWatch.map = null;
      }
    };

    try {
      await navigateToModifyTable();
      const catValue =
        state.registeredMap[code]?.categoryValue ||
        state.subjects[code]?.categoryValue ||
        (cfg.courseCode === "__NEW__" ? cfg.newCategory : "");

      const captureFallback = () => captureSeat(code);
      const restoreOldSeat = () => restoreSeat(code, cfg.active && cfg.active.fallback, catValue);

      while (true) {
        checkAbort();
        checkCount++;
        try {
          const occupied = occupiedSlots(code);
          const rank = rankOfRegistration(code, queue);
          if (rank !== null && cfg.active && cfg.active.fallback) {
            cfg.active.fallback = null; // registered again: fallback no longer needed
            persistConfig();
          }
          const fallback = rank === null && cfg.active ? cfg.active.fallback : null;

          if (rank === 1) {
            addLog(`${code}: holding P1 — watcher done.`, "ok");
            setWatchStatus("Holding P1 — done!");
            break;
          }
          if (rank !== null && rank !== Infinity && !cfg.keepUpgrading) {
            addLog(`${code}: holding P${rank}; "Keep upgrading" is off — stopping.`, "ok");
            setWatchStatus(`Holding P${rank} — stopped`);
            break;
          }

          if (rank === null) {
            // Not registered: poll the Add (Course Selection) page.
            if (!catValue) {
              const e = new Error(`Category unknown for ${code}`);
              e.fatal = true;
              throw e;
            }
            if (!onAddPage) {
              await openAddPage(catValue);
              onAddPage = true;
            }
            noteSeatChanges(code, "add");
            const snap = scrapeCourseSelectionSeats();
            exportCourseSeatsTxt({ courseCode: code, categoryValue: catValue }, "Priority Watcher (Add Page)", snap.theory, snap.lab, true);

            const addQueue = fallback ? queue.concat([fallback]) : queue;
            const hit = await tryFillPriority(addQueue, Infinity, occupied);
            if (hit) {
              setWatchStatus(`Registering ${prioTag(hit.prio)}...`);
              try {
                await finishRegistration({ courseCode: code, courseOption: "RGR" });
              } catch (e) {
                if (e.isAbort) throw e;
                addLog(`${prioTag(hit.prio)} registration failed: ${e.message}`, "err");
              }
              onAddPage = false;
              await navigateToModifyTable();
              if (!state.registeredMap[code] && fallback && !hit.prio.fallback) await restoreOldSeat();
              reportGrab(null);
              consecutiveErrors = 0;
              continue;
            }

            setWatchStatus(`#${checkCount} · no priority open yet · ${ts()}`);
            consecutiveErrors = 0;
            await sleep(intervalMs);
            const backBtn = getPageWrapper()?.querySelector('button[onclick*="goBack"]');
            if (backBtn) {
              await waitForPageAction(() => backBtn.click(), "Watcher Go Back");
              await openCourseSelection({ courseCode: code, courseId: "", categoryValue: catValue });
            } else {
              onAddPage = false;
            }
            continue;
          }

            // Opt-in risky mode for co-requisite courses (VTOP blocks Modify for them):
          // drop -> read Add page -> take best open priority, else re-take old seat -> wait.
          if (method === "drop-cycle") {
            const fb = captureFallback();
            cfg.active.fallback = fb;
            persistConfig();
            const candidates = queue.filter((q) => q.rank < rank);
            setWatchStatus(`#${checkCount} · dropping for a check...`);
            state.critical = true; // Stop waits until we hold a seat again
            try {
              await navigateToModifyTable();
              await dropForCycle(code);
              await openAddPage(catValue);
              noteSeatChanges(code, "add");
              const snap = scrapeCourseSelectionSeats();
              exportCourseSeatsTxt({ courseCode: code, categoryValue: catValue }, "Drop & check (Add Page)", snap.theory, snap.lab, true);
              const hit = await tryFillPriority(candidates.concat([fb]), Infinity, occupied);
              if (hit) {
                try {
                  await finishRegistration({ courseCode: code, courseOption: "RGR" });
                } catch (e) {
                  addLog(`${prioTag(hit.prio)} registration failed: ${e.message}`, "err");
                }
              } else {
                addLog("Nothing open on the Add page, not even the old seat.", "err");
              }
              await navigateToModifyTable();
              if (!state.registeredMap[code]) await restoreOldSeat();
            } finally {
              state.critical = false;
              onAddPage = false;
            }
            reportGrab(rank);
            consecutiveErrors = 0;
            if (!state.registeredMap[code]) {
              // Emergency: no seat. Next loop polls the Add page at the fast interval for priorities + old seat.
              setWatchStatus("NOT REGISTERED — retrying old seat + priorities");
              continue;
            }
            const dropMs = Math.max(5, cfg.dropCycleSec || 15) * 1000;
            setWatchStatus(
              `#${checkCount} · ${describeHolding(rankOfRegistration(code, queue))} · next drop & check in ${dropMs / 1000}s · ${ts()}`
            );
            await sleep(dropMs);
            continue;
          }

          // Registered: peek the Modify screen for anything ranked above the current seat.
          onAddPage = false;
          const reg = state.registeredMap[code];
          await openModifyScreenForCourse({ courseCode: code, courseId: reg.courseId });
          noteSeatChanges(code, "modify");
          exportCourseSeatsTxt({ courseCode: code, categoryValue: catValue }, "Priority Watcher (Modify Peek)", scrapeModifySlotSeats(), [], true);

          const hit = await tryFillPriority(queue, rank, occupied);
          if (hit) {
            if (method === "modify-then-drop") {
              cfg.active.fallback = captureFallback();
              persistConfig();
              addLog(
                `Saved old seat as fail-safe: ${cfg.active.fallback.faculty} (${cfg.active.fallback.slot}${cfg.active.fallback.labPref ? " / " + cfg.active.fallback.labPref : ""}).`,
                "info"
              );
              addLog(`Dropping ${code} to take P${hit.prio.rank} via Add page...`, "warn");
              state.critical = true; // Stop waits until we hold a seat again
              try {
                await navigateToModifyTable();
                await deleteCourseAndHandleConfirm({ ...(state.subjects[code] || {}), ...state.registeredMap[code] });
                try {
                  await openAddPage(catValue);
                  const addHit = await tryFillPriority([hit.prio], Infinity, occupied);
                  if (addHit) await finishRegistration({ courseCode: code, courseOption: "RGR" });
                  else addLog(`P${hit.prio.rank} vanished after drop.`, "err");
                } catch (e) {
                  addLog(`P${hit.prio.rank} registration failed after drop: ${e.message}`, "err");
                }
                await navigateToModifyTable();
                if (!state.registeredMap[code]) await restoreOldSeat();
              } finally {
                state.critical = false;
              }
            } else {
              setWatchStatus(`Switching to P${hit.prio.rank} via Modify...`);
              try {
                await submitModifySlotForm(`Priority P${hit.prio.rank} ${code}`, hit.lab ? hit.lab.slot : "", hit.row.faculty);
              } catch (e) {
                if (e.isAbort) throw e;
                addLog(`P${hit.prio.rank} Modify update failed: ${e.message}`, "err");
              }
            }
            await navigateToModifyTable();
            reportGrab(rank);
            consecutiveErrors = 0;
            continue;
          }

          const watchingRange = rank === Infinity ? "all priorities" : `P1–P${rank - 1}`;
          setWatchStatus(`#${checkCount} · ${describeHolding(rank)} · watching ${watchingRange} · ${ts()}`);
          consecutiveErrors = 0;
          await sleep(intervalMs);
        } catch (err) {
          if (err.isAbort || err.fatal) throw err;
          if (looksLoggedOut()) {
            keepActive = true;
            const e = new Error("VTOP session ended — log in again; the watcher resumes on the Add/Drop page.");
            throw e;
          }
          consecutiveErrors++;
          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) throw err;
          const backoff = Math.min(20000, intervalMs * 2 ** consecutiveErrors);
          addLog(
            `Check failed (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS}): ${err.message} — retrying in ${Math.round(backoff / 1000)}s`,
            "warn"
          );
          setWatchStatus(`Retrying after error (${consecutiveErrors}/${MAX_CONSECUTIVE_ERRORS})...`);
          onAddPage = false;
          seatWatch.map = null;
          await sleep(backoff);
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
        SOUND.error();
      }
    } finally {
      state.watching = false;
      state.abortRequested = false;
      state.activeCourseCode = null;
      setRiskAck(false);
      if (!keepActive) {
        cfg.active = null;
        persistConfig();
      }
      if (detectScreen() === "modify-table") {
        scanRegisteredTable(true);
      }
      updateControlsDisabled();
      renderSubjectList();
      renderFacultyOptions();
    }
  }

  // If the page reloaded (or VTOP logged out and you logged back in) while a watcher
  // was running in the last 12 hours, start it again automatically.
  function maybeResumeWatcher() {
    const active = state.watchConfig.active;
    if (!active || !active.code) return;
    if (Date.now() - (active.startedAt || 0) > 12 * 60 * 60 * 1000) {
      state.watchConfig.active = null;
      persistConfig();
      return;
    }
    if (state.watchConfig.method === "drop-cycle") {
      const fb = active.fallback;
      state.watchConfig.active = null;
      persistConfig();
      if (!fb) {
        addLog("Page reloaded — Drop & check does not restart by itself. Tick the risk box and start again.", "warn");
        return;
      }
      addLog(`Page reloaded during Drop & check — checking you still hold ${active.code}...`, "warn");
      setTimeout(async () => {
        if (state.running || state.watching) return;
        state.running = true;
        updateControlsDisabled();
        try {
          await navigateToModifyTable();
          const cat = state.subjects[active.code]?.categoryValue || state.watchConfig.newCategory;
          if (!state.registeredMap[active.code] && !(await restoreSeat(active.code, fb, cat))) {
            addLog(`NOT REGISTERED in ${active.code}! Old seat was ${fb.faculty} (${fb.slot}). Register it manually now.`, "err");
          }
        } catch (e) {
          addLog(`Emergency restore failed: ${e.message}`, "err");
          SOUND.error();
        } finally {
          state.running = false;
          updateControlsDisabled();
        }
      }, 2000);
      return;
    }
    if (getWatchCourseCode() !== active.code || !getOrderedPriorities(active.code).length) return;
    addLog(`Page reloaded — resuming watcher for ${active.code} in 3s (click Stop to cancel).`, "warn");
    updateControlsDisabled();
    setTimeout(() => {
      if (!state.running && !state.watching && state.watchConfig.active) startWatcher();
    }, 3000);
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
  maybeResumeWatcher();
})();
