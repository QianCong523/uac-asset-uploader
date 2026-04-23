const TAB_JOBS = new Map();

const DEFAULT_SETTINGS = {
  intervalMs: 600,
  inputWaitSeconds: 1.3,
  selectors: {
    videoSection:
      "section.video-section material-expansionpanel > div.panel.open, section.video-section material-expansionpanel > div.panel, section.video-section",
    addAssetButton:
      'div.actions material-button[navi-id="edit-media-button"], div.actions [navi-id="edit-media-button"], material-button[navi-id="edit-media-button"], material-button[aria-label*="修改媒体"], [aria-label*="Video"], [aria-label*="视频"], button[aria-label*="Asset"], button[aria-label*="素材"]',
    youtubeTab:
      'tab-button[aria-label*="YouTube"], [role="tab"][aria-label*="YouTube"], tab-button[aria-label*="搜索 YouTube"], [role="tab"][aria-label*="搜索 YouTube"]',
    youtubeInput:
      'youtube-search-tab material-input input.input-area, youtube-search-tab material-input input[type="text"], material-input.scan-input input.input-area, material-input input.input-area, input[aria-labelledby][type="text"], input[type="url"], input[placeholder*="YouTube"], input[aria-label*="YouTube"], textarea[placeholder*="YouTube"]',
    searchResultItem:
      'youtube-search-tab material-list-item[role="menuitem"], material-list-item[role="menuitem"] video-search-preview-item, material-list-item[role="menuitem"]',
    saveButton:
      'material-button[data-test-id="confirm-button"], [role="button"][data-test-id="confirm-button"], material-button.confirm-button[aria-label*="确认操作"], material-button[aria-label*="确认操作并关闭选择器"], material-button[aria-label*="保存"], [role="button"][aria-label*="保存"], button[aria-label*="Save"], button[aria-label*="保存"], button[jsname][aria-disabled]'
  }
};

chrome.runtime.onInstalled.addListener(async () => {
  const data = await chrome.storage.sync.get(["settings"]);
  if (!data.settings) {
    await chrome.storage.sync.set({ settings: DEFAULT_SETTINGS });
  }
  await configureSidePanelBehavior();
});

chrome.runtime.onStartup.addListener(() => {
  configureSidePanelBehavior().catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "START_BATCH") {
    handleStartBatch(message).then(sendResponse);
    return true;
  }

  if (message?.type === "STOP_BATCH") {
    handleStopBatch(message).then(sendResponse);
    return true;
  }

  if (message?.type === "GET_STATUS") {
    sendResponse(getStatus(message.tabId));
  }
});

async function handleStartBatch(message) {
  const tabId = message.tabId;
  const links = normalizeLinks(message.links || []);

  if (!tabId) {
    return { ok: false, error: "tabId 缺失" };
  }
  if (!links.length) {
    return { ok: false, error: "请至少输入 1 个有效 YouTube 链接" };
  }

  const settings = await getSettings();
  const job = {
    running: true,
    links,
    currentIndex: 0,
    autoSave: Boolean(message.autoSave),
    logs: [],
    startedAt: Date.now(),
    intervalMs: resolveIntervalMs(settings.intervalMs),
    inputWaitMs: resolveInputWaitMs(settings),
    selectors: settings.selectors
  };
  TAB_JOBS.set(tabId, job);

  runNext(tabId).catch((error) => {
    appendLog(tabId, `任务异常终止: ${error.message}`);
    stopJob(tabId);
  });

  return { ok: true };
}

async function handleStopBatch(message) {
  const tabId = message.tabId;
  if (!tabId) {
    return { ok: false, error: "tabId 缺失" };
  }
  stopJob(tabId);
  return { ok: true };
}

function stopJob(tabId) {
  const job = TAB_JOBS.get(tabId);
  if (!job) {
    return;
  }
  job.running = false;
  appendLog(tabId, "任务已停止");
}

async function runNext(tabId) {
  const job = TAB_JOBS.get(tabId);
  if (!job || !job.running) {
    return;
  }

  if (job.currentIndex >= job.links.length) {
    await finalizeBatch(tabId);
    return;
  }

  const link = job.links[job.currentIndex];
  appendLog(tabId, `开始处理第 ${job.currentIndex + 1}/${job.links.length} 条: ${link}`);

  try {
    const result = await processLinkOnTab(tabId, {
      type: "PROCESS_LINK",
      link,
      openPicker: job.currentIndex === 0,
      inputWaitMs: job.inputWaitMs,
      selectors: job.selectors
    });

    if (result?.ok) {
      appendLog(tabId, `成功: ${link}${result?.warning ? `（${result.warning}）` : ""}`);
    } else {
      appendLog(tabId, `失败: ${result?.error || "未知错误"} (${link})`);
    }
  } catch (error) {
    appendLog(tabId, `通信失败: ${error.message} (${link})`);
  }

  job.currentIndex += 1;
  if (job.currentIndex < job.links.length) {
    await sleep(job.intervalMs);
  }
  return runNext(tabId);
}

async function finalizeBatch(tabId) {
  const job = TAB_JOBS.get(tabId);
  if (!job || !job.running) {
    return;
  }

  if (!job.autoSave) {
    appendLog(tabId, "所有链接已处理，已关闭自动保存，请手动点击保存");
    appendLog(tabId, `任务完成，共处理 ${job.links.length} 条`);
    job.running = false;
    return;
  }

  appendLog(tabId, "所有链接已处理，开始统一保存");
  try {
    const result = await processLinkOnTab(tabId, {
      type: "FINALIZE_SAVE",
      selectors: job.selectors
    });
    if (result?.ok) {
      appendLog(tabId, "统一保存成功");
    } else {
      appendLog(tabId, `统一保存失败: ${result?.error || "未知错误"}`);
    }
  } catch (error) {
    appendLog(tabId, `统一保存通信失败: ${error.message}`);
  }

  appendLog(tabId, `任务完成，共处理 ${job.links.length} 条`);
  job.running = false;
}

async function processLinkOnTab(tabId, payload) {
  await waitTabComplete(tabId, 7000);
  const tab = await chrome.tabs.get(tabId);
  if (!tab?.url?.startsWith("https://ads.google.com/")) {
    throw new Error("当前标签页不在 ads.google.com，任务已中断");
  }

  try {
    return await chrome.tabs.sendMessage(tabId, payload);
  } catch (error) {
    const message = String(error?.message || "");
    if (!message.includes("Receiving end does not exist")) {
      throw error;
    }

    // Fallback: inject content script and retry once.
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      files: ["content.js"]
    });
    await sleep(250);
    return await chrome.tabs.sendMessage(tabId, payload);
  }
}

async function waitTabComplete(tabId, timeoutMs) {
  const step = 200;
  let elapsed = 0;
  while (elapsed <= timeoutMs) {
    const tab = await chrome.tabs.get(tabId);
    if (tab?.status === "complete") {
      return true;
    }
    await sleep(step);
    elapsed += step;
  }
  return false;
}

function getStatus(tabId) {
  const job = TAB_JOBS.get(tabId);
  if (!job) {
    return {
      running: false,
      currentIndex: 0,
      total: 0,
      logs: []
    };
  }
  return {
    running: job.running,
    currentIndex: job.currentIndex,
    total: job.links.length,
    logs: job.logs.slice(-12)
  };
}

function appendLog(tabId, message) {
  const job = TAB_JOBS.get(tabId);
  if (!job) {
    return;
  }
  const ts = new Date().toLocaleTimeString();
  job.logs.push(`[${ts}] ${message}`);
}

async function getSettings() {
  const data = await chrome.storage.sync.get(["settings"]);
  if (!data.settings) {
    return DEFAULT_SETTINGS;
  }
  return {
    ...DEFAULT_SETTINGS,
    ...data.settings,
    selectors: {
      ...DEFAULT_SETTINGS.selectors,
      ...(data.settings.selectors || {})
    }
  };
}

function resolveIntervalMs(intervalMs) {
  const parsed = Number(intervalMs);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_SETTINGS.intervalMs;
  }
  return Math.max(100, parsed);
}

function resolveInputWaitMs(inputWaitMs) {
  const seconds = Number(inputWaitMs?.inputWaitSeconds);
  if (Number.isFinite(seconds)) {
    return Math.max(0, seconds * 1000);
  }

  // Backward compatibility for older stored settings in milliseconds.
  const legacyMs = Number(inputWaitMs?.inputWaitMs);
  if (Number.isFinite(legacyMs)) {
    return Math.max(0, legacyMs);
  }

  return DEFAULT_SETTINGS.inputWaitSeconds * 1000;
}

function normalizeLinks(rawLinks) {
  const parsed = rawLinks
    .flatMap((item) => item.split(/[\n,;]+/g))
    .map((s) => s.trim())
    .filter(Boolean);

  const allowedHosts = new Set(["www.youtube.com", "youtube.com", "youtu.be"]);
  return parsed.filter((link) => {
    try {
      const url = new URL(link);
      return allowedHosts.has(url.hostname);
    } catch (_) {
      return false;
    }
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function configureSidePanelBehavior() {
  if (!chrome.sidePanel?.setPanelBehavior) {
    return;
  }
  await chrome.sidePanel.setPanelBehavior({
    openPanelOnActionClick: true
  });
}
