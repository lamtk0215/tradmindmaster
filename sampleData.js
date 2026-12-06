/**
 * Built-in Historical OHLCV Datasets & CSV/JSON Importer
 * Used by Historical Walk-Forward Replay (blind testing with future bars masked).
 * Includes GOLD (XAUUSD) 4H & 1H charts, HSI 2800.HK Daily, and SPY Intraday.
 */
window.TDT = window.TDT || {};

window.TDT.SampleData = (function () {
  function generateSeries(symbol, startDate, startPrice, count, stepHours, regimeSpec) {
    const bars = [];
    let price = startPrice;
    let seed = symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 0) * 137 + stepHours * 19;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    const dt = new Date(startDate);
    for (let i = 0; i < count; i++) {
      while (dt.getDay() === 0 || dt.getDay() === 6) {
        dt.setDate(dt.getDate() + 1);
      }
      const yyyy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      const hh = String(dt.getHours()).padStart(2, '0');
      const dateStr = stepHours >= 24 ? `${yyyy}-${mm}-${dd}` : `${yyyy}-${mm}-${dd} ${hh}:00`;

      const spec = regimeSpec(i);
      const drift = spec.drift;
      const vol = spec.vol;

      const open = price * (1 + (rand() - 0.5) * vol * 0.35);
      const move = drift + (rand() - 0.48) * vol;
      const close = Math.max(1, open * (1 + move));
      const high = Math.max(open, close) * (1 + rand() * vol * 0.6);
      const low = Math.max(0.5, Math.min(open, close) * (1 - rand() * vol * 0.6));
      const baseVol = spec.volumeBase || 100000;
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
      if (stepHours >= 24) {
        dt.setDate(dt.getDate() + 1);
      } else {
        dt.setHours(dt.getHours() + stepHours);
      }
    }
    return bars;
  }

  const BUILTIN_DATASETS = {
    'GOLD (XAUUSD) — 4H Chart (90 Bars)': {
      symbol: 'XAUUSD',
      timeframe: 'swing',
      interval: '4H',
      bars: generateSeries('XAUUSD4H', '2024-06-03T00:00:00', 2325.00, 90, 4, i => {
        if (i < 22) return { drift: 0.0018, vol: 0.0045, volumeBase: 48000 }; // Stage 2 markup
        if (i < 38) return { drift: -0.0006, vol: 0.0038, volumeBase: 36000 }; // Pullback consolidation (PB-01)
        if (i < 65) return { drift: 0.0022, vol: 0.0052, volumeBase: 62000 }; // Breakout trend (PB-08 / PB-14)
        if (i < 78) return { drift: -0.0016, vol: 0.0058, volumeBase: 71000 }; // Sweep & distribution
        return { drift: 0.0014, vol: 0.0042, volumeBase: 51000 };
      })
    },
    'GOLD (XAUUSD) — 1H Chart (90 Bars)': {
      symbol: 'XAUUSD',
      timeframe: 'intraday',
      interval: '1H',
      bars: generateSeries('XAUUSD1H', '2024-06-10T08:00:00', 2368.50, 90, 1, i => {
        if (i < 20) return { drift: 0.0007, vol: 0.0024, volumeBase: 19500 }; // London/NY open push
        if (i < 36) return { drift: -0.0005, vol: 0.0022, volumeBase: 16000 }; // VWAP pullback (PB-10)
        if (i < 62) return { drift: 0.0010, vol: 0.0028, volumeBase: 26000 }; // Momentum breakout (PB-09)
        if (i < 76) return { drift: -0.0008, vol: 0.0030, volumeBase: 29000 }; // 2B fakeout reversal (PB-04)
        return { drift: 0.0006, vol: 0.0021, volumeBase: 21000 };
      })
    },
    'HSI_2800_DEMO — Daily (90D)': {
      symbol: '2800.HK',
      timeframe: 'swing',
      interval: '1D',
      bars: generateSeries('2800HK', '2024-02-01T00:00:00', 16.20, 90, 24, i => {
        if (i < 25) return { drift: -0.005, vol: 0.018, volumeBase: 85000000 };
        if (i < 35) return { drift: 0.001, vol: 0.022, volumeBase: 140000000 };
        if (i < 65) return { drift: 0.007, vol: 0.020, volumeBase: 110000000 };
        return { drift: -0.003, vol: 0.019, volumeBase: 90000000 };
      })
    },
    'SPY_INTRADAY_DEMO — 1H (60 Bars)': {
      symbol: 'SPY',
      timeframe: 'intraday',
      interval: '1H',
      bars: generateSeries('SPY1H', '2024-05-01T09:00:00', 512.00, 60, 1, i => {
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
