/*
 * Shared helpers for the B站过滤器 extension.
 *
 * This file is loaded as a plain script by the service worker, content scripts,
 * popup and options page. It also exports via module.exports for local tests.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'biliFilterState';
  const VIDEO_SAMPLES_KEY = 'biliFilterVideoSamples';
  const COMMENT_KEYWORDS_KEY = 'biliFilterCommentKeywords';
  const LIVE_TYPE_GROUP = '直播';
  const LIVE_TYPE_PREFIX = LIVE_TYPE_GROUP + '|';
  const SCHEMA_VERSION = 4;
  const DEFAULT_MIN_VIEWS = 1000;
  const DEFAULT_COMBO_TOP_PERCENT = 20;
  const MIN_COMBO_TOP_PERCENT = 1;
  const MAX_COMBO_TOP_PERCENT = 100;
  const DEFAULT_COMBO_WINDOW_DAYS = 30;
  const MIN_COMBO_WINDOW_DAYS = 7;
  const DEFAULT_RETENTION_DAYS = 360;
  const MIN_RETENTION_DAYS = 7;
  const MAX_RETENTION_DAYS = 3650;
  // The combo window can be dragged up to the configured retention days.
  const MAX_COMBO_WINDOW_DAYS = MAX_RETENTION_DAYS;
  const MIN_COMBO_SAMPLES = 10000;
  const MIN_COMBO_MIN_SAMPLES = 0;
  const MAX_COMBO_MIN_SAMPLES = Number.MAX_SAFE_INTEGER;
  const MAX_COMBO_SAMPLE_COUNT = 200000;
  const MAX_VIDEO_SAMPLES_REPORT = 200;
  const MAX_VIDEO_SAMPLES_PER_MESSAGE = 5000;
  const MAX_SAMPLE_AGE_HOURS = 24 * 365 * 100;
  const MAX_SAMPLE_TYPE_LENGTH = 200;
  const MAX_SAMPLE_AUTHOR_LENGTH = 100;
  const SAMPLE_TYPE_SEPARATOR = '|';
  const MAX_VIEWS = 1000000000;
  const MAX_TAG_LENGTH = 30;
  const MAX_BLOCKED_TAGS = 300;
  const MAX_LEARNED_TAGS = 500;
  const MAX_COMMENT_KEYWORDS = 300;
  const MAX_COMMENT_KEYWORD_LENGTH = 100;
  const MAX_LEARNED_REPORT = 50;
  const MAX_BLOCKED_REPORT = 1000;
  const RECENT_BLOCK_DAYS = 7;
  // The options page shows how many video cards were browsed each day for
  // the most recent five local calendar days that actually have data.
  const DAILY_BROWSE_DAYS = 5;
  const BLOCK_REASON_KEYS = ['type', 'combo', 'views'];
  const VIDEO_TYPE = '视频';
  const HEAT_FORMULA_VERSION = 1;
  const DEFAULT_COMBO_FORMULA = 'views / (hours + 8) ^ 0.65';
  const MAX_COMBO_FORMULA_LENGTH = 300;
  const FORMULA_TEST_AGES_HOURS = [0, 1, 24, 168, 720, 2160, 8760, 43800];
  const FORMULA_TEST_VIEWS = [0, 1, 10, 100, 1000, 10000, 1000000, 1000000000];
  const FORMULA_VARIABLES = {
    views: 'views',
    v: 'views',
    播放量: 'views',
    hours: 'hours',
    h: 'hours',
    小时: 'hours',
    发布小时: 'hours',
    已发布小时: 'hours',
    days: 'days',
    d: 'days',
    天数: 'days',
    发布天数: 'days',
    已发布天数: 'days'
  };
  const FORMULA_FUNCTIONS = {
    log: { minArgs: 1, maxArgs: 1, fn: Math.log },
    ln: { minArgs: 1, maxArgs: 1, fn: Math.log },
    log10: { minArgs: 1, maxArgs: 1, fn: Math.log10 },
    log2: { minArgs: 1, maxArgs: 1, fn: Math.log2 },
    sqrt: { minArgs: 1, maxArgs: 1, fn: Math.sqrt },
    abs: { minArgs: 1, maxArgs: 1, fn: Math.abs },
    exp: { minArgs: 1, maxArgs: 1, fn: Math.exp },
    round: { minArgs: 1, maxArgs: 1, fn: Math.round },
    floor: { minArgs: 1, maxArgs: 1, fn: Math.floor },
    ceil: { minArgs: 1, maxArgs: 1, fn: Math.ceil },
    pow: { minArgs: 2, maxArgs: 2, fn: Math.pow },
    min: { minArgs: 1, maxArgs: Infinity, fn: Math.min },
    max: { minArgs: 1, maxArgs: Infinity, fn: Math.max }
  };
  const HEAT_AGE_EXPONENT = 0.65;
  const HEAT_AGE_PRIOR_HOURS = 8;
  const COMBO_REFERENCE_DAY_MARKS = [0, 1, 2, 3, 4, 5, 6, 7, 14, 30];
  const DAY_MS = 86400000;
  const TYPE_MIME = 'application/x-bili-filter-tag';
  const DURATION_RE = /^\d{1,3}:\d{2}(?::\d{2})?$/;
  const ZERO_WIDTH_RE = /[\u200b-\u200d\u2060\ufeff]/g;
  const NUMERIC_ONLY_RE = /^[\d\s.,:+%\-]+$/;
  const COUNT_LIKE_RE = /^[\d\s.,:+%\-]+\s*(?:亿|万|千|百)?\+?$/u;
  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const PUBLISH_TIME_LABEL_RE = /^(?:(?:刚刚|刚才|今天|昨天|前天)(?:\s+\d{1,2}:\d{2})?|\d+\s*(?:秒|分钟|分|小时|天|周|个月|月|年)前|\d{4}\s*[年\-/.]\s*\d{1,2}\s*[月\-/.]\s*\d{1,2}\s*日?(?:\s+\d{1,2}:\d{2})?|\d{1,2}\s*月\s*\d{1,2}\s*日?(?:\s+\d{1,2}:\d{2})?|\d{1,2}\s*[-/]\s*\d{1,2}\s*日?(?:\s+\d{1,2}:\d{2})?)$/u;

  function cleanTag(value) {
    if (value === null || value === undefined) return '';
    const text = String(value)
      .replace(ZERO_WIDTH_RE, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || text.length > MAX_TAG_LENGTH) return '';
    return text;
  }

  function normalizeTag(value) {
    const text = cleanTag(value);
    if (!text) return '';
    const normalized = typeof text.normalize === 'function' ? text.normalize('NFKC') : text;
    return normalized.toLocaleLowerCase();
  }

  /**
   * Comment keywords are matched as plain substrings, so unlike type labels
   * they may contain only symbols (for example an emoji code such as
   * "[doge_金箍]"). Whitespace is normalized and zero-width characters are
   * removed before the length limit is applied.
   */
  function cleanCommentKeyword(value) {
    if (value === null || value === undefined) return '';
    const text = String(value)
      .replace(ZERO_WIDTH_RE, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text || text.length > MAX_COMMENT_KEYWORD_LENGTH) return '';
    return text;
  }

  function normalizeCommentKeyword(value) {
    const text = cleanCommentKeyword(value);
    if (!text) return '';
    const normalized = typeof text.normalize === 'function' ? text.normalize('NFKC') : text;
    return normalized.toLocaleLowerCase();
  }

  /** Normalize comment text the same way as keywords before matching. */
  function normalizeCommentText(value) {
    if (value === null || value === undefined) return '';
    const text = String(value)
      .replace(ZERO_WIDTH_RE, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return '';
    const normalized = typeof text.normalize === 'function' ? text.normalize('NFKC') : text;
    return normalized.toLocaleLowerCase();
  }

  /** Return the first keyword contained in the comment text, or "". */
  function findCommentKeyword(keywords, text) {
    const haystack = normalizeCommentText(text);
    if (!haystack || !Array.isArray(keywords)) return '';
    for (const rawKeyword of keywords) {
      const keyword = cleanCommentKeyword(rawKeyword);
      if (!keyword) continue;
      if (haystack.includes(normalizeCommentKeyword(keyword))) return keyword;
    }
    return '';
  }

  function isNonBlockableType(value) {
    return normalizeTag(value) === normalizeTag(VIDEO_TYPE);
  }

  function isDurationLabel(value) {
    const text = cleanTag(value).replace(/\s+/g, '');
    return DURATION_RE.test(text);
  }

  function isPlausibleTypeLabel(value) {
    const label = cleanTag(value);
    if (!label) return false;
    if (isDurationLabel(label)) return false;
    if (NUMERIC_ONLY_RE.test(label) || COUNT_LIKE_RE.test(label)) return false;
    if (!/[\p{L}\p{N}]/u.test(label)) return false;
    return true;
  }

  /**
   * Live cards use the top-left "直播" badge plus a sub type (for example
   * 主机游戏 or 点唱). That sub type is stored as "直播|主机游戏" so the type
   * library and block bar can group every live type under one 直播 chip.
   */
  function isLiveTypeLabel(value) {
    return normalizeTag(value) === normalizeTag(LIVE_TYPE_GROUP);
  }

  function normalizeLiveTypeTag(value) {
    const text = cleanTag(value).replace(/｜/g, '|');
    if (!text.startsWith(LIVE_TYPE_PREFIX)) return '';
    const subtype = cleanTag(text.slice(LIVE_TYPE_PREFIX.length));
    if (!subtype) return '';
    if (isLiveTypeLabel(subtype)) return '';
    const tag = LIVE_TYPE_PREFIX + subtype;
    return isPlausibleTypeLabel(tag) ? tag : '';
  }

  function isLiveTypeTag(value) {
    return Boolean(normalizeLiveTypeTag(value));
  }

  function makeLiveTypeTag(value) {
    const raw = cleanTag(value);
    if (!raw) return '';
    const existing = normalizeLiveTypeTag(raw);
    if (existing) return existing;
    if (isLiveTypeLabel(raw)) return '';
    return normalizeLiveTypeTag(LIVE_TYPE_PREFIX + raw);
  }

  function getLiveTypeSubtype(value) {
    const tag = normalizeLiveTypeTag(value);
    return tag ? tag.slice(LIVE_TYPE_PREFIX.length) : '';
  }

  function isPublishTimeLabel(value) {
    const text = cleanTag(value).replace(/^[·•・\s]+/, '');
    return Boolean(text) && PUBLISH_TIME_LABEL_RE.test(text);
  }

  /**
   * Parse the relative/absolute publish labels Bilibili renders on cards.
   * Returns a local timestamp in milliseconds, or null when the text is not a
   * recognizable publish time. This intentionally works without any network.
   */
  function parsePublishTime(value, now) {
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const text = cleanTag(value).replace(/^[·•・\s]+/, '').trim();
    if (!text) return null;

    function makeLocalDate(year, month, day, hour, minute) {
      const h = Number(hour || 0);
      const m = Number(minute || 0);
      if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
      if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) return null;
      const date = new Date(year, month - 1, day, h, m, 0, 0);
      if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
      ) {
        return null;
      }
      return date.getTime();
    }

    if (/^(刚刚|刚才|just now)$/i.test(text)) return nowMs;

    const relative = text.match(/^(\d+)\s*(秒|分钟|分|小时|天|周|个月|月|年)前$/u);
    if (relative) {
      const units = {
        秒: 1000,
        分钟: 60000,
        分: 60000,
        小时: 3600000,
        天: DAY_MS,
        周: DAY_MS * 7,
        个月: DAY_MS * 30.4375,
        月: DAY_MS * 30.4375,
        年: DAY_MS * 365.25
      };
      const amount = Number(relative[1]);
      if (!Number.isFinite(amount)) return null;
      return Math.round(nowMs - amount * units[relative[2]]);
    }

    const dayLabel = text.match(/^(今天|昨天|前天)\s*(?:(\d{1,2}):(\d{2}))?$/u);
    if (dayLabel) {
      const offsets = { 今天: 0, 昨天: 1, 前天: 2 };
      const date = new Date(nowMs);
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - offsets[dayLabel[1]]);
      const h = dayLabel[2] === undefined ? 0 : Number(dayLabel[2]);
      const m = dayLabel[3] === undefined ? 0 : Number(dayLabel[3]);
      if (!Number.isInteger(h) || h < 0 || h > 23 || !Number.isInteger(m) || m < 0 || m > 59) return null;
      date.setHours(h, m, 0, 0);
      return date.getTime();
    }

    const fullDate = text.match(
      /^(\d{4})\s*[年\-/.]\s*(\d{1,2})\s*[月\-/.]\s*(\d{1,2})\s*日?(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?)?$/u
    );
    if (fullDate) {
      return makeLocalDate(
        Number(fullDate[1]),
        Number(fullDate[2]),
        Number(fullDate[3]),
        fullDate[4] === undefined ? 0 : Number(fullDate[4]),
        fullDate[5] === undefined ? 0 : Number(fullDate[5])
      );
    }

    const monthDay = text.match(
      /^(\d{1,2})\s*[月\-/]\s*(\d{1,2})\s*日?(?:\s+(\d{1,2}):(\d{2}))?$/u
    );
    if (monthDay) {
      const month = Number(monthDay[1]);
      const day = Number(monthDay[2]);
      const hour = monthDay[3] === undefined ? 0 : Number(monthDay[3]);
      const minute = monthDay[4] === undefined ? 0 : Number(monthDay[4]);
      const currentYear = new Date(nowMs).getFullYear();
      let timestamp = makeLocalDate(currentYear, month, day, hour, minute);
      if (timestamp === null) return null;
      // A month/day label without a year is normally from the current year; if
      // it would be in the future, it must have been published last year.
      if (timestamp > nowMs) timestamp = makeLocalDate(currentYear - 1, month, day, hour, minute);
      return timestamp;
    }

    const timeOnly = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/u);
    if (timeOnly) {
      const hour = Number(timeOnly[1]);
      const minute = Number(timeOnly[2]);
      if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
      const date = new Date(nowMs);
      date.setHours(hour, minute, 0, 0);
      if (date.getTime() > nowMs) date.setDate(date.getDate() - 1);
      return date.getTime();
    }

    return null;
  }

  /**
   * Parse Bilibili-style counts: 1234, 1,234, 1.2万, 3.4亿, 5千.
   * Returns null when there is no usable number.
   */
  function parseCount(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? Math.max(0, Math.round(value)) : null;
    }
    if (value === null || value === undefined) return null;
    let text = String(value).trim();
    if (!text) return null;
    if (typeof text.normalize === 'function') text = text.normalize('NFKC');
    text = text.replace(/,/g, '').replace(/\s+/g, ' ');
    const match = text.match(/(\d+(?:\.\d+)?)\s*(亿|万|千|百)?/);
    if (!match) return null;
    const units = { 亿: 100000000, 万: 10000, 千: 1000, 百: 100 };
    let number = Number(match[1]);
    if (!Number.isFinite(number)) return null;
    number *= units[match[2]] || 1;
    if (!Number.isFinite(number)) return null;
    return Math.max(0, Math.round(number));
  }

  function clampMinViews(value) {
    const number = typeof value === 'number'
      ? value
      : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    if (!Number.isFinite(number)) return DEFAULT_MIN_VIEWS;
    return Math.min(MAX_VIEWS, Math.max(1, Math.round(number)));
  }

  function clampComboTopPercent(value) {
    const number = typeof value === 'number'
      ? value
      : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    if (!Number.isFinite(number)) return DEFAULT_COMBO_TOP_PERCENT;
    return Math.min(MAX_COMBO_TOP_PERCENT, Math.max(MIN_COMBO_TOP_PERCENT, Math.round(number)));
  }

  /**
   * Minimum number of window samples needed before combo blocking applies.
   * Missing/invalid values keep the historical default of 10,000; stored
   * values are always non-negative integers.
   */
  function clampComboMinSamples(value) {
    const number = typeof value === 'number'
      ? value
      : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    if (!Number.isFinite(number)) return MIN_COMBO_SAMPLES;
    return Math.min(MAX_COMBO_MIN_SAMPLES, Math.max(MIN_COMBO_MIN_SAMPLES, Math.floor(number)));
  }

  function clampRetentionDays(value) {
    const number = typeof value === 'number'
      ? value
      : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    if (!Number.isFinite(number)) return DEFAULT_RETENTION_DAYS;
    return Math.min(MAX_RETENTION_DAYS, Math.max(MIN_RETENTION_DAYS, Math.round(number)));
  }

  function clampComboWindowDays(value, retentionDays) {
    const number = typeof value === 'number'
      ? value
      : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    if (!Number.isFinite(number)) return DEFAULT_COMBO_WINDOW_DAYS;
    const maxDays = clampRetentionDays(retentionDays);
    const minDays = Math.min(MIN_COMBO_WINDOW_DAYS, maxDays);
    return Math.min(maxDays, Math.max(minDays, Math.round(number)));
  }

  function tokenizeFormula(source) {
    const tokens = [];
    let index = 0;
    while (index < source.length) {
      const ch = source[index];
      if (/\s/.test(ch)) {
        index += 1;
        continue;
      }
      const rest = source.slice(index);
      const numberMatch = rest.match(/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/);
      if (numberMatch) {
        tokens.push({ type: 'number', value: numberMatch[0], pos: index });
        index += numberMatch[0].length;
        continue;
      }
      const identMatch = rest.match(/^[\p{L}_][\p{L}\p{N}_]*/u);
      if (identMatch) {
        tokens.push({ type: 'ident', value: identMatch[0], pos: index });
        index += identMatch[0].length;
        continue;
      }
      if ('+-*/^(),'.includes(ch)) {
        tokens.push({ type: 'op', value: ch, pos: index });
        index += 1;
        continue;
      }
      throw new Error('第 ' + (index + 1) + ' 个字符“' + ch + '”无法识别');
    }
    tokens.push({ type: 'eof', value: '', pos: source.length });
    return tokens;
  }

  function parseFormulaAst(source) {
    const tokens = tokenizeFormula(source);
    let cursor = 0;

    function peek() {
      return tokens[cursor];
    }

    function next() {
      const token = tokens[cursor];
      cursor += 1;
      return token;
    }

    function isOp(token, value) {
      return Boolean(token) && token.type === 'op' && token.value === value;
    }

    function fail(message, token) {
      const at = token && Number.isFinite(token.pos) ? '（第 ' + (token.pos + 1) + ' 个字符附近）' : '';
      throw new Error(message + at);
    }

    function parseExpression() {
      let left = parseTerm();
      while (isOp(peek(), '+') || isOp(peek(), '-')) {
        const operator = next().value;
        left = { type: 'binary', op: operator, left, right: parseTerm() };
      }
      return left;
    }

    function parseTerm() {
      let left = parseUnary();
      while (isOp(peek(), '*') || isOp(peek(), '/')) {
        const operator = next().value;
        left = { type: 'binary', op: operator, left, right: parseUnary() };
      }
      return left;
    }

    function parseUnary() {
      if (isOp(peek(), '+') || isOp(peek(), '-')) {
        const operator = next().value;
        return { type: 'unary', op: operator, arg: parseUnary() };
      }
      return parsePower();
    }

    function parsePower() {
      let base = parsePrimary();
      if (isOp(peek(), '^')) {
        next();
        base = { type: 'binary', op: '^', left: base, right: parseUnary() };
      }
      return base;
    }

    function parsePrimary() {
      const token = next();
      if (token.type === 'number') {
        const value = Number(token.value);
        if (!Number.isFinite(value)) fail('数字无效', token);
        return { type: 'number', value };
      }
      if (token.type === 'ident') {
        const name = token.value;
        if (isOp(peek(), '(')) {
          const fnName = name.toLowerCase();
          const fn = FORMULA_FUNCTIONS[fnName];
          if (!fn) fail('不支持的函数“' + name + '”', token);
          next();
          const args = [];
          if (!isOp(peek(), ')')) {
            while (true) {
              args.push(parseExpression());
              if (isOp(peek(), ',')) {
                next();
                continue;
              }
              break;
            }
          }
          if (!isOp(peek(), ')')) fail('函数“' + name + '”缺少右括号');
          next();
          if (args.length < fn.minArgs || args.length > fn.maxArgs) {
            fail('函数“' + name + '”参数个数不对');
          }
          return { type: 'call', fn: fn.fn, args };
        }
        const canonical = FORMULA_VARIABLES[name] || FORMULA_VARIABLES[name.toLowerCase()];
        if (!canonical) fail('不支持的变量“' + name + '”（可用 views、hours、days）', token);
        return { type: 'var', name: canonical };
      }
      if (isOp(token, '(')) {
        const expression = parseExpression();
        if (!isOp(peek(), ')')) fail('缺少右括号');
        next();
        return expression;
      }
      if (token.type === 'eof') fail('公式不完整');
      fail('“' + token.value + '”前面缺少数字、变量或括号', token);
    }

    const ast = parseExpression();
    if (peek().type !== 'eof') fail('公式末尾有多余内容“' + peek().value + '”', peek());
    return ast;
  }

  function evaluateFormulaAst(node, values) {
    switch (node.type) {
      case 'number':
        return node.value;
      case 'var':
        return values[node.name];
      case 'unary': {
        const value = evaluateFormulaAst(node.arg, values);
        return node.op === '-' ? -value : value;
      }
      case 'binary': {
        const left = evaluateFormulaAst(node.left, values);
        const right = evaluateFormulaAst(node.right, values);
        if (node.op === '+') return left + right;
        if (node.op === '-') return left - right;
        if (node.op === '*') return left * right;
        if (node.op === '/') return left / right;
        return Math.pow(left, right);
      }
      case 'call':
        return node.fn(...node.args.map((arg) => evaluateFormulaAst(arg, values)));
      default:
        return Number.NaN;
    }
  }

  function compileHeatFormula(value) {
    if (typeof value !== 'string') return { ok: false, error: '公式必须是文本' };
    const formula = value.trim();
    if (!formula) return { ok: false, error: '公式不能为空' };
    if (formula.length > MAX_COMBO_FORMULA_LENGTH) {
      return { ok: false, error: '公式不能超过 ' + MAX_COMBO_FORMULA_LENGTH + ' 个字符' };
    }
    try {
      const ast = parseFormulaAst(formula);
      const evaluate = (views, ageHours) => {
        const viewCount = Number(views);
        const age = Number(ageHours);
        if (!Number.isFinite(viewCount) || viewCount < 0) return Number.NaN;
        if (!Number.isFinite(age) || age < 0) return Number.NaN;
        return evaluateFormulaAst(ast, { views: viewCount, hours: age, days: age / 24 });
      };
      return { ok: true, formula, evaluate };
    } catch (error) {
      return { ok: false, error: error && error.message ? error.message : '公式无法解析' };
    }
  }

  /**
   * A formula is valid when it parses, returns finite non-negative numbers for
   * a spread of real-world inputs, and does not decrease as views grow. The
   * last rule makes the "minimum views" reference values numerically solvable.
   */
  function validateHeatFormula(value) {
    const compiled = compileHeatFormula(value);
    if (!compiled.ok) return compiled;
    const { evaluate, formula } = compiled;
    for (const hours of FORMULA_TEST_AGES_HOURS) {
      let previous = null;
      let first = null;
      let last = null;
      for (const views of FORMULA_TEST_VIEWS) {
        const score = evaluate(views, hours);
        if (!Number.isFinite(score)) {
          return { ok: false, error: '公式在 views=' + views + '、hours=' + hours + ' 时没有得到有效结果' };
        }
        if (score < -1e-9) {
          return { ok: false, error: '公式在 views=' + views + '、hours=' + hours + ' 时算出了负数' };
        }
        if (previous !== null && score < previous - 1e-9) {
          return { ok: false, error: '公式需要随 views 增加而不下降（hours=' + hours + ' 时计算失败）' };
        }
        if (first === null) first = score;
        previous = score;
        last = score;
      }
      if (!(last > first + 1e-12)) {
        return { ok: false, error: '公式必须随 views 增加而增大（hours=' + hours + ' 时结果没有随播放量增加）' };
      }
    }
    return { ok: true, formula, evaluate };
  }

  function normalizeComboFormula(value) {
    const compiled = compileHeatFormula(typeof value === 'string' ? value : DEFAULT_COMBO_FORMULA);
    return compiled.ok ? compiled.formula : DEFAULT_COMBO_FORMULA;
  }

  function localDateKey(timestamp) {
    const date = new Date(Number(timestamp));
    if (Number.isNaN(date.getTime())) return '';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return date.getFullYear() + '-' + month + '-' + day;
  }

  function pruneDaily(daily, nowMs, retentionDays) {
    const result = {};
    if (!daily || typeof daily !== 'object' || Array.isArray(daily)) return result;
    const days = clampRetentionDays(retentionDays);
    const cutoffDate = new Date(nowMs);
    cutoffDate.setHours(12, 0, 0, 0);
    cutoffDate.setDate(cutoffDate.getDate() - (days - 1));
    const cutoffKey = localDateKey(cutoffDate.getTime());
    for (const [key, rawCount] of Object.entries(daily)) {
      if (!DATE_KEY_RE.test(key) || key < cutoffKey) continue;
      const count = Number(rawCount);
      if (!Number.isFinite(count) || count <= 0) continue;
      result[key] = Math.floor(count);
    }
    return result;
  }

  function normalizeStats(rawStats, now, retentionDays) {
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const input = rawStats && typeof rawStats === 'object' && !Array.isArray(rawStats) ? rawStats : {};
    const daily = pruneDaily(input.daily, nowMs, retentionDays);
    let dailyTotal = 0;
    for (const count of Object.values(daily)) dailyTotal += count;

    const rawReasons = input.byReason && typeof input.byReason === 'object' && !Array.isArray(input.byReason)
      ? input.byReason
      : {};
    const byReason = {};
    let reasonTotal = 0;
    for (const key of BLOCK_REASON_KEYS) {
      const value = Number(rawReasons[key]);
      const safe = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
      byReason[key] = safe;
      reasonTotal += safe;
    }

    const rawByTag = input.byTag && typeof input.byTag === 'object' && !Array.isArray(input.byTag)
      ? input.byTag
      : {};
    const byTag = {};
    for (const [rawTag, rawCount] of Object.entries(rawByTag)) {
      const tag = cleanTag(rawTag);
      if (!tag) continue;
      const value = Number(rawCount);
      if (!Number.isFinite(value) || value <= 0) continue;
      byTag[tag] = Math.floor(value);
    }

    const rawTotal = Number(input.totalBlocked);
    let totalBlocked = Number.isFinite(rawTotal) && rawTotal >= 0 ? Math.floor(rawTotal) : dailyTotal;
    // Keep the invariant total >= sum(kept days); this also repairs states that
    // only had per-day counts before totalBlocked existed.
    if (totalBlocked < dailyTotal) totalBlocked = dailyTotal;
    if (totalBlocked < reasonTotal) totalBlocked = reasonTotal;
    const rawCommentBlocked = Number(input.commentBlocked);
    const commentBlocked = Number.isFinite(rawCommentBlocked) && rawCommentBlocked > 0
      ? Math.floor(rawCommentBlocked)
      : 0;
    const rawUpdatedAt = Number(input.updatedAt);
    const updatedAt = Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0 ? Math.floor(rawUpdatedAt) : 0;
    return { totalBlocked, daily, byReason, byTag, commentBlocked, updatedAt };
  }

  function recordBlockedCount(state, count, now, breakdown) {
    if (!state || typeof state !== 'object') return 0;
    const amount = Number(count);
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const safeAmount = Math.min(MAX_BLOCKED_REPORT, Math.floor(amount));
    const nowNumber = Number(now);
    const timestamp = Number.isFinite(nowNumber) && nowNumber > 0 ? Math.floor(nowNumber) : Date.now();
    const stats = normalizeStats(state.stats, timestamp, state.retentionDays);
    const key = localDateKey(timestamp);
    if (!key) return 0;
    stats.totalBlocked += safeAmount;
    stats.daily[key] = (stats.daily[key] || 0) + safeAmount;
    if (breakdown && typeof breakdown === 'object') {
      const reasons = breakdown.byReason && typeof breakdown.byReason === 'object'
        ? breakdown.byReason
        : {};
      for (const reason of BLOCK_REASON_KEYS) {
        const rawCount = Number(reasons[reason]);
        if (!Number.isFinite(rawCount) || rawCount <= 0) continue;
        stats.byReason[reason] += Math.floor(rawCount);
      }
      const tags = breakdown.byTag && typeof breakdown.byTag === 'object' ? breakdown.byTag : {};
      for (const [rawTag, rawCount] of Object.entries(tags)) {
        const tag = cleanTag(rawTag);
        const tagCount = Number(rawCount);
        if (!tag || !Number.isFinite(tagCount) || tagCount <= 0) continue;
        stats.byTag[tag] = (stats.byTag[tag] || 0) + Math.floor(tagCount);
      }
    }
    stats.updatedAt = timestamp;
    state.stats = normalizeStats(stats, timestamp, state.retentionDays);
    return safeAmount;
  }

  function recordCommentBlockedCount(state, count, now) {
    if (!state || typeof state !== 'object') return 0;
    const amount = Number(count);
    if (!Number.isFinite(amount) || amount <= 0) return 0;
    const safeAmount = Math.min(MAX_BLOCKED_REPORT, Math.floor(amount));
    const nowNumber = Number(now);
    const timestamp = Number.isFinite(nowNumber) && nowNumber > 0 ? Math.floor(nowNumber) : Date.now();
    const stats = normalizeStats(state.stats, timestamp, state.retentionDays);
    stats.commentBlocked += safeAmount;
    stats.updatedAt = timestamp;
    state.stats = stats;
    return safeAmount;
  }

  function countRecentBlocks(stats, now, days) {
    const safeDays = Number.isFinite(Number(days)) && Number(days) > 0 ? Math.floor(Number(days)) : RECENT_BLOCK_DAYS;
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const daily = stats && typeof stats === 'object' && stats.daily && typeof stats.daily === 'object'
      ? stats.daily
      : {};
    let total = 0;
    const date = new Date(nowMs);
    date.setHours(12, 0, 0, 0);
    for (let index = 0; index < safeDays; index += 1) {
      const count = Number(daily[localDateKey(date.getTime())]);
      if (Number.isFinite(count) && count > 0) total += Math.floor(count);
      date.setDate(date.getDate() - 1);
    }
    return total;
  }

  /**
   * Blocked video cards hidden on the current local calendar day only.
   * Comments are counted separately in stats.commentBlocked.
   */
  function countTodayBlocks(stats, now) {
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const daily = stats && typeof stats === 'object' && stats.daily && typeof stats.daily === 'object'
      ? stats.daily
      : {};
    const count = Number(daily[localDateKey(nowMs)]);
    return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  }

  /**
   * Age-adjusted popularity score.
   *
   * View counts of ordinary videos grow roughly as a power law with the age of
   * the upload. Dividing by (age + prior)^exponent estimates the video's
   * intrinsic early popularity and puts videos of different ages on the same
   * scale. The prior keeps a video published seconds ago from being treated as
   * infinitely hot. Values are only meaningful for relative ranking.
   */
  function computeHeatFromAge(views, ageHours) {
    if (views === null || views === undefined || views === '') return null;
    const viewCount = Number(views);
    const age = Number(ageHours);
    if (!Number.isFinite(viewCount) || viewCount < 0) return null;
    if (!Number.isFinite(age) || age < 0) return null;
    return viewCount / Math.pow(age + HEAT_AGE_PRIOR_HOURS, HEAT_AGE_EXPONENT);
  }

  /**
   * Inverse of the heat formula: the smallest view count that still reaches
   * the threshold at a given publish age. Used to show reference values for
   * 0..7, 14 and 30 days so the formula can be inspected.
   */
  function computeMinViewsForAge(heatThreshold, ageDays) {
    if (heatThreshold === null || heatThreshold === undefined || heatThreshold === '') return null;
    const threshold = Number(heatThreshold);
    const days = Number(ageDays);
    if (!Number.isFinite(threshold) || threshold < 0) return null;
    if (!Number.isFinite(days) || days < 0) return null;
    return Math.ceil(threshold * Math.pow(days * 24 + HEAT_AGE_PRIOR_HOURS, HEAT_AGE_EXPONENT));
  }

  /**
   * Generic inverse for a user formula: find the smallest integer view count
   * that reaches the threshold at the given age. The formula validator keeps
   * the output non-decreasing with views, which makes this binary search safe.
   */
  function findMinViewsForAge(formula, heatThreshold, ageDays) {
    if (heatThreshold === null || heatThreshold === undefined || heatThreshold === '') return null;
    const threshold = Number(heatThreshold);
    const days = Number(ageDays);
    if (!Number.isFinite(threshold) || threshold < 0) return null;
    if (!Number.isFinite(days) || days < 0) return null;
    const compiled = compileHeatFormula(formula || DEFAULT_COMBO_FORMULA);
    if (!compiled.ok) return null;
    const evaluate = compiled.evaluate;
    const ageHours = days * 24;
    const maxViews = 1e12;
    const atZero = evaluate(0, ageHours);
    if (!Number.isFinite(atZero)) return null;
    if (atZero >= threshold) return 0;
    let low = 0;
    let high = 1;
    let highValue = evaluate(high, ageHours);
    while ((!Number.isFinite(highValue) || highValue < threshold) && high < maxViews) {
      low = high;
      high = Math.min(maxViews, high * 2);
      highValue = evaluate(high, ageHours);
    }
    if (!Number.isFinite(highValue) || highValue < threshold) return null;
    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2);
      const value = evaluate(mid, ageHours);
      if (Number.isFinite(value) && value >= threshold) high = mid;
      else low = mid;
    }
    return high;
  }

  function parseBvid(value) {
    if (value === null || value === undefined) return '';
    const text = String(value)
      .replace(ZERO_WIDTH_RE, '')
      .replace(/\s+/g, ' ')
      .trim();
    const direct = text.match(/^BV[0-9A-Za-z]{10}$/i);
    if (direct) return 'BV' + direct[0].slice(2);
    // Prefer the canonical video path or an explicit bvid parameter instead of
    // matching a BV-like substring anywhere in a tracking URL.
    const link = text.match(/(?:\/video\/|[?&]bvid=)(BV[0-9A-Za-z]{10})(?=[/?#&]|$)/i);
    if (!link) return '';
    return 'BV' + link[1].slice(2);
  }

  function formatSampleType(isVideo, labels) {
    const parts = [];
    const seen = new Set();
    const add = (raw) => {
      const label = cleanTag(raw);
      if (!label) return;
      const key = normalizeTag(label);
      if (!key || key === normalizeTag(VIDEO_TYPE) || seen.has(key)) return;
      seen.add(key);
      parts.push(label);
    };
    if (Array.isArray(labels)) {
      for (const label of labels) add(label);
    }
    // Cards without any type-shield label still belong to the built-in
    // "视频" type from the type library, so use it as the fallback.
    if (parts.length === 0 && isVideo) parts.push(VIDEO_TYPE);
    const text = parts.join(SAMPLE_TYPE_SEPARATOR);
    return text.length > MAX_SAMPLE_TYPE_LENGTH
      ? text.slice(0, MAX_SAMPLE_TYPE_LENGTH).trim()
      : text;
  }

  function normalizeSampleAuthor(value) {
    const text = cleanTag(value);
    if (!text) return '';
    return text.length > MAX_SAMPLE_AUTHOR_LENGTH
      ? text.slice(0, MAX_SAMPLE_AUTHOR_LENGTH).trim()
      : text;
  }

  function normalizeSampleType(value) {
    if (Array.isArray(value)) return formatSampleType(false, value);
    const text = cleanTag(value);
    if (!text) return '';
    const parts = [];
    const seen = new Set();
    for (const rawPart of text.split(SAMPLE_TYPE_SEPARATOR)) {
      const label = cleanTag(rawPart);
      if (!label) continue;
      const key = normalizeTag(label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      parts.push(label);
    }
    // Older exports may contain the built-in "视频" alongside real labels.
    const nonVideo = parts.filter((label) => normalizeTag(label) !== normalizeTag(VIDEO_TYPE));
    const chosen = nonVideo.length > 0 ? nonVideo : parts;
    const joined = chosen.join(SAMPLE_TYPE_SEPARATOR);
    return joined.length > MAX_SAMPLE_TYPE_LENGTH
      ? joined.slice(0, MAX_SAMPLE_TYPE_LENGTH).trim()
      : joined;
  }

  /**
   * Capture the raw values the history model needs: age in hours at the moment
   * the card was seen and its displayed view count, plus the scrape time, BV id
   * and type when available. Keeping the raw values (instead of only a score)
   * lets a future formula version re-fit the whole history without losing
   * observations.
   */
  function createVideoSample(views, publishedAt, now, meta) {
    if (views === null || views === undefined || views === '') return null;
    const viewCount = Number(views);
    const published = Number(publishedAt);
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    if (!Number.isFinite(viewCount) || viewCount < 0) return null;
    if (!Number.isFinite(published) || published <= 0) return null;
    const ageHours = Math.max(0, (nowMs - published) / 3600000);
    const info = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
    return normalizeVideoSample([
      ageHours,
      viewCount,
      Math.floor(nowMs),
      info.bvid,
      info.type,
      info.author
    ], nowMs);
  }

  function computeHeatScore(views, publishedAt, now) {
    const sample = createVideoSample(views, publishedAt, now);
    if (!sample) return null;
    return computeHeatFromAge(sample[1], sample[0]);
  }

  /**
   * Return the score cutoff for the top `topPercent` of a set of scores.
   * A null cutoff means "do not hide anything" (100% or an empty set).
   * The count kept is rounded up and includes all ties at the boundary.
   */
  function computeHeatCutoff(scores, topPercent) {
    if (!Array.isArray(scores)) return null;
    const percent = clampComboTopPercent(topPercent);
    if (percent >= MAX_COMBO_TOP_PERCENT) return null;
    const values = scores
      .map((value) => Number(value))
      .filter((value) => Number.isFinite(value) && value >= 0)
      .sort((a, b) => b - a);
    if (values.length === 0) return null;
    const keep = Math.max(1, Math.min(values.length, Math.ceil((values.length * percent) / 100)));
    return values[keep - 1];
  }

  function recentDateKeys(nowMs, days) {
    const keys = [];
    const date = new Date(nowMs);
    if (Number.isNaN(date.getTime())) return keys;
    date.setHours(12, 0, 0, 0);
    for (let index = 0; index < days; index += 1) {
      keys.push(localDateKey(date.getTime()));
      date.setDate(date.getDate() - 1);
    }
    return keys;
  }

  function normalizeVideoSample(raw, now) {
    if (!Array.isArray(raw) || raw.length < 2) return null;
    const age = Number(raw[0]);
    const views = Number(raw[1]);
    if (!Number.isFinite(age) || age < 0 || age > MAX_SAMPLE_AGE_HOURS) return null;
    if (!Number.isFinite(views) || views < 0) return null;
    const nowNumber = Number(now);
    const fallbackNow = Number.isFinite(nowNumber) && nowNumber > 0
      ? Math.floor(nowNumber)
      : Date.now();
    const seenNumber = Number(raw[2]);
    const seenAt = Number.isFinite(seenNumber) && seenNumber > 0
      ? Math.floor(seenNumber)
      : fallbackNow;
    return [
      Math.round(age * 1000) / 1000,
      Math.round(views),
      seenAt,
      parseBvid(raw[3]),
      normalizeSampleType(raw[4]),
      normalizeSampleAuthor(raw[5])
    ];
  }

  /**
   * Identity used to keep the sample store free of duplicate observations.
   * Video samples are unique by BV id + seen time; cards without a BV id are
   * unique by their full recorded content because many of them (ads, live
   * cards) legitimately share the same timestamp.
   */
  function videoSampleKey(sample) {
    if (!Array.isArray(sample)) return '';
    const bvid = sample[3] ? String(sample[3]) : '';
    if (bvid) return 'bv:' + bvid + ':' + String(sample[2]);
    return 'row:' + JSON.stringify(sample);
  }

  function createDefaultComboProfile(windowDays, retentionDays) {
    return normalizeComboProfile(null, windowDays, retentionDays);
  }

  function normalizeComboProfile(rawProfile, fallbackWindowDays, retentionDays, minSamples) {
    const input = rawProfile && typeof rawProfile === 'object' && !Array.isArray(rawProfile)
      ? rawProfile
      : {};
    const rawCount = Number(input.sampleCount);
    const sampleCount = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
    const windowDays = clampComboWindowDays(
      input.windowDays === undefined ? fallbackWindowDays : input.windowDays,
      retentionDays
    );
    const minimum = clampComboMinSamples(minSamples === undefined ? input.minSamples : minSamples);
    // Even a threshold of 0 needs at least one observation to compute a cutoff.
    const ready = sampleCount >= minimum && sampleCount > 0;
    const rawThreshold = Number(input.threshold);
    const threshold = ready && Number.isFinite(rawThreshold) && rawThreshold >= 0
      ? rawThreshold
      : null;
    const rawWindowStart = Number(input.windowStart);
    const windowStart = Number.isFinite(rawWindowStart) && rawWindowStart > 0
      ? Math.floor(rawWindowStart)
      : 0;
    const rawComputedAt = Number(input.computedAt);
    const computedAt = Number.isFinite(rawComputedAt) && rawComputedAt > 0
      ? Math.floor(rawComputedAt)
      : 0;
    return {
      formulaVersion: HEAT_FORMULA_VERSION,
      sampleCount,
      minSamples: minimum,
      threshold,
      ready,
      windowDays,
      windowStart,
      computedAt
    };
  }

  /**
   * Sample history is grouped by local calendar day to keep storage compact.
   * Each entry is [ageHoursAtScrape, viewsAtScrape, seenAt, bvid, type, author].
   * Legacy entries missing seenAt are assigned `now` uniformly; missing
   * BV/type/author fields stay empty. Only the most recent 90 days are retained,
   * with a hard safety cap for local storage.
   */
  function normalizeSampleStore(rawStore, now, retentionDays) {
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const input = rawStore && typeof rawStore === 'object' && !Array.isArray(rawStore)
      ? rawStore
      : {};
    const rawDaily = input.daily && typeof input.daily === 'object' && !Array.isArray(input.daily)
      ? input.daily
      : {};
    const allowedKeys = new Set(recentDateKeys(nowMs, clampRetentionDays(retentionDays)));
    const daily = {};
    const seenKeys = new Set();
    for (const [key, rawList] of Object.entries(rawDaily)) {
      if (!DATE_KEY_RE.test(key) || !allowedKeys.has(key) || !Array.isArray(rawList)) continue;
      const samples = [];
      for (const rawSample of rawList) {
        const sample = normalizeVideoSample(rawSample, nowMs);
        if (!sample) continue;
        const sampleKey = videoSampleKey(sample);
        if (seenKeys.has(sampleKey)) continue;
        seenKeys.add(sampleKey);
        samples.push(sample);
      }
      if (samples.length > 0) daily[key] = samples;
    }

    const keys = Object.keys(daily).sort();
    let total = 0;
    for (const key of keys) total += daily[key].length;
    let oldestIndex = 0;
    while (total > MAX_COMBO_SAMPLE_COUNT && oldestIndex < keys.length) {
      const key = keys[oldestIndex];
      const list = daily[key];
      const remove = Math.min(list.length, total - MAX_COMBO_SAMPLE_COUNT);
      if (remove >= list.length) {
        delete daily[key];
        oldestIndex += 1;
      } else {
        daily[key] = list.slice(remove);
      }
      total -= remove;
    }

    const ordered = {};
    for (const key of Object.keys(daily).sort()) ordered[key] = daily[key];
    const rawUpdatedAt = Number(input.updatedAt);
    const updatedAt = Number.isFinite(rawUpdatedAt) && rawUpdatedAt > 0
      ? Math.floor(rawUpdatedAt)
      : 0;
    return { daily: ordered, updatedAt };
  }

  function addVideoSamplesWithResult(store, samples, seenAt, now, retentionDays) {
    const result = { accepted: 0, duplicates: 0, invalid: 0 };
    if (!store || typeof store !== 'object' || !Array.isArray(samples)) return result;
    const seenNumber = Number(seenAt);
    const timestamp = Number.isFinite(seenNumber) && seenNumber > 0 ? seenNumber : Date.now();
    const key = localDateKey(timestamp);
    if (!key) return result;
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const retainedKeys = new Set(recentDateKeys(nowMs, clampRetentionDays(retentionDays)));
    if (!retainedKeys.has(key)) return result;
    if (!store.daily || typeof store.daily !== 'object' || Array.isArray(store.daily)) store.daily = {};
    if (!Array.isArray(store.daily[key])) store.daily[key] = [];
    const seenKeys = new Set();
    for (const rawSample of store.daily[key]) {
      const sample = normalizeVideoSample(rawSample, nowMs);
      if (sample) seenKeys.add(videoSampleKey(sample));
    }
    for (const rawSample of samples.slice(0, MAX_VIDEO_SAMPLES_PER_MESSAGE)) {
      const sample = normalizeVideoSample(rawSample, nowMs);
      if (!sample) {
        result.invalid += 1;
        continue;
      }
      const sampleKey = videoSampleKey(sample);
      if (seenKeys.has(sampleKey)) {
        result.duplicates += 1;
        continue;
      }
      seenKeys.add(sampleKey);
      store.daily[key].push(sample);
      result.accepted += 1;
    }
    if (result.accepted > 0) store.updatedAt = Math.floor(timestamp);
    return result;
  }

  function addVideoSamples(store, samples, seenAt, now, retentionDays) {
    return addVideoSamplesWithResult(store, samples, seenAt, now, retentionDays).accepted;
  }

  /**
   * Count browsed video cards per local calendar day for the most recent
   * `days` natural days (today included). Days without valid samples are
   * skipped, and the result is ordered newest first so the options page can
   * render one DIV per day directly. Each entry is { dateKey, count }.
   */
  function getRecentDailyBrowseCounts(store, now, days) {
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const requested = Number(days);
    const safeDays = Number.isFinite(requested) && requested > 0
      ? Math.floor(requested)
      : DAILY_BROWSE_DAYS;
    const daily = store && store.daily && typeof store.daily === 'object' && !Array.isArray(store.daily)
      ? store.daily
      : {};
    const result = [];
    for (const dateKey of recentDateKeys(nowMs, safeDays)) {
      const list = daily[dateKey];
      if (!Array.isArray(list)) continue;
      let count = 0;
      for (const rawSample of list) {
        if (normalizeVideoSample(rawSample, nowMs)) count += 1;
      }
      if (count > 0) result.push({ dateKey, count });
    }
    return result;
  }

  function formatBeijingTime(timestamp) {
    const ms = Number(timestamp);
    if (!Number.isFinite(ms)) return '';
    const date = new Date(ms + 8 * 3600000);
    if (Number.isNaN(date.getTime())) return '';
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    const hour = String(date.getUTCHours()).padStart(2, '0');
    const minute = String(date.getUTCMinutes()).padStart(2, '0');
    const second = String(date.getUTCSeconds()).padStart(2, '0');
    return year + '-' + month + '-' + day + ' ' + hour + ':' + minute + ':' + second;
  }

  function parseBeijingTime(value) {
    const text = cleanTag(value);
    if (!text) return null;
    const match = text.match(
      /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(?:北京时间|\(北京时间\)|\+08:?00))?$/u
    );
    if (match) {
      const year = Number(match[1]);
      const month = Number(match[2]);
      const day = Number(match[3]);
      const hour = Number(match[4]);
      const minute = Number(match[5]);
      const second = match[6] === undefined ? 0 : Number(match[6]);
      if (month < 1 || month > 12 || day < 1 || day > 31) return null;
      if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;
      const utc = Date.UTC(year, month - 1, day, hour, minute, second);
      const check = new Date(utc);
      if (
        check.getUTCFullYear() !== year ||
        check.getUTCMonth() !== month - 1 ||
        check.getUTCDate() !== day
      ) {
        return null;
      }
      return utc - 8 * 3600000;
    }
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseCsvRows(text) {
    const rows = [];
    const source = String(text === null || text === undefined ? '' : text).replace(/^\uFEFF/, '');
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let index = 0; index < source.length; index += 1) {
      const ch = source[index];
      if (inQuotes) {
        if (ch === '"') {
          if (source[index + 1] === '"') {
            field += '"';
            index += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
        continue;
      }
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && source[index + 1] === '\n') index += 1;
        row.push(field);
        field = '';
        if (row.some((cell) => cell.trim() !== '')) rows.push(row);
        row = [];
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
    }
    return rows;
  }

  function formatDaysValue(ageHours) {
    if (ageHours === null || ageHours === undefined || ageHours === '') return '';
    const days = Number(ageHours) / 24;
    if (!Number.isFinite(days) || days < 0) return '0';
    return days.toFixed(6).replace(/\.?0+$/, '') || '0';
  }

  function formatCsvField(value) {
    const text = value === null || value === undefined ? '' : String(value);
    if (/[",\r\n]/.test(text)) return '"' + text.replace(/"/g, '""') + '"';
    return text;
  }

  /**
   * Export the raw observations plus the per-sample scrape time, BV id, type
   * and uploader, along with one Beijing export timestamp per row. Titles and
   * URLs are never included. Legacy samples without a scrape time use `now`
   * uniformly; missing BV/type/uploader values stay empty.
   */
  function formatHistoryCsv(store, exportedAt, now, retentionDays) {
    const exportNumber = Number(exportedAt);
    const exportMs = Number.isFinite(exportNumber) && exportNumber > 0
      ? Math.floor(exportNumber)
      : Date.now();
    const normalized = normalizeSampleStore(
      store,
      Number.isFinite(Number(now)) ? Number(now) : Date.now(),
      retentionDays
    );
    const exportTime = formatBeijingTime(exportMs);
    const lines = ['距发布天数,刷到时播放量,导出时间(北京时间),刷到视频时间,BV号,类型,UP主名称'];
    let count = 0;
    for (const key of Object.keys(normalized.daily).sort()) {
      for (const sample of normalized.daily[key]) {
        lines.push([
          formatDaysValue(sample[0]),
          sample[1],
          exportTime,
          formatBeijingTime(sample[2]),
          sample[3],
          sample[4],
          sample[5]
        ].map(formatCsvField).join(','));
        count += 1;
      }
    }
    return { csv: lines.join('\r\n'), count, exportedAt: exportMs, exportTime };
  }

  function parseHistoryCsv(text, now) {
    const rows = parseCsvRows(text);
    if (rows.length === 0) return { groups: [], total: 0, skipped: 0 };
    const nowNumber = Number(now);
    const fallbackNow = Number.isFinite(nowNumber) && nowNumber > 0
      ? Math.floor(nowNumber)
      : Date.now();
    const first = rows[0];
    const firstCell = String(first[0] === undefined ? '' : first[0]).trim();
    const hasHeader = firstCell !== '' && !Number.isFinite(Number(firstCell));
    let ageIndex = 0;
    let viewsIndex = 1;
    let exportTimeIndex = 2;
    let seenTimeIndex = -1;
    let bvidIndex = -1;
    let typeIndex = -1;
    let authorIndex = -1;
    if (hasHeader) {
      const findIndex = (patterns, fallback) => {
        const found = first.findIndex((cell) => patterns.some((pattern) => pattern.test(String(cell))));
        return found >= 0 ? found : fallback;
      };
      ageIndex = findIndex([/距.*天/, /天数/, /day/i], 0);
      viewsIndex = findIndex([/播放/, /view/i], 1);
      exportTimeIndex = findIndex([/导出时间/, /导出.*时间/, /北京时间/, /export/i], 2);
      seenTimeIndex = findIndex([/刷到.*时间/, /刷到时间/, /seen/i], -1);
      bvidIndex = findIndex([/BV/i, /bvid/i], -1);
      typeIndex = findIndex([/类型/, /\btype\b/i], -1);
      authorIndex = findIndex([/UP主/i, /up主/i, /作者/, /author/i, /uploader/i], -1);
    }

    const groups = new Map();
    let total = 0;
    let skipped = 0;
    for (let rowIndex = hasHeader ? 1 : 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      const ageText = String(row[ageIndex] === undefined ? '' : row[ageIndex]).trim();
      const viewsText = String(row[viewsIndex] === undefined ? '' : row[viewsIndex]).trim();
      const exportTimeText = String(
        row[exportTimeIndex] === undefined ? '' : row[exportTimeIndex]
      ).trim();
      const seenTimeText = seenTimeIndex >= 0
        ? String(row[seenTimeIndex] === undefined ? '' : row[seenTimeIndex]).trim()
        : '';
      const ageDays = Number(ageText);
      const views = Number(viewsText);
      let seenAt;
      if (seenTimeIndex >= 0) {
        seenAt = seenTimeText ? parseBeijingTime(seenTimeText) : fallbackNow;
      } else {
        seenAt = parseBeijingTime(exportTimeText);
      }
      const bvidText = bvidIndex >= 0
        ? String(row[bvidIndex] === undefined ? '' : row[bvidIndex]).trim()
        : '';
      const typeText = typeIndex >= 0
        ? String(row[typeIndex] === undefined ? '' : row[typeIndex]).trim()
        : '';
      const authorText = authorIndex >= 0
        ? String(row[authorIndex] === undefined ? '' : row[authorIndex]).trim()
        : '';
      const sample = normalizeVideoSample(
        [ageDays * 24, views, seenAt, bvidText, typeText, authorText],
        fallbackNow
      );
      if (
        !Number.isFinite(ageDays) || ageDays < 0 ||
        !Number.isFinite(views) || views < 0 ||
        seenAt === null || sample === null
      ) {
        skipped += 1;
        continue;
      }
      if (!groups.has(seenAt)) groups.set(seenAt, []);
      groups.get(seenAt).push(sample);
      total += 1;
    }
    const ordered = Array.from(groups.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([seenAt, samples]) => ({ seenAt, samples }));
    return { groups: ordered, total, skipped };
  }

  /**
   * Build the global threshold for the current settings from historical
   * observations only. A threshold is published only after the selected window
   * contains at least the configured minimum samples (10,000 by default).
   */
  function computeComboProfile(store, windowDays, topPercent, now, formula, retentionDays, minSamples) {
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const window = clampComboWindowDays(windowDays, retentionDays);
    const daily = store && store.daily && typeof store.daily === 'object' && !Array.isArray(store.daily)
      ? store.daily
      : {};
    const keys = recentDateKeys(nowMs, window);
    const scores = [];
    const compiled = compileHeatFormula(formula || DEFAULT_COMBO_FORMULA);
    const evaluator = compiled.ok
      ? compiled.evaluate
      : compileHeatFormula(DEFAULT_COMBO_FORMULA).evaluate;
    for (const key of keys) {
      const list = daily[key];
      if (!Array.isArray(list)) continue;
      for (const rawSample of list) {
        const sample = normalizeVideoSample(rawSample, nowMs);
        if (!sample) continue;
        const score = evaluator(sample[1], sample[0]);
        if (Number.isFinite(score) && score >= 0) scores.push(score);
      }
    }
    const sampleCount = scores.length;
    const minimum = clampComboMinSamples(minSamples);
    // Even a threshold of 0 needs at least one observation to compute a cutoff.
    const ready = sampleCount >= minimum && sampleCount > 0;
    const threshold = ready ? computeHeatCutoff(scores, topPercent) : null;
    const startDate = new Date(nowMs);
    startDate.setHours(12, 0, 0, 0);
    startDate.setDate(startDate.getDate() - (window - 1));
    return {
      formulaVersion: HEAT_FORMULA_VERSION,
      sampleCount,
      minSamples: minimum,
      threshold,
      ready,
      windowDays: window,
      windowStart: Math.floor(startDate.getTime()),
      computedAt: Math.floor(nowMs)
    };
  }

  function createDefaultState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: true,
      commentEnabled: true,
      commentSubEnabled: false,
      commentKeywords: [],
      minViewsEnabled: true,
      minViews: DEFAULT_MIN_VIEWS,
      comboEnabled: false,
      retentionDays: DEFAULT_RETENTION_DAYS,
      comboTopPercent: DEFAULT_COMBO_TOP_PERCENT,
      comboWindowDays: DEFAULT_COMBO_WINDOW_DAYS,
      comboMinSamples: MIN_COMBO_SAMPLES,
      comboFormula: DEFAULT_COMBO_FORMULA,
      comboProfile: createDefaultComboProfile(DEFAULT_COMBO_WINDOW_DAYS),
      blockedTags: [],
      learned: {},
      stats: {
        totalBlocked: 0,
        daily: {},
        byReason: { type: 0, combo: 0, views: 0 },
        byTag: {},
        commentBlocked: 0,
        updatedAt: 0
      },
      blockAllLive: false
    };
  }

  function normalizeTimestamp(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
  }

  function normalizeLearned(rawLearned, now, retentionDays) {
    const learned = {};
    if (!rawLearned || typeof rawLearned !== 'object' || Array.isArray(rawLearned)) return learned;

    for (const [rawKey, rawRecord] of Object.entries(rawLearned)) {
      let tag = '';
      let count = 1;
      let firstSeen = 0;
      let lastSeen = 0;

      if (typeof rawRecord === 'number') {
        tag = cleanTag(rawKey);
        count = rawRecord;
      } else if (rawRecord && typeof rawRecord === 'object') {
        tag = cleanTag(rawRecord.tag || rawKey);
        count = Number(rawRecord.count);
        firstSeen = normalizeTimestamp(rawRecord.firstSeen);
        lastSeen = normalizeTimestamp(rawRecord.lastSeen);
      } else {
        continue;
      }

      if (!isPlausibleTypeLabel(tag)) continue;
      if (isLiveTypeLabel(tag)) continue;
      const key = normalizeTag(tag);
      if (!key) continue;

      const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 1;
      const existing = learned[key];
      if (existing) {
        existing.count += safeCount;
        if (firstSeen && (!existing.firstSeen || firstSeen < existing.firstSeen)) existing.firstSeen = firstSeen;
        if (lastSeen > existing.lastSeen) existing.lastSeen = lastSeen;
      } else {
        learned[key] = {
          tag,
          count: safeCount,
          firstSeen: firstSeen || lastSeen,
          lastSeen: lastSeen || firstSeen
        };
      }
    }

    collapseLiveLearned(learned);
    const pruned = pruneLearned(learned);
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const cutoff = nowMs - clampRetentionDays(retentionDays) * DAY_MS;
    for (const [key, record] of Object.entries(pruned)) {
      const reference = Number(record.lastSeen) || Number(record.firstSeen) || 0;
      if (reference > 0 && reference < cutoff) delete pruned[key];
    }
    return pruned;
  }

  function pruneLearned(learned) {
    const entries = Object.entries(learned);
    if (entries.length <= MAX_LEARNED_TAGS) return learned;
    entries.sort((a, b) => {
      const byCount = (b[1].count || 0) - (a[1].count || 0);
      if (byCount !== 0) return byCount;
      return (b[1].lastSeen || 0) - (a[1].lastSeen || 0);
    });
    return Object.fromEntries(entries.slice(0, MAX_LEARNED_TAGS));
  }

  function normalizeState(raw, now) {
    const input = raw && typeof raw === 'object' ? raw : {};
    const blockedTags = [];
    const blockedKeys = new Set();
    const commentKeywords = [];
    const commentKeywordKeys = new Set();
    let blockAllLive = input.blockAllLive === true;
    const nowNumber = Number(now);
    const nowMs = Number.isFinite(nowNumber) && nowNumber > 0 ? nowNumber : Date.now();
    const retentionDays = clampRetentionDays(input.retentionDays);
    const comboWindowDays = clampComboWindowDays(input.comboWindowDays, retentionDays);
    const comboMinSamples = clampComboMinSamples(input.comboMinSamples);
    const comboFormula = normalizeComboFormula(input.comboFormula);

    if (Array.isArray(input.blockedTags)) {
      for (const value of input.blockedTags) {
        const rawTag = cleanTag(value);
        if (isLiveTypeLabel(rawTag)) {
          // Older versions stored the bare 直播 badge as a blocked type.
          blockAllLive = true;
          continue;
        }
        const liveTag = normalizeLiveTypeTag(rawTag);
        const tag = liveTag || rawTag;
        if (!isPlausibleTypeLabel(tag)) continue;
        if (isNonBlockableType(tag)) continue;
        const key = normalizeTag(tag);
        if (!key || blockedKeys.has(key)) continue;
        blockedKeys.add(key);
        blockedTags.push(tag);
        if (blockedTags.length >= MAX_BLOCKED_TAGS) break;
      }
    }

    // If both the old bare label and its prefixed live label are blocked,
    // keep only the prefixed live entry.
    for (const liveTag of blockedTags.filter((tag) => isLiveTypeTag(tag))) {
      const bareKey = normalizeTag(getLiveTypeSubtype(liveTag));
      if (!bareKey) continue;
      const bareIndex = blockedTags.findIndex((tag) => normalizeTag(tag) === bareKey);
      if (bareIndex !== -1) blockedTags.splice(bareIndex, 1);
    }

    if (Array.isArray(input.commentKeywords)) {
      for (const value of input.commentKeywords) {
        const keyword = cleanCommentKeyword(value);
        if (!keyword) continue;
        const key = normalizeCommentKeyword(keyword);
        if (!key || commentKeywordKeys.has(key)) continue;
        commentKeywordKeys.add(key);
        commentKeywords.push(keyword);
        if (commentKeywords.length >= MAX_COMMENT_KEYWORDS) break;
      }
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      enabled: typeof input.enabled === 'boolean' ? input.enabled : true,
      commentEnabled: typeof input.commentEnabled === 'boolean' ? input.commentEnabled : true,
      commentSubEnabled: typeof input.commentSubEnabled === 'boolean' ? input.commentSubEnabled : false,
      commentKeywords,
      minViewsEnabled: typeof input.minViewsEnabled === 'boolean' ? input.minViewsEnabled : true,
      minViews: clampMinViews(input.minViews),
      comboEnabled: typeof input.comboEnabled === 'boolean' ? input.comboEnabled : false,
      retentionDays,
      comboTopPercent: clampComboTopPercent(input.comboTopPercent),
      comboWindowDays,
      comboMinSamples,
      comboFormula,
      comboProfile: normalizeComboProfile(input.comboProfile, comboWindowDays, retentionDays, comboMinSamples),
      blockedTags,
      blockAllLive,
      learned: normalizeLearned(input.learned, nowMs, retentionDays),
      stats: normalizeStats(input.stats, nowMs, retentionDays)
    };
  }

  function mergeBareLiveLearned(learned, liveTag, liveKey) {
    const subtype = getLiveTypeSubtype(liveTag);
    const bareKey = normalizeTag(subtype);
    if (!bareKey || bareKey === liveKey) return;
    const bare = learned[bareKey];
    const target = learned[liveKey];
    if (!bare || typeof bare !== 'object' || !target) return;
    if (isLiveTypeLabel(bare.tag || bareKey)) return;
    target.count += Number.isFinite(Number(bare.count)) ? Number(bare.count) : 0;
    if (bare.firstSeen && (!target.firstSeen || bare.firstSeen < target.firstSeen)) {
      target.firstSeen = bare.firstSeen;
    }
    if (bare.lastSeen > target.lastSeen) target.lastSeen = bare.lastSeen;
    delete learned[bareKey];
  }

  function collapseLiveLearned(learned) {
    for (const [key, record] of Object.entries(learned)) {
      if (!isLiveTypeTag(key)) continue;
      if (!record || typeof record !== 'object') continue;
      const liveTag = normalizeLiveTypeTag(record.tag || key) || normalizeLiveTypeTag(key);
      const subtype = getLiveTypeSubtype(liveTag || key);
      const bareKey = normalizeTag(subtype);
      if (!bareKey || bareKey === key) continue;
      const bare = learned[bareKey];
      if (!bare || typeof bare !== 'object') continue;
      if (isLiveTypeLabel(bare.tag || bareKey)) continue;
      record.count = (Number.isFinite(Number(record.count)) ? Number(record.count) : 0)
        + (Number.isFinite(Number(bare.count)) ? Number(bare.count) : 0);
      if (bare.firstSeen && (!record.firstSeen || bare.firstSeen < record.firstSeen)) {
        record.firstSeen = bare.firstSeen;
      }
      if (bare.lastSeen > record.lastSeen) record.lastSeen = bare.lastSeen;
      delete learned[bareKey];
    }
  }

  function migrateBareLiveBlocked(state, liveTag) {
    if (!state || !Array.isArray(state.blockedTags)) return;
    const subtype = getLiveTypeSubtype(liveTag);
    const bareKey = normalizeTag(subtype);
    const liveKey = normalizeTag(liveTag);
    if (!bareKey || !liveKey || bareKey === liveKey) return;
    const index = state.blockedTags.findIndex((item) => normalizeTag(item) === bareKey);
    if (index === -1) return;
    if (state.blockedTags.some((item) => normalizeTag(item) === liveKey)) {
      state.blockedTags.splice(index, 1);
    } else {
      state.blockedTags[index] = liveTag;
    }
  }

  /**
   * Mutates state.learned in place. Returns the number of valid tags accepted.
   */
  function recordLearnedTags(state, tags, now) {
    if (!state || typeof state !== 'object') return 0;
    if (!state.learned || typeof state.learned !== 'object') state.learned = {};
    if (!Array.isArray(tags)) return 0;
    const timestamp = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    let accepted = 0;

    for (const rawTag of tags.slice(0, 200)) {
      const rawText = cleanTag(rawTag);
      if (isLiveTypeLabel(rawText)) continue;
      const liveTag = normalizeLiveTypeTag(rawText);
      const tag = liveTag || rawText;
      if (!isPlausibleTypeLabel(tag)) continue;
      const key = normalizeTag(tag);
      if (!key) continue;
      accepted += 1;
      const existing = state.learned[key];
      if (existing) {
        existing.count = (Number.isFinite(existing.count) ? existing.count : 0) + 1;
        existing.lastSeen = Math.max(Number(existing.lastSeen) || 0, timestamp);
        existing.firstSeen = existing.firstSeen
          ? Math.min(Number(existing.firstSeen), timestamp)
          : timestamp;
      } else {
        state.learned[key] = {
          tag,
          count: 1,
          firstSeen: timestamp,
          lastSeen: timestamp
        };
      }
      // Move an old unprefixed live-area label (for example 主机游戏) into
      // the new "直播|主机游戏" bucket once it is seen on a live card.
      if (liveTag) {
        mergeBareLiveLearned(state.learned, liveTag, key);
        migrateBareLiveBlocked(state, liveTag);
      }
    }

    state.learned = pruneLearned(state.learned);
    return accepted;
  }

  function addBlockedTag(state, rawTag) {
    const rawText = cleanTag(rawTag);
    if (isLiveTypeLabel(rawText)) {
      // Manually adding the bare 直播 type means the live group itself:
      // "全部直播类型" starts enabled, unlike adding a single 直播|xxx tag.
      if (state.blockAllLive === true) return { added: false, reason: 'duplicate' };
      state.blockAllLive = true;
      return { added: true, tag: LIVE_TYPE_GROUP };
    }
    const liveTag = normalizeLiveTypeTag(rawText);
    const tag = liveTag || rawText;
    if (!isPlausibleTypeLabel(tag)) return { added: false, reason: 'invalid' };
    if (isNonBlockableType(tag)) return { added: false, reason: 'locked' };
    const key = normalizeTag(tag);
    const existing = state.blockedTags.find((item) => normalizeTag(item) === key);
    if (existing) return { added: false, reason: 'duplicate' };
    if (state.blockedTags.length >= MAX_BLOCKED_TAGS) return { added: false, reason: 'limit' };
    state.blockedTags.push(tag);
    return { added: true, tag };
  }

  function removeBlockedTag(state, rawTag) {
    const key = normalizeTag(rawTag);
    if (!key) return false;
    const index = state.blockedTags.findIndex((item) => normalizeTag(item) === key);
    if (index === -1) return false;
    state.blockedTags.splice(index, 1);
    return true;
  }

  function clearLiveBlocking(state) {
    if (!state || typeof state !== 'object') return 0;
    state.blockAllLive = false;
    if (!Array.isArray(state.blockedTags)) return 0;
    const before = state.blockedTags.length;
    state.blockedTags = state.blockedTags.filter((tag) => !isLiveTypeTag(tag));
    return before - state.blockedTags.length;
  }

  function addCommentKeyword(state, rawKeyword) {
    const keyword = cleanCommentKeyword(rawKeyword);
    if (!keyword) return { added: false, reason: 'invalid' };
    const key = normalizeCommentKeyword(keyword);
    const list = Array.isArray(state.commentKeywords) ? state.commentKeywords : [];
    if (list.some((item) => normalizeCommentKeyword(item) === key)) {
      return { added: false, reason: 'duplicate' };
    }
    if (list.length >= MAX_COMMENT_KEYWORDS) return { added: false, reason: 'limit' };
    list.push(keyword);
    state.commentKeywords = list;
    return { added: true, keyword };
  }

  function removeCommentKeyword(state, rawKeyword) {
    const key = normalizeCommentKeyword(rawKeyword);
    if (!key) return false;
    const list = Array.isArray(state.commentKeywords) ? state.commentKeywords : [];
    const index = list.findIndex((item) => normalizeCommentKeyword(item) === key);
    if (index === -1) return false;
    list.splice(index, 1);
    state.commentKeywords = list;
    return true;
  }

  function formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return Math.round(number).toLocaleString('zh-CN');
  }

  function formatPercent(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return '0%';
    if (number >= 99.95) return '100%';
    if (number < 0.1) return '<0.1%';
    return number.toFixed(1) + '%';
  }

  /**
   * Build the type-library distribution. "视频" is a built-in, non-blockable
   * type and is always present (count 0 before any video has been discovered).
   * Percentages use all type-label occurrences as the denominator, so a card
   * with several labels contributes once to each of them.
   */
  function getTypeDistribution(state) {
    const learned = state && state.learned && typeof state.learned === 'object' && !Array.isArray(state.learned)
      ? state.learned
      : {};
    const byKey = new Map();
    for (const [rawKey, rawRecord] of Object.entries(learned)) {
      if (!rawRecord || typeof rawRecord !== 'object') continue;
      const tag = cleanTag(rawRecord.tag || rawKey);
      if (!isPlausibleTypeLabel(tag)) continue;
      if (isLiveTypeLabel(tag)) continue;
      const key = normalizeTag(tag);
      if (!key) continue;
      const existing = byKey.get(key);
      const count = Number(rawRecord.count);
      const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
      if (existing) {
        existing.count += safeCount;
      } else {
        byKey.set(key, {
          key,
          tag,
          count: safeCount,
          firstSeen: normalizeTimestamp(rawRecord.firstSeen),
          lastSeen: normalizeTimestamp(rawRecord.lastSeen)
        });
      }
    }

    const videoKey = normalizeTag(VIDEO_TYPE);
    if (!byKey.has(videoKey)) {
      byKey.set(videoKey, {
        key: videoKey,
        tag: VIDEO_TYPE,
        count: 0,
        firstSeen: 0,
        lastSeen: 0
      });
    } else {
      byKey.get(videoKey).tag = VIDEO_TYPE;
    }

    let total = 0;
    for (const item of byKey.values()) total += item.count;
    const items = Array.from(byKey.values()).map((item) => ({
      ...item,
      locked: item.key === videoKey,
      percent: total > 0 ? (item.count / total) * 100 : 0
    }));
    return { total, items };
  }

  /**
   * Live types always sort after every non-live type (except the locked
   * built-in 视频 item); live types sort among themselves by count.
   */
  function compareTypeItems(a, b) {
    if (a.locked !== b.locked) return a.locked ? -1 : 1;
    const aLive = isLiveTypeTag(a.tag);
    const bLive = isLiveTypeTag(b.tag);
    if (aLive !== bLive) return aLive ? 1 : -1;
    if (b.count !== a.count) return b.count - a.count;
    if (b.lastSeen !== a.lastSeen) return b.lastSeen - a.lastSeen;
    return String(a.tag).localeCompare(String(b.tag), 'zh-Hans-CN');
  }

  function sortTypeItems(items) {
    return (Array.isArray(items) ? items.slice() : []).sort(compareTypeItems);
  }

  const api = {
    STORAGE_KEY,
    VIDEO_SAMPLES_KEY,
    COMMENT_KEYWORDS_KEY,
    LIVE_TYPE_GROUP,
    LIVE_TYPE_PREFIX,
    SCHEMA_VERSION,
    DEFAULT_MIN_VIEWS,
    DEFAULT_COMBO_TOP_PERCENT,
    MIN_COMBO_TOP_PERCENT,
    MAX_COMBO_TOP_PERCENT,
    DEFAULT_COMBO_WINDOW_DAYS,
    MIN_COMBO_WINDOW_DAYS,
    MAX_COMBO_WINDOW_DAYS,
    MIN_COMBO_SAMPLES,
    MIN_COMBO_MIN_SAMPLES,
    MAX_COMBO_MIN_SAMPLES,
    MAX_COMBO_SAMPLE_COUNT,
    MAX_VIDEO_SAMPLES_REPORT,
    MAX_VIDEO_SAMPLES_PER_MESSAGE,
    DEFAULT_RETENTION_DAYS,
    MIN_RETENTION_DAYS,
    MAX_RETENTION_DAYS,
    MAX_VIEWS,
    MAX_TAG_LENGTH,
    MAX_BLOCKED_TAGS,
    MAX_LEARNED_TAGS,
    MAX_COMMENT_KEYWORDS,
    MAX_COMMENT_KEYWORD_LENGTH,
    MAX_LEARNED_REPORT,
    MAX_BLOCKED_REPORT,
    RECENT_BLOCK_DAYS,
    DAILY_BROWSE_DAYS,
    BLOCK_REASON_KEYS,
    VIDEO_TYPE,
    HEAT_FORMULA_VERSION,
    DEFAULT_COMBO_FORMULA,
    MAX_COMBO_FORMULA_LENGTH,
    HEAT_AGE_EXPONENT,
    HEAT_AGE_PRIOR_HOURS,
    COMBO_REFERENCE_DAY_MARKS,
    TYPE_MIME,
    cleanTag,
    normalizeTag,
    cleanCommentKeyword,
    normalizeCommentKeyword,
    normalizeCommentText,
    findCommentKeyword,
    isNonBlockableType,
    isDurationLabel,
    isPlausibleTypeLabel,
    isLiveTypeLabel,
    normalizeLiveTypeTag,
    isLiveTypeTag,
    makeLiveTypeTag,
    getLiveTypeSubtype,
    isPublishTimeLabel,
    parsePublishTime,
    parseCount,
    clampMinViews,
    clampComboTopPercent,
    clampComboMinSamples,
    clampRetentionDays,
    clampComboWindowDays,
    compileHeatFormula,
    validateHeatFormula,
    normalizeComboFormula,
    localDateKey,
    parseBvid,
    formatSampleType,
    normalizeStats,
    recordBlockedCount,
    recordCommentBlockedCount,
    countRecentBlocks,
    countTodayBlocks,
    computeHeatFromAge,
    computeMinViewsForAge,
    findMinViewsForAge,
    createVideoSample,
    computeHeatScore,
    computeHeatCutoff,
    normalizeVideoSample,
    videoSampleKey,
    createDefaultComboProfile,
    normalizeComboProfile,
    normalizeSampleStore,
    addVideoSamples,
    addVideoSamplesWithResult,
    getRecentDailyBrowseCounts,
    formatBeijingTime,
    parseBeijingTime,
    formatHistoryCsv,
    parseHistoryCsv,
    computeComboProfile,
    createDefaultState,
    normalizeState,
    recordLearnedTags,
    addBlockedTag,
    removeBlockedTag,
    clearLiveBlocking,
    addCommentKeyword,
    removeCommentKeyword,
    formatNumber,
    formatPercent,
    getTypeDistribution,
    compareTypeItems,
    sortTypeItems
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BiliFilter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
