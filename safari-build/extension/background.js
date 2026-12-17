/* global BiliFilter */
'use strict';

importScripts('shared.js');

const SF = self.BiliFilter;
const STORAGE_KEY = SF.STORAGE_KEY;
const VIDEO_SAMPLES_KEY = SF.VIDEO_SAMPLES_KEY;
const COMMENT_KEYWORDS_KEY = SF.COMMENT_KEYWORDS_KEY;
const DAILY_CLEANUP_ALARM = 'biliFilterDailyCleanup';
const DAILY_CLEANUP_MINUTES = 24 * 60;

// Serialize read-modify-write operations so concurrent messages cannot lose updates.
let operationQueue = Promise.resolve();

function enqueue(task) {
  const run = operationQueue.then(task, task);
  operationQueue = run.catch(() => {});
  return run;
}

async function readState(now) {
  const result = await chrome.storage.local.get([STORAGE_KEY, COMMENT_KEYWORDS_KEY]);
  const state = SF.normalizeState(result[STORAGE_KEY], now);
  // Keep a second copy of the comment block list. If the main state record is
  // ever lost or reset, the list is restored instead of silently emptying.
  const backup = SF.normalizeState(
    { commentKeywords: result[COMMENT_KEYWORDS_KEY] },
    now
  ).commentKeywords;
  if (backup.length > 0) {
    const keywords = state.commentKeywords.slice();
    const keys = new Set(keywords.map(SF.normalizeCommentKeyword));
    for (const keyword of backup) {
      const key = SF.normalizeCommentKeyword(keyword);
      if (!key || keys.has(key)) continue;
      keys.add(key);
      keywords.push(keyword);
      if (keywords.length >= SF.MAX_COMMENT_KEYWORDS) break;
    }
    state.commentKeywords = keywords;
  }
  return state;
}

async function readSampleStore(now, retentionDays) {
  const result = await chrome.storage.local.get(VIDEO_SAMPLES_KEY);
  return SF.normalizeSampleStore(result[VIDEO_SAMPLES_KEY], now, retentionDays);
}

async function writeState(state, sampleStore, now) {
  const normalized = SF.normalizeState(state, now);
  const payload = {
    [STORAGE_KEY]: normalized,
    [COMMENT_KEYWORDS_KEY]: normalized.commentKeywords
  };
  if (sampleStore !== undefined) {
    payload[VIDEO_SAMPLES_KEY] = SF.normalizeSampleStore(
      sampleStore,
      now,
      normalized.retentionDays
    );
  }
  await chrome.storage.local.set(payload);
  return normalized;
}

async function ensureInitialized() {
  const now = Date.now();
  const state = await readState(now);
  const result = await chrome.storage.local.get(VIDEO_SAMPLES_KEY);
  const sampleStore = SF.normalizeSampleStore(
    result[VIDEO_SAMPLES_KEY],
    now,
    state.retentionDays
  );
  state.comboProfile = SF.computeComboProfile(
    sampleStore,
    state.comboWindowDays,
    state.comboTopPercent,
    now,
    state.comboFormula,
    state.retentionDays,
    state.comboMinSamples
  );
  await chrome.storage.local.set({
    [STORAGE_KEY]: state,
    [VIDEO_SAMPLES_KEY]: sampleStore,
    [COMMENT_KEYWORDS_KEY]: state.commentKeywords
  });
}

async function cleanupExpiredData(now) {
  const timestamp = Number.isFinite(Number(now)) && Number(now) > 0 ? Number(now) : Date.now();
  return enqueue(async () => {
    const state = await readState(timestamp);
    const sampleStore = await readSampleStore(timestamp, state.retentionDays);
    state.comboProfile = SF.computeComboProfile(
      sampleStore,
      state.comboWindowDays,
      state.comboTopPercent,
      timestamp,
      state.comboFormula,
      state.retentionDays,
      state.comboMinSamples
    );
    return writeState(state, sampleStore, timestamp);
  });
}

function mutate(mutator) {
  return enqueue(async () => {
    const state = await readState();
    const result = mutator(state);
    const normalized = await writeState(state);
    return { state: normalized, result };
  });
}

function mutateWithComboProfile(mutator) {
  return enqueue(async () => {
    const now = Date.now();
    const state = await readState(now);
    const sampleStore = await readSampleStore(now, state.retentionDays);
    const result = mutator(state);
    state.comboProfile = SF.computeComboProfile(
      sampleStore,
      state.comboWindowDays,
      state.comboTopPercent,
      now,
      state.comboFormula,
      state.retentionDays,
      state.comboMinSamples
    );
    const normalized = await writeState(state, undefined, now);
    return { state: normalized, result };
  });
}

async function refreshComboProfile() {
  const now = Date.now();
  const state = await readState(now);
  const sampleStore = await readSampleStore(now, state.retentionDays);
  const previous = state.comboProfile;
  const next = SF.computeComboProfile(
    sampleStore,
    state.comboWindowDays,
    state.comboTopPercent,
    now,
    state.comboFormula,
    state.retentionDays,
    state.comboMinSamples
  );
  const unchanged = previous.formulaVersion === next.formulaVersion
    && previous.sampleCount === next.sampleCount
    && previous.minSamples === next.minSamples
    && previous.threshold === next.threshold
    && previous.ready === next.ready
    && previous.windowDays === next.windowDays
    && previous.windowStart === next.windowStart;
  if (unchanged) return SF.normalizeState(state, now);
  state.comboProfile = next;
  return writeState(state, undefined, now);
}

async function appendSamplesAndRefresh(samples, seenAt) {
  const now = Date.now();
  const state = await readState(now);
  const sampleStore = await readSampleStore(now, state.retentionDays);
  const result = SF.addVideoSamplesWithResult(
    sampleStore,
    samples,
    seenAt,
    now,
    state.retentionDays
  );
  const normalizedStore = SF.normalizeSampleStore(sampleStore, now, state.retentionDays);
  state.comboProfile = SF.computeComboProfile(
    normalizedStore,
    state.comboWindowDays,
    state.comboTopPercent,
    now,
    state.comboFormula,
    state.retentionDays,
    state.comboMinSamples
  );
  const normalized = await writeState(state, normalizedStore, now);
  return {
    accepted: result.accepted,
    duplicates: result.duplicates,
    state: normalized
  };
}

function isBilibiliTab(sender) {
  try {
    // sender.url is available for content-script messages even when the tab URL
    // itself is hidden (no "tabs" permission). Fall back to sender.tab.url.
    const rawUrl = sender.url || (sender.tab && sender.tab.url) || '';
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && (url.hostname === 'bilibili.com' || url.hostname.endsWith('.bilibili.com'));
  } catch (error) {
    return false;
  }
}

function isExtensionPage(sender) {
  try {
    if (!sender || sender.id !== chrome.runtime.id || typeof sender.url !== 'string') return false;
    // Safari uses safari-web-extension://<id>/ for extension pages, while
    // Chromium uses chrome-extension://<id>/. Compare against the URL that this
    // runtime reports instead of hard-coding a scheme.
    const senderUrl = new URL(sender.url);
    const extensionUrl = new URL(chrome.runtime.getURL(''));
    return senderUrl.protocol === extensionUrl.protocol && senderUrl.host === extensionUrl.host;
  } catch (error) {
    return false;
  }
}

async function handleMessage(message, sender) {
  if (!message || typeof message !== 'object') {
    throw new Error('无效的消息');
  }

  switch (message.type) {
    case 'getState': {
      const state = await enqueue(refreshComboProfile);
      return { ok: true, state };
    }

    case 'prepareVideoSampleExport': {
      if (!isExtensionPage(sender)) throw new Error('来源页面无效');
      const now = Date.now();
      const state = await enqueue(async () => {
        const current = await readState(now);
        const sampleStore = await readSampleStore(now, current.retentionDays);
        return writeState(current, sampleStore, now);
      });
      return { ok: true, state };
    }

    case 'clearVideoSamples': {
      if (!isExtensionPage(sender)) throw new Error('来源页面无效');
      const now = Date.now();
      const state = await enqueue(async () => {
        const current = await readState(now);
        const emptyStore = SF.normalizeSampleStore(null, now, current.retentionDays);
        current.comboProfile = SF.computeComboProfile(
          emptyStore,
          current.comboWindowDays,
          current.comboTopPercent,
          now,
          current.comboFormula,
          current.retentionDays,
          current.comboMinSamples
        );
        return writeState(current, emptyStore, now);
      });
      return { ok: true, state };
    }

    case 'setRetentionDays': {
      if (!isExtensionPage(sender)) throw new Error('来源页面无效');
      const value = Number(message.days);
      if (
        !Number.isFinite(value) ||
        value < SF.MIN_RETENTION_DAYS ||
        value > SF.MAX_RETENTION_DAYS
      ) {
        throw new Error('数据保留天数无效');
      }
      const now = Date.now();
      const { state } = await enqueue(async () => {
        const current = await readState(now);
        current.retentionDays = SF.clampRetentionDays(value);
        const normalizedCurrent = SF.normalizeState(current, now);
        const sampleStore = await readSampleStore(now, normalizedCurrent.retentionDays);
        normalizedCurrent.comboProfile = SF.computeComboProfile(
          sampleStore,
          normalizedCurrent.comboWindowDays,
          normalizedCurrent.comboTopPercent,
          now,
          normalizedCurrent.comboFormula,
          normalizedCurrent.retentionDays,
          normalizedCurrent.comboMinSamples
        );
        const normalized = await writeState(normalizedCurrent, sampleStore, now);
        return { state: normalized };
      });
      return { ok: true, state };
    }

    case 'setEnabled': {
      if (typeof message.enabled !== 'boolean') throw new Error('开关状态无效');
      const { state } = await mutate((draft) => {
        draft.enabled = message.enabled;
      });
      return { ok: true, state };
    }

    case 'setCommentEnabled': {
      if (typeof message.enabled !== 'boolean') throw new Error('评论屏蔽状态无效');
      const { state } = await mutate((draft) => {
        draft.commentEnabled = message.enabled;
      });
      return { ok: true, state };
    }

    case 'setCommentSubEnabled': {
      if (typeof message.enabled !== 'boolean') throw new Error('次级屏蔽状态无效');
      const { state } = await mutate((draft) => {
        draft.commentSubEnabled = message.enabled;
      });
      return { ok: true, state };
    }

    case 'setMinViewsEnabled': {
      if (typeof message.enabled !== 'boolean') throw new Error('播放量规则状态无效');
      const { state } = await mutate((draft) => {
        draft.minViewsEnabled = message.enabled;
      });
      return { ok: true, state };
    }

    case 'setBlockAllLive': {
      if (typeof message.enabled !== 'boolean') throw new Error('直播屏蔽状态无效');
      const { state } = await mutate((draft) => {
        draft.blockAllLive = message.enabled;
      });
      return { ok: true, state };
    }

    case 'setMinViews': {
      const value = Number(message.minViews);
      if (!Number.isFinite(value) || value < 1 || value > SF.MAX_VIEWS) {
        throw new Error('播放量阈值无效');
      }
      const { state } = await mutate((draft) => {
        draft.minViews = Math.round(value);
      });
      return { ok: true, state };
    }

    case 'setComboEnabled': {
      if (typeof message.enabled !== 'boolean') throw new Error('组合屏蔽状态无效');
      const { state } = await mutateWithComboProfile((draft) => {
        draft.comboEnabled = message.enabled;
      });
      return { ok: true, state };
    }

    case 'setComboTopPercent': {
      const value = Number(message.percent);
      if (
        !Number.isFinite(value) ||
        value < SF.MIN_COMBO_TOP_PERCENT ||
        value > SF.MAX_COMBO_TOP_PERCENT
      ) {
        throw new Error('组合屏蔽百分比无效');
      }
      const { state } = await mutateWithComboProfile((draft) => {
        draft.comboTopPercent = Math.round(value);
      });
      return { ok: true, state };
    }

    case 'setComboWindowDays': {
      const value = Number(message.days);
      if (
        !Number.isFinite(value) ||
        value < SF.MIN_COMBO_WINDOW_DAYS ||
        value > SF.MAX_COMBO_WINDOW_DAYS
      ) {
        throw new Error('历史数据窗口无效');
      }
      const { state } = await mutateWithComboProfile((draft) => {
        draft.comboWindowDays = Math.min(Math.round(value), draft.retentionDays);
      });
      return { ok: true, state };
    }

    case 'setComboMinSamples': {
      const value = Number(message.minSamples);
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error('启用门槛必须是不小于 0 的整数');
      }
      const { state } = await mutateWithComboProfile((draft) => {
        draft.comboMinSamples = value;
      });
      return { ok: true, state };
    }

    case 'setComboFormula': {
      const validation = SF.validateHeatFormula(message.formula);
      if (!validation.ok) throw new Error(validation.error);
      const { state } = await mutateWithComboProfile((draft) => {
        draft.comboFormula = validation.formula;
      });
      return { ok: true, state };
    }

    case 'addBlockedTag': {
      const tag = SF.cleanTag(message.tag);
      if (!SF.isPlausibleTypeLabel(tag)) throw new Error('类型名称无效');
      const { state, result } = await mutate((draft) => SF.addBlockedTag(draft, tag));
      if (!result.added) {
        const messages = {
          duplicate: '该类型已在屏蔽栏中',
          limit: '屏蔽栏已满',
          invalid: '类型名称无效',
          locked: '「视频」是内置类型，不能屏蔽'
        };
        return { ok: false, error: messages[result.reason] || '无法添加类型', state };
      }
      return { ok: true, state, tag: result.tag };
    }

    case 'removeBlockedTag': {
      const { state, result } = await mutate((draft) => SF.removeBlockedTag(draft, message.tag));
      return { ok: true, state, removed: result };
    }

    case 'clearLiveBlocking': {
      const { state, result } = await mutate((draft) => SF.clearLiveBlocking(draft));
      return { ok: true, state, removed: result };
    }

    case 'addCommentKeyword': {
      const keyword = SF.cleanCommentKeyword(message.keyword);
      if (!keyword) throw new Error('关键词或表情无效');
      const { state, result } = await mutate((draft) => SF.addCommentKeyword(draft, keyword));
      if (!result.added) {
        const messages = {
          duplicate: '该关键词或表情已在屏蔽栏中',
          limit: '评论屏蔽栏已满',
          invalid: '关键词或表情无效'
        };
        return { ok: false, error: messages[result.reason] || '无法添加关键词或表情', state };
      }
      return { ok: true, state, keyword: result.keyword };
    }

    case 'removeCommentKeyword': {
      const { state, result } = await mutate((draft) => SF.removeCommentKeyword(draft, message.keyword));
      return { ok: true, state, removed: result };
    }

    case 'clearCommentKeywords': {
      const { state } = await mutate((draft) => {
        draft.commentKeywords = [];
      });
      return { ok: true, state };
    }

    case 'clearLearned': {
      const { state } = await mutate((draft) => {
        draft.learned = {};
      });
      return { ok: true, state };
    }

    case 'learnTags': {
      if (!isBilibiliTab(sender)) throw new Error('来源页面无效');
      if (!Array.isArray(message.tags)) throw new Error('类型列表无效');
      const tags = message.tags.slice(0, 200);
      const { state, result } = await mutate((draft) => SF.recordLearnedTags(draft, tags, Date.now()));
      return { ok: true, accepted: result, learnedCount: Object.keys(state.learned).length };
    }

    case 'reportBlocked': {
      if (!isBilibiliTab(sender)) throw new Error('来源页面无效');
      const count = Number(message.count);
      if (!Number.isFinite(count) || count <= 0) throw new Error('屏蔽计数无效');
      const { state, result } = await mutate((draft) => SF.recordBlockedCount(
        draft,
        count,
        Date.now(),
        { byReason: message.byReason, byTag: message.byTag }
      ));
      return { ok: true, state, added: result };
    }

    case 'reportCommentBlocked': {
      if (!isBilibiliTab(sender)) throw new Error('来源页面无效');
      const count = Number(message.count);
      if (!Number.isFinite(count) || count <= 0) throw new Error('评论屏蔽计数无效');
      const { state, result } = await mutate((draft) => SF.recordCommentBlockedCount(
        draft,
        count,
        Date.now()
      ));
      return { ok: true, state, added: result };
    }

    case 'recordVideoSamples': {
      if (!isBilibiliTab(sender)) throw new Error('来源页面无效');
      if (!Array.isArray(message.samples)) throw new Error('视频样本无效');
      const seenNumber = Number(message.seenAt);
      const seenAt = Number.isFinite(seenNumber) && seenNumber > 0
        ? Math.floor(seenNumber)
        : Date.now();
      const samples = message.samples.slice(0, SF.MAX_VIDEO_SAMPLES_PER_MESSAGE);
      const { accepted, duplicates, state } = await enqueue(
        () => appendSamplesAndRefresh(samples, seenAt)
      );
      return { ok: true, accepted, duplicates, state };
    }

    case 'importVideoSamples': {
      if (!isExtensionPage(sender)) throw new Error('来源页面无效');
      if (!Array.isArray(message.samples)) throw new Error('视频样本无效');
      const seenNumber = Number(message.seenAt);
      if (!Number.isFinite(seenNumber) || seenNumber <= 0) throw new Error('导出时间无效');
      const samples = message.samples.slice(0, SF.MAX_VIDEO_SAMPLES_PER_MESSAGE);
      const { accepted, duplicates, state } = await enqueue(
        () => appendSamplesAndRefresh(samples, Math.floor(seenNumber))
      );
      return { ok: true, added: accepted, duplicates, state };
    }

    default:
      throw new Error('未知操作');
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then((response) => sendResponse(response))
    .catch((error) => {
      sendResponse({ ok: false, error: error && error.message ? error.message : String(error) });
    });
  return true;
});

async function ensureDailyCleanupAlarm() {
  if (!chrome.alarms || typeof chrome.alarms.create !== 'function' ||
      typeof chrome.alarms.get !== 'function') return;
  try {
    const alarm = await chrome.alarms.get(DAILY_CLEANUP_ALARM);
    if (!alarm) {
      await chrome.alarms.create(DAILY_CLEANUP_ALARM, { periodInMinutes: DAILY_CLEANUP_MINUTES });
    }
  } catch (error) {
    // Alarms are unavailable on some test/embedded runtimes; cleanup still
    // runs on startup/install and whenever the retention setting changes.
  }
}

chrome.runtime.onInstalled.addListener(() => {
  enqueue(ensureInitialized).catch((error) => console.error('B站过滤器初始化失败', error));
  ensureDailyCleanupAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  enqueue(ensureInitialized).catch((error) => console.error('B站过滤器初始化失败', error));
  ensureDailyCleanupAlarm();
});

if (chrome.alarms && chrome.alarms.onAlarm) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (!alarm || alarm.name !== DAILY_CLEANUP_ALARM) return;
    cleanupExpiredData(Date.now()).catch((error) => {
      console.error('B站过滤器定时清理失败', error);
    });
  });
}

ensureDailyCleanupAlarm();
