const linksEl = document.getElementById("links");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const clearBtn = document.getElementById("clearBtn");
const autoSaveToggleEl = document.getElementById("autoSaveToggle");
const statusEl = document.getElementById("status");
const statusDotEl = document.getElementById("statusDot");
const progressBadgeEl = document.getElementById("progressBadge");
const logsEl = document.getElementById("logs");

let activeTabId = null;
let statusTimer = null;

init().catch((error) => {
  setPanelState("error");
  setStatus(`初始化失败: ${error.message}`);
});

async function init() {
  const tab = await syncActiveTab();
  if (!tab) {
    throw new Error("找不到活动标签页");
  }

  const data = await chrome.storage.local.get(["lastLinks", "autoSaveEnabled"]);
  if (data.lastLinks) {
    linksEl.value = data.lastLinks;
  }
  autoSaveToggleEl.checked = Boolean(data.autoSaveEnabled);

  startBtn.addEventListener("click", onStart);
  stopBtn.addEventListener("click", onStop);
  clearBtn.addEventListener("click", onClear);
  autoSaveToggleEl.addEventListener("change", onAutoSaveToggleChange);

  chrome.tabs.onActivated.addListener(() => {
    refreshStatus(true).catch(() => {});
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (tabId === activeTabId && changeInfo.status === "complete") {
      refreshStatus(true).catch(() => {});
    }
  });

  await refreshStatus();
  statusTimer = setInterval(refreshStatus, 1200);
  window.addEventListener("unload", () => clearInterval(statusTimer));
}

async function onStart() {
  const tab = await syncActiveTab();
  if (!tab) {
    setPanelState("error");
    setStatus("找不到活动标签页");
    return;
  }

  if (!tab.url?.startsWith("https://ads.google.com/")) {
    setPanelState("error");
    setStatus("请先切换到 ads.google.com 页面");
    return;
  }

  const links = linksEl.value
    .split(/\n/g)
    .map((s) => s.trim())
    .filter(Boolean);

  const autoSave = Boolean(autoSaveToggleEl.checked);
  await chrome.storage.local.set({
    lastLinks: linksEl.value,
    autoSaveEnabled: autoSave
  });
  const result = await chrome.runtime.sendMessage({
    type: "START_BATCH",
    tabId: tab.id,
    links,
    autoSave
  });

  if (!result?.ok) {
    setPanelState("error");
    setStatus(`启动失败: ${result?.error || "未知错误"}`);
    return;
  }
  setPanelState("running");
  setStatus("任务已启动");
  await refreshStatus();
}

async function onStop() {
  const tab = await syncActiveTab(true);
  if (!tab) {
    setPanelState("error");
    setStatus("找不到活动标签页");
    return;
  }

  const result = await chrome.runtime.sendMessage({
    type: "STOP_BATCH",
    tabId: tab.id
  });
  if (!result?.ok) {
    setPanelState("error");
    setStatus(`停止失败: ${result?.error || "未知错误"}`);
    return;
  }
  setPanelState("idle");
  setStatus("任务已停止");
  await refreshStatus();
}

async function onClear() {
  linksEl.value = "";
  await chrome.storage.local.set({ lastLinks: "" });
  linksEl.focus();
  setStatus("输入框已清空");
}

async function onAutoSaveToggleChange() {
  await chrome.storage.local.set({
    autoSaveEnabled: Boolean(autoSaveToggleEl.checked)
  });
}

async function refreshStatus(silent = false) {
  const tab = await syncActiveTab(silent);
  if (!tab?.id) {
    setPanelState("error");
    setStatus("找不到活动标签页");
    progressBadgeEl.textContent = "0/0";
    logsEl.textContent = "";
    return;
  }

  const status = await chrome.runtime.sendMessage({
    type: "GET_STATUS",
    tabId: tab.id
  });

  if (!status) {
    return;
  }

  if (status.running) {
    setPanelState("running");
    setStatus(`运行中：${status.currentIndex}/${status.total}`);
  } else if (status.total > 0) {
    setPanelState("idle");
    setStatus(`空闲：最近任务 ${status.currentIndex}/${status.total}`);
  } else {
    setPanelState("idle");
    setStatus("状态：空闲");
  }

  progressBadgeEl.textContent = `${status.currentIndex || 0}/${status.total || 0}`;
  logsEl.textContent = (status.logs || []).join("\n");
}

async function syncActiveTab(silent = false) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      if (!silent) {
        setPanelState("error");
        setStatus("找不到活动标签页");
      }
      activeTabId = null;
      return null;
    }
    activeTabId = tab.id;
    return tab;
  } catch (_) {
    if (!silent) {
      setPanelState("error");
      setStatus("读取当前标签页失败");
    }
    activeTabId = null;
    return null;
  }
}

function setStatus(text) {
  statusEl.textContent = `状态：${text}`;
}

function setPanelState(state) {
  document.body.dataset.state = state;
  if (statusDotEl) {
    statusDotEl.dataset.state = state;
  }
}
