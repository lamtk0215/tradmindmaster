/**
 * 100% Local-First Storage Manager
 * Zero external servers. Strict isolation between Live Trade Log and Historical Replay.
 * Also persists Daily Pre/Post-Market SOP, 7-Item Scoring, Weekly Journal, and Custom OHLCV datasets.
 */
window.TDT = window.TDT || {};

window.TDT.Storage = (function () {
  const { STORAGE_KEYS, DEFAULT_SETTINGS, MODES, APP_VERSION } = window.TDT.CONSTANTS;

  function safeRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return typeof fallback === 'function' ? fallback() : JSON.parse(JSON.stringify(fallback));
      return JSON.parse(raw);
    } catch (e) {
      console.error('[TDT Storage] Read error for', key, e);
      return typeof fallback === 'function' ? fallback() : JSON.parse(JSON.stringify(fallback));
    }
  }

  function safeWrite(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      return true;
    } catch (e) {
      console.error('[TDT Storage] Write error for', key, e);
      return false;
    }
  }

  function getSettings() {
    return Object.assign({}, DEFAULT_SETTINGS, safeRead(STORAGE_KEYS.SETTINGS, {}));
  }

  function saveSettings(settings) {
    const merged = Object.assign({}, DEFAULT_SETTINGS, settings);
    safeWrite(STORAGE_KEYS.SETTINGS, merged);
    return merged;
  }

  function getTrades(mode) {
    const key = mode === MODES.REPLAY ? STORAGE_KEYS.REPLAY_TRADES : STORAGE_KEYS.LIVE_TRADES;
    return safeRead(key, []);
  }

  function saveTrades(mode, trades) {
    const key = mode === MODES.REPLAY ? STORAGE_KEYS.REPLAY_TRADES : STORAGE_KEYS.LIVE_TRADES;
    return safeWrite(key, trades);
  }

  function addTrade(mode, trade) {
    const trades = getTrades(mode);
    trades.unshift(trade);
    saveTrades(mode, trades);
    return trades;
  }

  function updateTrade(mode, tradeId, updater) {
    const trades = getTrades(mode);
    const idx = trades.findIndex(t => t.id === tradeId);
    if (idx === -1) return null;
    trades[idx] = typeof updater === 'function' ? updater(trades[idx]) : Object.assign({}, trades[idx], updater);
    saveTrades(mode, trades);
    return trades[idx];
  }

  function deleteTrade(mode, tradeId) {
    const trades = getTrades(mode).filter(t => t.id !== tradeId);
    saveTrades(mode, trades);
    return trades;
  }

  function getDailySOP(dateStr) {
    const all = safeRead(STORAGE_KEYS.DAILY_SOP, {});
    const today = dateStr || new Date().toISOString().slice(0, 10);
    return all[today] || {
      date: today,
      preMarketChecks: {},
      mindsetScore: 7,
      postMarketChecks: {},
      opportunity7: {},
      notes: ''
    };
  }

  function saveDailySOP(sopObj) {
    const all = safeRead(STORAGE_KEYS.DAILY_SOP, {});
    const key = sopObj.date || new Date().toISOString().slice(0, 10);
    all[key] = sopObj;
    safeWrite(STORAGE_KEYS.DAILY_SOP, all);
    return all[key];
  }

  function getWeeklyJournal() {
    return safeRead(STORAGE_KEYS.WEEKLY_JOURNAL, []);
  }

  function saveWeeklyJournalEntry(entry) {
    const list = getWeeklyJournal();
    const idx = list.findIndex(x => x.weekId === entry.weekId);
    if (idx >= 0) list[idx] = entry;
    else list.unshift(entry);
    safeWrite(STORAGE_KEYS.WEEKLY_JOURNAL, list);
    return list;
  }

  function getReplayState() {
    return safeRead(STORAGE_KEYS.REPLAY_STATE, null);
  }

  function saveReplayState(state) {
    return safeWrite(STORAGE_KEYS.REPLAY_STATE, state);
  }

  function getCustomDatasets() {
    return safeRead(STORAGE_KEYS.CUSTOM_DATASETS, {});
  }

  function saveCustomDataset(name, bars) {
    const all = getCustomDatasets();
    all[name] = bars;
    safeWrite(STORAGE_KEYS.CUSTOM_DATASETS, all);
    return all;
  }

  function exportAllJSON() {
    const payload = {
      app: 'Trading Discipline & Mindset Trainer',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      privacyNotice: '100% Local-First Backup. Never uploaded to any external server.',
      settings: getSettings(),
      liveTrades: getTrades(MODES.LIVE),
      replayTrades: getTrades(MODES.REPLAY),
      dailySOP: safeRead(STORAGE_KEYS.DAILY_SOP, {}),
      weeklyJournal: getWeeklyJournal(),
      replayState: getReplayState(),
      customDatasets: getCustomDatasets()
    };
    return JSON.stringify(payload, null, 2);
  }

  function importAllJSON(jsonString) {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('無效的 JSON 備份檔案結構');
    }
    if (!Array.isArray(parsed.liveTrades) && !Array.isArray(parsed.replayTrades)) {
      throw new Error('找不到有效的交易紀錄欄位 (liveTrades / replayTrades)');
    }
    if (parsed.settings) saveSettings(parsed.settings);
    if (Array.isArray(parsed.liveTrades)) saveTrades(MODES.LIVE, parsed.liveTrades);
    if (Array.isArray(parsed.replayTrades)) saveTrades(MODES.REPLAY, parsed.replayTrades);
    if (parsed.dailySOP) safeWrite(STORAGE_KEYS.DAILY_SOP, parsed.dailySOP);
    if (Array.isArray(parsed.weeklyJournal)) safeWrite(STORAGE_KEYS.WEEKLY_JOURNAL, parsed.weeklyJournal);
    if (parsed.replayState) saveReplayState(parsed.replayState);
    if (parsed.customDatasets && typeof parsed.customDatasets === 'object') {
      safeWrite(STORAGE_KEYS.CUSTOM_DATASETS, parsed.customDatasets);
    }
    return {
      liveCount: (parsed.liveTrades || []).length,
      replayCount: (parsed.replayTrades || []).length
    };
  }

  return {
    getSettings,
    saveSettings,
    getTrades,
    saveTrades,
    addTrade,
    updateTrade,
    deleteTrade,
    getDailySOP,
    saveDailySOP,
    getWeeklyJournal,
    saveWeeklyJournalEntry,
    getReplayState,
    saveReplayState,
    getCustomDatasets,
    saveCustomDataset,
    exportAllJSON,
    importAllJSON
  };
})();
