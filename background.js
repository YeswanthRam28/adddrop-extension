chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.source !== "VTOP_EXT_BRIDGE") return false;

  if (msg.type === "DOWNLOAD_TXT") {
    const filename = (msg.filename || "vtop_seats.txt").replace(/[<>:"|?*]/g, "_");
    const content = typeof msg.content === "string" ? msg.content : "";
    const url = "data:text/plain;charset=utf-8," + encodeURIComponent(content);

    chrome.downloads.download(
      {
        url,
        filename,
        conflictAction: "overwrite",
        saveAs: false,
      },
      (downloadId) => {
        if (chrome.runtime.lastError) {
          sendResponse({ ok: false, error: chrome.runtime.lastError.message });
        } else {
          sendResponse({ ok: true, downloadId });
        }
      }
    );
    return true; // async response
  }

  return false;
});
