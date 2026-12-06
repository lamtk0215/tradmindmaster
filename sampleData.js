/**
 * Built-in Historical OHLCV Datasets & CSV/JSON Importer
 * Used by Historical Walk-Forward Replay (blind testing with future bars masked).
 */
window.TDT = window.TDT || {};

window.TDT.SampleData = (function () {
  // Deterministic pseudo-random generator for reproducible realistic OHLCV series
  function generateSeries(symbol, startDate, startPrice, count, regimeSpec) {
    const bars = [];
    let price = startPrice;
    let seed = symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 137;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    const dt = new Date(startDate);
    for (let i = 0; i < count; i++) {
      // Skip weekends
      while (dt.getDay() === 0 || dt.getDay() === 6) {
        dt.setDate(dt.getDate() + 1);
      }
      const dateStr = dt.toISOString().slice(0, 10);
      const spec = regimeSpec(i);
      const drift = spec.drift;
      const vol = spec.vol;

      const open = price * (1 + (rand() - 0.5) * vol * 0.4);
      const move = drift + (rand() - 0.48) * vol;
      const close = Math.max(1, open * (1 + move));
      const high = Math.max(open, close) * (1 + rand() * vol * 0.65);
      const low = Math.max(0.5, Math.min(open, close) * (1 - rand() * vol * 0.65));
      const baseVol = spec.volumeBase || 1000000;
      const volume = Math.round(baseVol * (0.7 + rand() * 1.1) * (Math.abs(move) > vol * 0.8 ? 1.8 : 1.0));

      bars.push({
        date: dateStr,
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume
      });
      price = close;
      dt.setDate(dt.getDate() + 1);
    }
    return bars;
  }

  const BUILTIN_DATASETS = {
    'NVDA_DEMO_SWING (90D)': {
      symbol: 'NVDA',
      timeframe: 'swing',
      bars: generateSeries('NVDA', '2024-01-02', 48.50, 90, i => {
        if (i < 20) return { drift: 0.008, vol: 0.025, volumeBase: 42000000 }; // Stage 2 breakout
        if (i < 35) return { drift: -0.002, vol: 0.022, volumeBase: 35000000 }; // Pullback consolidation (PB-01)
        if (i < 60) return { drift: 0.011, vol: 0.028, volumeBase: 55000000 }; // Strong markup (PB-08/PB-14)
        if (i < 75) return { drift: -0.009, vol: 0.032, volumeBase: 62000000 }; // Distribution / shakeout
        return { drift: 0.006, vol: 0.024, volumeBase: 48000000 };
      })
    },
    'HSI_2800_DEMO (90D)': {
      symbol: '2800.HK',
      timeframe: 'swing',
      bars: generateSeries('2800HK', '2024-02-01', 16.20, 90, i => {
        if (i < 25) return { drift: -0.005, vol: 0.018, volumeBase: 85000000 }; // Downtrend
        if (i < 35) return { drift: 0.001, vol: 0.022, volumeBase: 140000000 }; // Climax volume base (PB-05)
        if (i < 65) return { drift: 0.007, vol: 0.020, volumeBase: 110000000 }; // Recovery markup
        return { drift: -0.003, vol: 0.019, volumeBase: 90000000 };
      })
    },
    'SPY_INTRADAY_DEMO (60 Bars)': {
      symbol: 'SPY',
      timeframe: 'intraday',
      bars: generateSeries('SPY5M', '2024-05-01', 512.00, 60, i => {
        if (i < 15) return { drift: 0.0015, vol: 0.004, volumeBase: 2500000 };
        if (i < 28) return { drift: -0.0018, vol: 0.0045, volumeBase: 3100000 };
        if (i < 45) return { drift: 0.0022, vol: 0.004, volumeBase: 2900000 };
        return { drift: -0.0008, vol: 0.0035, volumeBase: 2100000 };
      })
    }
  };

  /**
   * Parse user-uploaded CSV or JSON OHLCV data.
   * Supports CSV headers: date/time, open, high, low, close, volume
   */
  function parseOHLCVText(rawText) {
    const trimmed = (rawText || '').trim();
    if (!trimmed) throw new Error('輸入內容為空');

    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : (parsed.bars || parsed.data || []);
      if (!Array.isArray(arr) || arr.length < 5) throw new Error('JSON 至少需包含 5 根 K 線陣列');
      return arr.map((b, idx) => ({
        date: String(b.date || b.time || b.timestamp || `Bar-${idx + 1}`),
        open: parseFloat(b.open ?? b.o),
        high: parseFloat(b.high ?? b.h),
        low: parseFloat(b.low ?? b.l),
        close: parseFloat(b.close ?? b.c),
        volume: parseFloat(b.volume ?? b.v ?? 0) || 0
      })).filter(b => !isNaN(b.open) && !isNaN(b.high) && !isNaN(b.low) && !isNaN(b.close));
    }

    // CSV parsing
    const lines = trimmed.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 6) throw new Error('CSV 至少需包含標題列及 5 根 K 線數據');
    const headers = lines[0].toLowerCase().split(',').map(h => h.trim());
    const idxDate = headers.findIndex(h => h.includes('date') || h.includes('time'));
    const idxO = headers.findIndex(h => h === 'open' || h === 'o');
    const idxH = headers.findIndex(h => h === 'high' || h === 'h');
    const idxL = headers.findIndex(h => h === 'low' || h === 'l');
    const idxC = headers.findIndex(h => h === 'close' || h === 'c');
    const idxV = headers.findIndex(h => h.includes('vol'));

    if (idxO < 0 || idxH < 0 || idxL < 0 || idxC < 0) {
      throw new Error('CSV 必須包含 open, high, low, close 欄位標題');
    }

    const bars = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.trim());
      const o = parseFloat(cols[idxO]);
      const h = parseFloat(cols[idxH]);
      const l = parseFloat(cols[idxL]);
      const c = parseFloat(cols[idxC]);
      if (isNaN(o) || isNaN(h) || isNaN(l) || isNaN(c)) continue;
      bars.push({
        date: idxDate >= 0 ? cols[idxDate] : `Bar-${i}`,
        open: o, high: h, low: l, close: c,
        volume: idxV >= 0 ? (parseFloat(cols[idxV]) || 0) : 0
      });
    }
    if (bars.length < 5) throw new Error('有效 K 線數量不足 5 根');
    return bars;
  }

  return {
    BUILTIN_DATASETS,
    parseOHLCVText
  };
})();
