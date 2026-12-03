# VTOP Add/Drop Auto-Repick & Watcher Extension

A Manifest V3 Chrome/Edge extension for **VIT Chennai VTOP Add/Drop** (`https://vtopregcc.vit.ac.in/AddDrop/*`).

It injects a draggable floating control panel directly onto the VTOP Add/Drop page so any student can:
- **Scan** their live registered courses table (scoped per register number in `localStorage`).
- **Drop & Re-Pick** paired Theory + Lab courses back into their exact faculty, slot, and lab component.
- **Modify Swap** single-component courses (switches temporarily to another random faculty in the same slot and immediately switches back, falling back to Drop & Re-Pick if no other same-slot faculty is available).
- **Export Seat Availability (`.txt`)** for every visited course directly to your `Downloads` folder (`<COURSECODE>_seats.txt`).
- **Keep an Eye On (Faculty Watcher)** a registered or brand-new unregistered course and auto-grab it as soon as a seat opens.

---

## Installation (Chrome / Edge)

1. Clone or download this folder (`vtop-adddrop-extension`).
2. Open `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `vtop-adddrop-extension` folder.
5. Log in to `https://vtopregcc.vit.ac.in/AddDrop/checkRegistration`. The floating **VTOP Add/Drop** panel will appear in the bottom-right corner.

> **Note:** After editing any file in this folder, click the **Reload** icon on the extension card in `chrome://extensions` / `edge://extensions` and refresh the VTOP tab.

---

## How to Use Each Feature

### 1. `Scan Table` (Load Your Courses)
- Go to **View / Modify** in VTOP (or click **Scan Table** in the panel from any Add/Drop page).
- The extension reads your student ID from the top banner (`.top-info`) and scans your live **Modify Slot/Delete - Registered Course(s)** table.
- Theory (`*L`) and paired Lab (`*P`, `LO`) courses are automatically paired into one card (`Drop+Lab`). Standalone courses (`TH`, `OC`, `SS`) are marked `Modify`.
- Each student's scanned courses and settings are saved separately in `localStorage` (`vtop_adddrop_snapshot_v4_<REGNO>` and `vtop_adddrop_config_v4_<REGNO>`).

### 2. Single-Course & Batch Runs
- **Per-card primary button (`Drop & Pick` or `Modify Swap`)**: Tests that single course immediately.
  - **`Drop & Pick`** (Theory + Lab courses): Deletes the course (`Yes` on confirmation) → goes to **Home** → selects the course's **Category** → finds the course across pages → selects the exact **Theory** radio (`classnbr1`) → waits for corresponding **Lab** slots → selects the exact **Lab** radio (`classnbr2`) → selects **Course Option** (`RGR` / Regular) → clicks **Register** (or **Submit**) → verifies on **View / Modify**.
  - **`Modify Swap`** (single-component courses without paired labs): Opens **Modify** → picks a random available faculty in the **same slot** → clicks **Update** → immediately re-opens **Modify** and switches back to your original faculty. If no other faculty is free in the same slot (and Delete is available), it automatically falls back to **Drop & Pick**.
- **`Pick Only` (per card or Mode dropdown)**: Skips the Delete step and runs only the Home → Category → Course Selection → Register flow (useful if a course was already dropped).
- **`Run Selected` / `Whole Run (All)`**:
  - Use checkboxes (or **All** / **None**) to choose a subset and click **Run Selected**, or click **Whole Run (All)** to run every scanned course sequentially.
  - Mode **Auto (Lab/Modify)** picks `Drop & Pick` or `Modify Swap` per course automatically.
- **`Poll (ms)` & `Max Retries`**: If a target slot temporarily shows `Full` after dropping, the script refreshes via `Go Back` → `Proceed` up to `Max Retries` times at `Poll (ms)` intervals.
- **`Stop`**: Immediately aborts the active run or watcher at the next check.

### 3. `Save Seats .txt` (Downloads Export)
- Enabled by default via the **Save Seats .txt** checkbox.
- Whenever the extension opens a **Course Selection** or **Modify Slot** screen, it scrapes every row's **Slot, Venue, Faculty, Seats Left / Full, and Class ID** and saves `<COURSECODE>_seats.txt` directly in your browser's **Downloads** folder (overwriting cleanly without duplicate `(1)`, `(2)` files).
- During **Keep an Eye On** polling, exports are deduplicated so a new `.txt` is written on the first check and whenever seat counts change.

### 4. `Keep an Eye On` (Faculty & Slot Watcher)
Expand **Keep an Eye On (Faculty Watcher)** (or click **Watch** on any course card to prefill it):

- **Watching an existing registered course**:
  1. Select the course in **Course**.
  2. Enter **Target Faculty** (any part of the faculty name or ERP ID, e.g. `PANKAJA` or `52866`) and/or **Target Slot** (optional, e.g. `B2+TB2`) and **Target Lab Slot** (optional, e.g. `L13+L14`).
  3. Choose **Watch Method**:
     - `Modify Peek -> Grab via Modify`: Keeps your current seat safe while polling **Modify**; switches immediately via `UpdateSlots` when the target opens.
     - `Modify Peek -> Drop & Add`: Keeps your current seat safe while polling **Modify**; drops your current course and registers the target faculty + lab as soon as a seat opens.
     - `Drop First -> Poll Add Page`: Drops the course right away (if still registered) and polls the **Course Selection** page (`Go Back` → `Proceed`) until the target faculty/slot appears.
  4. Set **Check Interval (ms)** (e.g. `1500`) and click **Start Watching**.

- **Watching a new (unregistered) course**:
  1. Select **`+ New / Unregistered Course...`** in **Course**.
  2. Enter **New Course Code** (e.g. `BCSE427L`) and pick its **Category** (`DC`, `SPE`, `OE`, etc.).
  3. Enter **Target Faculty** / **Target Slot** / **Target Lab Slot** (or leave Faculty & Slot blank to grab the first open seat).
  4. Click **Start Watching**. It polls the Add flow directly and adds the course to your table as soon as a seat is available.

### 5. Toolbar Popup
Click the extension icon in Chrome/Edge to open the popup (`popup.html`) and toggle/show the on-page panel (if closed with `×`) or trigger **Scan Registered Table**.

---

## Architecture & How to Modify

| File | Purpose |
| :--- | :--- |
| `manifest.json` | MV3 config (`tabs`, `downloads` permissions, `https://vtopregcc.vit.ac.in/AddDrop/*` content scripts, `background.js` service worker). |
| `runner.js` | Main-world engine (`"world": "MAIN"`) with access to page `jQuery`, `$.active`, SweetAlert dialogs, HUD UI, table scanner, Modify/Drop-Pick flows, seat scraper, and watcher. |
| `styles.css` | Floating HUD styles (`#vtop-auto-hud`). |
| `bridge.js` | Isolated-world relay forwarding popup actions to `runner.js` and download requests from `runner.js` to `background.js`. |
| `background.js` | MV3 service worker handling `chrome.downloads.download` for `.txt` seat exports. |
| `popup.html` / `popup.js` | Extension toolbar popup UI and tab message sender. |

### Common Customizations in `runner.js`
- **Add or adjust VTOP categories**: Edit `CATEGORY_MAP` at the top of `runner.js` (and the `<select id="vtop-watch-newcat">` options in `createHud()`).
- **Change course option mapping (e.g. Minor / Honors instead of Regular)**: Edit `COURSE_OPTION_MAP` or `courseOption` handling in `selectTheoryLabAndRegister()`.
- **Change downloaded `.txt` filename or folder**: Update `const filename = ...` inside `exportCourseSeatsTxt()` (e.g. `` `VTOP_Seats/${subject.courseCode}_seats.txt` `` saves inside a `Downloads/VTOP_Seats/` subfolder).
- **Update DOM selectors if VTOP changes markup**:
  - `detectScreen()` — identifies which AJAX view is inside `#page-wrapper`.
  - `scanRegisteredTable()` — parses columns in **Modify Slot/Delete**.
  - `findTheoryRadio()` / `findLabRadio()` — matches `classnbr1` and `classnbr2` on Course Selection.
  - `parseModifyOptions()` / `submitModifySlotForm()` — matches `courseOption` / `courseOption3` radios on **Modify Slot**.
- **Verify syntax after edits**:
  ```bash
  node --check runner.js
  node --check bridge.js
  node --check background.js
  node --check popup.js
  ```
