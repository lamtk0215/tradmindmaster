/**
 * AI Auto-Parser & TradingView Alert / Cantonese Input / Market Quote Updater
 * - Works 100% offline with local deterministic parser.
 * - Optional Gemini API integration if user supplies their own local API key.
 * - Parallel Universe (1h / 1d / 7d) auto-evaluation ("過早賣飛" vs "成功避險").
 */
window.TDT = window.TDT || {};

window.TDT.Parser = (function () {
  /**
   * Local deterministic parser for TradingView Alert JSON or Cantonese/English text
   */
  function parseLocalText(raw) {
    const text = (raw || '').trim();
    if (!text) return null;

    // 1. Try JSON first (e.g. TradingView Webhook Alert payload)
    if (text.startsWith('{')) {
      try {
        const j = JSON.parse(text);
        return {
          symbol: (j.symbol || j.ticker || '').toUpperCase(),
          direction: /short|sell|淡|空/i.test(String(j.direction || j.action || j.side || '')) ? 'SHORT' : 'LONG',
          playbookId: (j.playbook || j.playbookId || '').toUpperCase() || '',
          timeframe: /intraday|scalp|5m|15m|日內/i.test(String(j.timeframe || j.tf || '')) ? 'intraday' : 'swing',
          entryPrice: parseFloat(j.entry || j.entryPrice || j.price) || '',
          stopPrice: parseFloat(j.stop || j.stopPrice || j.sl) || '',
          targetPrice: parseFloat(j.target || j.targetPrice || j.tp) || '',
          emotion: /red|紅|fomo/i.test(String(j.emotion || '')) ? 'RED' : (/yellow|黃/i.test(String(j.emotion || '')) ? 'YELLOW' : 'GREEN'),
          entryReason: j.reason || j.message || j.comment || 'TradingView Alert 自動匯入'
        };
      } catch (e) {
        // fallback to regex parser
      }
    }

    // 2. Regex extraction for Cantonese / English free text
    const res = {
      symbol: '',
      direction: 'LONG',
      playbookId: '',
      timeframe: 'swing',
      entryPrice: '',
      stopPrice: '',
      targetPrice: '',
      emotion: 'GREEN',
      entryReason: text
    };

    // Symbol: e.g. NVDA, AAPL, 0700.HK, 2800.HK, BTCUSDT
    const symMatch = text.match(/\b([A-Z]{1,6}(?:\.[A-Z]{1,3})?|\d{4}\.HK|BTCUSDT|ETHUSDT|XAUUSD)\b/);
    if (symMatch) res.symbol = symMatch[1].toUpperCase();

    // Playbook: PB-01 to PB-14 or IMPULSE
    const pbMatch = text.match(/\b(PB-(?:0[1-9]|1[0-4])|IMPULSE)\b/i);
    if (pbMatch) res.playbookId = pbMatch[1].toUpperCase();

    // Direction
    if (/淡倉|做空|沽空|short|sell/i.test(text)) res.direction = 'SHORT';
    else if (/好倉|做多|買入|long|buy/i.test(text)) res.direction = 'LONG';

    // Timeframe
    if (/日內|短炒|intraday|scalp|5m|15m|day\s*trade/i.test(text)) res.timeframe = 'intraday';

    // Emotion
    if (/紅燈|fomo|報復|焦慮|驚錯過/i.test(text)) res.emotion = 'RED';
    else if (/黃燈|急躁|觀察/i.test(text)) res.emotion = 'YELLOW';

    // Prices: 入場/entry, 止損/stop/sl, 目標/target/tp
    const entryMatch = text.match(/(?:入場|買入|開倉|entry|price|@)\s*[:：]?\s*\$?(\d+(?:\.\d+)?)/i);
    const stopMatch = text.match(/(?:止損|停損|stop|sl)\s*[:：]?\s*\$?(\d+(?:\.\d+)?)/i);
    const targetMatch = text.match(/(?:目標|止賺|target|tp)\s*[:：]?\s*\$?(\d+(?:\.\d+)?)/i);

    if (entryMatch) res.entryPrice = parseFloat(entryMatch[1]);
    if (stopMatch) res.stopPrice = parseFloat(stopMatch[1]);
    if (targetMatch) res.targetPrice = parseFloat(targetMatch[1]);

    return res;
  }

  /**
   * Optional Gemini API parser (only called when user explicitly clicks AI Parse with their own local key)
   */
  async function parseWithGemini(rawText, apiKey) {
    if (!apiKey) return parseLocalText(rawText);
    const prompt = `Extract trading order fields from this TradingView alert or Cantonese/English text into strict JSON with keys: symbol, direction ("LONG"|"SHORT"), playbookId ("PB-01".."PB-14"|"IMPULSE"|""), timeframe ("intraday"|"swing"), entryPrice (number|""), stopPrice (number|""), targetPrice (number|""), emotion ("GREEN"|"YELLOW"|"RED"), entryReason (string). Return ONLY JSON.\n\nText:\n${rawText}`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' }
      })
    });
    if (!resp.ok) throw new Error(`Gemini API HTTP ${resp.status}`);
    const data = await resp.json();
    const outText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return JSON.parse(outText);
  }

  /**
   * Evaluate Parallel Universe (1h / 1d / 7d) post-exit prices
   * Returns tag: "過早賣飛" (Sold Too Early) vs "成功避險" (Dodged Bullet) vs "平穩"
   */
  function evaluateParallelUniverse(trade) {
    const exitP = parseFloat(trade.exitPrice);
    if (isNaN(exitP) || exitP <= 0) return { label: '待追蹤', tone: 'neutral', detail: '' };

    const dir = trade.direction || 'LONG';
    const horizons = [
      { key: 'price1h', label: '1h' },
      { key: 'price1d', label: '1d' },
      { key: 'price7d', label: '7d' }
    ];

    let maxFavorablePct = -Infinity;
    let maxAdversePct = Infinity;
    let hasData = false;

    horizons.forEach(h => {
      const p = parseFloat(trade.parallel && trade.parallel[h.key]);
      if (!isNaN(p) && p > 0) {
        hasData = true;
        const pct = dir === 'LONG' ? ((p - exitP) / exitP) * 100 : ((exitP - p) / exitP) * 100;
        if (pct > maxFavorablePct) maxFavorablePct = pct;
        if (pct < maxAdversePct) maxAdversePct = pct;
      }
    });

    if (!hasData) return { label: '待補錄 1h/1d/7d', tone: 'neutral', detail: '' };

    if (maxFavorablePct >= 3.0) {
      return {
        label: `過早賣飛 (+${maxFavorablePct.toFixed(1)}%)`,
        tone: 'warn',
        detail: `離場後順勢再走 ${maxFavorablePct.toFixed(1)}%，請檢視是否違反初心卡過早止賺 (E-03)。`
      };
    }
    if (maxAdversePct <= -2.0) {
      return {
        label: `成功避險 (${maxAdversePct.toFixed(1)}%)`,
        tone: 'good',
        detail: `離場後反向回撤 ${Math.abs(maxAdversePct).toFixed(1)}%，離場紀律成功保護利潤。`
      };
    }
    return {
      label: '離場後平穩',
      tone: 'neutral',
      detail: '離場後價格維持窄幅震盪。'
    };
  }

  return {
    parseLocalText,
    parseWithGemini,
    evaluateParallelUniverse
  };
})();
