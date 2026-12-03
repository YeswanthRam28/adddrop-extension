document.addEventListener("DOMContentLoaded", () => {
  const statusEl = document.getElementById("status");
  const toggleBtn = document.getElementById("toggleBtn");
  const scanBtn = document.getElementById("scanBtn");

  function sendToActiveTab(type, cb) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id) {
        statusEl.textContent = "No active tab found.";
        return;
      }
      if (!tab.url || !tab.url.includes("vtopregcc.vit.ac.in/AddDrop")) {
        statusEl.textContent = "Navigate to vtopregcc.vit.ac.in/AddDrop/* first.";
        return;
      }
      chrome.tabs.sendMessage(tab.id, { source: "VTOP_EXT_POPUP", type }, (resp) => {
        if (chrome.runtime.lastError) {
          statusEl.textContent = "Reload the VTOP Add/Drop tab after installing the extension.";
          return;
        }
        if (cb) cb(resp);
      });
    });
  }

  sendToActiveTab("PING", (resp) => {
    statusEl.textContent = resp && resp.ok
      ? "Connected to VTOP Add/Drop page."
      : "Page bridge ready.";
  });

  toggleBtn.addEventListener("click", () => {
    sendToActiveTab("TOGGLE_HUD", () => {
      statusEl.textContent = "Toggled on-page panel.";
    });
  });

  scanBtn.addEventListener("click", () => {
    sendToActiveTab("SCAN_TABLE", () => {
      statusEl.textContent = "Triggered table scan.";
    });
  });
});
