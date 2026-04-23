const intervalEl = document.getElementById("intervalMs");
const inputWaitEl = document.getElementById("inputWaitSeconds");
const videoSectionEl = document.getElementById("videoSection");
const addAssetButtonEl = document.getElementById("addAssetButton");
const youtubeTabEl = document.getElementById("youtubeTab");
const youtubeInputEl = document.getElementById("youtubeInput");
const searchResultItemEl = document.getElementById("searchResultItem");
const saveButtonEl = document.getElementById("saveButton");
const saveBtn = document.getElementById("saveBtn");
const msgEl = document.getElementById("msg");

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

init().catch((error) => {
  msgEl.textContent = `初始化失败: ${error.message}`;
});

async function init() {
  const data = await chrome.storage.sync.get(["settings"]);
  const settings = mergeSettings(data.settings || {});

  intervalEl.value = settings.intervalMs;
  inputWaitEl.value = settings.inputWaitSeconds;
  videoSectionEl.value = settings.selectors.videoSection;
  addAssetButtonEl.value = settings.selectors.addAssetButton;
  youtubeTabEl.value = settings.selectors.youtubeTab;
  youtubeInputEl.value = settings.selectors.youtubeInput;
  searchResultItemEl.value = settings.selectors.searchResultItem;
  saveButtonEl.value = settings.selectors.saveButton;

  saveBtn.addEventListener("click", onSave);
}

async function onSave() {
  const intervalMs = Number(intervalEl.value || DEFAULT_SETTINGS.intervalMs);
  const inputWaitSeconds = Number(inputWaitEl.value || DEFAULT_SETTINGS.inputWaitSeconds);
  const settings = {
    intervalMs: Number.isFinite(intervalMs)
      ? Math.min(5000, Math.max(100, intervalMs))
      : DEFAULT_SETTINGS.intervalMs,
    inputWaitSeconds: Number.isFinite(inputWaitSeconds)
      ? Math.min(10, Math.max(0, inputWaitSeconds))
      : DEFAULT_SETTINGS.inputWaitSeconds,
    selectors: {
      videoSection: videoSectionEl.value.trim(),
      addAssetButton: addAssetButtonEl.value.trim(),
      youtubeTab: youtubeTabEl.value.trim(),
      youtubeInput: youtubeInputEl.value.trim(),
      searchResultItem: searchResultItemEl.value.trim(),
      saveButton: saveButtonEl.value.trim()
    }
  };

  await chrome.storage.sync.set({ settings });
  msgEl.textContent = "保存成功";
}

function mergeSettings(userSettings) {
  let inputWaitSeconds = Number(userSettings.inputWaitSeconds);
  if (!Number.isFinite(inputWaitSeconds)) {
    const legacyMs = Number(userSettings.inputWaitMs);
    inputWaitSeconds = Number.isFinite(legacyMs)
      ? Math.max(0, legacyMs / 1000)
      : DEFAULT_SETTINGS.inputWaitSeconds;
  }

  return {
    ...DEFAULT_SETTINGS,
    ...userSettings,
    inputWaitSeconds,
    selectors: {
      ...DEFAULT_SETTINGS.selectors,
      ...(userSettings.selectors || {})
    }
  };
}
