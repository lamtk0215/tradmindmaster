/**
 * Lightweight Institutional Candlestick Chart Renderer (Zero External Dependencies)
 * Strictly masks all bars after `visibleCount` (anti-peek blind replay).
 * Renders OHLC candlesticks, Volume histogram, EMA 20, and Active Position Entry/Stop/Target lines.
 */
window.TDT = window.TDT || {};

window.TDT.Chart = (function () {
  function computeEMA(bars, period) {
    const k = 2 / (period + 1);
    const ema = [];
    bars.forEach((b, i) => {
      if (i === 0) ema.push(b.close);
      else ema.push(b.close * k + ema[i - 1] * (1 - k));
    });
    return ema;
  }

  function render(canvas, allBars, visibleCount, activePositions) {
    if (!canvas || !allBars || allBars.length === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, rect.width || 720);
    const height = Math.max(260, rect.height || 340);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Background (clean institutional paper/slate)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    const visibleBars = allBars.slice(0, Math.max(1, Math.min(visibleCount, allBars.length)));
    const maxDisplay = 55;
    const startIdx = Math.max(0, visibleBars.length - maxDisplay);
    const slice = visibleBars.slice(startIdx);
    const ema20All = computeEMA(visibleBars, 20);
    const ema20 = ema20All.slice(startIdx);

    const pad = { top: 20, right: 64, bottom: 32, left: 12 };
    const volHeight = 46;
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom - volHeight - 10;

    // Price range
    let minP = Infinity, maxP = -Infinity, maxVol = 1;
    slice.forEach(b => {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
      if (b.volume > maxVol) maxVol = b.volume;
    });
    (activePositions || []).forEach(pos => {
      if (pos.entryPrice) { minP = Math.min(minP, pos.entryPrice); maxP = Math.max(maxP, pos.entryPrice); }
      if (pos.stopPrice) { minP = Math.min(minP, pos.stopPrice); maxP = Math.max(maxP, pos.stopPrice); }
      if (pos.targetPrice) { minP = Math.min(minP, pos.targetPrice); maxP = Math.max(maxP, pos.targetPrice); }
    });

    const pPad = (maxP - minP) * 0.08 || 1;
    minP -= pPad;
    maxP += pPad;

    const yOf = p => pad.top + ((maxP - p) / (maxP - minP)) * plotH;
    const stepX = plotW / Math.max(slice.length + 3, 15); // leave 3 bars of masked right margin
    const candleW = Math.max(3, Math.min(11, stepX * 0.62));

    // Grid lines & Y-axis labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    const gridSteps = 5;
    for (let i = 0; i <= gridSteps; i++) {
      const p = minP + ((maxP - minP) * i) / gridSteps;
      const y = yOf(p);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(p.toFixed(2), width - pad.right + 6, y + 4);
    }

    // Masked future zone indicator on the right
    const lastBarX = pad.left + (slice.length - 0.5) * stepX;
    if (visibleCount < allBars.length) {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
      ctx.fillRect(lastBarX + stepX * 0.6, pad.top, width - pad.right - (lastBarX + stepX * 0.6), plotH + volHeight + 10);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(lastBarX + stepX * 0.6, pad.top);
      ctx.lineTo(lastBarX + stepX * 0.6, height - pad.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Volume bars
    const volBaseY = height - pad.bottom;
    slice.forEach((b, i) => {
      const x = pad.left + (i + 0.5) * stepX;
      const vh = (b.volume / maxVol) * volHeight;
      ctx.fillStyle = b.close >= b.open ? 'rgba(16, 185, 129, 0.35)' : 'rgba(239, 68, 68, 0.35)';
      ctx.fillRect(x - candleW / 2, volBaseY - vh, candleW, vh);
    });

    // Candlesticks
    slice.forEach((b, i) => {
      const x = pad.left + (i + 0.5) * stepX;
      const isUp = b.close >= b.open;
      const color = isUp ? '#10b981' : '#ef4444';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.2;

      // Wick
      ctx.beginPath();
      ctx.moveTo(x, yOf(b.high));
      ctx.lineTo(x, yOf(b.low));
      ctx.stroke();

      // Body
      const topY = yOf(Math.max(b.open, b.close));
      const botY = yOf(Math.min(b.open, b.close));
      const bodyH = Math.max(1.5, botY - topY);
      ctx.fillRect(x - candleW / 2, topY, candleW, bodyH);

      // X-axis date/time ticks (supports YYYY-MM-DD and YYYY-MM-DD HH:MM for 4H/1H)
      if (i === 0 || i === slice.length - 1 || i % Math.max(1, Math.floor(slice.length / 5)) === 0) {
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'center';
        const tickLabel = b.date.length > 10 ? b.date.slice(5, 16) : b.date.slice(5);
        ctx.fillText(tickLabel, x, height - 10);
      }
    });

    // EMA 20 line
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ema20.forEach((val, i) => {
      const x = pad.left + (i + 0.5) * stepX;
      const y = yOf(val);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Active position Entry / Stop / Target overlays
    (activePositions || []).forEach(pos => {
      const drawLine = (price, color, label) => {
        if (!price || isNaN(price)) return;
        const y = yOf(price);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.fillText(`${label} ${Number(price).toFixed(2)}`, pad.left + 4, y - 4);
      };
      drawLine(pos.entryPrice, '#f8fafc', 'ENTRY');
      drawLine(pos.stopPrice, '#ef4444', pos.stopMovedToBE ? 'BE STOP' : 'STOP');
      drawLine(pos.targetPrice, '#10b981', 'TARGET');
    });
  }

  return { render };
})();
