/* global BiliFilter */
(function () {
  'use strict';

  const SF = globalThis.BiliFilter;
  const byId = (id) => document.getElementById(id);

  const toggle = byId('enabledToggle');
  const videoSwitchCard = byId('videoSwitchCard');
  const commentSwitchCard = byId('commentSwitchCard');
  const commentToggle = byId('commentEnabledToggle');
  const commentStatusText = byId('commentStatusText');
  const commentStatusChip = byId('commentStatusChip');
  const commentLabelOff = byId('commentLabelOff');
  const commentLabelOn = byId('commentLabelOn');
  const commentSwitchHint = byId('commentSwitchHint');
  const statusText = byId('statusText');
  const statusChip = byId('statusChip');
  const labelOff = byId('labelOff');
  const labelOn = byId('labelOn');
  const switchHint = byId('switchHint');
  const ruleList = byId('ruleList');
  const ruleCount = byId('ruleCount');
  const emptyRules = byId('emptyRules');
  const errorMessage = byId('errorMessage');
  const openOptions = byId('openOptions');

  const ICONS = {
    views: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/></svg>',
    tags: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/></svg>',
    combo: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13.2 2.8c.4 3.1-1.8 4.7-3.3 6.4-1.3 1.5-2.1 3-2.1 5 0 3 2.3 5.4 5.2 5.4s5.2-2.3 5.2-5.3c0-1.6-.6-3-1.6-4.5-.4 1.4-1.1 2.2-2 2.7.4-3.2-.4-6.4-1.4-9.7Z"/><path d="M10.4 20.8c-2.3-.5-4-2.3-4.5-4.5"/></svg>',
    comment: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a8 8 0 0 1-8 8H7l-4 2 1.3-4.2A8 8 0 1 1 20 11.5Z"/><path d="M8 10.5h8M8 14h5"/></svg>'
  };

  let state = SF.normalizeState(null);
  let busy = false;
  let commentBusy = false;

  function getRules() {
    const rules = [];
    const comboReady = state.comboProfile.ready;
    if (state.comboEnabled) {
      let comboDetail;
      if (state.comboTopPercent >= SF.MAX_COMBO_TOP_PERCENT) {
        comboDetail = '100% · 本规则不隐藏';
      } else if (comboReady) {
        comboDetail = '只保留历史热度前 ' + state.comboTopPercent + '% 的视频';
      } else {
        comboDetail = state.comboMinSamples > 0
          ? '样本不足 ' + SF.formatNumber(state.comboProfile.sampleCount)
            + ' / ' + SF.formatNumber(state.comboMinSamples) + '，暂不生效'
          : '当前窗口还没有可用样本，暂不生效';
      }
      rules.push({
        icon: 'combo',
        title: '组合屏蔽',
        detail: comboDetail,
        active: state.enabled && state.comboEnabled && comboReady
          && state.comboTopPercent < SF.MAX_COMBO_TOP_PERCENT
      });
    }

    if (state.minViewsEnabled && state.minViews > 0) {
      rules.push({
        icon: 'views',
        title: '播放量过滤',
        detail: '少于 ' + SF.formatNumber(state.minViews) + ' 播放',
        active: state.enabled
      });
    }
    const blockedDetails = state.blockedTags.slice();
    if (state.blockAllLive) blockedDetails.unshift('全部直播');
    if (blockedDetails.length > 0) {
      const shown = blockedDetails.slice(0, 3).join('、');
      const more = blockedDetails.length > 3 ? ' 等 ' + blockedDetails.length + ' 种' : '';
      rules.push({
        icon: 'tags',
        title: '类型过滤',
        detail: shown + more,
        fullDetail: blockedDetails.join('、'),
        active: state.enabled
      });
    }
    if (state.commentKeywords.length > 0) {
      const scope = state.commentSubEnabled ? '主回复 + 次级回复' : '仅主回复';
      rules.push({
        icon: 'comment',
        title: '评论屏蔽',
        detail: scope + ' · ' + state.commentKeywords.length + ' 个关键词/表情',
        fullDetail: state.commentKeywords.join('、'),
        active: state.commentEnabled
      });
    }
    return rules;
  }

  function hasActiveHidingRule() {
    if (state.blockedTags.length > 0) return true;
    if (state.blockAllLive) return true;
    if (state.minViewsEnabled && state.minViews > 0) return true;
    return state.comboEnabled
      && state.comboProfile.ready
      && state.comboTopPercent < SF.MAX_COMBO_TOP_PERCENT;
  }

  function createRuleElement(rule) {
    const item = document.createElement('li');
    item.className = 'rule-item' + (rule.active === false ? ' is-inactive' : '');

    const icon = document.createElement('span');
    icon.className = 'rule-icon';
    icon.innerHTML = ICONS[rule.icon];

    const body = document.createElement('div');
    body.className = 'rule-body';

    const title = document.createElement('div');
    title.className = 'rule-title';
    title.textContent = rule.title;

    const detail = document.createElement('div');
    detail.className = 'rule-detail';
    detail.textContent = rule.detail;
    if (rule.fullDetail) detail.title = rule.fullDetail;

    body.append(title, detail);
    item.append(icon, body);
    return item;
  }

  function render() {
    const enabled = state.enabled;
    const commentEnabled = state.commentEnabled;
    const rules = getRules();
    const hasRules = rules.length > 0;
    const hasHidingRule = hasActiveHidingRule();

    videoSwitchCard.classList.toggle('is-on', enabled);
    commentSwitchCard.classList.toggle('is-on', commentEnabled);
    toggle.checked = enabled;
    toggle.disabled = busy;
    commentToggle.checked = commentEnabled;
    commentToggle.disabled = commentBusy;

    statusText.textContent = enabled ? '屏蔽中' : '原版';
    statusChip.textContent = enabled ? '生效中' : '已关闭';
    labelOff.classList.toggle('is-active', !enabled);
    labelOn.classList.toggle('is-active', enabled);
    commentStatusText.textContent = commentEnabled ? '屏蔽中' : '原版';
    commentStatusChip.textContent = commentEnabled ? '生效中' : '已关闭';
    commentLabelOff.classList.toggle('is-active', !commentEnabled);
    commentLabelOn.classList.toggle('is-active', commentEnabled);

    if (enabled) {
      if (!hasRules) {
        switchHint.textContent = '过滤已开启，但还没有设置规则';
      } else if (!hasHidingRule) {
        if (state.comboEnabled && state.comboTopPercent >= SF.MAX_COMBO_TOP_PERCENT) {
          switchHint.textContent = '组合屏蔽为 100%，当前不会隐藏任何视频';
        } else if (state.comboEnabled && !state.comboProfile.ready) {
          switchHint.textContent = state.comboMinSamples > 0
            ? '历史样本未达到启用门槛（' + SF.formatNumber(state.comboProfile.sampleCount)
              + ' / ' + SF.formatNumber(state.comboMinSamples) + '），组合屏蔽暂未生效'
            : '当前窗口还没有可用样本，组合屏蔽暂未生效';
        } else {
          switchHint.textContent = '当前没有会隐藏视频的规则';
        }
      } else {
        switchHint.textContent = '符合规则的视频会被自动隐藏';
      }
    } else {
      switchHint.textContent = '关闭后不隐藏任何视频，页面保持原版';
    }

    if (commentEnabled) {
      if (state.commentKeywords.length === 0) {
        commentSwitchHint.textContent = '还没有设置评论关键词或表情';
      } else if (state.commentSubEnabled) {
        commentSwitchHint.textContent = '已设置 ' + state.commentKeywords.length
          + ' 个关键词/表情，匹配的楼层和次级回复都会被隐藏';
      } else {
        commentSwitchHint.textContent = '已设置 ' + state.commentKeywords.length
          + ' 个关键词/表情，匹配的主回复楼层会被隐藏';
      }
    } else {
      commentSwitchHint.textContent = '关闭后评论保持原样';
    }

    ruleList.replaceChildren(...rules.map(createRuleElement));
    ruleList.hidden = !hasRules;
    emptyRules.hidden = hasRules;
    ruleCount.textContent = hasRules ? rules.length + ' 条' : '0 条';
  }

  function showError(message) {
    errorMessage.textContent = message || '';
    errorMessage.hidden = !message;
  }

  toggle.addEventListener('change', async () => {
    if (busy) return;
    const wanted = toggle.checked;
    const previous = state;

    busy = true;
    showError('');
    state = { ...state, enabled: wanted };
    render();

    try {
      const response = await chrome.runtime.sendMessage({ type: 'setEnabled', enabled: wanted });
      if (!response || !response.ok) throw new Error(response && response.error ? response.error : '保存失败');
      state = SF.normalizeState(response.state);
    } catch (error) {
      state = previous;
      showError('开关保存失败，请重试');
    } finally {
      busy = false;
      render();
    }
  });

  commentToggle.addEventListener('change', async () => {
    if (commentBusy) return;
    const wanted = commentToggle.checked;
    const previous = state;

    commentBusy = true;
    showError('');
    state = { ...state, commentEnabled: wanted };
    render();

    try {
      const response = await chrome.runtime.sendMessage({ type: 'setCommentEnabled', enabled: wanted });
      if (!response || !response.ok) throw new Error(response && response.error ? response.error : '保存失败');
      state = SF.normalizeState(response.state);
    } catch (error) {
      state = previous;
      showError('评论开关保存失败，请重试');
    } finally {
      commentBusy = false;
      render();
    }
  });

  openOptions.addEventListener('click', () => {
    try {
      chrome.runtime.openOptionsPage();
    } catch (error) {
      window.open(chrome.runtime.getURL('options.html'), '_blank', 'noopener');
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[SF.STORAGE_KEY]) return;
    state = SF.normalizeState(changes[SF.STORAGE_KEY].newValue);
    render();
  });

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
      state = SF.normalizeState(value);
      render();
    })
    .catch(() => {
      render();
      showError('读取设置失败，请重新打开弹窗');
    });
})();
