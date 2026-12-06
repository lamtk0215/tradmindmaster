/**
 * Trading Discipline & Mindset Trainer — Main Application Controller
 * 100% Local-First. Strictly isolates Live Trade Log and Historical Replay.
 */
(function () {
  const C = window.TDT.CONSTANTS;
  const Storage = window.TDT.Storage;
  const Risk = window.TDT.RiskEngine;
  const SampleData = window.TDT.SampleData;
  const Chart = window.TDT.Chart;
  const Parser = window.TDT.Parser;

  let currentMode = C.MODES.LIVE;
  let settings = Storage.getSettings();
  let dailySOP = Storage.getDailySOP();

  // Replay state
  let replayDatasetKey = Object.keys(SampleData.BUILTIN_DATASETS)[0];
  let replayVisibleCount = 25;
  let replayRevealMessages = [];

  const $ = id => document.getElementById(id);

  function init() {
    populateSelects();
    bindNavigation();
    bindTopbarActions();
    bindTradeForm();
    bindExitModal();
    bindSettingsModal();
    bindReplayControls();
    bindSOPAndJournal();
    renderGuardrailsMatrix();
    renderAll();
  }

  function populateSelects() {
    $('fTimeframe').innerHTML = C.TIMEFRAMES.map(t => `<option value="${t.id}">${t.label}</option>`).join('');
    $('fPlaybook').innerHTML = C.PLAYBOOKS.map(p => `<option value="${p.id}">${p.name}</option>`).join('');
    $('fOrderType').innerHTML = Object.values(C.ORDER_TYPES).map(o => `<option value="${o.id}">${o.label}</option>`).join('');
    $('fHTF').innerHTML = C.HTF_STAGES.map(s => `<option value="${s.id}">${s.label}</option>`).join('');
    $('fElder').innerHTML = C.ELDER_IMPULSE.map(e => `<option value="${e.id}">${e.label}</option>`).join('');
    $('fScaling').innerHTML = C.SCALING_MODES.map(s => `<option value="${s.id}">${s.label}</option>`).join('');
    $('fEmotion').innerHTML = C.EMOTIONS.map(e => `<option value="${e.id}">${e.label}</option>`).join('');
    $('exitScore').innerHTML = C.OUTCOME_SCORES.map(s => `<option value="${s.score}">${s.label}</option>`).join('');

    $('exitErrorsList').innerHTML = C.ERRORS.map(err => `
      <label style="display:flex; gap:6px; align-items:center; padding:3px 0; font-weight:400;">
        <input type="checkbox" class="exit-err-chk" value="${err.code}" />
        <span>${err.label}</span>
      </label>
    `).join('');

    refreshReplayDatasetSelect();
    updatePlaybookHint();
  }

  function refreshReplayDatasetSelect() {
    const custom = Storage.getCustomDatasets();
    const keys = [
      ...Object.keys(SampleData.BUILTIN_DATASETS),
      ...Object.keys(custom)
    ];
    $('replayDatasetSelect').innerHTML = keys.map(k => `<option value="${k}">${k}</option>`).join('');
    if (!keys.includes(replayDatasetKey)) replayDatasetKey = keys[0];
    $('replayDatasetSelect').value = replayDatasetKey;
  }

  function getActiveReplayDataset() {
    const custom = Storage.getCustomDatasets();
    if (SampleData.BUILTIN_DATASETS[replayDatasetKey]) {
      return SampleData.BUILTIN_DATASETS[replayDatasetKey];
    }
    if (custom[replayDatasetKey]) {
      return { symbol: replayDatasetKey, timeframe: 'swing', bars: custom[replayDatasetKey] };
    }
    const firstKey = Object.keys(SampleData.BUILTIN_DATASETS)[0];
    return SampleData.BUILTIN_DATASETS[firstKey];
  }

  function bindNavigation() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const target = $('tab-' + btn.dataset.tab);
        if (target) target.classList.add('active');
        if (btn.dataset.tab === 'replay') renderReplay();
      });
    });
  }

  function bindTopbarActions() {
    $('btnModeLive').addEventListener('click', () => switchMode(C.MODES.LIVE));
    $('btnModeReplay').addEventListener('click', () => switchMode(C.MODES.REPLAY));

    $('btnExportJSON').addEventListener('click', () => {
      const json = Storage.exportAllJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tdt-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    $('btnImportJSON').addEventListener('click', () => $('fileImportJSON').click());
    $('fileImportJSON').addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const res = Storage.importAllJSON(ev.target.result);
          settings = Storage.getSettings();
          dailySOP = Storage.getDailySOP();
          refreshReplayDatasetSelect();
          renderAll();
          alert(`JSON 還原成功！實戰紀錄：${res.liveCount} 筆；歷史盲測紀錄：${res.replayCount} 筆。`);
        } catch (err) {
          alert('匯入失敗：' + err.message);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  function switchMode(mode) {
    currentMode = mode;
    $('btnModeLive').className = 'mode-btn' + (mode === C.MODES.LIVE ? ' active live' : '');
    $('btnModeReplay').className = 'mode-btn' + (mode === C.MODES.REPLAY ? ' active replay' : '');
    const banner = $('modeBanner');
    banner.className = 'mode-banner ' + (mode === C.MODES.LIVE ? 'live' : 'replay');
    $('modeBannerText').innerHTML = mode === C.MODES.LIVE
      ? '<strong>現時模式：實戰紀錄 (Live Trade Log)</strong> — 數據完全獨立儲存於本地瀏覽器，與歷史盲測紀錄零混淆。'
      : '<strong>現時模式：歷史逐日盲測訓練 (Historical Replay)</strong> — 獨立盲測數據庫，不影響實戰績效統計。';
    renderAll();
  }

  function updatePlaybookHint() {
    const pb = Risk.getPlaybook($('fPlaybook').value);
    $('playbookDesc').textContent = pb ? pb.desc : '';
    if (pb && pb.defaultOrder) $('fOrderType').value = pb.defaultOrder;
    if (pb && pb.timeframe && pb.id !== 'PB-11' && pb.id !== 'PB-12') {
      $('fTimeframe').value = pb.timeframe;
    }
  }

  function getFormInput() {
    const dirSel = $('fDirection').value;
    const entry = $('fEntry').value;
    const stop = $('fStop').value;
    const target = $('fTarget').value;
    const direction = dirSel === 'AUTO' ? Risk.detectDirection(entry, stop, target, 'LONG') : dirSel;
    return {
      symbol: $('fSymbol').value.trim().toUpperCase(),
      timeframe: $('fTimeframe').value,
      playbookId: $('fPlaybook').value,
      direction,
      orderType: $('fOrderType').value,
      htfStage: $('fHTF').value,
      elderImpulse: $('fElder').value,
      entryPrice: parseFloat(entry),
      stopPrice: parseFloat(stop),
      targetPrice: parseFloat(target),
      plannedRiskR: parseFloat($('fRiskR').value) || 1.0,
      contractMultiplier: parseFloat($('fMultiplier')?.value) || 1,
      fxRate: parseFloat($('fFxRate')?.value) || 1,
      estCosts: parseFloat($('fEstCosts')?.value) || 0,
      scalingMode: $('fScaling').value,
      emotion: $('fEmotion').value,
      entryReason: $('fReason').value.trim()
    };
  }

  function evaluateAndRenderForm() {
    const trades = Storage.getTrades(currentMode);
    const analytics = Risk.computeAnalytics(trades);
    const input = getFormInput();
    const evalRes = Risk.evaluatePreTrade(input, trades, settings, dailySOP, analytics);

    // Update R:R badge
    const rrBadge = $('liveRRBadge');
    if (evalRes.rrInfo.valid) {
      rrBadge.textContent = `R:R 1:${evalRes.rrInfo.rr} (門檻 1:${evalRes.minRR})`;
      rrBadge.className = 'badge ' + (evalRes.rrInfo.rr >= evalRes.minRR ? 'badge-green' : 'badge-red');
    } else {
      rrBadge.textContent = 'R:R --';
      rrBadge.className = 'badge badge-slate';
    }

    // Sizing summary
    const s = evalRes.sizing;
    $('sizingSummary').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">單筆風險額 (${s.plannedRiskR}R)</div>
        <div class="kpi-val">${settings.currency} ${s.plannedRiskDollar.toFixed(2)}</div>
        <div class="kpi-sub">有效 1R = ${s.effectiveRiskPct}% ${s.bearMultiplier < 1 ? '(熊市縮注)' : ''} ${s.r18PenaltyActive ? '(R-18 降級鎖)' : ''}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">建議股數 / 名義部位</div>
        <div class="kpi-val">${s.shares > 0 ? s.shares.toFixed(2) : '--'}</div>
        <div class="kpi-sub">名義值 ${settings.currency} ${s.notionalValue.toFixed(0)} · 總曝險 ${s.newTotalExposurePct}%</div>
      </div>
    `;

    // Guardrail alerts
    let alertsHtml = '';
    evalRes.blockers.forEach(b => {
      alertsHtml += `<div class="alert alert-red"><div class="alert-title">🛑 [硬性鎖死] ${b.title}</div><div>${b.detail}</div></div>`;
    });
    evalRes.advisories.forEach(a => {
      alertsHtml += `<div class="alert alert-amber"><div class="alert-title">⚠️ [軟警告] ${a.title}</div><div>${a.detail}</div></div>`;
    });
    if (evalRes.blockers.length === 0 && evalRes.advisories.length === 0 && evalRes.rrInfo.valid) {
      alertsHtml = `<div class="alert alert-green"><div class="alert-title">✅ 通過 31 項 AI 防呆檢查站</div><div>R:R、1R 未保本鎖、6% 總曝險與情緒快照均合規。</div></div>`;
    }
    $('guardrailAlerts').innerHTML = alertsHtml;

    const statusBadge = $('guardrailStatus');
    if (evalRes.blockers.length > 0) {
      statusBadge.textContent = `攔截 (${evalRes.blockers.length} 項硬鎖)`;
      statusBadge.className = 'badge badge-red';
      $('overrideBox').style.display = 'flex';
      $('btnSubmitTrade').disabled = true;
      $('btnSubmitTrade').style.opacity = '0.5';
      $('btnForceOverride').style.display = 'inline-flex';
    } else {
      statusBadge.textContent = evalRes.rrInfo.valid ? '合規放行' : '待輸入價格';
      statusBadge.className = 'badge ' + (evalRes.rrInfo.valid ? 'badge-green' : 'badge-slate');
      $('overrideBox').style.display = 'none';
      $('btnSubmitTrade').disabled = false;
      $('btnSubmitTrade').style.opacity = '1';
      $('btnForceOverride').style.display = 'none';
    }

    return evalRes;
  }

  function createTradeRecord(wasOverridden) {
    const input = getFormInput();
    if (!input.symbol || !input.entryReason) {
      alert('請填寫標的代號與開倉初心理由。');
      return;
    }
    const evalRes = evaluateAndRenderForm();
    if (!evalRes.canSubmitNormally && !wasOverridden) return;

    const overrideReason = $('fOverrideReason').value.trim();
    if (wasOverridden && !overrideReason) {
      alert('強制覆寫必須填寫覆寫原因，系統將記錄此次紀律違規！');
      return;
    }

    const trade = {
      id: 'T-' + Date.now(),
      mode: currentMode,
      createdAt: new Date().toISOString(),
      status: 'OPEN',
      symbol: input.symbol,
      timeframe: input.timeframe,
      playbookId: input.playbookId,
      direction: input.direction,
      orderType: input.orderType,
      htfStage: input.htfStage,
      elderImpulse: input.elderImpulse,
      entryPrice: input.entryPrice,
      stopPrice: input.stopPrice,
      originalStopPrice: input.stopPrice,
      targetPrice: input.targetPrice,
      riskR: input.plannedRiskR,
      openRiskDollar: evalRes.sizing.plannedRiskDollar,
      shares: evalRes.sizing.shares,
      scalingMode: input.scalingMode,
      emotion: input.emotion,
      entryReason: input.entryReason,
      stopMovedToBE: false,
      wasOverridden: Boolean(wasOverridden),
      overrideReason: wasOverridden ? overrideReason : '',
      errors: wasOverridden ? Array.from(new Set(evalRes.autoErrors)) : (input.playbookId === 'IMPULSE' ? ['E-07'] : []),
      hasMistake: Boolean(wasOverridden || input.playbookId === 'IMPULSE'),
      parallel: { price1h: '', price1d: '', price7d: '' }
    };

    Storage.addTrade(currentMode, trade);
    $('tradeForm').reset();
    $('fRiskR').value = '1.0';
    $('fOverrideReason').value = '';
    updatePlaybookHint();
    renderAll();
  }

  function bindTradeForm() {
    $('fPlaybook').addEventListener('change', () => { updatePlaybookHint(); evaluateAndRenderForm(); });
    ['fSymbol', 'fTimeframe', 'fDirection', 'fOrderType', 'fHTF', 'fElder', 'fEntry', 'fStop', 'fTarget', 'fRiskR', 'fMultiplier', 'fFxRate', 'fEstCosts', 'fScaling', 'fEmotion', 'fReason']
      .forEach(id => {
        $(id).addEventListener('input', evaluateAndRenderForm);
        $(id).addEventListener('change', evaluateAndRenderForm);
      });

    $('tradeForm').addEventListener('submit', e => {
      e.preventDefault();
      createTradeRecord(false);
    });
    $('btnForceOverride').addEventListener('click', () => createTradeRecord(true));

    // AI / Local Parser
    $('btnParseLocal').addEventListener('click', () => {
      const parsed = Parser.parseLocalText($('aiInputText').value);
      if (parsed) applyParsedToForm(parsed);
    });
    $('btnParseGemini').addEventListener('click', async () => {
      const text = $('aiInputText').value.trim();
      if (!text) return;
      if (!settings.geminiApiKey) {
        alert('尚未設定本地 Gemini API Key，將自動改用本地離線規則引擎解析。');
        const parsed = Parser.parseLocalText(text);
        if (parsed) applyParsedToForm(parsed);
        return;
      }
      try {
        $('btnParseGemini').textContent = '解析中...';
        const parsed = await Parser.parseWithGemini(text, settings.geminiApiKey);
        if (parsed) applyParsedToForm(parsed);
      } catch (err) {
        alert('Gemini 解析失敗，已回退本地解析：' + err.message);
        const parsed = Parser.parseLocalText(text);
        if (parsed) applyParsedToForm(parsed);
      } finally {
        $('btnParseGemini').textContent = 'Gemini AI 解析';
      }
    });
  }

  function applyParsedToForm(p) {
    if (p.symbol) $('fSymbol').value = p.symbol;
    if (p.direction) $('fDirection').value = p.direction;
    if (p.playbookId && C.PLAYBOOKS.some(x => x.id === p.playbookId)) {
      $('fPlaybook').value = p.playbookId;
      updatePlaybookHint();
    }
    if (p.timeframe) $('fTimeframe').value = p.timeframe;
    if (p.entryPrice) $('fEntry').value = p.entryPrice;
    if (p.stopPrice) $('fStop').value = p.stopPrice;
    if (p.targetPrice) $('fTarget').value = p.targetPrice;
    if (p.emotion) $('fEmotion').value = p.emotion;
    if (p.entryReason) $('fReason').value = p.entryReason;
    evaluateAndRenderForm();
  }

  // Exit Modal with Original Intent Lock
  function openExitModal(tradeId, suggestedPrice) {
    const trades = Storage.getTrades(currentMode);
    const t = trades.find(x => x.id === tradeId);
    if (!t) return;

    $('exitTradeId').value = t.id;
    $('exitPrice').value = suggestedPrice || t.targetPrice || t.entryPrice;
    $('exitIntentCard').innerHTML = `
      <div class="alert-title">📋 開倉初心卡對照（非阻斷式 — 隨時可平倉減險）— ${t.symbol} (${t.direction} · ${t.playbookId})</div>
      <div><strong>入場理由：</strong>${escapeHtml(t.entryReason)}</div>
      <div class="mono" style="margin-top:4px;">入場價: ${t.entryPrice} | 原定止損: ${t.originalStopPrice} | 原定目標: ${t.targetPrice}</div>
    `;
    document.querySelectorAll('.exit-err-chk').forEach(chk => {
      chk.checked = (t.errors || []).includes(chk.value);
    });
    $('exitNotes').value = '';
    $('exitModal').classList.add('open');
  }

  function bindExitModal() {
    $('btnCloseExitModal').addEventListener('click', () => $('exitModal').classList.remove('open'));

    $('exitForm').addEventListener('submit', e => {
      e.preventDefault();
      const id = $('exitTradeId').value;
      const exitPrice = parseFloat($('exitPrice').value);
      const outcomeScore = parseInt($('exitScore').value, 10);
      const selectedErrors = Array.from(document.querySelectorAll('.exit-err-chk:checked')).map(c => c.value);
      const goodAll3 = $('goodPlan').checked && $('goodPatience').checked && $('goodDiscipline').checked;

      Storage.updateTrade(currentMode, id, t => {
        const riskPerUnit = Math.abs(t.entryPrice - t.originalStopPrice) || 1;
        const pnlUnit = t.direction === 'LONG' ? (exitPrice - t.entryPrice) : (t.entryPrice - exitPrice);
        const realizedR = Number(((pnlUnit / riskPerUnit) * (t.riskR || 1)).toFixed(2));
        const mergedErrors = Array.from(new Set([...(t.errors || []), ...selectedErrors]));
        const hasMistake = mergedErrors.length > 0 || t.wasOverridden || t.playbookId === 'IMPULSE';

        return Object.assign({}, t, {
          status: 'CLOSED',
          closedAt: new Date().toISOString(),
          exitPrice,
          realizedR,
          outcomeScore,
          goodTradeAll3: goodAll3,
          errors: mergedErrors,
          hasMistake,
          exitNotes: $('exitNotes').value.trim()
        });
      });

      $('exitModal').classList.remove('open');
      renderAll();
    });
  }

  function bindSettingsModal() {
    $('btnOpenSettings').addEventListener('click', () => {
      $('setEquity').value = settings.accountEquity;
      $('setCurrency').value = settings.currency;
      $('setRiskPct').value = settings.riskPerTradePct;
      $('setMaxExp').value = settings.maxTotalExposurePct;
      $('setMonthlyLoss').value = settings.monthlyRealizedLossPct;
      $('setBearDD').value = settings.benchmarkDrawdownPct;
      $('setGeminiKey').value = settings.geminiApiKey || '';
      $('settingsModal').classList.add('open');
    });
    $('btnCloseSettings').addEventListener('click', () => $('settingsModal').classList.remove('open'));
    $('settingsForm').addEventListener('submit', e => {
      e.preventDefault();
      settings = Storage.saveSettings({
        accountEquity: parseFloat($('setEquity').value) || 10000,
        currency: $('setCurrency').value,
        riskPerTradePct: parseFloat($('setRiskPct').value) || 1.0,
        maxTotalExposurePct: parseFloat($('setMaxExp').value) || 6.0,
        monthlyRealizedLossPct: parseFloat($('setMonthlyLoss').value) || 0,
        benchmarkDrawdownPct: parseFloat($('setBearDD').value) || 0,
        geminiApiKey: $('setGeminiKey').value.trim()
      });
      $('settingsModal').classList.remove('open');
      renderAll();
    });
  }

  // Historical Walk-Forward Replay Controls
  function bindReplayControls() {
    $('replayDatasetSelect').addEventListener('change', e => {
      replayDatasetKey = e.target.value;
      replayVisibleCount = 25;
      replayRevealMessages = [];
      renderReplay();
    });

    $('btnReplayReset').addEventListener('click', () => {
      replayVisibleCount = 25;
      replayRevealMessages = [];
      renderReplay();
    });

    $('btnReplayNext').addEventListener('click', () => {
      const ds = getActiveReplayDataset();
      if (replayVisibleCount >= ds.bars.length) {
        alert('已到達該歷史數據集最後一根 K 線。');
        return;
      }
      replayVisibleCount++;
      const bar = ds.bars[replayVisibleCount - 1];
      evaluateReplayStep(ds, bar);
      renderReplay();
      renderAll();
    });

    $('btnReplayQuickOrder').addEventListener('click', () => {
      if (currentMode !== C.MODES.REPLAY) switchMode(C.MODES.REPLAY);
      const ds = getActiveReplayDataset();
      const bar = ds.bars[replayVisibleCount - 1];
      $('fSymbol').value = ds.symbol;
      $('fTimeframe').value = ds.timeframe || 'swing';
      $('fEntry').value = bar.close;
      $('fStop').value = Number((bar.low * 0.985).toFixed(2));
      $('fTarget').value = Number((bar.close + (bar.close - bar.low * 0.985) * 3.1).toFixed(2));
      document.querySelector('.tab-btn[data-tab="checkpoint"]').click();
      evaluateAndRenderForm();
    });

    $('btnToggleOHLCVImport').addEventListener('click', () => {
      const box = $('ohlcvImportBox');
      box.style.display = box.style.display === 'none' ? 'block' : 'none';
    });

    $('btnSaveCustomOHLCV').addEventListener('click', () => {
      try {
        const name = $('customDatasetName').value.trim() || ('CUSTOM_' + Date.now());
        const bars = SampleData.parseOHLCVText($('customOHLCVText').value);
        Storage.saveCustomDataset(name, bars);
        refreshReplayDatasetSelect();
        replayDatasetKey = name;
        $('replayDatasetSelect').value = name;
        replayVisibleCount = Math.min(20, Math.floor(bars.length / 2));
        replayRevealMessages = [];
        $('ohlcvImportBox').style.display = 'none';
        renderReplay();
      } catch (err) {
        alert('解析 OHLCV 失敗：' + err.message);
      }
    });
  }

  function evaluateReplayStep(ds, bar) {
    const replayTrades = Storage.getTrades(C.MODES.REPLAY);
    const openOnSym = replayTrades.filter(t => t.status === 'OPEN' && t.symbol.toUpperCase() === ds.symbol.toUpperCase());
    const msgs = [];

    if (openOnSym.length === 0) {
      msgs.push(`📅 ${bar.date} 揭曉：收盤 ${bar.close}（${((bar.close - bar.open) / bar.open * 100).toFixed(2)}%）— 當前空倉觀望。`);
    } else {
      openOnSym.forEach(t => {
        const riskPerUnit = Math.abs(t.entryPrice - t.originalStopPrice) || 1;
        const hitStop = t.direction === 'LONG' ? bar.low <= t.stopPrice : bar.high >= t.stopPrice;
        const hitTarget = t.direction === 'LONG' ? bar.high >= t.targetPrice : bar.low <= t.targetPrice;

        if (hitStop) {
          const rVal = t.stopMovedToBE ? 0 : -(t.riskR || 1);
          Storage.updateTrade(C.MODES.REPLAY, t.id, x => Object.assign({}, x, {
            status: 'CLOSED',
            closedAt: bar.date,
            exitPrice: t.stopPrice,
            realizedR: rVal,
            outcomeScore: t.stopMovedToBE ? 3 : 1,
            exitNotes: `歷史盲測於 ${bar.date} 觸發${t.stopMovedToBE ? '保本止損' : '硬止損'}`
          }));
          msgs.push(`🛑 ${bar.date} [${t.symbol}] 觸發${t.stopMovedToBE ? '保本止損 (0.0R)' : `硬止損 (${rVal}R)`}！系統已自動結算並更新 Van Tharp 效率。`);
        } else if (hitTarget) {
          const rr = Math.abs(t.targetPrice - t.entryPrice) / riskPerUnit;
          const rVal = Number((rr * (t.riskR || 1)).toFixed(2));
          Storage.updateTrade(C.MODES.REPLAY, t.id, x => Object.assign({}, x, {
            status: 'CLOSED',
            closedAt: bar.date,
            exitPrice: t.targetPrice,
            realizedR: rVal,
            outcomeScore: 5,
            exitNotes: `歷史盲測於 ${bar.date} 到達原定目標價`
          }));
          msgs.push(`🎯 ${bar.date} [${t.symbol}] 到達目標價 ${t.targetPrice}（+${rVal}R，5 分）！系統已自動結算。`);
        } else {
          const pnlUnit = t.direction === 'LONG' ? (bar.close - t.entryPrice) : (t.entryPrice - bar.close);
          const pct = (pnlUnit / t.entryPrice) * 100;
          const floatR = (pnlUnit / riskPerUnit) * (t.riskR || 1);
          const maeUnit = t.direction === 'LONG' ? (bar.low - t.entryPrice) : (t.entryPrice - bar.high);
          const mfeUnit = t.direction === 'LONG' ? (bar.high - t.entryPrice) : (t.entryPrice - bar.low);
          const maeR = Number(((maeUnit / riskPerUnit) * (t.riskR || 1)).toFixed(2));
          const mfeR = Number(((mfeUnit / riskPerUnit) * (t.riskR || 1)).toFixed(2));
          const r28Hint = floatR >= 1.5 && !t.stopMovedToBE ? ' · 💡 R-28 提醒：浮盈已達 +1.5R，建議推高止損至成本價保本！' : '';
          msgs.push(`📊 ${bar.date} [${t.symbol}] 持倉中：收盤 ${bar.close} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% / ${floatR >= 0 ? '+' : ''}${floatR.toFixed(2)}R) · 盤中 MAE ${maeR}R / MFE +${Math.max(0, mfeR)}R${r28Hint}`);
        }
      });
    }
    replayRevealMessages = [...msgs, ...replayRevealMessages].slice(0, 6);
  }

  function renderReplay() {
    const ds = getActiveReplayDataset();
    const visible = Math.min(replayVisibleCount, ds.bars.length);
    const bar = ds.bars[visible - 1];
    const openPositions = Storage.getTrades(C.MODES.REPLAY)
      .filter(t => t.status === 'OPEN' && t.symbol.toUpperCase() === ds.symbol.toUpperCase());

    Chart.render($('replayCanvas'), ds.bars, visible, openPositions);

    const chg = ((bar.close - bar.open) / bar.open * 100).toFixed(2);
    $('replayBarInfo').innerHTML = `
      <div class="kpi-card"><div class="kpi-label">當前日期 (未來已遮蔽)</div><div class="kpi-val">${bar.date}</div><div class="kpi-sub">進度 ${visible} / ${ds.bars.length} 根 K 線</div></div>
      <div class="kpi-card"><div class="kpi-label">開 / 高 / 低 / 收</div><div class="kpi-val" style="font-size:15px;">${bar.open} / ${bar.high} / ${bar.low} / ${bar.close}</div><div class="kpi-sub">當日漲跌 ${chg}%</div></div>
      <div class="kpi-card"><div class="kpi-label">成交量</div><div class="kpi-val">${bar.volume.toLocaleString()}</div><div class="kpi-sub">標的：${ds.symbol}</div></div>
      <div class="kpi-card"><div class="kpi-label">盲測持倉數</div><div class="kpi-val">${openPositions.length}</div><div class="kpi-sub">推進後即時揭曉損益</div></div>
    `;

    $('replayRevealLog').innerHTML = replayRevealMessages.length
      ? replayRevealMessages.map(m => `<div class="alert alert-amber" style="margin-bottom:6px;">${m}</div>`).join('')
      : '<div style="font-size:12px; color:var(--ink-light);">按「▶ 推進一日 / 下一根 K 線」揭曉真實走勢與持倉損益。</div>';
  }

  // SOP, 7-Item Scoring & Weekly Journal
  function bindSOPAndJournal() {
    $('sopDateBadge').textContent = dailySOP.date;
    $('preMarketSopList').innerHTML = C.PRE_MARKET_SOP.map(item => `
      <div class="check-item">
        <input type="checkbox" class="sop-pre-chk" data-id="${item.id}" ${dailySOP.preMarketChecks[item.id] ? 'checked' : ''} />
        <span>${item.label}</span>
      </div>
    `).join('');

    $('postMarketList').innerHTML = C.POST_MARKET_REFLECTION.map(item => `
      <div class="check-item">
        <input type="checkbox" class="sop-post-chk" data-id="${item.id}" ${dailySOP.postMarketChecks[item.id] ? 'checked' : ''} />
        <span>${item.label}</span>
      </div>
    `).join('');

    $('opp7List').innerHTML = C.OPPORTUNITY_7_ITEMS.map(item => `
      <div class="check-item">
        <input type="checkbox" class="sop-opp-chk" data-id="${item.id}" ${dailySOP.opportunity7[item.id] ? 'checked' : ''} />
        <span>${item.label}</span>
      </div>
    `).join('');

    $('sopMindsetScore').value = dailySOP.mindsetScore;
    updateSOPBadges();

    $('sopMindsetScore').addEventListener('input', updateSOPBadges);
    document.querySelectorAll('.sop-opp-chk').forEach(c => c.addEventListener('change', updateSOPBadges));

    $('btnSaveSOP').addEventListener('click', () => {
      const pre = {}, post = {}, opp = {};
      document.querySelectorAll('.sop-pre-chk').forEach(c => pre[c.dataset.id] = c.checked);
      document.querySelectorAll('.sop-post-chk').forEach(c => post[c.dataset.id] = c.checked);
      document.querySelectorAll('.sop-opp-chk').forEach(c => opp[c.dataset.id] = c.checked);
      dailySOP = Storage.saveDailySOP({
        date: dailySOP.date,
        preMarketChecks: pre,
        mindsetScore: parseInt($('sopMindsetScore').value, 10) || 7,
        postMarketChecks: post,
        opportunity7: opp
      });
      updateSOPBadges();
      evaluateAndRenderForm();
      alert('今日開市前/收市後 SOP 與「伺機而發」評分已儲存於本地！');
    });

    // Weekly Journal
    const now = new Date();
    const weekNum = Math.ceil((((now - new Date(now.getFullYear(), 0, 1)) / 86400000) + 1) / 7);
    $('wjWeekId').value = `${now.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
    $('btnSaveWeekly').addEventListener('click', () => {
      const entry = {
        weekId: $('wjWeekId').value.trim(),
        goal: $('wjGoal').value.trim(),
        irrationalAnswer: $('wjIrrational').value.trim(),
        updatedAt: new Date().toISOString().slice(0, 10)
      };
      if (!entry.weekId) return;
      Storage.saveWeeklyJournalEntry(entry);
      renderWeeklyJournal();
      alert('每週心理周記已儲存於本地！');
    });
    renderWeeklyJournal();
  }

  function updateSOPBadges() {
    const score = parseInt($('sopMindsetScore').value, 10) || 7;
    const oppCount = document.querySelectorAll('.sop-opp-chk:checked').length;
    $('oppScoreBadge').textContent = `${oppCount} / 7`;
    $('oppScoreBadge').className = 'badge ' + (oppCount >= 6 ? 'badge-green' : (oppCount >= 4 ? 'badge-amber' : 'badge-red'));
    $('r12StatusBox').innerHTML = score < 5
      ? `<div class="alert alert-red"><div class="alert-title">🛑 觸發 R-12 心理低分休市保護鎖 (${score}/10)</div><div>心態低於 5 分，買入前檢查站已自動啟動 24 小時冷靜凍結保護。</div></div>`
      : `<div class="alert alert-green">心態基線正常 (${score}/10) — 允許按 Playbook 紀律執行。</div>`;
  }

  function renderWeeklyJournal() {
    const list = Storage.getWeeklyJournal();
    $('weeklyJournalList').innerHTML = list.length === 0
      ? '<div style="font-size:12px; color:var(--ink-light);">尚未有每週心理周記。</div>'
      : list.map(w => `
        <div class="alert alert-amber" style="background:var(--surface-alt); border-left-color:var(--accent); color:var(--ink);">
          <div class="alert-title">${escapeHtml(w.weekId)} · 目標：${escapeHtml(w.goal || '未填')}</div>
          <div style="font-size:12px;">情緒不理性復盤：${escapeHtml(w.irrationalAnswer || '無')}</div>
        </div>
      `).join('');
  }

  function renderGuardrailsMatrix() {
    $('guardrailsMatrixTable').innerHTML = `
      <table>
        <thead><tr><th>編號</th><th>規則名稱</th><th>觸發階段</th><th>級別</th><th>觸發條件與系統風控動作</th></tr></thead>
        <tbody>
          ${C.GUARDRAILS.map(g => `
            <tr>
              <td class="mono"><strong>${g.id}</strong></td>
              <td>${g.name}</td>
              <td>${g.stage}</td>
              <td><span class="badge ${g.level === 'HARD' ? 'badge-red' : (g.level === 'SOFT' ? 'badge-amber' : 'badge-slate')}">${g.level === 'HARD' ? '硬性鎖死' : (g.level === 'SOFT' ? '警告降注' : '審計推送')}</span></td>
              <td>${g.desc}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function renderAll() {
    const trades = Storage.getTrades(currentMode);
    const analytics = Risk.computeAnalytics(trades);
    const portRisk = Risk.calculatePortfolioOpenRisk(trades, settings, analytics);

    $('exposureSummary').textContent = `總曝險: ${portRisk.totalOpenRiskPct}% / ${portRisk.maxExposurePct}% | 有效 1R = ${settings.currency} ${portRisk.oneRDollar} (${portRisk.effectiveRiskPct}%)`;

    evaluateAndRenderForm();
    renderOpenPositions(trades);
    renderAuditDashboard(trades, analytics);
  }

  function renderOpenPositions(trades) {
    const open = trades.filter(t => t.status === 'OPEN');
    $('openCountBadge').textContent = `${open.length} 筆持倉`;
    if (open.length === 0) {
      $('openPositionsList').innerHTML = '<div style="font-size:12px; color:var(--ink-light);">目前無未平倉部位。</div>';
      return;
    }

    $('openPositionsList').innerHTML = open.map(t => `
      <div style="border:1px solid var(--border); border-radius:4px; padding:10px; margin-bottom:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <div>
            <strong>${escapeHtml(t.symbol)}</strong>
            <span class="badge ${t.direction === 'LONG' ? 'badge-green' : 'badge-red'}">${t.direction}</span>
            <span class="badge badge-slate">${t.playbookId}</span>
            ${t.stopMovedToBE ? '<span class="badge badge-green">已保本 (Open Risk = 0)</span>' : `<span class="badge badge-amber">未保本 (${t.riskR}R)</span>`}
            ${t.wasOverridden ? '<span class="badge badge-red">違規覆寫單</span>' : ''}
          </div>
          <div style="display:flex; gap:6px;">
            ${!t.stopMovedToBE ? `<button class="btn btn-sm btn-success btn-move-be" data-id="${t.id}" type="button">推高止損至保本 (BE)</button>` : ''}
            <button class="btn btn-sm btn-primary btn-exit-trade" data-id="${t.id}" type="button">平倉 (初心鎖)</button>
          </div>
        </div>
        <div class="mono" style="font-size:11px; color:var(--ink-muted); margin-top:6px;">
          入場: ${t.entryPrice} | 現止損: ${t.stopPrice} | 目標: ${t.targetPrice} | 建倉: ${t.scalingMode}
        </div>
      </div>
    `).join('');

    document.querySelectorAll('.btn-move-be').forEach(btn => {
      btn.addEventListener('click', () => {
        Storage.updateTrade(currentMode, btn.dataset.id, t => Object.assign({}, t, {
          stopPrice: t.entryPrice,
          stopMovedToBE: true,
          openRiskDollar: 0
        }));
        renderAll();
      });
    });

    document.querySelectorAll('.btn-exit-trade').forEach(btn => {
      btn.addEventListener('click', () => openExitModal(btn.dataset.id));
    });
  }

  function renderAuditDashboard(trades, a) {
    const effColor = a.efficiencyTier === 'TARGET' ? 'var(--green)' : (a.efficiencyTier === 'NOVICE' ? 'var(--red)' : 'var(--amber)');
    const sampleStage = a.totalClosed >= 100 ? '100+ 筆：完整策略與 SQN 驗證' : (a.totalClosed >= 50 ? '50+ 筆：初步策略診斷' : (a.totalClosed >= 30 ? '30+ 筆：MAE/MFE 觀察期' : '每 10 筆：紀律合規檢查'));
    $('auditKpis').innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">合規率 Compliance Rate (目標 ≥95%)</div>
        <div class="kpi-val" style="color:${effColor}">${a.efficiency}%</div>
        <div class="kpi-sub">執行偏離度 ${a.executionDeviationR}R · 違規 ${a.mistakeCount} 筆 (含正 R ${a.positiveRViolationCount})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">淨 R / 扣成本後期望值</div>
        <div class="kpi-val">${a.netR >= 0 ? '+' : ''}${a.netR}R</div>
        <div class="kpi-sub">期望值 ${a.expectancy >= 0 ? '+' : ''}${a.expectancy}R · 勝率 ${a.winRate}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Profit Factor / SQN</div>
        <div class="kpi-val">${a.profitFactor} / ${a.sqn}</div>
        <div class="kpi-sub">${sampleStage} (已結算 ${a.totalClosed} 筆)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">1–5 分制平均分</div>
        <div class="kpi-val">${a.avgScore} / 5.0</div>
        <div class="kpi-sub">5=達標 4=盈非標 3=打和 2=虧非損 1=止損</div>
      </div>
    `;

    // 10-Trade Rainbow Batches
    $('rainbowBatchesTable').innerHTML = a.batches.length === 0
      ? '<div style="font-size:12px; color:var(--ink-light);">尚無已平倉交易。每 10 單將自動結算一局「掟彩虹」量化審計。</div>'
      : `<table>
          <thead><tr><th>局次</th><th>筆數</th><th>勝率</th><th>淨 R</th><th>期望值</th><th>PF / SQN</th><th>效率 %</th></tr></thead>
          <tbody>
            ${a.batches.map(b => `
              <tr>
                <td class="mono">第 ${b.batchNumber} 局 ${b.isComplete ? '✓' : '(進行中)'}</td>
                <td class="mono">${b.count}/10</td>
                <td class="mono">${b.winRate}%</td>
                <td class="mono">${b.netR >= 0 ? '+' : ''}${b.netR}R</td>
                <td class="mono">${b.expectancy >= 0 ? '+' : ''}${b.expectancy}R</td>
                <td class="mono">${b.profitFactor} / ${b.sqn}</td>
                <td><span class="badge ${b.efficiency >= 95 ? 'badge-green' : (b.efficiency < 85 ? 'badge-red' : 'badge-amber')}">${b.efficiency}%</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;

    // Playbook Stats
    $('playbookStatsTable').innerHTML = a.playbookList.length === 0
      ? '<div style="font-size:12px; color:var(--ink-light);">尚無 Playbook 統計數據。</div>'
      : `<table>
          <thead><tr><th>Playbook</th><th>筆數</th><th>均分 (1–5)</th><th>勝率</th><th>期望值</th><th>效率 %</th></tr></thead>
          <tbody>
            ${a.playbookList.map(p => `
              <tr>
                <td class="mono"><strong>${p.id}</strong></td>
                <td class="mono">${p.count}</td>
                <td class="mono">${p.avgScore}</td>
                <td class="mono">${p.winRate}%</td>
                <td class="mono">${p.expectancy >= 0 ? '+' : ''}${p.expectancy}R</td>
                <td class="mono">${p.efficiency}%</td>
              </tr>
            `).join('')}
          </tbody>
        </table>`;

    // Error distribution
    const errKeys = Object.keys(a.errorCounts);
    $('errorDistContainer').innerHTML = errKeys.length === 0
      ? '<div style="font-size:12px; color:var(--green);">目前零犯錯紀錄 — 保持機構級紀律！</div>'
      : `<div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${errKeys.map(k => {
            const def = C.ERRORS.find(e => e.code === k);
            return `<span class="badge badge-red">${def ? def.label : k} × ${a.errorCounts[k]}</span>`;
          }).join('')}
        </div>`;

    // Closed trades & Parallel Universe (1h / 1d / 7d)
    const closed = trades.filter(t => t.status === 'CLOSED');
    $('closedTradesTable').innerHTML = closed.length === 0
      ? '<div style="font-size:12px; color:var(--ink-light);">尚無已平倉交易。</div>'
      : `<table>
          <thead><tr><th>標的 / Playbook</th><th>入/出價</th><th>實得 R</th><th>評分</th><th>紀律</th><th>平行時空 1h / 1d / 7d</th><th>結論標籤</th></tr></thead>
          <tbody>
            ${closed.map(t => {
              const pu = Parser.evaluateParallelUniverse(t);
              const badgeCls = pu.tone === 'warn' ? 'badge-amber' : (pu.tone === 'good' ? 'badge-green' : 'badge-slate');
              return `
                <tr>
                  <td><strong>${escapeHtml(t.symbol)}</strong> <span class="badge badge-slate">${t.playbookId}</span></td>
                  <td class="mono">${t.entryPrice} → ${t.exitPrice}</td>
                  <td class="mono" style="color:${t.realizedR >= 0 ? 'var(--green)' : 'var(--red)'}">${t.realizedR >= 0 ? '+' : ''}${t.realizedR}R</td>
                  <td class="mono">${t.outcomeScore}/5</td>
                  <td>${t.hasMistake ? `<span class="badge badge-red">犯錯 ${(t.errors || []).join(',')}</span>` : '<span class="badge badge-green">合規</span>'}</td>
                  <td>
                    <div style="display:flex; gap:4px;">
                      <input type="number" step="any" class="pu-input" data-id="${t.id}" data-key="price1h" value="${t.parallel?.price1h || ''}" placeholder="1h" style="width:62px; padding:3px 5px; font-size:11px;" />
                      <input type="number" step="any" class="pu-input" data-id="${t.id}" data-key="price1d" value="${t.parallel?.price1d || ''}" placeholder="1d" style="width:62px; padding:3px 5px; font-size:11px;" />
                      <input type="number" step="any" class="pu-input" data-id="${t.id}" data-key="price7d" value="${t.parallel?.price7d || ''}" placeholder="7d" style="width:62px; padding:3px 5px; font-size:11px;" />
                    </div>
                  </td>
                  <td><span class="badge ${badgeCls}" title="${escapeHtml(pu.detail)}">${pu.label}</span></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>`;

    document.querySelectorAll('.pu-input').forEach(inp => {
      inp.addEventListener('change', e => {
        const { id, key } = e.target.dataset;
        const val = e.target.value;
        Storage.updateTrade(currentMode, id, t => {
          const parallel = Object.assign({ price1h: '', price1d: '', price7d: '' }, t.parallel || {});
          parallel[key] = val;
          return Object.assign({}, t, { parallel });
        });
        renderAll();
      });
    });

    // Batch quote webhook updater
    $('btnBatchQuoteUpdate').onclick = () => {
      const sample = '{"NVDA": {"price1h": 135, "price1d": 140, "price7d": 148}}';
      const raw = prompt('貼上本地行情腳本 / Webhook JSON 以批次更新 1h/1d/7d 價格：', sample);
      if (!raw) return;
      try {
        const map = JSON.parse(raw);
        let updated = 0;
        Storage.getTrades(currentMode).forEach(t => {
          if (t.status === 'CLOSED' && map[t.symbol]) {
            Storage.updateTrade(currentMode, t.id, x => Object.assign({}, x, {
              parallel: Object.assign({}, x.parallel || {}, map[t.symbol])
            }));
            updated++;
          }
        });
        renderAll();
        alert(`已批次更新 ${updated} 筆平倉紀錄之平行時空價格！`);
      } catch (err) {
        alert('JSON 格式錯誤：' + err.message);
      }
    };
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
  }

  document.addEventListener('DOMContentLoaded', init);
})();
