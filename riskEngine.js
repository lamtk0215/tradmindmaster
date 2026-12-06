/**
 * Hardcoded Risk & Discipline Rules Engine (Spec v2.0)
 * Enforces Part 1–4 of trading_playbook_rule_engine_specification_1.md:
 * - R-01 to R-31 active guardrail checks (Hard Locks vs Soft Warnings)
 * - Bear Market Tiered Risk Reduction & 6% Total Account Circuit Breaker
 * - 1R Unprotected Tranches Hard Cap + Small Capital Friction Advisory
 * - Van Tharp Trading Efficiency, Profit Factor, SQN, 1-5 Rubric & 10-Trade Batches
 */
window.TDT = window.TDT || {};

window.TDT.RiskEngine = (function () {
  const { PLAYBOOKS, TIMEFRAMES } = window.TDT.CONSTANTS;

  function getPlaybook(id) {
    return PLAYBOOKS.find(p => p.id === id) || PLAYBOOKS[PLAYBOOKS.length - 1];
  }

  function getMinRR(timeframeId, playbookId) {
    const pb = getPlaybook(playbookId);
    if (pb && pb.minRR && pb.id !== 'IMPULSE' && pb.id !== 'PB-11' && pb.id !== 'PB-12') {
      return pb.minRR;
    }
    const tf = TIMEFRAMES.find(t => t.id === timeframeId);
    return tf ? tf.minRR : 3.0;
  }

  function detectDirection(entry, stop, target, manualDir) {
    const e = parseFloat(entry);
    const s = parseFloat(stop);
    const t = parseFloat(target);
    if (!isNaN(e) && !isNaN(s) && e !== s) return e > s ? 'LONG' : 'SHORT';
    if (!isNaN(e) && !isNaN(t) && e !== t) return t > e ? 'LONG' : 'SHORT';
    return manualDir || 'LONG';
  }

  function calculateRR(entry, stop, target, direction) {
    const e = parseFloat(entry);
    const s = parseFloat(stop);
    const t = parseFloat(target);
    if (isNaN(e) || isNaN(s) || isNaN(t)) return { valid: false, rr: 0, riskPerUnit: 0, rewardPerUnit: 0 };

    const dir = direction || detectDirection(e, s, t);
    const riskPerUnit = dir === 'LONG' ? (e - s) : (s - e);
    const rewardPerUnit = dir === 'LONG' ? (t - e) : (e - t);

    if (riskPerUnit <= 0 || rewardPerUnit <= 0) {
      return { valid: false, rr: 0, riskPerUnit, rewardPerUnit, direction: dir };
    }

    return {
      valid: true,
      rr: Number((rewardPerUnit / riskPerUnit).toFixed(2)),
      riskPerUnit: Number(riskPerUnit.toFixed(4)),
      rewardPerUnit: Number(rewardPerUnit.toFixed(4)),
      direction: dir
    };
  }

  /**
   * Effective 1R % after Bear Market Tiered Reduction & R-18 Efficiency Penalty
   */
  function getEffectiveRiskPct(settings, analytics) {
    let basePct = Math.min(parseFloat(settings.riskPerTradePct) || 1.0, 2.0);
    const dd = parseFloat(settings.benchmarkDrawdownPct) || 0;
    let bearMultiplier = 1.0;
    if (dd >= 40) bearMultiplier = 0.125;
    else if (dd >= 30) bearMultiplier = 0.25;
    else if (dd >= 20) bearMultiplier = 0.5;

    let effectivePct = basePct * bearMultiplier;
    let r18PenaltyActive = false;

    if (analytics && analytics.batches && analytics.batches.length > 0) {
      const completed = analytics.batches.filter(b => b.isComplete);
      if (completed.length > 0) {
        const last = completed[completed.length - 1];
        const prev = completed.length > 1 ? completed[completed.length - 2] : null;
        if (last.efficiency < 85 || (prev && last.efficiency < 95 && prev.efficiency < 95)) {
          r18PenaltyActive = true;
          effectivePct = Math.min(effectivePct, 0.5);
        }
      }
    }

    return {
      effectivePct: Number(effectivePct.toFixed(3)),
      bearMultiplier,
      r18PenaltyActive
    };
  }

  function calculatePortfolioOpenRisk(trades, settings, analytics) {
    const eff = getEffectiveRiskPct(settings, analytics);
    const oneRDollar = (settings.accountEquity * eff.effectivePct) / 100;
    let totalOpenRiskDollar = 0;
    let openTradesCount = 0;

    (trades || []).forEach(t => {
      if (t.status === 'OPEN') {
        openTradesCount++;
        if (!t.stopMovedToBE) {
          totalOpenRiskDollar += (typeof t.openRiskDollar === 'number' ? t.openRiskDollar : oneRDollar * (t.riskR || 1));
        }
      }
    });

    const openRiskPct = settings.accountEquity > 0 ? (totalOpenRiskDollar / settings.accountEquity) * 100 : 0;
    const monthlyLossPct = parseFloat(settings.monthlyRealizedLossPct) || 0;
    const totalAccountExposurePct = Number((openRiskPct + monthlyLossPct).toFixed(2));

    return {
      oneRDollar: Number(oneRDollar.toFixed(2)),
      effectiveRiskPct: eff.effectivePct,
      bearMultiplier: eff.bearMultiplier,
      r18PenaltyActive: eff.r18PenaltyActive,
      totalOpenRiskDollar: Number(totalOpenRiskDollar.toFixed(2)),
      openRiskPct: Number(openRiskPct.toFixed(2)),
      monthlyLossPct: Number(monthlyLossPct.toFixed(2)),
      totalOpenRiskPct: totalAccountExposurePct,
      openTradesCount,
      maxExposurePct: settings.maxTotalExposurePct || 6.0,
      isYellowAlert: totalAccountExposurePct >= 4.0 && totalAccountExposurePct < (settings.maxTotalExposurePct || 6.0),
      isCircuitBreakerTripped: totalAccountExposurePct >= (settings.maxTotalExposurePct || 6.0)
    };
  }

  function isRoundNumber(price) {
    const p = parseFloat(price);
    if (isNaN(p) || p < 10) return false;
    return (p % 100 === 0) || (p % 50 === 0) || (p >= 100 && p % 10 === 0 && Number.isInteger(p));
  }

  /**
   * Evaluate Pre-Trade Mandatory Checkpoint against Part 3 (31 AI Guardrails)
   */
  function evaluatePreTrade(input, existingTrades, settings, dailySOP, analytics) {
    const blockers = [];
    const advisories = [];
    const autoErrors = [];
    const triggeredRules = [];

    const portRisk = calculatePortfolioOpenRisk(existingTrades, settings, analytics);
    const oneRDollar = portRisk.oneRDollar;
    const rrInfo = calculateRR(input.entryPrice, input.stopPrice, input.targetPrice, input.direction);
    const dir = rrInfo.direction || input.direction || 'LONG';
    const minRR = getMinRR(input.timeframe, input.playbookId);
    const playbook = getPlaybook(input.playbookId);
    const sym = (input.symbol || '').trim().toUpperCase();

    // R-12: Daily Mindset Score < 5 Cooling-off Lock
    if (dailySOP && typeof dailySOP.mindsetScore === 'number' && dailySOP.mindsetScore < 5) {
      blockers.push({
        code: 'R-12',
        title: `R-12 心理低分休市保護鎖 (今日心態 ${dailySOP.mindsetScore}/10 < 5)`,
        detail: '每日心態評分低於 5 分，系統啟動 24 小時冷靜凍結期，禁止新開倉。'
      });
      autoErrors.push('E-09');
      triggeredRules.push('R-12');
    }

    // R-01: Emotion Red Light Hard Lock
    if (input.emotion === 'RED') {
      blockers.push({
        code: 'R-01',
        title: 'R-01 心理快照紅燈鎖定 (FOMO / 焦慮 / 報復心態)',
        detail: '偵測到高危情緒，系統硬性鎖死送單通道。強行覆寫將計入紀律犯錯 (E-09)。'
      });
      autoErrors.push('E-09');
      triggeredRules.push('R-01');
    } else if (input.emotion === 'YELLOW') {
      advisories.push({
        code: 'EMO_YELLOW',
        title: '情緒黃燈觀察提示',
        detail: '建議減半注碼 (0.5R) 或等待下一根 K 線收盤確認。'
      });
    }

    // R-02: Price Validity & R:R Threshold Hard Lock
    if (!rrInfo.valid) {
      blockers.push({
        code: 'R-02',
        title: 'R-02 價格結構無效',
        detail: '請確認入場價、止損價與目標價方向一致（好倉：目標 > 入場 > 止損；淡倉：止損 > 入場 > 目標）。'
      });
      triggeredRules.push('R-02');
    } else if (rrInfo.rr < minRR) {
      blockers.push({
        code: 'R-02',
        title: `R-02 R:R 未達硬性門檻 (現時 1:${rrInfo.rr} < 最低 1:${minRR})`,
        detail: input.timeframe === 'intraday'
          ? '日內交易最低允許風險回報比為 1:2.0。未達標拒絕正常送單。'
          : '非日內/波段交易最低允許風險回報比為 1:3.0。未達標拒絕正常送單。'
      });
      autoErrors.push('E-05');
      triggeredRules.push('R-02');
    }

    // Zero Impulse (Take Action #1) -> E-07
    if (playbook.id === 'IMPULSE') {
      blockers.push({
        code: 'E-07',
        title: 'IMPULSE 衝動交易硬鎖 (Take Action #1)',
        detail: '此單不屬 PB-01 至 PB-14 Playbook 庫，強制標記為 IMPULSE 並計入犯錯 (E-07)，直接拉低 Van Tharp 交易效率。'
      });
      autoErrors.push('E-07');
    }

    // R-06: Stage 4 / Wyckoff Markdown Long Hard Lock
    if (dir === 'LONG' && (input.htfStage === 'STAGE_4' || input.htfStage === 'WYCKOFF_MD')) {
      blockers.push({
        code: 'R-06',
        title: 'R-06 Stage 4 / Markdown 逆勢做多攔截',
        detail: '週線處於 Weinstein Stage 4 或 Wyckoff 跌穿 ICE 線下跌階段，硬性鎖定做多。'
      });
      autoErrors.push('E-07');
      triggeredRules.push('R-06');
    }

    // R-08: Elder Impulse Opposite Direction Hard Lock
    if (dir === 'LONG' && input.elderImpulse === 'RED') {
      blockers.push({
        code: 'R-08',
        title: 'R-08 Elder 紅燈脈衝禁止做多',
        detail: 'EMA 與 MACD 柱同時向下（紅燈脈衝），硬性禁止逆勢做多。'
      });
      triggeredRules.push('R-08');
    } else if (dir === 'SHORT' && input.elderImpulse === 'GREEN') {
      blockers.push({
        code: 'R-08',
        title: 'R-08 Elder 綠燈脈衝禁止做空',
        detail: 'EMA 與 MACD 柱同時向上（綠燈脈衝），硬性禁止逆勢做空。'
      });
      triggeredRules.push('R-08');
    }

    // R-10: Unprotected Tranches Total Risk <= 1R Hard Cap
    const plannedRiskR = parseFloat(input.plannedRiskR) || 1.0;
    const sameSymbolOpen = (existingTrades || []).filter(t => t.status === 'OPEN' && t.symbol.toUpperCase() === sym);
    const sameSymbolUnprotectedR = sameSymbolOpen
      .filter(t => !t.stopMovedToBE)
      .reduce((acc, t) => acc + (t.riskR || 0), 0);

    const combinedUnprotectedR = Number((sameSymbolUnprotectedR + plannedRiskR).toFixed(2));
    if (combinedUnprotectedR > 1.0) {
      blockers.push({
        code: 'R-10',
        title: `R-10 未保本總風險超 1R 硬上限 (${combinedUnprotectedR}R > 1.00R)`,
        detail: sameSymbolUnprotectedR > 0
          ? `該標的已有 ${sameSymbolUnprotectedR.toFixed(2)}R 未保本風險。必須先將前置注碼止損推高至成本價 (Break-even, Open Risk = 0)，方可動用新風險額度。`
          : `單筆／分批未保本總風險 (${plannedRiskR}R) 超過 1.00R 硬上限！`
      });
      autoErrors.push('E-05');
      triggeredRules.push('R-10');
    }

    // R-31: Same symbol opposite direction hedge lock
    if (sym && sameSymbolOpen.some(t => t.direction !== dir)) {
      blockers.push({
        code: 'R-31',
        title: 'R-31 鎖倉對沖硬性禁止',
        detail: `你已持有 ${sym} 反向倉位，系統禁止同標的好淡對沖鎖倉。`
      });
      triggeredRules.push('R-31');
    }

    // R-03: 6% Total Account Circuit Breaker
    const newTotalExposurePct = Number((portRisk.totalOpenRiskPct + (plannedRiskR * portRisk.effectiveRiskPct)).toFixed(2));
    if (newTotalExposurePct > portRisk.maxExposurePct) {
      blockers.push({
        code: 'R-03',
        title: `R-03 觸發 ${portRisk.maxExposurePct}% 總帳戶熔斷鎖 (預計 ${newTotalExposurePct}%)`,
        detail: `現有未保本風險 (${portRisk.openRiskPct}%) + 本月已實現虧損 (${portRisk.monthlyLossPct}%) + 此單將突破 ${portRisk.maxExposurePct}% 熔斷線。`
      });
      autoErrors.push('E-05');
      triggeredRules.push('R-03');
    } else if (newTotalExposurePct >= 4.0) {
      advisories.push({
        code: 'R-03_YELLOW',
        title: `總曝險黃燈警報 (預計 ${newTotalExposurePct}% / 6.0%)`,
        detail: '帳戶風險已進入 4%–5% 黃燈區，請嚴格篩選最高勝率 Playbook。'
      });
    }

    // R-30: Guessing top/bottom reason text detection
    const reasonText = (input.entryReason || '').trim();
    if (/跌好多|好平|抵買|升好多|好貴|見頂|見底|博反彈|估頂|估底/i.test(reasonText) && playbook.category !== 'reversal') {
      blockers.push({
        code: 'R-30',
        title: 'R-30 低買高賣猜頂底警告鎖',
        detail: '入場理由包含主觀猜頂底字眼（如「跌好多好平／升好多好貴」）且非反轉結構 Playbook，禁止下單。'
      });
      triggeredRules.push('R-30');
    }

    // R-04: Psychological Round Number Warning (V2.0 Bulkowski frequency correction)
    if (isRoundNumber(input.entryPrice) || isRoundNumber(input.stopPrice)) {
      advisories.push({
        code: 'R-04',
        title: 'R-04 整數心理關卡 ATR 緩衝提示',
        detail: '入場價或止損價貼近整數關卡（如 $100/$500），容易遭流動性掃盤，建議預留 ATR 緩衝點位。'
      });
      triggeredRules.push('R-04');
    }

    // R-07: Wave 5 Chasing Warning
    if (input.htfStage === 'EW_WAVE5' && dir === 'LONG') {
      advisories.push({
        code: 'R-07',
        title: 'R-07 Wave 5 趕頂追高警告',
        detail: '處於垂直加速趕頂期，禁止高槓桿追高，請收緊止損防 0.618 深度回撤。'
      });
      triggeredRules.push('R-07');
    }

    // R-17: Stage 1 / Stage 3 Breakout Risk Halved
    if ((input.htfStage === 'STAGE_1' || input.htfStage === 'STAGE_3') && playbook.category === 'breakout') {
      advisories.push({
        code: 'R-17',
        title: 'R-17 橫行市況順勢策略降注 (上限 0.5R)',
        detail: '大週期處於 Stage 1/3 橫行期，順勢突破策略容易假突破，建議將單筆風險折半至 0.5R。'
      });
      triggeredRules.push('R-17');
    }

    // R-29: Market Order Warning
    if (input.orderType === 'MARKET') {
      advisories.push({
        code: 'R-29',
        title: 'R-29 市價單滑點與快市風險警告',
        detail: '重大數據／快市嚴禁無保護市價單；建議依 Playbook 改用 Limit 或 Stop-Limit 條件單。'
      });
      triggeredRules.push('R-29');
    }

    // Position Sizing (V2.0 Multi-Asset Precision Formula) & Small Capital Friction Advisory
    const plannedRiskDollar = Number((oneRDollar * plannedRiskR).toFixed(2));
    const multiplier = Math.max(0.0001, parseFloat(input.contractMultiplier) || 1);
    const fxRate = Math.max(0.0001, parseFloat(input.fxRate) || 1);
    const estCosts = Math.max(0, parseFloat(input.estCosts) || 0);

    let shares = 0;
    let notionalValue = 0;
    if (rrInfo.valid && rrInfo.riskPerUnit > 0) {
      const denom = (rrInfo.riskPerUnit * multiplier * fxRate) + estCosts;
      shares = denom > 0 ? Math.floor(plannedRiskDollar / denom) : 0;
      notionalValue = shares * parseFloat(input.entryPrice) * multiplier * fxRate;
      if (shares < 1) {
        advisories.push({
          code: 'MIN_LOT_WARN',
          title: '止損過寬或本金不足 (計算單位 < 1)',
          detail: `按 1R 精算公式（含合約乘數 ${multiplier}、匯率 ${fxRate} 與成本 ${estCosts}），可開倉單位不足 1 股/張，禁止強行開倉。`
        });
      }
    }

    const isSmallCapital = (notionalValue > 0 && notionalValue <= settings.smallCapitalThreshold)
      || (settings.accountEquity <= 500)
      || (plannedRiskDollar <= 10);

    if (isSmallCapital && input.scalingMode && input.scalingMode !== 'SINGLE') {
      advisories.push({
        code: 'R-10_SMALL_CAP',
        title: 'R-10 小資金／低注碼分批摩擦警告',
        detail: `預計名義部位約 ${settings.currency} ${notionalValue.toFixed(0)}（風險額 ${settings.currency} ${plannedRiskDollar.toFixed(2)}）。本金較小時（如 $100 單位資金），請評估改用「一注過落」，避免多次分批被手續費與滑點吞噬。`
      });
    }

    // Order Type Recommendation Check
    if (input.orderType && playbook.defaultOrder && input.orderType !== playbook.defaultOrder && playbook.id !== 'PB-11') {
      const recLabel = playbook.defaultOrder === 'LIMIT' ? '限價單 (Limit Order)' : '止損限價單 (Stop-Limit Order)';
      advisories.push({
        code: 'ORDER_REC',
        title: `落單類型建議：${recLabel}`,
        detail: `${playbook.id} 預設建議使用 ${recLabel}。`
      });
    }

    return {
      canSubmitNormally: blockers.length === 0,
      blockers,
      advisories,
      autoErrors: Array.from(new Set(autoErrors)),
      triggeredRules: Array.from(new Set(triggeredRules)),
      rrInfo,
      minRR,
      recommendedOrderType: playbook.defaultOrder,
      sizing: {
        oneRDollar,
        effectiveRiskPct: portRisk.effectiveRiskPct,
        bearMultiplier: portRisk.bearMultiplier,
        r18PenaltyActive: portRisk.r18PenaltyActive,
        plannedRiskDollar,
        plannedRiskR,
        shares: Number(shares.toFixed(4)),
        notionalValue: Number(notionalValue.toFixed(2)),
        newTotalExposurePct
      }
    };
  }

  /**
   * Compute Institutional Quant Audit Metrics:
   * Win Rate, Net R, Expectancy, Profit Factor, SQN, Trading Efficiency %, Positive-R Violations, 10-Trade Batches
   */
  function computeAnalytics(trades) {
    const closed = (trades || []).filter(t => t.status === 'CLOSED');
    const total = closed.length;

    let mistakeCount = 0;
    let positiveRViolationCount = 0;
    let executionDeviationR = 0;
    let winCount = 0;
    let lossCount = 0;
    let beCount = 0;
    let netR = 0;
    let grossWinR = 0;
    let grossLossR = 0;
    let totalScore = 0;
    const rValues = [];

    const errorCounts = {};
    const playbookStats = {};

    closed.forEach(t => {
      const r = parseFloat(t.realizedR) || 0;
      rValues.push(r);
      netR += r;
      if (r > 0.05) { winCount++; grossWinR += r; }
      else if (r < -0.05) { lossCount++; grossLossR += Math.abs(r); }
      else beCount++;

      const score = parseInt(t.outcomeScore, 10) || 3;
      totalScore += score;

      const errors = Array.isArray(t.errors) ? t.errors : [];
      const hasMistake = t.hasMistake === true || errors.length > 0 || t.playbookId === 'IMPULSE' || t.wasOverridden === true;

      if (hasMistake) {
        mistakeCount++;
        if (r > 0) positiveRViolationCount++;
      }

      errors.forEach(code => {
        errorCounts[code] = (errorCounts[code] || 0) + 1;
        const def = window.TDT.CONSTANTS.ERRORS.find(e => e.code === code);
        if (def && typeof def.weightR === 'number') executionDeviationR += def.weightR;
      });

      const pbId = t.playbookId || 'IMPULSE';
      if (!playbookStats[pbId]) {
        playbookStats[pbId] = { id: pbId, count: 0, wins: 0, mistakes: 0, netR: 0, totalScore: 0 };
      }
      const ps = playbookStats[pbId];
      ps.count++;
      if (r > 0.05) ps.wins++;
      if (hasMistake) ps.mistakes++;
      ps.netR += r;
      ps.totalScore += score;
    });

    const efficiency = total > 0 ? Number(((1 - mistakeCount / total) * 100).toFixed(1)) : 100.0;
    const winRate = total > 0 ? Number(((winCount / total) * 100).toFixed(1)) : 0.0;
    const expectancy = total > 0 ? Number((netR / total).toFixed(2)) : 0.0;
    const avgScore = total > 0 ? Number((totalScore / total).toFixed(2)) : 0.0;
    const profitFactor = grossLossR > 0 ? Number((grossWinR / grossLossR).toFixed(2)) : (grossWinR > 0 ? 99.9 : 0.0);

    // Van Tharp SQN = (Expectancy / StdDev(R)) * sqrt(min(N, 100))
    let sqn = 0;
    if (total >= 2) {
      const mean = netR / total;
      const variance = rValues.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (total - 1);
      const stdDev = Math.sqrt(variance);
      if (stdDev > 0) {
        sqn = Number(((mean / stdDev) * Math.sqrt(Math.min(total, 100))).toFixed(2));
      }
    }

    let efficiencyTier = 'TARGET';
    if (total === 0) efficiencyTier = 'EMPTY';
    else if (efficiency < 75) efficiencyTier = 'NOVICE';
    else if (efficiency < 95) efficiencyTier = 'IMPROVING';

    const playbookList = Object.values(playbookStats).map(ps => ({
      id: ps.id,
      count: ps.count,
      winRate: Number(((ps.wins / ps.count) * 100).toFixed(1)),
      expectancy: Number((ps.netR / ps.count).toFixed(2)),
      netR: Number(ps.netR.toFixed(2)),
      avgScore: Number((ps.totalScore / ps.count).toFixed(2)),
      efficiency: Number(((1 - ps.mistakes / ps.count) * 100).toFixed(1))
    })).sort((a, b) => b.count - a.count);

    // 10-Trade "掟彩虹" (Rainbow Toss) Audit Batches
    const chronological = [...closed].reverse();
    const batches = [];
    for (let i = 0; i < chronological.length; i += 10) {
      const slice = chronological.slice(i, i + 10);
      const bTotal = slice.length;
      let bWins = 0, bNetR = 0, bGrossW = 0, bGrossL = 0, bMistakes = 0;
      const bErrors = {};
      const bR = [];
      slice.forEach(t => {
        const r = parseFloat(t.realizedR) || 0;
        bR.push(r);
        bNetR += r;
        if (r > 0.05) { bWins++; bGrossW += r; }
        else if (r < -0.05) { bGrossL += Math.abs(r); }
        const errs = Array.isArray(t.errors) ? t.errors : [];
        const hasM = t.hasMistake === true || errs.length > 0 || t.playbookId === 'IMPULSE' || t.wasOverridden === true;
        if (hasM) bMistakes++;
        errs.forEach(c => { bErrors[c] = (bErrors[c] || 0) + 1; });
      });
      const bMean = bNetR / bTotal;
      let bSqn = 0;
      if (bTotal >= 2) {
        const bVar = bR.reduce((a, v) => a + Math.pow(v - bMean, 2), 0) / (bTotal - 1);
        const bSd = Math.sqrt(bVar);
        if (bSd > 0) bSqn = Number(((bMean / bSd) * Math.sqrt(bTotal)).toFixed(2));
      }
      batches.push({
        batchNumber: Math.floor(i / 10) + 1,
        count: bTotal,
        isComplete: bTotal === 10,
        winRate: Number(((bWins / bTotal) * 100).toFixed(1)),
        netR: Number(bNetR.toFixed(2)),
        expectancy: Number(bMean.toFixed(2)),
        profitFactor: bGrossL > 0 ? Number((bGrossW / bGrossL).toFixed(2)) : (bGrossW > 0 ? 99.9 : 0),
        sqn: bSqn,
        efficiency: Number(((1 - bMistakes / bTotal) * 100).toFixed(1)),
        mistakeCount: bMistakes,
        errors: bErrors
      });
    }

    return {
      totalClosed: total,
      winCount,
      lossCount,
      beCount,
      winRate,
      netR: Number(netR.toFixed(2)),
      expectancy,
      profitFactor,
      sqn,
      avgScore,
      mistakeCount,
      positiveRViolationCount,
      executionDeviationR: Number(executionDeviationR.toFixed(2)),
      efficiency,
      efficiencyTier,
      errorCounts,
      playbookList,
      batches
    };
  }

  return {
    getPlaybook,
    getMinRR,
    detectDirection,
    calculateRR,
    getEffectiveRiskPct,
    calculatePortfolioOpenRisk,
    evaluatePreTrade,
    computeAnalytics
  };
})();
