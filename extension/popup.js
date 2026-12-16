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
        if (
          /^https:\/\/(?:[a-z0-9-]+\.)*(?:linkedin\.com|joinhandshake\.com)\//i.test(
            urlEl.value,
          )
        ) {
          categoryEl.value = "jobs";
          summaryEl.placeholder = "粘贴岗位技能要求，供职业中心匹配";
        }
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
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `ai-radar-bookmark-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(downloadUrl);
    statusEl.textContent =
      categoryEl.value === "jobs"
        ? "在 AI Radar 职业中心选择导入岗位并打开 JSON 文件。"
        : "已导出！运行 ai-radar import-json <文件> 即可入库。";
  });
});
