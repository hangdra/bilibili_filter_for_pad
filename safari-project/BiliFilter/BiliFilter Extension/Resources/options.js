/* global BiliFilter */
(function () {
  'use strict';

  const SF = globalThis.BiliFilter;
  const byId = (id) => document.getElementById(id);

  const els = {
    masterStatus: byId('masterStatus'),
    masterStatusText: byId('masterStatusText'),
    offBanner: byId('offBanner'),
    totalBlocked: byId('totalBlocked'),
    todayBlocked: byId('todayBlocked'),
    recentBlocked: byId('recentBlocked'),
    totalCommentBlocked: byId('totalCommentBlocked'),
    reasonCombo: byId('reasonCombo'),
    reasonType: byId('reasonType'),
    reasonViews: byId('reasonViews'),
    reasonOtherChip: byId('reasonOtherChip'),
    reasonOther: byId('reasonOther'),
    statsTagDetail: byId('statsTagDetail'),
    statsTagLabel: byId('statsTagLabel'),
    statsTagList: byId('statsTagList'),

    playbackPanel: byId('playbackPanel'),
    minViewsEnabled: byId('minViewsEnabled'),
    minViewsEnabledText: byId('minViewsEnabledText'),
    minViewsInput: byId('minViewsInput'),
    thresholdPreview: byId('thresholdPreview'),
    thresholdError: byId('thresholdError'),
    presetButtons: byId('presetButtons'),

    comboPanel: byId('comboPanel'),
    comboEnabled: byId('comboEnabled'),
    comboEnabledText: byId('comboEnabledText'),
    comboPercent: byId('comboPercent'),
    comboPercentValue: byId('comboPercentValue'),
    comboWindowDays: byId('comboWindowDays'),
    comboWindowValue: byId('comboWindowValue'),
    comboPreview: byId('comboPreview'),
    comboPreviewSub: byId('comboPreviewSub'),
    comboSampleWindow: byId('comboSampleWindow'),
    comboSampleCount: byId('comboSampleCount'),
    comboSampleProgress: byId('comboSampleProgress'),
    comboSampleBar: byId('comboSampleBar'),
    comboSampleHint: byId('comboSampleHint'),
    comboReferenceNote: byId('comboReferenceNote'),
    comboReferenceGrid: byId('comboReferenceGrid'),
    comboWindowMaxLabel: byId('comboWindowMaxLabel'),
    comboMinSamplesInput: byId('comboMinSamplesInput'),
    comboMinSamplesError: byId('comboMinSamplesError'),
    comboDailyBrowse: byId('comboDailyBrowse'),
    comboDailyBrowseTotal: byId('comboDailyBrowseTotal'),
    comboDailyBrowseList: byId('comboDailyBrowseList'),
    comboDailyBrowseEmpty: byId('comboDailyBrowseEmpty'),
    comboExport: byId('comboExport'),
    comboImport: byId('comboImport'),
    comboClear: byId('comboClear'),
    comboImportFile: byId('comboImportFile'),
    retentionDaysInput: byId('retentionDaysInput'),
    retentionSave: byId('retentionSave'),
    retentionHint: byId('retentionHint'),
    retentionError: byId('retentionError'),
    comboFormulaInput: byId('comboFormulaInput'),
    comboFormulaError: byId('comboFormulaError'),
    comboFormulaSave: byId('comboFormulaSave'),
    comboFormulaReset: byId('comboFormulaReset'),

    learnedCount: byId('learnedCount'),
    clearLearned: byId('clearLearned'),
    searchBox: byId('searchBox'),
    learnedSearch: byId('learnedSearch'),
    learnedPool: byId('learnedPool'),
    learnedEmpty: byId('learnedEmpty'),
    learnedNoResults: byId('learnedNoResults'),

    blockedCount: byId('blockedCount'),
    dropZone: byId('dropZone'),
    dropHint: byId('dropHint'),
    blockedList: byId('blockedList'),
    dropTail: byId('dropTail'),
    addTagForm: byId('addTagForm'),
    customTagInput: byId('customTagInput'),
    tagError: byId('tagError'),

    commentPanel: byId('commentPanel'),
    commentEnabled: byId('commentEnabled'),
    commentEnabledText: byId('commentEnabledText'),
    commentSubEnabled: byId('commentSubEnabled'),
    commentSubEnabledText: byId('commentSubEnabledText'),
    commentKeywordCount: byId('commentKeywordCount'),
    commentKeywordList: byId('commentKeywordList'),
    commentKeywordInput: byId('commentKeywordInput'),
    addCommentKeywordForm: byId('addCommentKeywordForm'),
    commentKeywordError: byId('commentKeywordError'),
    clearCommentKeywords: byId('clearCommentKeywords'),

    toast: byId('toast')
  };

  const ICONS = {
    grip: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="currentColor"><circle cx="5.2" cy="4" r="1.2"/><circle cx="10.8" cy="4" r="1.2"/><circle cx="5.2" cy="8" r="1.2"/><circle cx="10.8" cy="8" r="1.2"/><circle cx="5.2" cy="12" r="1.2"/><circle cx="10.8" cy="12" r="1.2"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3.2v9.6M3.2 8h9.6"/></svg>',
    close: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m4.2 4.2 7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>',
    check: '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="m3.2 8.4 3 3 6.6-6.8"/></svg>',
    lock: '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.2" y="7" width="9.6" height="6.6" rx="1.8"/><path d="M5.4 7V5.3a2.6 2.6 0 0 1 5.2 0V7"/></svg>'
  };

  let state = SF.normalizeState(null);
  let isDragging = false;
  let pendingTagRender = false;
  let dragDepth = 0;
  let thresholdTimer = 0;
  let thresholdPendingValue = null;
  let comboTimer = 0;
  let comboPendingValue = null;
  let comboWindowTimer = 0;
  let comboWindowPendingValue = null;
  let comboMinSamplesTimer = 0;
  let comboMinSamplesPendingValue = null;
  let formulaDirty = false;
  let formulaSaving = false;
  let importing = false;
  let retentionSaving = false;
  let toastTimer = 0;
  let renderedTagKey = '';
  let renderedCommentKey = '';
  let referenceSignature = '';
  let dailyBrowseStore = null;
  let dailyBrowseStoreLoaded = false;
  let dailyBrowseSignature = '';
  let dailyBrowseRefreshToken = 0;
  let commentBusy = false;
  let liveMenuOpen = false;
  let liveMenuCloseTimer = 0;

  // ---------------------------------------------------------------------------
  // Shared UI helpers
  // ---------------------------------------------------------------------------

  async function request(message) {
    let response;
    try {
      response = await chrome.runtime.sendMessage(message);
    } catch (error) {
      throw new Error('扩展后台暂时不可用，请重试');
    }
    if (!response || !response.ok) {
      throw new Error(response && response.error ? response.error : '操作失败，请重试');
    }
    return response;
  }

  function showToast(message, type) {
    const tone = type === 'error' ? 'toast--error' : (type === 'info' ? 'toast--info' : '');
    els.toast.className = 'toast is-visible' + (tone ? ' ' + tone : '');
    els.toast.textContent = message;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove('is-visible');
    }, 2600);
  }

  function setThresholdError(message) {
    els.thresholdError.textContent = message || '';
    els.thresholdError.hidden = !message;
  }

  function setTagError(message) {
    els.tagError.textContent = message || '';
    els.tagError.hidden = !message;
  }

  function setCommentKeywordError(message) {
    els.commentKeywordError.textContent = message || '';
    els.commentKeywordError.hidden = !message;
  }

  function setFormulaError(message) {
    els.comboFormulaError.textContent = message || '';
    els.comboFormulaError.hidden = !message;
  }

  function setComboMinSamplesError(message) {
    els.comboMinSamplesError.textContent = message || '';
    els.comboMinSamplesError.hidden = !message;
  }

  function setRetentionError(message) {
    els.retentionError.textContent = message || '';
    els.retentionError.hidden = !message;
  }

  // ---------------------------------------------------------------------------
  // Master status + playback threshold
  // ---------------------------------------------------------------------------

  function renderMaster() {
    els.masterStatus.classList.toggle('is-on', state.enabled);
    els.masterStatus.classList.toggle('is-off', !state.enabled);
    els.masterStatusText.textContent = state.enabled ? '屏蔽中' : '原版模式';
    els.offBanner.hidden = state.enabled;
  }

  function renderStats() {
    const stats = state.stats;
    const now = Date.now();
    els.totalBlocked.textContent = SF.formatNumber(stats.totalBlocked);
    els.todayBlocked.textContent = SF.formatNumber(SF.countTodayBlocks(stats, now));
    els.totalCommentBlocked.textContent = SF.formatNumber(stats.commentBlocked || 0);
    els.recentBlocked.textContent = SF.formatNumber(
      SF.countRecentBlocks(stats, now, SF.RECENT_BLOCK_DAYS)
    );

    const byReason = stats.byReason;
    const combo = Number(byReason.combo) || 0;
    const type = Number(byReason.type) || 0;
    const views = Number(byReason.views) || 0;
    els.reasonCombo.textContent = SF.formatNumber(combo);
    els.reasonType.textContent = SF.formatNumber(type);
    els.reasonViews.textContent = SF.formatNumber(views);
    const reasonTotal = combo + type + views;
    const other = Math.max(0, stats.totalBlocked - reasonTotal);
    els.reasonOtherChip.hidden = other <= 0;
    els.reasonOther.textContent = SF.formatNumber(other);

    const tagEntries = Object.entries(stats.byTag)
      .filter(([, count]) => Number.isFinite(count) && count > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'));
    if (tagEntries.length === 0) {
      els.statsTagDetail.hidden = true;
      els.statsTagDetail.title = '';
      els.statsTagList.replaceChildren();
      return;
    }

    const tagTotal = tagEntries.reduce((sum, [, count]) => sum + count, 0);
    const shown = tagEntries.slice(0, 8);
    const nodes = shown.map(([tag, count]) => {
      const chip = document.createElement('span');
      chip.className = 'tag-detail-chip';
      chip.textContent = tag + ' ×' + SF.formatNumber(count);
      return chip;
    });
    if (tagEntries.length > shown.length) {
      const more = document.createElement('span');
      more.className = 'tag-detail-more';
      more.textContent = '等 ' + tagEntries.length + ' 种';
      nodes.push(more);
    }
    els.statsTagLabel.textContent = '类型明细（合计 ' + SF.formatNumber(tagTotal) + ' 次）';
    els.statsTagList.replaceChildren(...nodes);
    els.statsTagDetail.title = tagEntries.map(([tag, count]) => tag + ' ' + SF.formatNumber(count)).join('、');
    els.statsTagDetail.hidden = false;
  }

  // ---------------------------------------------------------------------------
  // Combo rule (historical threshold)
  // ---------------------------------------------------------------------------

  function formatHeat(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return '0';
    if (number >= 1000) return SF.formatNumber(number);
    if (number >= 100) return number.toFixed(1);
    return number.toFixed(2);
  }

  function formatCompactViews(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return '—';
    const trim = (text) => text.replace(/\.0+$/, '');
    if (number >= 100000000) {
      const scaled = number / 100000000;
      return trim(scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2)) + '亿';
    }
    if (number >= 10000) {
      const scaled = number / 10000;
      if (scaled >= 100) return trim(scaled.toFixed(0)) + '万';
      return trim(scaled >= 10 ? scaled.toFixed(1) : scaled.toFixed(2)) + '万';
    }
    return SF.formatNumber(number);
  }

  function syncFormulaControl() {
    if (!formulaDirty) {
      els.comboFormulaInput.value = state.comboFormula;
      if (!els.comboFormulaError.hidden) setFormulaError('');
    }
  }

  async function saveComboFormula() {
    if (formulaSaving) return;
    const validation = SF.validateHeatFormula(els.comboFormulaInput.value);
    if (!validation.ok) {
      setFormulaError(validation.error);
      els.comboFormulaInput.focus();
      return;
    }

    formulaSaving = true;
    els.comboFormulaSave.disabled = true;
    setFormulaError('');
    try {
      const response = await request({ type: 'setComboFormula', formula: validation.formula });
      state = SF.normalizeState(response.state);
      formulaDirty = false;
      els.comboFormulaInput.value = state.comboFormula;
      syncComboControl();
      showToast('公式已验证并生效');
    } catch (error) {
      setFormulaError(error.message || '公式保存失败，请重试');
    } finally {
      formulaSaving = false;
      els.comboFormulaSave.disabled = false;
    }
  }

  function updateComboPercentLabel(percent) {
    const value = Math.min(
      SF.MAX_COMBO_TOP_PERCENT,
      Math.max(SF.MIN_COMBO_TOP_PERCENT, Math.round(Number(percent) || SF.DEFAULT_COMBO_TOP_PERCENT))
    );
    els.comboPercentValue.textContent = value + '%';
    els.comboPercent.style.setProperty('--fill', value + '%');
  }

  function getComboWindowMaxDays() {
    return state.retentionDays;
  }

  function updateComboWindowLabel(days) {
    const maxDays = getComboWindowMaxDays();
    const minDays = Math.min(SF.MIN_COMBO_WINDOW_DAYS, maxDays);
    const value = Math.min(
      maxDays,
      Math.max(minDays, Math.round(Number(days) || SF.DEFAULT_COMBO_WINDOW_DAYS))
    );
    els.comboWindowValue.textContent = value + ' 天';
    const span = maxDays - minDays;
    const fill = span > 0 ? ((value - minDays) / span) * 100 : 100;
    els.comboWindowDays.style.setProperty('--fill', fill.toFixed(2) + '%');
  }

  function currentDisplayedComboPercent() {
    return comboPendingValue !== null ? comboPendingValue : state.comboTopPercent;
  }

  function renderComboSamples() {
    const profile = state.comboProfile;
    const count = Math.max(0, Number(profile.sampleCount) || 0);
    const target = state.comboMinSamples;
    els.comboSampleWindow.textContent = String(state.comboWindowDays);
    els.comboSampleCount.textContent = SF.formatNumber(count) + ' / ' + SF.formatNumber(target);
    els.comboSampleCount.classList.toggle('is-ready', profile.ready);
    els.comboSampleProgress.classList.toggle('is-ready', profile.ready);
    els.comboSampleProgress.setAttribute('aria-valuemax', String(target));
    els.comboSampleProgress.setAttribute('aria-valuenow', String(Math.min(count, target)));
    const ratio = target > 0 ? count / target : (count > 0 ? 1 : 0);
    els.comboSampleBar.style.width = (Math.min(1, ratio) * 100).toFixed(1) + '%';
    if (profile.ready) {
      els.comboSampleHint.textContent = state.comboTopPercent >= SF.MAX_COMBO_TOP_PERCENT
        ? '样本已达标；滑块为 100%，组合屏蔽自身不隐藏。'
        : '样本已达标（门槛 ' + SF.formatNumber(target) + ' 条）；当前阈值热度 '
          + formatHeat(profile.threshold) + '。';
    } else if (target <= 0) {
      els.comboSampleHint.textContent = '门槛为 0 条；当前窗口还没有可用样本，记录到视频样本后即可计算阈值并生效。';
    } else {
      const remain = Math.max(0, target - count);
      els.comboSampleHint.textContent = '还差 ' + SF.formatNumber(remain) + ' 条；达到 '
        + SF.formatNumber(target) + ' 条后才启用组合屏蔽。';
    }
  }

  function renderComboSummary() {
    const percent = currentDisplayedComboPercent();
    const profile = state.comboProfile;
    if (!state.comboEnabled) {
      els.comboPreview.textContent = '组合屏蔽未启用';
      els.comboPreviewSub.textContent = '开启后才会按历史阈值筛选；历史样本仍会持续积累。';
      return;
    }
    if (percent >= SF.MAX_COMBO_TOP_PERCENT) {
      els.comboPreview.textContent = '100%：本规则不隐藏';
      els.comboPreviewSub.textContent = '组合屏蔽自身放行；播放量过滤和类型屏蔽仍独立生效。';
      return;
    }
    if (!profile.ready) {
      if (state.comboMinSamples <= 0) {
        els.comboPreview.textContent = '暂无可计算的历史样本，组合屏蔽暂不生效';
        els.comboPreviewSub.textContent = '近 ' + state.comboWindowDays
          + ' 天还没有可用样本；记录到视频样本后即可计算阈值。';
        return;
      }
      els.comboPreview.textContent = '样本不足，组合屏蔽暂不生效';
      const remain = Math.max(0, state.comboMinSamples - profile.sampleCount);
      els.comboPreviewSub.textContent = '近 ' + state.comboWindowDays + ' 天还需 '
        + SF.formatNumber(remain) + ' 条；其他独立规则不受影响。';
      return;
    }
    els.comboPreview.textContent = '只保留历史热度前 ' + percent + '% 的视频';
    els.comboPreviewSub.textContent = '全局阈值热度 ' + formatHeat(profile.threshold)
      + '；低于阈值的卡片会被组合屏蔽隐藏，其他规则仍独立判断。';
  }

  function renderComboReference() {
    const profile = state.comboProfile;
    const percent = state.comboTopPercent;
    const available = profile.ready;
    const allPass = available && percent >= SF.MAX_COMBO_TOP_PERCENT;
    const threshold = available && !allPass && Number.isFinite(profile.threshold)
      ? profile.threshold
      : null;
    let note;
    if (!available) {
      note = state.comboMinSamples > 0
        ? '样本达到 ' + SF.formatNumber(state.comboMinSamples) + ' 后显示'
        : '记录到样本后显示';
    } else if (allPass) {
      note = '当前为 100%，组合屏蔽自身不隐藏';
    } else {
      note = '当前阈值热度 ' + formatHeat(threshold) + ' · 保留历史热度前 ' + percent + '%';
    }

    const signature = JSON.stringify({
      available,
      allPass,
      percent,
      threshold,
      note,
      formula: state.comboFormula
    });
    if (signature === referenceSignature) return;
    referenceSignature = signature;
    els.comboReferenceNote.textContent = note;

    const tiles = SF.COMBO_REFERENCE_DAY_MARKS.map((days) => {
      const item = document.createElement('div');
      item.className = 'reference-item'
        + (available ? ' is-ready' : '')
        + (allPass ? ' is-free' : '');
      const age = document.createElement('span');
      age.className = 'reference-age';
      age.textContent = days + ' 天';
      const value = document.createElement('strong');
      value.className = 'reference-value';
      if (!available) {
        value.textContent = '—';
      } else if (allPass) {
        value.textContent = '全部';
      } else {
        const minViews = SF.findMinViewsForAge(state.comboFormula, threshold, days);
        value.textContent = minViews === null ? '—' : formatCompactViews(minViews);
        if (minViews !== null) {
          item.title = '发布约 ' + days + ' 天时，至少需要 ' + SF.formatNumber(minViews) + ' 播放量';
        }
      }
      item.append(age, value);
      return item;
    });
    els.comboReferenceGrid.replaceChildren(...tiles);
  }

  function formatDailyBrowseDate(dateKey) {
    const parts = String(dateKey).split('-');
    const month = Number(parts[1]);
    const day = Number(parts[2]);
    if (!Number.isFinite(month) || !Number.isFinite(day)) return dateKey;
    return month + '月' + day + '日';
  }

  function createDailyBrowseItem(entry, todayKey) {
    const item = document.createElement('div');
    item.className = 'daily-browse-item' + (entry.dateKey === todayKey ? ' is-today' : '');
    item.dataset.date = entry.dateKey;
    item.title = entry.dateKey + ' 浏览了 ' + SF.formatNumber(entry.count) + ' 个视频';

    const date = document.createElement('span');
    date.className = 'daily-browse-date';
    date.textContent = formatDailyBrowseDate(entry.dateKey);
    if (entry.dateKey === todayKey) {
      const badge = document.createElement('em');
      badge.className = 'daily-browse-today';
      badge.textContent = '今天';
      date.append(badge);
    }

    const value = document.createElement('div');
    value.className = 'daily-browse-value';
    const count = document.createElement('strong');
    count.textContent = SF.formatNumber(entry.count);
    const unit = document.createElement('span');
    unit.textContent = '个视频';
    value.append(count, unit);

    item.append(date, value);
    return item;
  }

  /**
   * Render one DIV per recent day that has data. The counts come straight from
   * the local history sample store, so they keep updating while Bilibili tabs
   * record new video cards.
   */
  function renderDailyBrowse(now) {
    if (!dailyBrowseStoreLoaded) return;
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const items = SF.getRecentDailyBrowseCounts(dailyBrowseStore, nowMs, SF.DAILY_BROWSE_DAYS);
    const todayKey = SF.localDateKey(nowMs);
    const signature = JSON.stringify([todayKey, items]);
    if (signature === dailyBrowseSignature) return;
    dailyBrowseSignature = signature;

    const total = items.reduce((sum, entry) => sum + entry.count, 0);
    els.comboDailyBrowseTotal.replaceChildren();
    if (items.length > 0) {
      const strong = document.createElement('strong');
      strong.textContent = SF.formatNumber(total);
      els.comboDailyBrowseTotal.append('共 ', strong, ' 个视频');
    }
    els.comboDailyBrowseTotal.hidden = items.length === 0;
    els.comboDailyBrowseList.replaceChildren(
      ...items.map((entry) => createDailyBrowseItem(entry, todayKey))
    );
    els.comboDailyBrowseList.hidden = items.length === 0;
    els.comboDailyBrowseEmpty.hidden = items.length > 0;
  }

  async function loadDailyBrowse() {
    const token = ++dailyBrowseRefreshToken;
    try {
      const result = await chrome.storage.local.get(SF.VIDEO_SAMPLES_KEY);
      if (token !== dailyBrowseRefreshToken) return;
      dailyBrowseStore = result[SF.VIDEO_SAMPLES_KEY] || null;
    } catch (error) {
      if (token !== dailyBrowseRefreshToken) return;
      dailyBrowseStore = null;
    }
    dailyBrowseStoreLoaded = true;
    dailyBrowseSignature = '';
    renderDailyBrowse();
  }

  function syncComboControl() {
    const maxWindowDays = getComboWindowMaxDays();
    els.comboWindowDays.max = String(maxWindowDays);
    els.comboMinSamplesInput.min = String(SF.MIN_COMBO_MIN_SAMPLES);
    els.comboMinSamplesInput.max = String(SF.MAX_COMBO_MIN_SAMPLES);
    if (els.comboWindowMaxLabel) els.comboWindowMaxLabel.textContent = maxWindowDays + ' 天';
    if (comboWindowPendingValue !== null && comboWindowPendingValue > maxWindowDays) {
      comboWindowPendingValue = maxWindowDays;
    }
    els.comboEnabled.checked = state.comboEnabled;
    els.comboEnabledText.textContent = state.comboEnabled
      ? (state.comboProfile.ready ? '已启用' : '样本不足')
      : '已关闭';
    els.comboPanel.classList.toggle('is-disabled', !state.comboEnabled);
    els.comboPanel.classList.toggle('is-warming', state.comboEnabled && !state.comboProfile.ready);
    els.comboPercent.disabled = !state.comboEnabled;
    els.comboWindowDays.disabled = !state.comboEnabled;
    renderComboSamples();
    if (comboPendingValue === null) {
      els.comboPercent.value = String(state.comboTopPercent);
      updateComboPercentLabel(state.comboTopPercent);
    }
    if (comboWindowPendingValue === null) {
      els.comboWindowDays.value = String(state.comboWindowDays);
      updateComboWindowLabel(state.comboWindowDays);
    }
    if (
      comboMinSamplesPendingValue === null
      && document.activeElement !== els.comboMinSamplesInput
    ) {
      els.comboMinSamplesInput.value = String(state.comboMinSamples);
    }
    renderComboSummary();
    renderComboReference();
  }

  async function saveComboPercent() {
    window.clearTimeout(comboTimer);
    comboTimer = 0;
    if (comboPendingValue === null) return;

    const value = comboPendingValue;
    if (value === state.comboTopPercent) {
      comboPendingValue = null;
      syncComboControl();
      return;
    }

    try {
      const response = await request({ type: 'setComboTopPercent', percent: value });
      state = SF.normalizeState(response.state);
      if (comboPendingValue === value) comboPendingValue = null;
      syncComboControl();
    } catch (error) {
      if (comboPendingValue !== value) return;
      comboPendingValue = null;
      syncComboControl();
      showToast(error.message || '组合屏蔽百分比保存失败，请重试', 'error');
    }
  }

  function handleComboInput() {
    window.clearTimeout(comboTimer);
    const value = Number(els.comboPercent.value);
    if (!Number.isFinite(value)) return;
    comboPendingValue = Math.min(
      SF.MAX_COMBO_TOP_PERCENT,
      Math.max(SF.MIN_COMBO_TOP_PERCENT, Math.round(value))
    );
    updateComboPercentLabel(comboPendingValue);
    renderComboSummary();
    comboTimer = window.setTimeout(saveComboPercent, 180);
  }

  function handleComboChange() {
    window.clearTimeout(comboTimer);
    comboTimer = 0;
    const value = Number(els.comboPercent.value);
    if (Number.isFinite(value)) {
      comboPendingValue = Math.min(
        SF.MAX_COMBO_TOP_PERCENT,
        Math.max(SF.MIN_COMBO_TOP_PERCENT, Math.round(value))
      );
      updateComboPercentLabel(comboPendingValue);
      renderComboSummary();
    }
    saveComboPercent();
  }

  async function saveComboWindowDays() {
    window.clearTimeout(comboWindowTimer);
    comboWindowTimer = 0;
    if (comboWindowPendingValue === null) return;

    const value = comboWindowPendingValue;
    if (value === state.comboWindowDays) {
      comboWindowPendingValue = null;
      syncComboControl();
      return;
    }

    try {
      const response = await request({ type: 'setComboWindowDays', days: value });
      state = SF.normalizeState(response.state);
      if (comboWindowPendingValue === value) comboWindowPendingValue = null;
      syncComboControl();
    } catch (error) {
      if (comboWindowPendingValue !== value) return;
      comboWindowPendingValue = null;
      syncComboControl();
      showToast(error.message || '历史数据窗口保存失败，请重试', 'error');
    }
  }

  function handleComboWindowInput() {
    window.clearTimeout(comboWindowTimer);
    const value = Number(els.comboWindowDays.value);
    if (!Number.isFinite(value)) return;
    comboWindowPendingValue = Math.min(
      getComboWindowMaxDays(),
      Math.max(SF.MIN_COMBO_WINDOW_DAYS, Math.round(value))
    );
    updateComboWindowLabel(comboWindowPendingValue);
    comboWindowTimer = window.setTimeout(saveComboWindowDays, 180);
  }

  function handleComboWindowChange() {
    window.clearTimeout(comboWindowTimer);
    comboWindowTimer = 0;
    const value = Number(els.comboWindowDays.value);
    if (Number.isFinite(value)) {
      comboWindowPendingValue = Math.min(
        getComboWindowMaxDays(),
        Math.max(SF.MIN_COMBO_WINDOW_DAYS, Math.round(value))
      );
      updateComboWindowLabel(comboWindowPendingValue);
    }
    saveComboWindowDays();
  }

  function validateComboMinSamples(rawValue) {
    const text = String(rawValue === null || rawValue === undefined ? '' : rawValue).trim();
    if (!text) return { error: '请输入启用组合屏蔽所需的样本数' };
    if (/^-/.test(text)) return { error: '样本数不能小于 0' };
    if (!/^\d+$/.test(text)) return { error: '样本数必须是整数' };
    const value = Number(text);
    if (!Number.isSafeInteger(value)) {
      return { error: '数字过大，请输入不超过 ' + SF.formatNumber(SF.MAX_COMBO_MIN_SAMPLES) + ' 的整数' };
    }
    return { value };
  }

  async function saveComboMinSamples() {
    window.clearTimeout(comboMinSamplesTimer);
    comboMinSamplesTimer = 0;
    if (comboMinSamplesPendingValue === null) return;

    const value = comboMinSamplesPendingValue;
    if (value === state.comboMinSamples) {
      comboMinSamplesPendingValue = null;
      setComboMinSamplesError('');
      syncComboControl();
      return;
    }

    try {
      const response = await request({ type: 'setComboMinSamples', minSamples: value });
      state = SF.normalizeState(response.state);
      if (comboMinSamplesPendingValue === value) comboMinSamplesPendingValue = null;
      setComboMinSamplesError('');
      syncComboControl();
    } catch (error) {
      if (comboMinSamplesPendingValue !== value) return;
      comboMinSamplesPendingValue = null;
      setComboMinSamplesError(error.message || '启用门槛保存失败，请重试');
      syncComboControl();
    }
  }

  function handleComboMinSamplesInput() {
    window.clearTimeout(comboMinSamplesTimer);
    const validation = validateComboMinSamples(els.comboMinSamplesInput.value);
    if (validation.error) {
      comboMinSamplesPendingValue = null;
      setComboMinSamplesError(validation.error);
      return;
    }
    comboMinSamplesPendingValue = validation.value;
    setComboMinSamplesError('');
    comboMinSamplesTimer = window.setTimeout(saveComboMinSamples, 450);
  }

  function handleComboMinSamplesBlur() {
    window.clearTimeout(comboMinSamplesTimer);
    comboMinSamplesTimer = 0;
    const validation = validateComboMinSamples(els.comboMinSamplesInput.value);
    if (validation.error) {
      comboMinSamplesPendingValue = null;
      setComboMinSamplesError('');
      els.comboMinSamplesInput.value = String(state.comboMinSamples);
      return;
    }
    if (validation.value === state.comboMinSamples && comboMinSamplesPendingValue === null) {
      setComboMinSamplesError('');
      syncComboControl();
      return;
    }
    comboMinSamplesPendingValue = validation.value;
    setComboMinSamplesError('');
    saveComboMinSamples();
  }

  els.minViewsEnabled.addEventListener('change', async () => {
    const wanted = els.minViewsEnabled.checked;
    setThresholdError('');
    try {
      const response = await request({ type: 'setMinViewsEnabled', enabled: wanted });
      state = SF.normalizeState(response.state);
      syncThresholdControl();
    } catch (error) {
      syncThresholdControl(true);
      setThresholdError(error.message || '规则状态保存失败，请重试');
    }
  });

  els.comboEnabled.addEventListener('change', async () => {
    const wanted = els.comboEnabled.checked;
    try {
      const response = await request({ type: 'setComboEnabled', enabled: wanted });
      state = SF.normalizeState(response.state);
      syncComboControl();
    } catch (error) {
      syncComboControl();
      showToast(error.message || '组合屏蔽状态保存失败，请重试', 'error');
    }
  });

  els.comboPercent.addEventListener('input', handleComboInput);
  els.comboPercent.addEventListener('change', handleComboChange);
  els.comboWindowDays.addEventListener('input', handleComboWindowInput);
  els.comboWindowDays.addEventListener('change', handleComboWindowChange);
  els.comboMinSamplesInput.addEventListener('input', handleComboMinSamplesInput);
  els.comboMinSamplesInput.addEventListener('blur', handleComboMinSamplesBlur);
  els.comboMinSamplesInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.comboMinSamplesInput.blur();
    }
  });

  els.comboFormulaInput.addEventListener('input', () => {
    formulaDirty = true;
    if (!els.comboFormulaError.hidden) setFormulaError('');
  });
  els.comboFormulaSave.addEventListener('click', saveComboFormula);
  els.comboFormulaReset.addEventListener('click', () => {
    if (formulaSaving) return;
    els.comboFormulaInput.value = SF.DEFAULT_COMBO_FORMULA;
    formulaDirty = true;
    saveComboFormula();
  });

  async function exportHistoryData() {
    try {
      // Persist legacy samples' scrape time before formatting, so history that
      // had no timestamp gets one stable "now" instead of shifting on every
      // export.
      const prepared = await request({ type: 'prepareVideoSampleExport' });
      if (prepared.state) state = SF.normalizeState(prepared.state);
      const result = await chrome.storage.local.get(SF.VIDEO_SAMPLES_KEY);
      const now = Date.now();
      const exported = SF.formatHistoryCsv(
        result[SF.VIDEO_SAMPLES_KEY],
        now,
        now,
        state.retentionDays
      );
      if (!exported.count) {
        showToast('暂无可导出的历史样本', 'info');
        return;
      }
      const fileName = 'bili-filter-history-'
        + exported.exportTime.replace(/[^0-9]/g, '') + '.csv';
      const csvFile = window.File
        ? new File(['\ufeff' + exported.csv], fileName, { type: 'text/csv' })
        : null;

      // iOS Safari does not reliably save a Blob through <a download>. Prefer
      // the share sheet there so the CSV can be stored in the Files app.
      const isAppleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent || '')
        || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      let canShareFile = false;
      if (isAppleMobile && csvFile
          && typeof navigator.share === 'function'
          && typeof navigator.canShare === 'function') {
        try {
          canShareFile = navigator.canShare({ files: [csvFile] });
        } catch (error) {
          canShareFile = false;
        }
      }
      if (canShareFile) {
        try {
          await navigator.share({ files: [csvFile], title: fileName });
          showToast('已导出 ' + SF.formatNumber(exported.count) + ' 条样本');
          return;
        } catch (error) {
          if (error && error.name === 'AbortError') {
            showToast('已取消导出', 'info');
            return;
          }
          // Fall through to the regular download path.
        }
      }

      const blob = new Blob(['\ufeff' + exported.csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('已导出 ' + SF.formatNumber(exported.count) + ' 条样本');
    } catch (error) {
      console.error('导出历史样本失败', error);
      showToast('导出失败：' + (error && error.message ? error.message : '请重试'), 'error');
    }
  }

  async function clearHistoryData() {
    if (importing) return;
    const confirmed = window.confirm(
      '清空全部历史样本？\n\n'
      + '清空后组合屏蔽会回到样本不足状态，且无法恢复。'
    );
    if (!confirmed) return;
    importing = true;
    els.comboImport.disabled = true;
    els.comboExport.disabled = true;
    els.comboClear.disabled = true;
    els.comboClear.textContent = '清空中…';
    try {
      const response = await request({ type: 'clearVideoSamples' });
      state = SF.normalizeState(response.state);
      syncComboControl();
      showToast('已清空历史样本');
    } catch (error) {
      showToast(error.message || '清空失败，请重试', 'error');
    } finally {
      importing = false;
      els.comboImport.disabled = false;
      els.comboExport.disabled = false;
      els.comboClear.disabled = false;
      els.comboClear.textContent = '清空历史数据';
    }
  }

  async function importHistoryFile(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      showToast('文件过大，最多支持 20 MB', 'error');
      els.comboImportFile.value = '';
      return;
    }
    let parsed;
    try {
      parsed = SF.parseHistoryCsv(await file.text(), Date.now());
    } catch (error) {
      showToast('读取文件失败，请重试', 'error');
      els.comboImportFile.value = '';
      return;
    }
    if (!parsed.total) {
      showToast('没有可导入的有效样本（需要距发布天数、播放量和有效时间）', 'error');
      els.comboImportFile.value = '';
      return;
    }

    const firstTime = SF.formatBeijingTime(parsed.groups[0].seenAt);
    const timeSummary = parsed.groups.length === 1
      ? firstTime
      : firstTime + ' 等 ' + parsed.groups.length + ' 个刷到时间';
    const skippedLine = parsed.skipped > 0 ? '\n将忽略 ' + parsed.skipped + ' 行无效数据。' : '';
    const confirmed = window.confirm(
      '导入 ' + SF.formatNumber(parsed.total) + ' 条样本？\n'
      + '刷到时间（北京时间）：' + timeSummary + skippedLine + '\n\n'
      + '导入会按 BV 号和刷到时间自动去重，再追加到现有历史样本；现有样本不会被删除。'
    );
    if (!confirmed) {
      els.comboImportFile.value = '';
      return;
    }

    importing = true;
    els.comboImport.disabled = true;
    els.comboExport.disabled = true;
    els.comboClear.disabled = true;
    els.comboImport.textContent = '导入中…';
    let added = 0;
    let duplicates = 0;
    try {
      for (const group of parsed.groups) {
        for (let index = 0; index < group.samples.length; index += SF.MAX_VIDEO_SAMPLES_PER_MESSAGE) {
          const batch = group.samples.slice(index, index + SF.MAX_VIDEO_SAMPLES_PER_MESSAGE);
          const response = await request({
            type: 'importVideoSamples',
            samples: batch,
            seenAt: group.seenAt
          });
          added += Number(response.added) || 0;
          duplicates += Number(response.duplicates) || 0;
          if (response.state) state = SF.normalizeState(response.state);
        }
      }
      syncComboControl();
      if (added > 0) {
        showToast('已追加导入 ' + SF.formatNumber(added) + ' 条样本'
          + (duplicates > 0 ? '，跳过 ' + SF.formatNumber(duplicates) + ' 条重复样本' : '')
          + (parsed.skipped > 0 ? '，忽略 ' + parsed.skipped + ' 行无效数据' : ''));
      } else if (duplicates > 0) {
        showToast('没有新增样本：' + SF.formatNumber(duplicates) + ' 条样本与已有记录重复');
      } else {
        showToast('没有样本被保存：刷到时间已超出数据保留期', 'error');
      }
    } catch (error) {
      showToast(error.message || '导入失败，请重试', 'error');
    } finally {
      importing = false;
      els.comboImport.disabled = false;
      els.comboExport.disabled = false;
      els.comboClear.disabled = false;
      els.comboImport.textContent = '导入 CSV';
      els.comboImportFile.value = '';
    }
  }

  els.comboExport.addEventListener('click', () => {
    if (!importing) exportHistoryData();
  });
  els.comboImport.addEventListener('click', () => {
    if (!importing) els.comboImportFile.click();
  });
  els.comboClear.addEventListener('click', () => {
    if (!importing) clearHistoryData();
  });
  els.comboImportFile.addEventListener('change', () => {
    const file = els.comboImportFile.files && els.comboImportFile.files[0];
    if (file) importHistoryFile(file);
  });

  els.retentionDaysInput.addEventListener('input', () => {
    if (!els.retentionError.hidden) setRetentionError('');
  });
  els.retentionDaysInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveRetentionDays();
    }
  });
  els.retentionSave.addEventListener('click', saveRetentionDays);

  function validateThreshold(rawValue) {
    const text = String(rawValue === null || rawValue === undefined ? '' : rawValue).trim();
    if (!text) return { error: '请输入播放量阈值' };
    if (!/^\d+$/.test(text)) return { error: '请输入 1 到 ' + SF.formatNumber(SF.MAX_VIEWS) + ' 之间的整数' };
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < 1 || value > SF.MAX_VIEWS) {
      return { error: '阈值需在 1 到 ' + SF.formatNumber(SF.MAX_VIEWS) + ' 之间' };
    }
    return { value };
  }

  function thresholdSummary(value) {
    return '低于 ' + SF.formatNumber(value) + ' 播放的视频';
  }

  function syncThresholdControl(force) {
    els.minViewsEnabled.checked = state.minViewsEnabled;
    els.minViewsEnabledText.textContent = state.minViewsEnabled ? '已启用' : '已关闭';
    els.playbackPanel.classList.toggle('is-disabled', !state.minViewsEnabled);
    els.minViewsInput.disabled = !state.minViewsEnabled;
    for (const button of els.presetButtons.querySelectorAll('button')) {
      button.disabled = !state.minViewsEnabled;
    }

    // A valid value is waiting to be saved. Do not let an older state echo
    // overwrite what the user just typed.
    if (thresholdPendingValue !== null) return;

    const focused = document.activeElement === els.minViewsInput;
    if (force || !focused) {
      els.minViewsInput.value = String(state.minViews);
      els.thresholdPreview.textContent = thresholdSummary(state.minViews);
      setThresholdError('');
    }
  }

  async function saveThreshold() {
    window.clearTimeout(thresholdTimer);
    thresholdTimer = 0;
    if (thresholdPendingValue === null) return;

    const value = thresholdPendingValue;
    if (value === state.minViews) {
      thresholdPendingValue = null;
      setThresholdError('');
      syncThresholdControl();
      return;
    }

    try {
      const response = await request({ type: 'setMinViews', minViews: value });
      state = SF.normalizeState(response.state);
      if (thresholdPendingValue === value) thresholdPendingValue = null;
      setThresholdError('');
      syncThresholdControl();
    } catch (error) {
      // A newer edit may already be waiting; let that one decide the final UI.
      if (thresholdPendingValue !== value) return;
      thresholdPendingValue = null;
      syncThresholdControl(true);
      setThresholdError(error.message || '播放量阈值保存失败，请重试');
    }
  }

  function handleThresholdInput() {
    window.clearTimeout(thresholdTimer);
    const validation = validateThreshold(els.minViewsInput.value);
    if (validation.error) {
      thresholdPendingValue = null;
      setThresholdError(validation.error);
      return;
    }
    setThresholdError('');
    thresholdPendingValue = validation.value;
    els.thresholdPreview.textContent = thresholdSummary(validation.value);
    thresholdTimer = window.setTimeout(saveThreshold, 450);
  }

  function handleThresholdBlur() {
    window.clearTimeout(thresholdTimer);
    thresholdTimer = 0;

    const validation = validateThreshold(els.minViewsInput.value);
    if (validation.error) {
      thresholdPendingValue = null;
      setThresholdError('');
      els.minViewsInput.value = String(state.minViews);
      els.thresholdPreview.textContent = thresholdSummary(state.minViews);
      return;
    }

    if (validation.value === state.minViews && thresholdPendingValue === null) {
      syncThresholdControl(true);
      return;
    }

    thresholdPendingValue = validation.value;
    setThresholdError('');
    saveThreshold();
  }

  els.minViewsInput.addEventListener('input', handleThresholdInput);
  els.minViewsInput.addEventListener('blur', handleThresholdBlur);
  els.minViewsInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.minViewsInput.blur();
    }
  });

  for (const button of els.presetButtons.querySelectorAll('button')) {
    button.addEventListener('click', () => {
      if (!state.minViewsEnabled) return;
      const value = Number(button.dataset.value);
      if (!Number.isFinite(value)) return;
      window.clearTimeout(thresholdTimer);
      thresholdTimer = 0;
      els.minViewsInput.value = String(value);
      thresholdPendingValue = value;
      setThresholdError('');
      els.thresholdPreview.textContent = thresholdSummary(value);
      saveThreshold();
    });
  }

  // ---------------------------------------------------------------------------
  // Learned types + blocked types
  // ---------------------------------------------------------------------------

  function getLearnedItems() {
    return SF.sortTypeItems(SF.getTypeDistribution(state).items);
  }

  function getBlockedKeys() {
    return new Set(state.blockedTags.map(SF.normalizeTag).filter(Boolean));
  }

  function formatTimestamp(timestamp) {
    const value = Number(timestamp);
    if (!Number.isFinite(value) || value <= 0) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const prefix = date.getFullYear() === now.getFullYear() ? '' : date.getFullYear() + '年';
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return prefix + (date.getMonth() + 1) + '月' + date.getDate() + '日 ' + hours + ':' + minutes;
  }

  function createLearnedChip(item, blocked) {
    const chip = document.createElement('div');
    chip.className = 'learned-chip'
      + (blocked ? ' is-blocked' : '')
      + (item.locked ? ' is-locked' : '');
    chip.dataset.tag = item.tag;
    chip.title = '出现 ' + SF.formatNumber(item.count) + ' 次，占全部类型记录 '
      + SF.formatPercent(item.percent)
      + (item.lastSeen ? '，最近发现于 ' + formatTimestamp(item.lastSeen) : '')
      + (item.locked ? '；内置类型，不可屏蔽' : '');

    const grip = document.createElement('span');
    grip.className = 'chip-grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.innerHTML = item.locked ? ICONS.lock : ICONS.grip;

    const label = document.createElement('span');
    label.className = 'chip-label';
    label.textContent = item.tag;

    const count = document.createElement('span');
    count.className = 'chip-count';
    count.textContent = '×' + SF.formatNumber(item.count);

    const percent = document.createElement('span');
    percent.className = 'chip-percent';
    percent.textContent = SF.formatPercent(item.percent);

    const meta = document.createElement('span');
    meta.className = 'chip-meta';
    meta.append(count, percent);

    chip.append(grip, label, meta);

    if (item.locked) {
      chip.draggable = false;
      const badge = document.createElement('span');
      badge.className = 'chip-locked';
      badge.innerHTML = ICONS.lock + '<span>不可屏蔽</span>';
      chip.append(badge);
      return chip;
    }

    if (blocked) {
      chip.draggable = false;
      const badge = document.createElement('span');
      badge.className = 'chip-blocked';
      badge.innerHTML = ICONS.check + '<span>已屏蔽</span>';
      chip.append(badge);
      return chip;
    }

    chip.draggable = true;
    chip.addEventListener('dragstart', (event) => {
      if (!event.dataTransfer) {
        event.preventDefault();
        return;
      }
      isDragging = true;
      dragDepth = 0;
      document.body.classList.add('is-dragging-tag');
      chip.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'copy';
      event.dataTransfer.setData(SF.TYPE_MIME, item.tag);
      event.dataTransfer.setData('text/plain', item.tag);
    });
    chip.addEventListener('dragend', () => {
      chip.classList.remove('is-dragging');
      endDragState();
    });

    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'chip-add';
    addButton.title = '添加到屏蔽栏';
    addButton.setAttribute('aria-label', '屏蔽 ' + item.tag);
    addButton.innerHTML = ICONS.plus;
    addButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      addBlockedTag(item.tag, 'click');
    });
    chip.append(addButton);
    return chip;
  }

  function createBlockedChip(tag) {
    const chip = document.createElement('div');
    chip.className = 'blocked-chip';
    chip.dataset.tag = tag;
    chip.title = '匹配到「' + tag + '」的视频卡片会被隐藏';

    const label = document.createElement('span');
    label.className = 'chip-label';
    label.textContent = tag;

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'chip-remove';
    removeButton.title = '取消屏蔽';
    removeButton.setAttribute('aria-label', '取消屏蔽 ' + tag);
    removeButton.innerHTML = ICONS.close;
    removeButton.addEventListener('click', () => removeBlockedTag(tag));

    chip.append(label, removeButton);
    return chip;
  }

  function setLiveMenuOpen(wrapper, open) {
    liveMenuOpen = open;
    if (!wrapper) return;
    wrapper.classList.toggle('is-open', open);
    wrapper.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function scheduleLiveMenuClose(wrapper) {
    window.clearTimeout(liveMenuCloseTimer);
    liveMenuCloseTimer = window.setTimeout(() => {
      if (!wrapper || !wrapper.isConnected) return;
      if (wrapper.matches(':hover') || wrapper.contains(document.activeElement)) return;
      setLiveMenuOpen(wrapper, false);
    }, 180);
  }

  async function setBlockAllLive(enabled) {
    try {
      const response = await request({ type: 'setBlockAllLive', enabled });
      state = SF.normalizeState(response.state);
      renderTagArea();
      showToast(enabled ? '已屏蔽全部直播类型' : '已关闭全部直播屏蔽');
    } catch (error) {
      showToast(error.message || '直播屏蔽设置保存失败，请重试', 'error');
      renderTagArea();
    }
  }

  async function clearLiveBlocking() {
    liveMenuOpen = false;
    window.clearTimeout(liveMenuCloseTimer);
    try {
      const response = await request({ type: 'clearLiveBlocking' });
      state = SF.normalizeState(response.state);
      renderTagArea();
      showToast('已取消屏蔽直播');
    } catch (error) {
      showToast(error.message || '操作失败，请重试', 'error');
    }
  }

  function createLiveBlockedChip(liveTags) {
    const wrapper = document.createElement('div');
    wrapper.className = 'blocked-chip live-chip' + (liveMenuOpen ? ' is-open' : '');
    wrapper.dataset.liveGroup = 'true';
    wrapper.setAttribute('role', 'group');
    wrapper.setAttribute('aria-label', '直播屏蔽');
    wrapper.setAttribute('aria-haspopup', 'true');
    wrapper.setAttribute('aria-expanded', liveMenuOpen ? 'true' : 'false');
    wrapper.title = '悬停展开直播屏蔽选项';

    const label = document.createElement('span');
    label.className = 'chip-label';
    label.textContent = SF.LIVE_TYPE_GROUP;

    const meta = document.createElement('span');
    meta.className = 'live-chip-meta';
    meta.textContent = state.blockAllLive ? '全部' : String(liveTags.length);

    const caret = document.createElement('span');
    caret.className = 'live-chip-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'chip-remove live-chip-remove';
    removeButton.title = '取消屏蔽直播';
    removeButton.setAttribute('aria-label', '取消屏蔽直播');
    removeButton.innerHTML = ICONS.close;
    removeButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      clearLiveBlocking();
    });

    const menu = document.createElement('div');
    menu.className = 'live-menu';

    const card = document.createElement('div');
    card.className = 'live-menu-card';

    const allRow = document.createElement('div');
    allRow.className = 'live-all-row';

    const allCopy = document.createElement('div');
    allCopy.className = 'live-all-copy';
    const allTitle = document.createElement('strong');
    allTitle.textContent = '全部直播类型';
    const allHint = document.createElement('span');
    allHint.textContent = '开启后屏蔽所有直播；关闭后只屏蔽下方勾选的类型';
    allCopy.append(allTitle, allHint);

    const allToggle = document.createElement('label');
    allToggle.className = 'rule-toggle live-all-toggle';
    const allInput = document.createElement('input');
    allInput.type = 'checkbox';
    allInput.setAttribute('role', 'switch');
    allInput.checked = state.blockAllLive;
    allInput.setAttribute('aria-label', '屏蔽全部直播类型');
    const allTrack = document.createElement('span');
    allTrack.className = 'rule-track';
    allTrack.setAttribute('aria-hidden', 'true');
    const allThumb = document.createElement('span');
    allThumb.className = 'rule-thumb';
    allTrack.append(allThumb);
    allToggle.append(allInput, allTrack);
    allInput.addEventListener('change', () => {
      liveMenuOpen = true;
      setBlockAllLive(allInput.checked);
    });
    allRow.append(allCopy, allToggle);
    card.append(allRow);

    const listTitle = document.createElement('div');
    listTitle.className = 'live-menu-title';
    listTitle.textContent = '已添加的直播类型';
    card.append(listTitle);

    if (liveTags.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'live-menu-empty';
      empty.textContent = '还没有单独添加直播类型，可以点击左侧「直播|类型」的 + 添加。';
      card.append(empty);
    } else {
      const list = document.createElement('div');
      list.className = 'live-options';
      for (const tag of liveTags) {
        const option = document.createElement('label');
        option.className = 'live-option';
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = true;
        checkbox.setAttribute('aria-label', '屏蔽 ' + tag);
        const text = document.createElement('span');
        text.textContent = tag;
        checkbox.addEventListener('change', async () => {
          if (checkbox.checked) return;
          liveMenuOpen = true;
          const removed = await removeBlockedTag(tag);
          if (!removed) checkbox.checked = true;
        });
        option.append(checkbox, text);
        list.append(option);
      }
      card.append(list);
    }

    menu.append(card);
    wrapper.append(label, meta, caret, removeButton, menu);

    wrapper.addEventListener('mouseenter', () => {
      window.clearTimeout(liveMenuCloseTimer);
      setLiveMenuOpen(wrapper, true);
    });
    wrapper.addEventListener('mouseleave', () => {
      scheduleLiveMenuClose(wrapper);
    });
    wrapper.addEventListener('focusin', () => {
      window.clearTimeout(liveMenuCloseTimer);
      setLiveMenuOpen(wrapper, true);
    });
    wrapper.addEventListener('focusout', (event) => {
      if (wrapper.contains(event.relatedTarget)) return;
      scheduleLiveMenuClose(wrapper);
    });

    if (liveMenuOpen) {
      window.requestAnimationFrame(() => {
        if (!wrapper.isConnected) return;
        if (!wrapper.matches(':hover') && !wrapper.contains(document.activeElement)) {
          setLiveMenuOpen(wrapper, false);
        }
      });
    }

    return wrapper;
  }

  function renderLearned() {
    const all = getLearnedItems();
    const blocked = getBlockedKeys();
    const queryText = els.learnedSearch.value.trim();
    const queryKey = SF.normalizeTag(queryText);
    const visible = queryKey ? all.filter((item) => item.key.includes(queryKey)) : all;

    const totalRecords = all.reduce((sum, item) => sum + item.count, 0);
    const hasOtherTypes = all.some((item) => !item.locked && item.count > 0);

    els.learnedCount.textContent = String(all.length);
    els.clearLearned.disabled = totalRecords === 0;
    els.searchBox.hidden = all.length === 0;
    els.learnedEmpty.hidden = Boolean(queryKey) || hasOtherTypes;
    els.learnedPool.hidden = visible.length === 0;
    els.learnedNoResults.hidden = !(all.length > 0 && visible.length === 0);
    if (all.length > 0 && visible.length === 0) {
      els.learnedNoResults.textContent = '没有匹配“' + queryText + '”的类型';
    }

    els.learnedPool.replaceChildren(...visible.map((item) => createLearnedChip(item, blocked.has(item.key))));
  }

  function renderBlocked() {
    const liveTags = state.blockedTags.filter((tag) => SF.isLiveTypeTag(tag));
    const normalTags = state.blockedTags.filter((tag) => !SF.isLiveTypeTag(tag));
    const showLiveGroup = state.blockAllLive || liveTags.length > 0;
    const nodes = normalTags.map(createBlockedChip);
    if (showLiveGroup) nodes.push(createLiveBlockedChip(liveTags));
    els.blockedCount.textContent = String(nodes.length);
    els.blockedList.replaceChildren(...nodes);
    const hasItems = nodes.length > 0;
    els.dropHint.hidden = hasItems;
    els.dropTail.hidden = !hasItems;
    els.dropZone.classList.toggle('has-items', hasItems);
  }

  function renderTagArea() {
    // Never rebuild the source chip in the middle of an active drag.
    if (isDragging) {
      pendingTagRender = true;
      return;
    }
    renderLearned();
    renderBlocked();
  }

  // ---------------------------------------------------------------------------
  // Comment blocking
  // ---------------------------------------------------------------------------

  function renderCommentControls() {
    els.commentEnabled.checked = state.commentEnabled;
    els.commentEnabledText.textContent = state.commentEnabled ? '已启用' : '已关闭';
    els.commentSubEnabled.checked = state.commentSubEnabled;
    els.commentSubEnabledText.textContent = state.commentSubEnabled ? '已开启' : '已关闭';
    els.commentEnabled.disabled = commentBusy;
    els.commentSubEnabled.disabled = commentBusy;
  }

  function createCommentKeywordChip(keyword) {
    const chip = document.createElement('div');
    chip.className = 'blocked-chip';
    chip.dataset.keyword = keyword;
    chip.title = '评论内容包含「' + keyword + '」时会被隐藏';

    const label = document.createElement('span');
    label.className = 'chip-label';
    label.textContent = keyword;

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'chip-remove';
    removeButton.title = '移除关键词/表情';
    removeButton.setAttribute('aria-label', '移除评论屏蔽 ' + keyword);
    removeButton.innerHTML = ICONS.close;
    removeButton.addEventListener('click', () => removeCommentKeyword(keyword));

    chip.append(label, removeButton);
    return chip;
  }

  function renderCommentKeywords() {
    const keywords = state.commentKeywords;
    els.commentKeywordCount.textContent = String(keywords.length);
    els.clearCommentKeywords.disabled = keywords.length === 0;

    if (keywords.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-hint';
      empty.textContent = '还没有添加评论屏蔽关键词或表情，输入后按回车即可加入屏蔽栏。';
      els.commentKeywordList.replaceChildren(empty);
      return;
    }
    els.commentKeywordList.replaceChildren(...keywords.map(createCommentKeywordChip));
  }

  async function addCommentKeyword(rawKeyword) {
    const keyword = SF.cleanCommentKeyword(rawKeyword);
    if (!keyword) {
      setCommentKeywordError('请输入 1 到 ' + SF.MAX_COMMENT_KEYWORD_LENGTH + ' 个字符的关键词或表情');
      return false;
    }

    const key = SF.normalizeCommentKeyword(keyword);
    if (state.commentKeywords.some((item) => SF.normalizeCommentKeyword(item) === key)) {
      setCommentKeywordError('「' + keyword + '」已在评论屏蔽栏中');
      return false;
    }

    setCommentKeywordError('');
    try {
      const response = await request({ type: 'addCommentKeyword', keyword });
      state = SF.normalizeState(response.state);
      renderCommentKeywords();
      showToast('已添加评论屏蔽「' + keyword + '」');
      return true;
    } catch (error) {
      setCommentKeywordError(error.message || '添加失败，请重试');
      return false;
    }
  }

  async function removeCommentKeyword(keyword) {
    setCommentKeywordError('');
    try {
      const response = await request({ type: 'removeCommentKeyword', keyword });
      state = SF.normalizeState(response.state);
      renderCommentKeywords();
      showToast('已移除评论屏蔽「' + keyword + '」');
    } catch (error) {
      showToast(error.message || '操作失败，请重试', 'error');
    }
  }

  async function setCommentToggle(input, messageType, errorMessage) {
    if (commentBusy) return;
    const wanted = input.checked;
    const previous = state;
    commentBusy = true;
    renderCommentControls();
    try {
      const response = await request({ type: messageType, enabled: wanted });
      state = SF.normalizeState(response.state);
      renderCommentControls();
    } catch (error) {
      state = previous;
      renderCommentControls();
      showToast(error.message || errorMessage, 'error');
    } finally {
      commentBusy = false;
      renderCommentControls();
    }
  }

  function endDragState() {
    isDragging = false;
    dragDepth = 0;
    document.body.classList.remove('is-dragging-tag');
    els.dropZone.classList.remove('is-over');
    if (pendingTagRender) {
      pendingTagRender = false;
      renderTagArea();
    }
  }

  async function addBlockedTag(rawTag, source) {
    const tag = SF.cleanTag(rawTag);
    if (!SF.isPlausibleTypeLabel(tag)) {
      const message = '请输入有效的类型名称（不能是 03:42 这样的时长）';
      if (source === 'drop') showToast(message, 'error');
      else setTagError(message);
      return false;
    }

    if (SF.isNonBlockableType(tag)) {
      const message = '「' + tag + '」是内置类型，不能屏蔽';
      if (source === 'drop') showToast(message, 'error');
      else setTagError(message);
      return false;
    }

    if (SF.isLiveTypeLabel(tag) && state.blockAllLive) {
      const message = '「直播」已在屏蔽栏中';
      if (source === 'drop') showToast(message, 'info');
      else setTagError(message);
      return false;
    }

    const key = SF.normalizeTag(tag);
    if (state.blockedTags.some((item) => SF.normalizeTag(item) === key)) {
      const message = '「' + tag + '」已在屏蔽栏中';
      if (source === 'drop') showToast(message, 'info');
      else setTagError(message);
      return false;
    }

    if (source !== 'drop') setTagError('');

    try {
      const response = await request({ type: 'addBlockedTag', tag });
      state = SF.normalizeState(response.state);
      setTagError('');
      renderTagArea();
      showToast(
        SF.isLiveTypeLabel(tag)
          ? '已屏蔽「直播」，默认开启全部直播类型'
          : '已屏蔽「' + tag + '」'
      );
      return true;
    } catch (error) {
      const message = error.message || '添加失败，请重试';
      if (source === 'drop') showToast(message, 'error');
      else setTagError(message);
      return false;
    }
  }

  async function removeBlockedTag(tag) {
    setTagError('');
    try {
      const response = await request({ type: 'removeBlockedTag', tag });
      state = SF.normalizeState(response.state);
      renderTagArea();
      showToast('已取消屏蔽「' + tag + '」');
      return true;
    } catch (error) {
      showToast(error.message || '操作失败，请重试', 'error');
      return false;
    }
  }

  function isTagDrag(event) {
    const dataTransfer = event.dataTransfer;
    if (!dataTransfer) return false;
    return Array.from(dataTransfer.types || []).includes(SF.TYPE_MIME);
  }

  els.dropZone.addEventListener('dragenter', (event) => {
    if (!isTagDrag(event)) return;
    event.preventDefault();
    dragDepth += 1;
    els.dropZone.classList.add('is-over');
  });

  els.dropZone.addEventListener('dragover', (event) => {
    if (!isTagDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    els.dropZone.classList.add('is-over');
  });

  els.dropZone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropZone.classList.remove('is-over');
  });

  els.dropZone.addEventListener('drop', (event) => {
    if (!isTagDrag(event)) return;
    event.preventDefault();
    let tag = '';
    try {
      tag = event.dataTransfer.getData(SF.TYPE_MIME) || event.dataTransfer.getData('text/plain');
    } catch (error) {
      tag = '';
    }
    endDragState();
    if (tag) addBlockedTag(tag, 'drop');
  });

  els.learnedSearch.addEventListener('input', renderLearned);
  els.learnedSearch.addEventListener('search', renderLearned);

  els.customTagInput.addEventListener('input', () => {
    if (!els.tagError.hidden) setTagError('');
  });

  els.addTagForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = els.customTagInput.value;
    if (!SF.cleanTag(raw)) {
      setTagError('请输入类型名称');
      els.customTagInput.focus();
      return;
    }
    const added = await addBlockedTag(raw, 'manual');
    if (added) {
      els.customTagInput.value = '';
      setTagError('');
    }
  });

  els.clearLearned.addEventListener('click', async () => {
    const all = getLearnedItems();
    if (!all.some((item) => item.count > 0)) return;
    if (!window.confirm('清空类型库记录？\n包含「视频」的统计，已屏蔽的类型不会受到影响。')) return;
    try {
      const response = await request({ type: 'clearLearned' });
      state = SF.normalizeState(response.state);
      els.learnedSearch.value = '';
      renderTagArea();
      showToast('已清空类型库记录');
    } catch (error) {
      showToast(error.message || '清空失败，请重试', 'error');
    }
  });

  els.commentEnabled.addEventListener('change', () => {
    setCommentToggle(els.commentEnabled, 'setCommentEnabled', '评论屏蔽开关保存失败，请重试');
  });

  els.commentSubEnabled.addEventListener('change', () => {
    setCommentToggle(els.commentSubEnabled, 'setCommentSubEnabled', '次级屏蔽开关保存失败，请重试');
  });

  els.commentKeywordInput.addEventListener('input', () => {
    if (!els.commentKeywordError.hidden) setCommentKeywordError('');
  });

  els.addCommentKeywordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const raw = els.commentKeywordInput.value;
    if (!SF.cleanCommentKeyword(raw)) {
      setCommentKeywordError('请输入关键词或表情代码');
      els.commentKeywordInput.focus();
      return;
    }
    const added = await addCommentKeyword(raw);
    if (added) {
      els.commentKeywordInput.value = '';
      setCommentKeywordError('');
    }
  });

  els.clearCommentKeywords.addEventListener('click', async () => {
    if (state.commentKeywords.length === 0) return;
    if (!window.confirm('清空评论屏蔽栏？\n已隐藏的评论会立即恢复。')) return;
    try {
      const response = await request({ type: 'clearCommentKeywords' });
      state = SF.normalizeState(response.state);
      renderCommentKeywords();
      showToast('已清空评论屏蔽栏');
    } catch (error) {
      showToast(error.message || '清空失败，请重试', 'error');
    }
  });

  function validateRetentionDays(rawValue) {
    const text = String(rawValue === null || rawValue === undefined ? '' : rawValue).trim();
    if (!text) return { error: '请输入数据保留天数' };
    if (!/^\d+$/.test(text)) return { error: '请输入 ' + SF.MIN_RETENTION_DAYS + ' 到 ' + SF.MAX_RETENTION_DAYS + ' 之间的整数' };
    const value = Number(text);
    if (!Number.isSafeInteger(value) || value < SF.MIN_RETENTION_DAYS || value > SF.MAX_RETENTION_DAYS) {
      return { error: '保留天数需在 ' + SF.MIN_RETENTION_DAYS + ' 到 ' + SF.MAX_RETENTION_DAYS + ' 之间' };
    }
    return { value };
  }

  function syncRetentionControl(force) {
    if (force || document.activeElement !== els.retentionDaysInput) {
      els.retentionDaysInput.value = String(state.retentionDays);
    }
    els.retentionDaysInput.min = String(SF.MIN_RETENTION_DAYS);
    els.retentionDaysInput.max = String(SF.MAX_RETENTION_DAYS);
    els.retentionHint.textContent = '当前保留 ' + SF.formatNumber(state.retentionDays)
      + ' 天；每天后台自动清理一次过期的历史样本、每日屏蔽统计和类型库记录。';
  }

  async function saveRetentionDays() {
    if (retentionSaving) return;
    const validation = validateRetentionDays(els.retentionDaysInput.value);
    if (validation.error) {
      setRetentionError(validation.error);
      els.retentionDaysInput.focus();
      return;
    }
    if (validation.value === state.retentionDays) {
      syncRetentionControl(true);
      setRetentionError('');
      return;
    }
    retentionSaving = true;
    els.retentionSave.disabled = true;
    els.retentionDaysInput.disabled = true;
    setRetentionError('');
    try {
      const response = await request({ type: 'setRetentionDays', days: validation.value });
      applyState(response.state);
      syncRetentionControl(true);
      showToast('数据保留已设为 ' + SF.formatNumber(validation.value) + ' 天，过期数据已清理');
    } catch (error) {
      setRetentionError(error.message || '保存过期时间失败，请重试');
    } finally {
      retentionSaving = false;
      els.retentionSave.disabled = false;
      els.retentionDaysInput.disabled = false;
    }
  }

  // ---------------------------------------------------------------------------
  // State sync
  // ---------------------------------------------------------------------------

  function applyState(value) {
    state = SF.normalizeState(value);
    renderMaster();
    renderStats();
    syncThresholdControl();
    syncComboControl();
    syncFormulaControl();
    syncRetentionControl();
    renderCommentControls();

    // Block-count updates write state frequently while the user browses in
    // another tab. Rebuilding every chip on each such update would be wasted
    // work, so only touch the type/block columns when their content changed.
    const tagKey = JSON.stringify([state.blockedTags, state.learned, state.blockAllLive]);
    if (tagKey !== renderedTagKey) {
      renderedTagKey = tagKey;
      renderTagArea();
    }

    const commentKey = JSON.stringify(state.commentKeywords);
    if (commentKey !== renderedCommentKey) {
      renderedCommentKey = commentKey;
      renderCommentKeywords();
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes[SF.VIDEO_SAMPLES_KEY]) {
      dailyBrowseRefreshToken += 1;
      dailyBrowseStore = changes[SF.VIDEO_SAMPLES_KEY].newValue || null;
      dailyBrowseStoreLoaded = true;
      dailyBrowseSignature = '';
      renderDailyBrowse();
    }
    if (changes[SF.STORAGE_KEY]) applyState(changes[SF.STORAGE_KEY].newValue);
  });

  // Keep the "today" badge and rolling five-day window accurate when the
  // options tab stays open across midnight or is brought back to the front.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    renderStats();
    renderDailyBrowse();
  });
  (function scheduleDailyBrowseRefresh() {
    const now = Date.now();
    const next = new Date(now);
    next.setHours(24, 0, 0, 50);
    window.setTimeout(() => {
      renderStats();
      renderDailyBrowse();
      scheduleDailyBrowseRefresh();
    }, Math.max(1000, next.getTime() - now));
  })();

  chrome.runtime.sendMessage({ type: 'getState' })
    .then((response) => {
      if (!response || !response.ok) throw new Error('状态读取失败');
      return response.state;
    })
    .catch(() => chrome.storage.local.get([SF.STORAGE_KEY, SF.COMMENT_KEYWORDS_KEY]).then((result) => {
      const stored = result[SF.STORAGE_KEY];
      const backup = result[SF.COMMENT_KEYWORDS_KEY];
      if (stored && Array.isArray(backup) && backup.length > 0) {
        const current = Array.isArray(stored.commentKeywords) ? stored.commentKeywords : [];
        if (current.length === 0) return { ...stored, commentKeywords: backup };
      }
      return stored;
    }))
    .then((value) => {
      thresholdPendingValue = null;
      applyState(value);
    })
    .catch(() => {
      applyState(null);
      showToast('读取设置失败，请刷新页面重试', 'error');
    })
    .then(loadDailyBrowse);
})();
