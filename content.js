/* global BiliFilter */
(function () {
  'use strict';

  const SF = globalThis.BiliFilter;
  if (!SF || globalThis.__biliFilterContentActive) return;
  globalThis.__biliFilterContentActive = true;

  const STORAGE_KEY = SF.STORAGE_KEY;
  const HIDDEN_ATTR = 'data-bili-filter-hidden';
  const CARD_SELECTOR = [
    '.bili-video-card',
    '.floor-single-card',
    '.bili-live-card',
    '.video-card',
    '.video-page-card-small',
    '.video-card-ad-small',
    '.rank-item',
    '.bili-dyn-card-video',
    '.bili-dyn-card-ugc',
    '.fav-video-card',
    '.small-item',
    'a[href*="live.bilibili.com/"]'
  ].join(',');
  const STATS_SKIP_SELECTOR = [
    '.bili-video-card__stats--left',
    '.bili-video-card__stats--ad',
    // Use exact class names here. A substring selector such as
    // [class*="no-interest"] would also match .bili-video-card.enable-no-interest
    // (the card root itself), causing every label in those cards to be skipped.
    '.bili-video-card__no-interest',
    '.bili-watch-later',
    '.bili-watch-later--wrap',
    '.van-watchlater',
    '.watch-later',
    '.ad-feedback-entry',
    '.ad-feedback-menu',
    '.ad-feedback-menu-popover',
    '.ad-feedback-menu-reference'
  ].join(',');
  const PUBLISH_TIME_SELECTOR = [
    '.bili-video-card__info--date',
    '.bili-cover-card__date',
    '.bili-cover-card__info--date',
    '.bili-cover-card__stat--date',
    '.video-card__info--date'
  ].join(',');
  const COMMENT_HIDDEN_ATTR = 'data-bili-filter-comment-hidden';
  const COMMENT_SCOPE_SELECTOR = '#comment, #comment-body, .playlist-comment';
  const COMMENT_TRIGGER_SELECTOR = COMMENT_SCOPE_SELECTOR + ', bili-comments, #commentapp';
  const SCAN_DELAY_MS = 140;
  const COMMENT_SCAN_DELAY_MS = 180;
  const COMMENT_RECHECK_MS = 1500;
  const TOP_LEFT_BADGE_SELECTOR = [
    '.badge .floor-title',
    '.floor-title',
    '.bili-video-card__badge',
    '.bili-cover-card__badge',
    '.bili-video-card__info--badge'
  ].join(',');

  let state = SF.normalizeState(null);
  let stateReady = false;
  let blockedTagsByKey = new Map();
  let scanTimer = 0;
  let pendingFull = false;
  const reportedCards = new WeakSet();
  const reportedSampleCards = new WeakSet();
  const countedTargets = new WeakSet();
  const countedCommentTargets = new WeakSet();
  let pendingBlockedEvents = [];
  let pendingCommentBlocked = 0;
  let blockedReportTimer = 0;
  let heatFormula = '';
  let heatEvaluator = null;
  let commentScanTimer = 0;
  let commentRecheckTimer = 0;
  let commentObserver = null;
  const observedCommentRoots = new WeakSet();
  const hiddenCommentTargets = new Set();
  const originalCommentDisplay = new WeakMap();

  function cleanText(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** Text that belongs directly to an element, not its children. */
  function ownText(element) {
    if (!element) return '';
    let text = '';
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) text += ' ' + node.nodeValue;
    }
    return cleanText(text);
  }

  function createTypeCollector() {
    const labels = [];
    const seen = new Set();
    return {
      labels,
      add(rawValue) {
        const label = SF.cleanTag(rawValue);
        if (!SF.isPlausibleTypeLabel(label)) return;
        if (SF.isPublishTimeLabel(label)) return;
        const key = SF.normalizeTag(label);
        if (!key || seen.has(key)) return;
        seen.add(key);
        labels.push(label);
      }
    };
  }

  function extractTopLeftBadge(card) {
    for (const element of card.querySelectorAll(TOP_LEFT_BADGE_SELECTOR)) {
      const text = cleanText(element.textContent);
      if (text) return text;
    }
    return '';
  }

  function isLiveCard(card, badge) {
    if (card.matches('.bili-live-card')) return true;
    if (SF.isLiveTypeLabel(badge)) return true;
    if (card.querySelector('.living, .bili-live-card__info--living, .bili-live-card__stats--area')) {
      return true;
    }
    return Boolean(card.querySelector('a[href*="live.bilibili.com"]'));
  }

  function formatLiveTypes(labels) {
    const types = [];
    const seen = new Set();
    for (const label of labels) {
      const tag = SF.makeLiveTypeTag(label);
      if (!tag) continue;
      const key = SF.normalizeTag(tag);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      types.push(tag);
    }
    return types;
  }

  function parseFirstCount(element) {
    if (!element) return null;
    return SF.parseCount(element.textContent || '');
  }

  function extractPublishedAt(card, now) {
    const preferred = card.querySelector(PUBLISH_TIME_SELECTOR);
    if (preferred) {
      const parsed = SF.parsePublishTime(preferred.textContent, now);
      if (parsed !== null) return parsed;
    }
    // Fallback for cards whose date class is not in the known list. Only
    // accept leaf text that really parses as a publish time, so durations and
    // other numeric labels can never be mistaken for one.
    for (const element of card.querySelectorAll('[class*="date"], [class*="Date"], [class*="time"]')) {
      if (element.children.length > 0) continue;
      const text = cleanText(element.textContent);
      if (!SF.isPublishTimeLabel(text)) continue;
      const parsed = SF.parsePublishTime(text, now);
      if (parsed !== null) return parsed;
    }
    return null;
  }

  /**
   * Read labels in the stats row at the bottom of a cover. View/danmaku counts
   * live in --left and are ignored; a duration-like label is not a type.
   */
  function collectStatsLabels(statsElement, collector, onDuration) {
    if (!statsElement) return;
    for (const element of statsElement.querySelectorAll('*')) {
      if (element.closest(STATS_SKIP_SELECTOR)) continue;
      const text = ownText(element);
      if (!text) continue;
      if (SF.isDurationLabel(text)) {
        if (onDuration) onDuration(SF.cleanTag(text));
        continue;
      }
      collector.add(text);
    }
  }

  /**
   * Some ad cards have no "广告" text at all: Bilibili renders a small rocket
   * icon at the right end of the stats row instead. Treat an unlabelled,
   * icon-only item in that slot as the ad type.
   */
  function hasIconOnlyAdMarker(statsElement) {
    if (!statsElement) return false;
    const iconSelector = [
      'svg.vui_icon',
      '.vui_icon',
      'svg.bili-video-card__stats--icon',
      '.bili-video-card__stats--icon',
      '.bili-video-card__stats--ad'
    ].join(',');
    for (const child of statsElement.children) {
      if (child.matches('.bili-video-card__stats--left, .bili-video-card__stats__duration')) {
        continue;
      }
      if (cleanText(child.textContent)) continue;
      if (child.matches(iconSelector) || child.querySelector(iconSelector)) return true;
    }
    return false;
  }

  function extractBiliVideoCard(card, now) {
    if (!card.querySelector('.bili-video-card__wrap')) return null;
    const badge = extractTopLeftBadge(card);
    const live = isLiveCard(card, badge);

    // Newer Bilibili card markup (seen on space pages, rolling out elsewhere):
    // .bili-cover-card uses its own stats and tag row.
    const coverStats = card.querySelector('.bili-cover-card__stats');
    if (coverStats) {
      const coverCollector = createTypeCollector();
      let coverDuration = '';
      let coverViews = null;
      let coverPublishedAt = extractPublishedAt(card, now);
      for (const statElement of coverStats.querySelectorAll('.bili-cover-card__stat')) {
        const text = cleanText(statElement.textContent);
        if (!text) continue;
        if (SF.isDurationLabel(text)) {
          if (!coverDuration) coverDuration = SF.cleanTag(text);
          continue;
        }
        if (SF.isPublishTimeLabel(text)) {
          if (coverPublishedAt === null) coverPublishedAt = SF.parsePublishTime(text, now);
          continue;
        }
        const count = SF.parseCount(text);
        if (count !== null) {
          if (coverViews === null) coverViews = count;
          continue;
        }
        coverCollector.add(text);
      }
      for (const tagElement of card.querySelectorAll('.bili-cover-card__tag')) {
        coverCollector.add(cleanText(tagElement.textContent));
      }
      if (badge && !live) coverCollector.add(badge);
      const coverTypes = live ? formatLiveTypes(coverCollector.labels) : coverCollector.labels;
      if (!coverDuration && coverTypes.length === 0 && !live) return null;
      return {
        isVideo: Boolean(coverDuration),
        live,
        views: coverViews,
        types: coverTypes,
        publishedAt: coverPublishedAt
      };
    }

    const statsElement = card.querySelector('.bili-video-card__stats');
    if (!statsElement) return null;

    const collector = createTypeCollector();
    let duration = '';
    collectStatsLabels(statsElement, collector, (label) => {
      if (!duration) duration = label;
    });

    // Some ad cards use only a rocket icon, or a hidden "广告" marker.
    if (
      statsElement.querySelector('.bili-video-card__stats--ad') ||
      card.querySelector('.bili-video-card__info--ad, .bili-video-card__info--creative-ad') ||
      hasIconOnlyAdMarker(statsElement)
    ) {
      collector.add('广告');
    }

    if (badge && !live) collector.add(badge);
    const types = live ? formatLiveTypes(collector.labels) : collector.labels;
    if (!duration && types.length === 0 && !live) return null;

    return {
      isVideo: Boolean(duration),
      live,
      views: parseFirstCount(statsElement.querySelector('.bili-video-card__stats--left .bili-video-card__stats--item')),
      types,
      publishedAt: extractPublishedAt(card, now)
    };
  }

  function extractFloorCard(card, now) {
    const collector = createTypeCollector();
    let duration = '';
    const badge = extractTopLeftBadge(card);
    const live = isLiveCard(card, badge);

    const statsElement = card.querySelector('.bili-video-card__stats');
    collectStatsLabels(statsElement, collector, (label) => {
      if (!duration) duration = label;
    });
    if (badge && !live) collector.add(badge);
    const types = live ? formatLiveTypes(collector.labels) : collector.labels;

    if (!duration && types.length === 0 && !live) return null;

    return {
      isVideo: Boolean(duration),
      live,
      views: parseFirstCount(statsElement && statsElement.querySelector('.bili-video-card__stats--left .bili-video-card__stats--item')),
      types,
      publishedAt: extractPublishedAt(card, now)
    };
  }

  function extractLiveCard(card) {
    if (!card.querySelector('.bili-live-card__wrap')) return null;
    const collector = createTypeCollector();
    for (const element of card.querySelectorAll('.bili-live-card__stats--area')) {
      for (const child of [element, ...element.querySelectorAll('*')]) {
        const text = ownText(child);
        if (text) collector.add(text);
      }
      const fullText = cleanText(element.textContent);
      if (fullText) collector.add(fullText);
    }
    const badge = extractTopLeftBadge(card);
    if (badge && !SF.isLiveTypeLabel(badge)) collector.add(badge);
    return {
      isVideo: false,
      live: true,
      views: null,
      types: formatLiveTypes(collector.labels),
      publishedAt: null
    };
  }

  function isLiveRoomCardAnchor(card) {
    if (!card.matches('a[href]')) return false;
    if (card.closest('.bili-video-card, .floor-single-card, .bili-live-card, .video-card, .video-page-card-small, .video-card-ad-small')) {
      return false;
    }
    let url;
    try {
      url = new URL(card.getAttribute('href'), location.href);
    } catch (error) {
      return false;
    }
    if (url.protocol !== 'https:' || url.hostname !== 'live.bilibili.com') return false;
    return /^\/\d+\/?$/.test(url.pathname);
  }

  /**
   * live.bilibili.com renders room cards as bare <a> elements without a stable
   * card class. The live area name sits in the bottom overlay next to the
   * viewer count, for example 流放之路 / 虚拟男V / 主机游戏.
   */
  function extractLiveRoomCard(card) {
    if (!isLiveRoomCardAnchor(card)) return null;
    const collector = createTypeCollector();
    let foundArea = false;
    for (const span of card.querySelectorAll('[class*="bottom-8px"] > span')) {
      const text = cleanText(span.textContent);
      if (!text) continue;
      foundArea = true;
      collector.add(text);
    }
    if (!foundArea) {
      for (const span of card.querySelectorAll('span')) {
        if (span.children.length > 0) continue;
        if (span.getAttribute('class')) continue;
        if (span.closest('[title], svg')) continue;
        const text = cleanText(span.textContent);
        if (!text) continue;
        if (SF.isDurationLabel(text) || SF.isPublishTimeLabel(text)) continue;
        if (SF.parseCount(text) !== null) continue;
        collector.add(text);
      }
    }
    return {
      isVideo: false,
      live: true,
      views: null,
      types: formatLiveTypes(collector.labels),
      publishedAt: null
    };
  }

  /**
   * The popular page uses horizontal .video-card rows and does not render a
   * duration on the cover. The element is an unambiguous video card.
   */
  function extractPopularVideoCard(card, now) {
    if (!card.querySelector('.video-card__content') || !card.querySelector('.video-name')) return null;
    if (!card.querySelector('a[href*="/video/"]')) return null;
    return {
      isVideo: true,
      views: parseFirstCount(card.querySelector('.play-text')),
      types: [],
      publishedAt: extractPublishedAt(card, now)
    };
  }

  function extractRelatedVideoCard(card, now) {
    if (!card.querySelector('.pic-box') || !card.querySelector('.info .title')) return null;
    const durationText = cleanText(card.querySelector('.duration') && card.querySelector('.duration').textContent);
    if (!SF.isDurationLabel(durationText)) return null;
    return {
      isVideo: true,
      views: parseFirstCount(card.querySelector('.playinfo')),
      types: [],
      publishedAt: extractPublishedAt(card, now)
    };
  }

  function extractRelatedAdCard(card) {
    if (!card.querySelector('.ad-report')) return null;
    return { isVideo: false, views: null, types: ['广告'], publishedAt: null };
  }

  /**
   * Ranking pages (for example /v/popular/rank/all) use a plain
   * <li class="rank-item"> card instead of the home feed classes.
   */
  function extractRankCard(card, now) {
    if (!card.matches('.rank-item')) return null;
    if (!card.querySelector('a[href*="/video/"]')) return null;
    let views = null;
    for (const box of card.querySelectorAll('.detail-state .data-box')) {
      const count = SF.parseCount(cleanText(box.textContent));
      if (count !== null) {
        views = count;
        break;
      }
    }
    return {
      isVideo: true,
      live: false,
      views,
      types: [],
      publishedAt: extractPublishedAt(card, now)
    };
  }

  /**
   * Dynamic feed video cards. Newer dynamic posts use .bili-dyn-card-video
   * anchors; forwarded or embedded videos use .bili-dyn-card-ugc blocks.
   */
  function extractDynVideoCard(card, now) {
    if (card.matches('.bili-dyn-card-video')) {
      if (!card.querySelector('.bili-dyn-card-video__cover') && !card.matches('a[href]')) {
        return null;
      }
      const statItem = card.querySelector('.bili-dyn-card-video__stat__item');
      return {
        isVideo: true,
        live: false,
        views: parseFirstCount(statItem),
        types: [],
        publishedAt: extractPublishedAt(card, now)
      };
    }
    if (card.matches('.bili-dyn-card-ugc')) {
      const statItem = card.querySelector(
        '.bili-dyn-card-ugc__detail__stat .bili-dyn-card-video__stat__item'
      );
      return {
        isVideo: true,
        live: false,
        views: parseFirstCount(statItem),
        types: [],
        publishedAt: extractPublishedAt(card, now)
      };
    }
    return null;
  }

  /**
   * Older favorites / space layouts that predate the shared bili-video-card
   * component. They still expose a video link, cover and optional stats.
   */
  function extractLegacyCard(card, now) {
    if (!card.matches('.fav-video-card, .small-item')) return null;
    if (card.querySelector('.bili-video-card, .video-card, .floor-single-card, .bili-live-card, .video-page-card-small, .rank-item, .bili-dyn-card-video, .bili-dyn-card-ugc')) {
      return null;
    }
    const link = card.querySelector('a[href*="/video/"]');
    if (!link) return null;
    if (!card.querySelector('img, picture, .cover, [class*="cover"]')) return null;
    let views = null;
    for (const selector of ['.play-text', '.play', '.video-stat', '.meta']) {
      const element = card.querySelector(selector);
      if (!element) continue;
      const count = SF.parseCount(cleanText(element.textContent));
      if (count !== null) {
        views = count;
        break;
      }
    }
    return {
      isVideo: true,
      live: false,
      views,
      types: [],
      publishedAt: extractPublishedAt(card, now)
    };
  }

  function extractCardAuthor(card) {
    if (!card) return '';
    const selectors = [
      '.bili-video-card__info--author',
      '.bili-cover-card__info--author',
      '.bili-cover-card__author',
      '.bili-cover-card__author-name',
      '.video-card__info--author',
      '.up-name',
      '.author-name'
    ];
    for (const selector of selectors) {
      for (const element of card.querySelectorAll(selector)) {
        const text = cleanText(element.textContent);
        if (text) return text;
      }
    }
    // Fallback: the owner link also contains the publish date on some cards.
    const owner = card.querySelector(
      '.bili-video-card__info--owner, .video-card__info--owner, a[href*="space.bilibili.com"]'
    );
    if (!owner) return '';
    let text = cleanText(owner.textContent);
    const date = owner.querySelector(
      '.bili-video-card__info--date, .bili-cover-card__info--date, .bili-cover-card__date'
    );
    const dateText = date ? cleanText(date.textContent) : '';
    if (dateText && text.endsWith(dateText)) {
      text = cleanText(text.slice(0, text.length - dateText.length));
    }
    return text;
  }

  function extractCardBvid(card) {
    if (!card) return '';
    const titleSelectors = [
      '.bili-video-card__info--tit',
      '.bili-cover-card__title',
      '.video-card__info--tit',
      '.video-name',
      '.info .title'
    ];
    for (const selector of titleSelectors) {
      for (const title of card.querySelectorAll(selector)) {
        const link = title.closest('a[href]') || title.querySelector('a[href]');
        if (!link) continue;
        const bvid = SF.parseBvid(link.getAttribute('href') || '');
        if (bvid) return bvid;
      }
    }
    for (const link of card.querySelectorAll('a[href*="/video/"]')) {
      const bvid = SF.parseBvid(link.getAttribute('href') || '');
      if (bvid) return bvid;
    }
    if (card.getAttribute) {
      const bvid = SF.parseBvid(card.getAttribute('data-bvid') || '');
      if (bvid) return bvid;
    }
    for (const holder of card.querySelectorAll('[data-bvid]')) {
      const bvid = SF.parseBvid(holder.getAttribute('data-bvid') || '');
      if (bvid) return bvid;
    }
    return '';
  }

  function extractCard(card, now) {
    let info = null;
    if (card.matches('.bili-video-card')) info = extractBiliVideoCard(card, now);
    else if (card.matches('.floor-single-card')) info = extractFloorCard(card, now);
    else if (card.matches('.bili-live-card')) info = extractLiveCard(card);
    else if (card.matches('.video-page-card-small')) info = extractRelatedVideoCard(card, now);
    else if (card.matches('.video-card-ad-small')) info = extractRelatedAdCard(card);
    else if (card.matches('.video-card')) info = extractPopularVideoCard(card, now);
    else if (card.matches('.rank-item')) info = extractRankCard(card, now);
    else if (card.matches('.bili-dyn-card-video, .bili-dyn-card-ugc')) info = extractDynVideoCard(card, now);
    else if (card.matches('.fav-video-card, .small-item')) info = extractLegacyCard(card, now);
    else if (card.matches('a[href*="live.bilibili.com/"]')) info = extractLiveRoomCard(card);
    if (!info) return null;
    info.bvid = extractCardBvid(card);
    info.author = extractCardAuthor(card);
    info.live = Boolean(info.live);
    return info;
  }

  function getHideTarget(card) {
    // Bilibili wraps cards in dedicated grid / flex items on several pages:
    // .feed-card on the home feed, .video-list-item in search results. Hiding
    // only the inner card would leave an empty cell behind.
    const item = card.closest(
      '.feed-card, .video-list-item, .upload-video-card, .history-card, .video-list__item, .bili-dyn-list__item, .fav-video-card, .small-item'
    );
    if (item) return item;

    // live.bilibili.com room cards are bare <a> elements inside a dedicated
    // sized item wrapper (there is no card class to target).
    if (card.matches('a[href*="live.bilibili.com/"]')) {
      const parent = card.parentElement;
      if (
        parent
        && parent !== document.body
        && parent !== document.documentElement
        && parent.children.length === 1
        && parent.querySelectorAll(CARD_SELECTOR).length <= 1
      ) {
        return parent;
      }
    }

    // Fallback for layouts without one of the known wrappers: if the card is
    // directly inside a multi-item grid/flex container, the card itself is the
    // layout item and can be hidden directly. Otherwise walk up until the
    // wrapper that is a direct child of such a container.
    let node = card;
    for (let depth = 0; depth < 4 && node.parentElement; depth += 1) {
      const parent = node.parentElement;
      if (parent === document.body || parent === document.documentElement) break;
      const style = window.getComputedStyle(parent);
      if ((style.display === 'grid' || style.display === 'flex') && parent.children.length > 1) {
        // Never hide an ancestor that contains several cards.
        if (node.querySelectorAll(CARD_SELECTOR).length <= 1) return node;
        break;
      }
      node = parent;
    }
    return card;
  }

  function getHideReason(info, heatScore) {
    if (!state.enabled) return null;
    if (info.live && state.blockAllLive) {
      return { reason: 'type', tag: SF.LIVE_TYPE_GROUP };
    }
    for (const type of info.types) {
      if (SF.isNonBlockableType(type)) continue;
      const key = SF.normalizeTag(type);
      if (blockedTagsByKey.has(key)) {
        return { reason: 'type', tag: blockedTagsByKey.get(key) };
      }
    }
    if (state.comboEnabled) {
      const profile = state.comboProfile;
      if (
        state.comboTopPercent < SF.MAX_COMBO_TOP_PERCENT &&
        profile.ready &&
        Number.isFinite(profile.threshold) &&
        Number.isFinite(heatScore) &&
        heatScore < profile.threshold
      ) {
        return { reason: 'combo' };
      }
    }
    if (
      info.isVideo &&
      state.minViewsEnabled &&
      state.minViews > 0 &&
      Number.isFinite(info.views) &&
      info.views < state.minViews
    ) {
      return { reason: 'views' };
    }
    return null;
  }

  function setHidden(element, reason) {
    if (!element) return false;
    if (reason) {
      const alreadyHidden = element.hasAttribute(HIDDEN_ATTR);
      if (element.getAttribute(HIDDEN_ATTR) !== reason) element.setAttribute(HIDDEN_ATTR, reason);
      return !alreadyHidden;
    } else if (element.hasAttribute(HIDDEN_ATTR)) {
      element.removeAttribute(HIDDEN_ATTR);
    }
    return false;
  }

  function clearAllHidden() {
    for (const element of document.querySelectorAll('[' + HIDDEN_ATTR + ']')) {
      element.removeAttribute(HIDDEN_ATTR);
    }
  }

  // ---------------------------------------------------------------------------
  // Comment blocking
  // ---------------------------------------------------------------------------

  function walkShadowTree(root, visit, options) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const skip = options && options.skip;
    for (const element of root.querySelectorAll('*')) {
      if (skip && skip(element)) continue;
      visit(element);
      if (element.shadowRoot) walkShadowTree(element.shadowRoot, visit, options);
    }
  }

  function findCommentTargets() {
    const threads = new Set();
    const replies = new Set();
    const shadowRoots = [];
    const seenShadowRoots = new Set();
    const trackRoot = (root) => {
      if (!root || seenShadowRoots.has(root)) return;
      seenShadowRoots.add(root);
      shadowRoots.push(root);
    };

    // New Bilibili comment section: Lit web components inside open shadow roots.
    for (const container of document.querySelectorAll('bili-comments')) {
      const root = container.shadowRoot;
      if (!root) continue;
      trackRoot(root);
      walkShadowTree(root, (element) => {
        const tag = element.tagName;
        if (tag === 'BILI-COMMENT-THREAD-RENDERER') threads.add(element);
        else if (tag === 'BILI-COMMENT-REPLY-RENDERER') replies.add(element);
        if (element.shadowRoot) trackRoot(element.shadowRoot);
      });
    }

    // Old comment section markup, still used on some Bilibili pages.
    const oldRoots = new Set();
    const oldReplies = new Set();
    for (const scope of document.querySelectorAll(COMMENT_SCOPE_SELECTOR)) {
      for (const element of scope.querySelectorAll('.reply-item')) oldRoots.add(element);
      for (const element of scope.querySelectorAll('.sub-reply-item')) oldReplies.add(element);
    }

    return {
      threads: Array.from(threads),
      replies: Array.from(replies),
      shadowRoots,
      oldRoots: Array.from(oldRoots),
      oldReplies: Array.from(oldReplies)
    };
  }

  function collectTextAndAlts(root, parts, skipElement) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      if (root.nodeValue) parts.push(root.nodeValue);
      return;
    }
    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
    if (root.nodeType === Node.ELEMENT_NODE) {
      if (skipElement && skipElement(root)) return;
      if (root.tagName === 'IMG') {
        const alt = root.getAttribute('alt');
        if (alt) parts.push(' ', alt, ' ');
      }
    }
    if (root.shadowRoot) collectTextAndAlts(root.shadowRoot, parts, skipElement);
    for (const child of root.childNodes) collectTextAndAlts(child, parts, skipElement);
  }

  function readCommentMessage(host) {
    const data = host && host.__data;
    if (!data || typeof data !== 'object') return '';
    const content = data.content;
    if (!content || typeof content !== 'object') return '';
    return typeof content.message === 'string' ? content.message : '';
  }

  /**
   * Read the rendered rich text of one comment. Emoji codes live in the
   * image alt attribute, so they must be collected separately from text.
   * Root threads skip the nested reply subtrees.
   */
  function collectRichTextContent(host, isRoot) {
    const parts = [];
    if (!host.shadowRoot) return '';
    const skip = isRoot
      ? (element) => element.tagName === 'BILI-COMMENT-REPLY-RENDERER'
        || element.tagName === 'BILI-COMMENT-REPLIES-RENDERER'
      : null;
    walkShadowTree(host.shadowRoot, (element) => {
      if (element.tagName === 'BILI-RICH-TEXT') collectTextAndAlts(element, parts);
    }, skip ? { skip } : undefined);
    return parts.join(' ');
  }

  function extractNewCommentContent(host, isRoot) {
    const message = readCommentMessage(host);
    const richText = collectRichTextContent(host, isRoot);
    return [message, richText].filter(Boolean).join(' ');
  }

  function extractOldCommentContent(element) {
    const contentElement = element.matches('.sub-reply-item')
      ? element.querySelector('.reply-content')
      : element.querySelector('.root-reply-container .reply-content') || element.querySelector('.reply-content');
    if (!contentElement) return '';
    const parts = [];
    collectTextAndAlts(
      contentElement,
      parts,
      (node) => Boolean(node.matches && node.matches('.jump-link.user'))
    );
    return parts.join(' ');
  }

  function hideCommentElement(element) {
    if (!element) return;
    if (!countedCommentTargets.has(element)) {
      countedCommentTargets.add(element);
      queueCommentBlockedReport();
    }
    if (!hiddenCommentTargets.has(element)) {
      hiddenCommentTargets.add(element);
      originalCommentDisplay.set(element, {
        value: element.style.getPropertyValue('display'),
        priority: element.style.getPropertyPriority('display')
      });
    }
    element.setAttribute(COMMENT_HIDDEN_ATTR, '');
    if (
      element.style.getPropertyValue('display') !== 'none' ||
      element.style.getPropertyPriority('display') !== 'important'
    ) {
      element.style.setProperty('display', 'none', 'important');
    }
  }

  function showCommentElement(element) {
    if (!element) return;
    if (!hiddenCommentTargets.has(element)) {
      if (element.hasAttribute(COMMENT_HIDDEN_ATTR)) {
        element.removeAttribute(COMMENT_HIDDEN_ATTR);
        element.style.removeProperty('display');
      }
      return;
    }
    const original = originalCommentDisplay.get(element);
    if (original && original.value) {
      element.style.setProperty('display', original.value, original.priority || '');
    } else {
      element.style.removeProperty('display');
    }
    element.removeAttribute(COMMENT_HIDDEN_ATTR);
    hiddenCommentTargets.delete(element);
    originalCommentDisplay.delete(element);
  }

  function pruneHiddenCommentTargets() {
    for (const element of Array.from(hiddenCommentTargets)) {
      if (element.isConnected) continue;
      hiddenCommentTargets.delete(element);
      originalCommentDisplay.delete(element);
    }
  }

  function ensureCommentObserver() {
    if (!commentObserver) {
      commentObserver = new MutationObserver(() => scheduleCommentScan());
    }
    return commentObserver;
  }

  function observeCommentShadowRoots(shadowRoots) {
    const observer = ensureCommentObserver();
    for (const root of shadowRoots) {
      if (observedCommentRoots.has(root)) continue;
      observedCommentRoots.add(root);
      try {
        observer.observe(root, {
          childList: true,
          subtree: true,
          characterData: true
        });
      } catch (error) {
        // Ignore roots that are no longer observable.
      }
    }
  }

  function commentScanNeeded() {
    return stateReady
      && ((state.commentEnabled && state.commentKeywords.length > 0) || hiddenCommentTargets.size > 0);
  }

  function scheduleCommentScan() {
    if (commentScanTimer) return;
    commentScanTimer = window.setTimeout(() => {
      commentScanTimer = 0;
      scanComments();
    }, COMMENT_SCAN_DELAY_MS);
  }

  function scanComments() {
    if (!stateReady) return;
    try {
      const targets = findCommentTargets();
      observeCommentShadowRoots(targets.shadowRoots);
      pruneHiddenCommentTargets();

      const active = state.commentEnabled && state.commentKeywords.length > 0;
      if (!active) {
        for (const element of Array.from(hiddenCommentTargets)) showCommentElement(element);
        return;
      }

      const subActive = state.commentSubEnabled;
      for (const thread of targets.threads) {
        const keyword = SF.findCommentKeyword(state.commentKeywords, extractNewCommentContent(thread, true));
        if (keyword) hideCommentElement(thread);
        else showCommentElement(thread);
      }
      for (const reply of targets.replies) {
        if (!subActive) {
          showCommentElement(reply);
          continue;
        }
        const keyword = SF.findCommentKeyword(state.commentKeywords, extractNewCommentContent(reply, false));
        if (keyword) hideCommentElement(reply);
        else showCommentElement(reply);
      }
      for (const oldRoot of targets.oldRoots) {
        const keyword = SF.findCommentKeyword(state.commentKeywords, extractOldCommentContent(oldRoot));
        if (keyword) hideCommentElement(oldRoot);
        else showCommentElement(oldRoot);
      }
      for (const oldReply of targets.oldReplies) {
        if (!subActive) {
          showCommentElement(oldReply);
          continue;
        }
        const keyword = SF.findCommentKeyword(state.commentKeywords, extractOldCommentContent(oldReply));
        if (keyword) hideCommentElement(oldReply);
        else showCommentElement(oldReply);
      }
    } catch (error) {
      // Ignore one malformed comment tree and retry on the next scan.
    }
  }

  function reportTypes(types) {
    for (let index = 0; index < types.length; index += SF.MAX_LEARNED_REPORT) {
      const batch = types.slice(index, index + SF.MAX_LEARNED_REPORT);
      try {
        const request = chrome.runtime.sendMessage({ type: 'learnTags', tags: batch });
        if (request && typeof request.catch === 'function') request.catch(() => {});
      } catch (error) {
        // Extension reloaded or context invalidated: nothing useful to do.
      }
    }
  }

  function reportVideoSamples(samples, seenAt) {
    for (let index = 0; index < samples.length; index += SF.MAX_VIDEO_SAMPLES_REPORT) {
      const batch = samples.slice(index, index + SF.MAX_VIDEO_SAMPLES_REPORT);
      try {
        const request = chrome.runtime.sendMessage({
          type: 'recordVideoSamples',
          samples: batch,
          seenAt
        });
        if (request && typeof request.catch === 'function') request.catch(() => {});
      } catch (error) {
        // Extension reloaded or context invalidated: nothing useful to do.
      }
    }
  }

  function sendBlockedReport(events) {
    if (!events.length) return;
    const byReason = { type: 0, combo: 0, views: 0 };
    const byTag = {};
    for (const event of events) {
      if (!event || !Object.prototype.hasOwnProperty.call(byReason, event.reason)) continue;
      byReason[event.reason] += 1;
      if (event.reason === 'type' && event.tag) {
        byTag[event.tag] = (byTag[event.tag] || 0) + 1;
      }
    }
    try {
      const request = chrome.runtime.sendMessage({
        type: 'reportBlocked',
        count: events.length,
        byReason,
        byTag
      });
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch (error) {
      // Extension reloaded or context invalidated: nothing useful to do.
    }
  }

  function sendCommentBlockedReport(count) {
    let remaining = Math.max(0, Math.floor(Number(count) || 0));
    while (remaining > 0) {
      const batch = Math.min(SF.MAX_BLOCKED_REPORT, remaining);
      remaining -= batch;
      try {
        const request = chrome.runtime.sendMessage({
          type: 'reportCommentBlocked',
          count: batch
        });
        if (request && typeof request.catch === 'function') request.catch(() => {});
      } catch (error) {
        // Extension reloaded or context invalidated: nothing useful to do.
      }
    }
  }

  function flushBlockedReports() {
    if (blockedReportTimer) {
      window.clearTimeout(blockedReportTimer);
      blockedReportTimer = 0;
    }
    const events = pendingBlockedEvents;
    pendingBlockedEvents = [];
    const commentCount = pendingCommentBlocked;
    pendingCommentBlocked = 0;
    for (let index = 0; index < events.length; index += SF.MAX_BLOCKED_REPORT) {
      sendBlockedReport(events.slice(index, index + SF.MAX_BLOCKED_REPORT));
    }
    if (commentCount > 0) sendCommentBlockedReport(commentCount);
  }

  function queueBlockedReport(event) {
    pendingBlockedEvents.push(event);
    if (blockedReportTimer) return;
    blockedReportTimer = window.setTimeout(flushBlockedReports, 400);
  }

  function queueCommentBlockedReport() {
    pendingCommentBlocked += 1;
    if (blockedReportTimer) return;
    blockedReportTimer = window.setTimeout(flushBlockedReports, 400);
  }

  function getHeatEvaluator() {
    if (heatFormula !== state.comboFormula) {
      heatFormula = state.comboFormula;
      const compiled = SF.compileHeatFormula(state.comboFormula);
      heatEvaluator = compiled.ok ? compiled.evaluate : null;
    }
    return heatEvaluator;
  }

  function scan(full) {
    if (full && stateReady) clearAllHidden();

    const cards = document.querySelectorAll(CARD_SELECTOR);
    const seenCards = new Set();
    const entries = [];
    const typeReports = [];
    const sampleReports = [];
    const now = Date.now();

    for (const card of cards) {
      if (!(card instanceof HTMLElement) || seenCards.has(card)) continue;
      seenCards.add(card);

      let info;
      try {
        info = extractCard(card, now);
      } catch (error) {
        continue;
      }
      if (!info) continue;

      entries.push({ card, info });
      if (!reportedCards.has(card)) {
        reportedCards.add(card);
        const labels = new Set();
        if (info.isVideo) labels.add(SF.VIDEO_TYPE);
        for (const type of info.types) labels.add(type);
        for (const label of labels) typeReports.push(label);
      }
      if (!reportedSampleCards.has(card) && info.isVideo) {
        const sample = SF.createVideoSample(info.views, info.publishedAt, now, {
          bvid: info.bvid,
          type: SF.formatSampleType(info.isVideo, info.types),
          author: info.author
        });
        if (sample) {
          reportedSampleCards.add(card);
          sampleReports.push(sample);
        }
      }
    }

    let comboEvaluator = null;
    if (
      stateReady &&
      state.enabled &&
      state.comboEnabled &&
      state.comboTopPercent < SF.MAX_COMBO_TOP_PERCENT &&
      state.comboProfile.ready &&
      Number.isFinite(state.comboProfile.threshold)
    ) {
      comboEvaluator = getHeatEvaluator();
    }

    if (stateReady) {
      for (const entry of entries) {
        try {
          const target = getHideTarget(entry.card);
          let heatScore = null;
          if (comboEvaluator) {
            const sample = SF.createVideoSample(entry.info.views, entry.info.publishedAt, now);
            if (sample) heatScore = comboEvaluator(sample[1], sample[0]);
          }
          const hide = getHideReason(entry.info, heatScore);
          const newlyHidden = setHidden(
            target,
            hide ? hide.reason : ''
          );
          if (newlyHidden && !countedTargets.has(target)) {
            countedTargets.add(target);
            queueBlockedReport({ reason: hide.reason, tag: hide.tag });
          }
        } catch (error) {
          // Ignore one malformed card and keep scanning the rest of the page.
        }
      }
    }

    if (typeReports.length > 0) reportTypes(typeReports);
    if (sampleReports.length > 0) reportVideoSamples(sampleReports, now);
  }

  function scheduleScan(full) {
    if (full) pendingFull = true;
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = 0;
      const runFull = pendingFull;
      pendingFull = false;
      scan(runFull);
    }, SCAN_DELAY_MS);
  }

  function sameBlockedSet(previousTags, nextTags) {
    if (previousTags.length !== nextTags.length) return false;
    const previousKeys = new Set(previousTags.map(SF.normalizeTag));
    for (const tag of nextTags) {
      if (!previousKeys.has(SF.normalizeTag(tag))) return false;
    }
    return true;
  }

  function sameCommentKeywordSet(previousKeywords, nextKeywords) {
    if (previousKeywords.length !== nextKeywords.length) return false;
    const previousKeys = new Set(previousKeywords.map(SF.normalizeCommentKeyword));
    for (const keyword of nextKeywords) {
      if (!previousKeys.has(SF.normalizeCommentKeyword(keyword))) return false;
    }
    return true;
  }

  function updateState(storedValue) {
    const next = SF.normalizeState(storedValue);
    const previous = state;
    const blockingChanged =
      !stateReady ||
      previous.enabled !== next.enabled ||
      previous.minViewsEnabled !== next.minViewsEnabled ||
      previous.minViews !== next.minViews ||
      previous.comboEnabled !== next.comboEnabled ||
      previous.comboTopPercent !== next.comboTopPercent ||
      previous.comboWindowDays !== next.comboWindowDays ||
      previous.comboMinSamples !== next.comboMinSamples ||
      previous.comboFormula !== next.comboFormula ||
      previous.comboProfile.ready !== next.comboProfile.ready ||
      previous.comboProfile.threshold !== next.comboProfile.threshold ||
      previous.blockAllLive !== next.blockAllLive ||
      !sameBlockedSet(previous.blockedTags, next.blockedTags);
    const commentChanged =
      !stateReady ||
      previous.commentEnabled !== next.commentEnabled ||
      previous.commentSubEnabled !== next.commentSubEnabled ||
      !sameCommentKeywordSet(previous.commentKeywords, next.commentKeywords);

    state = next;
    stateReady = true;
    blockedTagsByKey = new Map(
      next.blockedTags
        .map((tag) => [SF.normalizeTag(tag), tag])
        .filter(([key]) => Boolean(key))
    );

    if (blockingChanged) scheduleScan(true);
    if (commentChanged) scheduleCommentScan();
  }

  function mutationTouchesCards(mutation) {
    if (mutation.type === 'characterData') {
      const parent = mutation.target.parentElement;
      return Boolean(parent && parent.closest(CARD_SELECTOR));
    }
    const target = mutation.target;
    if (target instanceof Element && target.closest(CARD_SELECTOR)) return true;
    for (const node of mutation.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches(CARD_SELECTOR) || node.querySelector(CARD_SELECTOR)) return true;
    }
    return false;
  }

  function mutationTouchesComments(mutation) {
    if (mutation.type === 'characterData') {
      const parent = mutation.target.parentElement;
      return Boolean(parent && parent.closest(COMMENT_TRIGGER_SELECTOR));
    }
    const target = mutation.target;
    if (target instanceof Element && target.closest(COMMENT_TRIGGER_SELECTOR)) return true;
    for (const node of mutation.addedNodes) {
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      if (node.matches(COMMENT_TRIGGER_SELECTOR) || node.querySelector(COMMENT_TRIGGER_SELECTOR)) return true;
    }
    return false;
  }

  const observer = new MutationObserver((mutations) => {
    let cardsChanged = false;
    let commentsChanged = false;
    for (const mutation of mutations) {
      if (!cardsChanged && mutationTouchesCards(mutation)) cardsChanged = true;
      if (!commentsChanged && mutationTouchesComments(mutation)) commentsChanged = true;
      if (cardsChanged && commentsChanged) break;
    }
    if (cardsChanged) scheduleScan(false);
    if (commentsChanged && commentScanNeeded()) scheduleCommentScan();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });

  window.addEventListener('scroll', () => {
    if (document.visibilityState !== 'visible') return;
    scheduleScan(false);
    if (commentScanNeeded()) scheduleCommentScan();
  }, { passive: true });

  window.addEventListener('pagehide', flushBlockedReports);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushBlockedReports();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (!Object.prototype.hasOwnProperty.call(changes, STORAGE_KEY)) return;
    updateState(changes[STORAGE_KEY].newValue);
  });

  commentRecheckTimer = window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (commentScanNeeded()) scheduleCommentScan();
  }, COMMENT_RECHECK_MS);

  chrome.runtime.sendMessage({ type: 'getState' })
    .then((response) => {
      if (!response || !response.ok) throw new Error('状态读取失败');
      updateState(response.state);
    })
    .catch(() => {
      chrome.storage.local.get([STORAGE_KEY, SF.COMMENT_KEYWORDS_KEY])
        .then((result) => {
          const stored = result[STORAGE_KEY];
          const backup = result[SF.COMMENT_KEYWORDS_KEY];
          if (stored && Array.isArray(backup) && backup.length > 0) {
            const current = Array.isArray(stored.commentKeywords) ? stored.commentKeywords : [];
            if (current.length === 0) {
              updateState({ ...stored, commentKeywords: backup });
              return;
            }
          }
          updateState(stored);
        })
        .catch(() => updateState(null));
    });
})();
