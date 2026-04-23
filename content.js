if (!window.__ytBatchUploaderListenerBound) {
  window.__ytBatchUploaderListenerBound = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!shouldHandleMessageInThisFrame(message)) {
      return;
    }

    if (message?.type === "PROCESS_LINK") {
      processLink(
        message.link,
        message.selectors,
        Boolean(message.openPicker),
        message.inputWaitMs
      )
        .then((result) => sendResponse(result))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }

    if (message?.type === "FINALIZE_SAVE") {
      finalizeSave(message.selectors)
        .then((result) => sendResponse(result))
        .catch((error) => sendResponse({ ok: false, error: error.message }));
      return true;
    }
  });
}

async function processLink(link, selectors, openPicker, inputWaitMs) {
  let videoRoot = null;
  if (selectors.videoSection) {
    videoRoot = await waitElement(selectors.videoSection, 5000);
    if (!videoRoot) {
      videoRoot = findVideoRootHeuristic(selectors);
    }
  }

  if (openPicker) {
    const opened = await openMediaPicker(selectors, videoRoot);
    if (!opened) {
      return { ok: false, error: "未找到视频区域里的“修改媒体”按钮，请在 options 页调整选择器" };
    }
  }

  let youtubeTabReady = await ensureYoutubeTab(selectors.youtubeTab);
  if (!youtubeTabReady && !openPicker) {
    const reopened = await openMediaPicker(selectors, videoRoot);
    if (reopened) {
      youtubeTabReady = await ensureYoutubeTab(selectors.youtubeTab);
    }
  }
  if (!youtubeTabReady) {
    return { ok: false, error: "未找到“搜索 YouTube”标签，请在 options 页调整选择器" };
  }

  const input = await waitElement(selectors.youtubeInput, 7000);
  if (!input) {
    return { ok: false, error: "未找到 YouTube 链接输入框，请在 options 页调整选择器" };
  }
  const inputTarget = resolveInputTarget(input);
  const inputOk = await setInputValue(inputTarget, link);
  if (!inputOk) {
    return { ok: false, error: "命中了输入容器，但未找到可编辑 input 节点" };
  }
  await sleep(resolveInputWaitMs(inputWaitMs));

  const picked = await pickSearchResult(selectors.searchResultItem, inputTarget, link);
  if (!picked) {
    return { ok: false, error: "未找到可点击的 YouTube 搜索结果项，请在 options 页调整选择器" };
  }
  await sleep(150);

  return { ok: true };
}

function resolveInputWaitMs(inputWaitMs) {
  const parsed = Number(inputWaitMs);
  if (!Number.isFinite(parsed)) {
    return 1300;
  }
  return Math.max(0, parsed);
}

function shouldHandleMessageInThisFrame(message) {
  if (!message?.selectors) {
    return window === window.top;
  }

  const probeSelectors =
    message.type === "FINALIZE_SAVE"
      ? [message.selectors.saveButton, message.selectors.videoSection]
      : [
          message.selectors.videoSection,
          message.selectors.addAssetButton,
          message.selectors.youtubeTab,
          message.selectors.youtubeInput
        ];

  for (const selector of probeSelectors) {
    if (!selector) {
      continue;
    }
    if (queryAny(selector, document).length) {
      return true;
    }
  }

  return false;
}

function findVideoRootHeuristic(selectors) {
  const candidates = [
    ...queryAny("section.video-section", document),
    ...queryAny("material-expansionpanel > div.panel", document),
    ...queryAny("media-gallery.video-gallery", document)
  ];

  const unique = Array.from(new Set(candidates));
  if (!unique.length) {
    return null;
  }

  const addButtonSelector = selectors?.addAssetButton || '[navi-id="edit-media-button"]';
  const withButton = unique.filter((el) => queryAny(addButtonSelector, el).length > 0);
  if (withButton.length) {
    const hinted = withButton.find((el) => hasVideoHint(el));
    return hinted || withButton[0];
  }

  const hinted = unique.find((el) => hasVideoHint(el));
  return hinted || unique[0] || null;
}

function hasVideoHint(el) {
  if (!el) {
    return false;
  }
  if (queryAny(".video-gallery, img[alt*='YouTube'], [aria-label*='YouTube']", el).length) {
    return true;
  }
  const text = (el.textContent || "").toLowerCase();
  return text.includes("视频") || text.includes("video");
}

async function finalizeSave(selectors) {
  const saveButton = await waitClickableElement(selectors.saveButton, 7000);
  if (!saveButton) {
    return { ok: false, error: "未找到可点击的保存按钮，请在 options 页调整选择器" };
  }

  const clicked = clickElement(saveButton);
  if (!clicked) {
    return { ok: false, error: "保存按钮处于不可点击状态（可能还在加载）" };
  }
  await sleep(300);
  return { ok: true };
}

async function openMediaPicker(selectors, videoRoot) {
  const addAssetButton =
    findElement(selectors.addAssetButton, videoRoot) || findElement(selectors.addAssetButton);
  if (!addAssetButton) {
    return false;
  }

  const addClicked = clickElement(addAssetButton);
  if (!addClicked) {
    return false;
  }
  await sleep(250);
  return true;
}

async function pickSearchResult(selector, inputTarget, link) {
  if (!selector) {
    return false;
  }

  const videoId = extractYouTubeVideoId(link);
  let result = await waitSearchResult(selector, videoId, 9000);
  if (!result && inputTarget) {
    fireKeyEvent(inputTarget, "Enter");
    await sleep(800);
    result = await waitSearchResult(selector, videoId, 6000);
    if (!result) {
      return false;
    }
  }

  return clickElement(result);
}

async function waitSearchResult(selector, videoId, timeoutMs) {
  const step = 120;
  let elapsed = 0;
  while (elapsed <= timeoutMs) {
    const candidate = findBestSearchResult(selector, videoId);
    if (candidate) {
      return candidate;
    }
    await sleep(step);
    elapsed += step;
  }
  return null;
}

function findBestSearchResult(selector, videoId) {
  const candidates = findElements(selector).filter((el) => isVisible(el));
  if (!candidates.length) {
    return null;
  }

  let ordered = candidates;
  if (videoId) {
    const matched = candidates.filter((el) => resultMatchesVideoId(el, videoId));
    if (matched.length) {
      ordered = matched;
    }
  }

  const unselected = ordered.find((el) => !isResultSelected(el) && canClick(el));
  if (unselected) {
    return unselected;
  }

  return ordered.find((el) => canClick(el)) || null;
}

function resultMatchesVideoId(el, videoId) {
  if (!el || !videoId) {
    return false;
  }

  if (
    el.querySelector(
      `img[src*="/vi/${videoId}/"], img[src*="vi/${videoId}"], source[src*="${videoId}"], a[href*="${videoId}"]`
    )
  ) {
    return true;
  }

  const html = (el.innerHTML || "").toLowerCase();
  return html.includes(videoId.toLowerCase());
}

function isResultSelected(el) {
  if (!el) {
    return false;
  }

  if (el.getAttribute("aria-selected") === "true") {
    return true;
  }

  return (
    el.classList.contains("selected") ||
    el.classList.contains("active") ||
    Boolean(el.querySelector('[aria-selected="true"], .selected, .active'))
  );
}

async function ensureYoutubeTab(selector) {
  if (!selector) {
    return true;
  }

  const tab = await waitElement(selector, 5000);
  if (!tab) {
    return false;
  }

  const selected = tab.getAttribute("aria-selected") === "true" || tab.classList.contains("active");
  if (!selected) {
    clickElement(tab);
    await sleep(150);
  }

  return true;
}

function clickElement(el) {
  const target = resolveClickableTarget(el);
  if (!target || isElementDisabled(target)) {
    return false;
  }

  target.scrollIntoView({ block: "center", inline: "nearest" });
  target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  target.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  target.click();
  return true;
}

function resolveClickableTarget(el) {
  if (!el || !isVisible(el)) {
    return null;
  }

  const clickableSelector =
    'material-button, button, [role="button"], [navi-id], [tabindex]:not([tabindex="-1"])';

  if (el.matches(clickableSelector)) {
    return el;
  }

  const child = Array.from(el.querySelectorAll(clickableSelector)).find((node) =>
    isVisible(node)
  );
  return child || el;
}

function isElementDisabled(el) {
  if (!el) {
    return true;
  }
  if (el.hasAttribute("disabled")) {
    return true;
  }
  const ariaDisabled = el.getAttribute("aria-disabled");
  if (ariaDisabled === "true") {
    return true;
  }
  return el.classList.contains("disabled");
}

function findElement(selector, root = document) {
  if (!selector) {
    return null;
  }
  const nodes = queryAny(selector, root || document);
  for (const el of nodes) {
    if (el && isVisible(el)) {
      return el;
    }
  }
  return null;
}

function findElements(selector, root = document) {
  if (!selector) {
    return [];
  }
  return queryAny(selector, root || document);
}

function findClickableElement(selector, root = document) {
  if (!selector) {
    return null;
  }
  const nodes = queryAny(selector, root || document);
  for (const el of nodes) {
    if (!isVisible(el)) {
      continue;
    }
    const target = resolveClickableTarget(el);
    if (target && isVisible(target) && !isElementDisabled(target)) {
      return el;
    }
  }
  return null;
}

function queryAny(selectorList, root = document) {
  if (!selectorList) {
    return [];
  }
  const scope = root || document;
  const selectors = String(selectorList)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const results = [];
  for (const s of selectors) {
    try {
      results.push(...Array.from(scope.querySelectorAll(s)));
    } catch (_) {
      // Ignore invalid selector fragments and continue with others.
    }
  }
  return results;
}

async function waitElement(selector, timeoutMs, root = document) {
  const step = 120;
  let elapsed = 0;
  while (elapsed <= timeoutMs) {
    const el = findElement(selector, root);
    if (el) {
      return el;
    }
    await sleep(step);
    elapsed += step;
  }
  return null;
}

async function waitClickableElement(selector, timeoutMs, root = document) {
  const step = 120;
  let elapsed = 0;
  while (elapsed <= timeoutMs) {
    const el = findClickableElement(selector, root);
    if (el) {
      return el;
    }
    await sleep(step);
    elapsed += step;
  }
  return null;
}

async function setInputValue(input, value) {
  const target = input;
  if (!target) {
    return false;
  }

  target.focus();
  const cleared = await clearInputValue(target);
  if (!cleared) {
    return false;
  }

  for (const ch of value) {
    fireKeyEvent(target, ch);
    setNativeInputValue(target, `${target.value}${ch}`);
    target.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "insertText",
        data: ch
      })
    );
    await sleep(2);
  }

  fireKeyEvent(target, "Unidentified");
  target.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

async function clearInputValue(target) {
  for (let i = 0; i < 3; i += 1) {
    target.focus();

    if (typeof target.select === "function") {
      target.select();
    }
    if (typeof target.setSelectionRange === "function") {
      target.setSelectionRange(0, String(target.value || "").length);
    }

    fireKeyEvent(target, "a", { metaKey: true, ctrlKey: true });
    fireKeyEvent(target, "Backspace");
    setNativeInputValue(target, "");
    target.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "deleteContentBackward",
        data: null
      })
    );
    target.dispatchEvent(new Event("change", { bubbles: true }));

    if (!target.value) {
      return true;
    }
    await sleep(10);
  }
  return !target.value;
}

function resolveInputTarget(el) {
  if (!el || !isVisible(el)) {
    return null;
  }

  if (el.matches("input, textarea")) {
    return el;
  }

  const nested = Array.from(el.querySelectorAll("input, textarea")).find((node) => isVisible(node));
  return nested || null;
}

function setNativeInputValue(input, value) {
  const proto = Object.getPrototypeOf(input);
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  if (descriptor?.set) {
    descriptor.set.call(input, value);
  } else {
    input.value = value;
  }
}

function canClick(el) {
  const target = resolveClickableTarget(el);
  return Boolean(target && isVisible(target) && !isElementDisabled(target));
}

function extractYouTubeVideoId(rawLink) {
  if (!rawLink) {
    return "";
  }
  try {
    const url = new URL(rawLink);
    if (url.hostname === "youtu.be") {
      return url.pathname.replace("/", "").trim();
    }
    if (url.hostname.includes("youtube.com")) {
      if (url.searchParams.get("v")) {
        return url.searchParams.get("v");
      }
      const parts = url.pathname.split("/").filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === "embed" || p === "shorts");
      if (embedIdx >= 0 && parts[embedIdx + 1]) {
        return parts[embedIdx + 1];
      }
    }
  } catch (_) {
    return "";
  }
  return "";
}

function fireKeyEvent(target, key, extra = {}) {
  const init = { key, bubbles: true, composed: true, ...extra };
  target.dispatchEvent(new KeyboardEvent("keydown", init));
  target.dispatchEvent(new KeyboardEvent("keypress", init));
  target.dispatchEvent(new KeyboardEvent("keyup", init));
}

function isVisible(el) {
  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
