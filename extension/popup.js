document.addEventListener("DOMContentLoaded", () => {
  const titleEl = document.getElementById("title");
  const urlEl = document.getElementById("url");
  const categoryEl = document.getElementById("category");
  const summaryEl = document.getElementById("summary");
  const statusEl = document.getElementById("status");
  const exportBtn = document.getElementById("exportBtn");

  if (typeof chrome !== "undefined" && chrome.tabs) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const active = tabs[0];
      if (active) {
        titleEl.value = active.title || "";
        urlEl.value = active.url || "";
      }
    });
  }

  exportBtn.addEventListener("click", () => {
    const payload = [
      {
        source_id: "browser-bookmark",
        category: categoryEl.value,
        credibility_tier: "community",
        title: titleEl.value.trim(),
        url: urlEl.value.trim(),
        summary: summaryEl.value.trim(),
      },
    ];
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `ai-radar-bookmark-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(downloadUrl);
    statusEl.textContent = "已导出！运行 ai-radar import-json <文件> 即可入库。";
  });
});
