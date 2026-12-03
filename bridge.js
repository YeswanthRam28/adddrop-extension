// Isolated-world relay between popup/background and MAIN-world runner.js
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.source !== "VTOP_EXT_POPUP") return false;
  if (msg.type === "PING") {
    sendResponse({ ok: true });
    return false;
  }
  window.postMessage({ source: "VTOP_EXT_BRIDGE", type: msg.type }, "*");
  sendResponse({ ok: true });
  return false;
});

window.addEventListener("message", (ev) => {
  if (ev.source !== window || !ev.data || ev.data.source !== "VTOP_EXT_RUNNER") return;
  if (ev.data.type === "DOWNLOAD_TXT") {
    chrome.runtime.sendMessage(
      {
        source: "VTOP_EXT_BRIDGE",
        type: "DOWNLOAD_TXT",
        filename: ev.data.filename,
        content: ev.data.content,
      },
      (resp) => {
        window.postMessage(
          {
            source: "VTOP_EXT_BRIDGE",
            type: "DOWNLOAD_TXT_RESULT",
            requestId: ev.data.requestId,
            ok: Boolean(resp && resp.ok && !chrome.runtime.lastError),
            error:
              (chrome.runtime.lastError && chrome.runtime.lastError.message) ||
              (resp && resp.error) ||
              "",
            filename: ev.data.filename,
          },
          "*"
        );
      }
    );
  }
});
