/**
 * Trading Discipline & Mindset Trainer
 * Core Constants strictly matching trading_playbook_rule_engine_specification_1.md:
 * - Part 2: PB-01..PB-14 + IMPULSE
 * - Part 3: Full 31 AI Guardrail Rules (R-01..R-31)
 * - Part 4: E-01..E-10 Error Taxonomy, Pre-Market SOP, Post-Market Reflection, 7-Item Scoring, Weekly Journal
 * - Part 5 / 11: Reserved Placeholder Modules
 */
window.TDT = window.TDT || {};

window.TDT.CONSTANTS = {
  APP_VERSION: '2.0.0-audit',
  STORAGE_KEYS: {
    SETTINGS: 'tdt_settings_v2',
    LIVE_TRADES: 'tdt_live_trades_v2',
    REPLAY_TRADES: 'tdt_replay_trades_v2',
    REPLAY_STATE: 'tdt_replay_state_v2',
    CUSTOM_DATASETS: 'tdt_custom_datasets_v2',
    DAILY_SOP: 'tdt_daily_sop_v2',
    WEEKLY_JOURNAL: 'tdt_weekly_journal_v2'
  },

  MODES: {
    LIVE: 'live',
    REPLAY: 'replay'
  },

  // Part 2 (V2.0): Structured Playbook Library (PB-01 to PB-14 + IMPULSE)
  PLAYBOOKS: [
    { id: 'PB-01', name: 'PB-01 順勢整理區回踩', category: 'pullback', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: 'Stage 2 單邊升浪後首次回踩整理區底部，配合回調縮量、RS 跑贏大盤及次級結構止跌確認；二次回踩須降級評分。' },
    { id: 'PB-02', name: 'PB-02 裂口結構交易', category: 'pullback', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '先區分裂口類型（Breakaway/Runaway/Exhaustion/Common）；確認結構與量能支持後等回踩企穩或延續確認進場。' },
    { id: 'PB-03', name: 'PB-03 失敗形態反手', category: 'breakout', defaultOrder: 'STOP_LIMIT', minRR: 3.0, timeframe: 'swing', desc: '經典形態假突破（Liquidity Sweep）後實體收盤收回區間內部並反向擊穿另一端頸線，捕捉停損盤踩踏。' },
    { id: 'PB-04', name: 'PB-04 2B 假突破逆轉', category: 'reversal', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '價格微幅穿透前高/前低後於 1–3 根 K 線內實體收回區間內部，配合動能背離或縮量確認。' },
    { id: 'PB-05', name: 'PB-05 恐慌拋售與吸納確認', category: 'reversal', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '須集齊 Wyckoff 四階段：SC 異常天量 → AR 急彈 → ST 縮量回測不破底 → Spring/SOS 需求確認。' },
    { id: 'PB-06', name: 'PB-06 三段推進量度跌幅', category: 'breakout', defaultOrder: 'STOP_LIMIT', minRR: 3.0, timeframe: 'swing', desc: '成熟趨勢末期呈現對稱三段推進（Three-Drive，非艾略特五浪）後明確跌破主趨勢線，以第一段高度投影目標。' },
    { id: 'PB-07', name: 'PB-07 三重濾網多週期系統', category: 'pullback', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '週線 MACD/30W SMA 定大潮 → 日線 2日 EMA Force Index < 0 逆向回調 → 次日突破前高入場，配合 SafeZone 止損。' },
    { id: 'PB-08', name: 'PB-08 通道與波動率順勢突破', category: 'breakout', defaultOrder: 'STOP_LIMIT', minRR: 3.0, timeframe: 'swing', desc: '僅在趨勢市啟用：價格位於 200 EMA 上、RS 前列，突破 X 日通道新高買入，ATR 精算注碼，跌穿 Y 日新低移動止損。' },
    { id: 'PB-09', name: 'PB-09 日內開盤 ABCD 與旗形', category: 'intraday_breakout', defaultOrder: 'STOP_LIMIT', minRR: 2.0, timeframe: 'intraday', desc: '僅限重大催化劑 + 盤前跳空 > 2% + RVOL > 200% 之 Stock-in-Play，捕捉 C 點企穩或牛旗突破，B 點平半倉。' },
    { id: 'PB-10', name: 'PB-10 日內支持與 VWAP 反轉', category: 'intraday_pullback', defaultOrder: 'LIMIT', minRR: 2.0, timeframe: 'intraday', desc: 'Setup A（RSI 20–30 + Anchored VWAP/橫線支持）；Setup B（極端恐慌 RSI 10–15 + 爆量 + Level 2 托底）。目標 9/20 EMA 或 VWAP。' },
    { id: 'PB-11', name: 'PB-11 動態倉位管理與正金字塔外掛', category: 'overlay', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '幽靈規則一（未被證明正確前主動減倉）；正金字塔加碼必須重算未保本總風險 ≤ 1R；>3倍均量須配合阻力位方分批止賺。' },
    { id: 'PB-12', name: 'PB-12 RSI 動能突破與極端回歸', category: 'reversal', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '模式 A（Stage 2 突破且 RSI > 70 追浪）；模式 B（Wilder Bullish Failure Swing 或歷史 <1% RSI 百分位 + 2.5–4.0 SD 下軌）。' },
    { id: 'PB-13', name: 'PB-13 ADX 環境過濾 + SAR 追蹤', category: 'breakout', defaultOrder: 'STOP_LIMIT', minRR: 3.0, timeframe: 'swing', desc: 'ADX(14) > 25 配合 +DI > -DI 僅作趨勢強度與方向過濾，須結合價格結構突破入場，Parabolic SAR 追蹤＋結構破位確認離場。' },
    { id: 'PB-14', name: 'PB-14 樞紐點試探與 1-2-3 反轉', category: 'breakout', defaultOrder: 'STOP_LIMIT', minRR: 3.0, timeframe: 'swing', desc: '領頭羊突破樞紐點分批試探（20%/20%/40%/20%，未保本總風險 ≤ 1R）；末期以 Sperandeo 1-2-3 法則作獨立離場信號。' },
    { id: 'IMPULSE', name: 'IMPULSE（衝動交易 — 非 Playbook 違規）', category: 'impulse', defaultOrder: 'LIMIT', minRR: 3.0, timeframe: 'swing', desc: '凡不屬於 PB-01 至 PB-14 任何既定型態之開倉，強制標記為 IMPULSE 並計入合規違規 (E-07)。' }
  ],

  // Part 3: Full 31 AI Anti-Fooling Guardrails Matrix (R-01 to R-31)
  GUARDRAILS: [
    { id: 'R-01', name: '心理快照紅燈鎖定', stage: '買入前', level: 'HARD', desc: '勾選焦慮、跟風、FOMO、恐懼虧損、報復心態時鎖死送單通道。' },
    { id: 'R-02', name: 'R:R 門檻與單筆上限', stage: '買入前', level: 'HARD', desc: '日內 < 1:2 或非日內 < 1:3，或單筆預期虧損穿透 1R 上限時拒絕送單。' },
    { id: 'R-03', name: '6% 總帳戶熔斷鎖', stage: '買入前/持倉中', level: 'HARD', desc: '未平倉風險與當月累計虧損達 6% 總倉值時凍結所有新買入權限。' },
    { id: 'R-04', name: '整數心理關卡警告', stage: '買入前', level: 'SOFT', desc: '止損或入場精確設於大整數（$100/$500）且無 ATR 緩衝時提示 22% 低勝率。' },
    { id: 'R-05', name: '水平支撐二度衰減攔截', stage: '買入前', level: 'SOFT', desc: '依據第二次或多次回踩水平靜態支撐開倉時要求降級評分或次級確認。' },
    { id: 'R-06', name: 'Stage 4 逆勢做多攔截', stage: '買入前', level: 'HARD', desc: '週線處於 Weinstein Stage 4 或 Wyckoff 跌穿 ICE 線 Markdown 時鎖定做多。' },
    { id: 'R-07', name: 'Wave 5 趕頂追高警告', stage: '買入前', level: 'SOFT', desc: '垂直加速趕頂期禁止高槓桿追高，要求收緊止損防 0.618 回撤。' },
    { id: 'R-08', name: 'Elder 脈衝逆向攔截', stage: '買入前', level: 'HARD', desc: '紅燈脈衝（EMA 與 MACD 柱同時向下）禁止做多；綠燈脈衝禁止做空。' },
    { id: 'R-09', name: '日內交易流動性門檻', stage: '盤前/買入前', level: 'HARD', desc: '非 Stock-in-Play（無催化劑/波幅/RVOL）標的鎖死超短線選項。' },
    { id: 'R-10', name: '反馬丁格爾攤平與 1R 鎖', stage: '持倉中', level: 'HARD', desc: '嚴禁浮虧加倉；小本金提示一注過落；未保本前所有注碼總曝險鎖死 1R。' },
    { id: 'R-11', name: '天量高潮分批止賺提醒', stage: '持倉中/賣出前', level: 'SOFT', desc: '趨勢末段爆出 > 3 倍均量天量時彈出幽靈規則三提醒分批鎖利。' },
    { id: 'R-12', name: '心理低分休市保護鎖', stage: '盤前/買入前', level: 'HARD', desc: '每日心態評分 < 5 分或連輸 2 筆違規單啟動 24 小時冷靜凍結期。' },
    { id: 'R-13', name: '獵人 × 打劫者組合攔截', stage: '持倉中/買入前', level: 'HARD', desc: '偵測到無預設計劃的逆勢補倉且微利平倉模式時立即紅色鎖定。' },
    { id: 'R-14', name: '死錢時間止損提醒', stage: '持倉中', level: 'SOFT', desc: '持倉超過預設時間窗口仍處 -0.5R 至 +0.5R 橫盤時提示平倉釋放額度。' },
    { id: 'R-15', name: '弱勢股追落後攔截', stage: '買入前', level: 'SOFT', desc: '過去 1M/3M 相對強弱（RS）顯著跑輸大盤之標的彈出弱者恆弱警告。' },
    { id: 'R-16', name: '道氏指數背離無量升浪', stage: '買入前', level: 'SOFT', desc: '跨指數背離或無量創新高時系統自動將開倉單筆風險上限折半。' },
    { id: 'R-17', name: '橫行市況順勢策略降注', stage: '買入前', level: 'SOFT', desc: '處於 Stage 1 / Stage 3 橫行期時，順勢突破策略風險上限折半至 0.5R。' },
    { id: 'R-18', name: '交易效率低懲罰降級鎖', stage: '局終審計', level: 'HARD', desc: '單局效率 < 85% 或連兩局 < 95% 時，下局單筆最大風險鎖在 0.5%。' },
    { id: 'R-19', name: '異常高勝率尾部風險警報', stage: '買入前/設定', level: 'SOFT', desc: '勝率 > 75% 但盈虧比 < 1:0.5 策略強制設定單筆硬虧損上限。' },
    { id: 'R-20', name: '未有系統先談心態攔截', stage: '設定/買入前', level: 'HARD', desc: '未建立至少 1 套標準化 Playbook 前禁止開啟無限制自裁模式。' },
    { id: 'R-21', name: '十大知識範疇盲點診斷', stage: '局終審計', level: 'AUDIT', desc: '連續兩局在特定環節失分自動推送對應知識範疇編號修正檢核表。' },
    { id: 'R-22', name: 'RSI > 70 逆勢摸頂沽空鎖', stage: '買入前', level: 'HARD', desc: 'Stage 2 強勢突破新高時，鎖死純粹以「RSI 超買」為由之逆勢沽空。' },
    { id: 'R-23', name: '港股首次背馳長揸警告', stage: '買入前/持倉中', level: 'SOFT', desc: '港股大跌市首次 RSI 底背馳限制持倉 1–2 週，防下殺至 RSI 11–13。' },
    { id: 'R-24', name: '價格先行 3 日時間止損', stage: '持倉中', level: 'SOFT', desc: '開倉滿 3 日價格未脫離成本區且指標延遲確認，提示時間止損離場。' },
    { id: 'R-25', name: '死水市場順勢追蹤攔截', stage: '買入前', level: 'HARD', desc: 'ADX(14) < 20 或 ATR 波幅不足時鎖死順勢突破策略與 SAR 追蹤。' },
    { id: 'R-26', name: '逆價格結構純指標摸頂鎖', stage: '買入前', level: 'SOFT', desc: '價格通道與均線未破時禁止單憑指標背馳逆勢做空，需等破位確認。' },
    { id: 'R-27', name: '短炒變長揸鴕鳥心態鎖', stage: '持倉中/賣出前', level: 'HARD', desc: '短線單破止損或超期時鎖死轉為「長線投資/收息」選項。' },
    { id: 'R-28', name: '保本推高止損自動提醒', stage: '持倉中', level: 'SOFT', desc: '浮動盈利達 >= +1.5R 或目標 60% 時提示止損上移至成本價保本。' },
    { id: 'R-29', name: '極端快市央行意外逆向鎖', stage: '買入前', level: 'HARD', desc: '重大數據/央行決議跳空快市禁止無保護市價單與反向抄底摸頂。' },
    { id: 'R-30', name: '低買高賣猜頂底警告鎖', stage: '買入前', level: 'HARD', desc: '開倉理由為「跌好多好平/升好多好貴」且無反轉結構時鎖死下單。' },
    { id: 'R-31', name: '鎖倉對沖與放寬止損鎖', stage: '持倉中', level: 'HARD', desc: '禁止同標的好淡對沖鎖倉，嚴禁向不利方向放寬或取消硬止損。' }
  ],

  TIMEFRAMES: [
    { id: 'intraday', label: '日內交易 (Scalp / Day Trade — 最低 1:2.0)', minRR: 2.0 },
    { id: 'swing', label: '波段 / 中長線 (Swing / Position — 最低 1:3.0)', minRR: 3.0 }
  ],

  ORDER_TYPES: {
    LIMIT: { id: 'LIMIT', label: '限價單 (Limit Order)' },
    STOP_LIMIT: { id: 'STOP_LIMIT', label: '止損限價單 (Stop-Limit Order)' },
    MARKET: { id: 'MARKET', label: '市價單 (Market — 慎防滑點 / R-29)' }
  },

  SCALING_MODES: [
    { id: 'SINGLE', label: '一注過落 (Single Entry 100%)', tranches: [100] },
    { id: 'LIVERMORE', label: 'Livermore 樞紐點試探 (20% / 20% / 40% / 20%)', tranches: [20, 20, 40, 20] },
    { id: 'GHOST_532', label: '幽靈禮物正金字塔 (50% / 30% / 20%)', tranches: [50, 30, 20] },
    { id: 'CUSTOM', label: '自訂分批 (未保本總風險 ≤ 1R 硬上限)', tranches: [50, 50] }
  ],

  HTF_STAGES: [
    { id: 'STAGE_1', label: 'Weinstein Stage 1 — 築底橫行 (Basing)' },
    { id: 'STAGE_2', label: 'Weinstein Stage 2 — 推進上升 (Advancing)' },
    { id: 'STAGE_3', label: 'Weinstein Stage 3 — 頂部橫行派發 (Topping)' },
    { id: 'STAGE_4', label: 'Weinstein Stage 4 — 破位下跌 (Declining — 禁做多 R-06)' },
    { id: 'WYCKOFF_ACC', label: 'Wyckoff Accumulation — 吸籌區間' },
    { id: 'WYCKOFF_MARKUP', label: 'Wyckoff Markup — 拉升階段' },
    { id: 'WYCKOFF_DIST', label: 'Wyckoff Distribution — 派發區間' },
    { id: 'WYCKOFF_MD', label: 'Wyckoff Markdown — 跌穿 ICE 下跌 (禁做多 R-06)' },
    { id: 'EW_IMPULSE', label: 'Elliott Wave — 推動浪 (Wave 1/3)' },
    { id: 'EW_WAVE5', label: 'Elliott Wave — Wave 5 趕頂加速期 (R-07 警告)' },
    { id: 'EW_CORR', label: 'Elliott Wave — 調整浪 (Wave 2/4/ABC)' }
  ],

  ELDER_IMPULSE: [
    { id: 'NEUTRAL', label: '藍燈 — 中性脈衝 (可雙向)' },
    { id: 'GREEN', label: '綠燈 — EMA 與 MACD 柱向上 (禁做空 R-08)' },
    { id: 'RED', label: '紅燈 — EMA 與 MACD 柱向下 (禁做多 R-08)' }
  ],

  EMOTIONS: [
    { id: 'GREEN', label: '綠燈 — 冷靜客觀', badge: 'green', risk: '正常執行系統規則' },
    { id: 'YELLOW', label: '黃燈 — 輕微急躁/觀察', badge: 'yellow', risk: '建議減半注碼或等待下一根 K 線確認' },
    { id: 'RED', label: '紅燈 — 焦慮/跟風/FOMO/恐懼虧損/報復心態', badge: 'red', risk: 'R-01 硬性鎖死：禁止送單' }
  ],

  // Part 4: 1-5 Outcome Rubric (Take Action #2)
  OUTCOME_SCORES: [
    { score: 5, label: '5 分 — 到達目標價 (Target Hit)', short: '5 到達目標' },
    { score: 4, label: '4 分 — 盈利但非目標價離場', short: '4 盈利非目標' },
    { score: 3, label: '3 分 — 打和離場 (Break-even)', short: '3 打和離場' },
    { score: 2, label: '2 分 — 虧損但非止損離場', short: '2 虧損非止損' },
    { score: 1, label: '1 分 — 觸及止損 (Stop Hit)', short: '1 觸及止損' }
  ],

  // Part 4: Exact 10 Error Attribution Codes (E-01 to E-10)
  ERRORS: [
    { code: 'E-01', label: 'E-01 錯誤時不止損 (-3R)', weightR: -3.0 },
    { code: 'E-02', label: 'E-02 逆勢向下攤平 (-3R 至 -5R)', weightR: -4.0 },
    { code: 'E-03', label: 'E-03 盈利時過早止賺 (-1R)', weightR: -1.0 },
    { code: 'E-04', label: 'E-04 持倉期胡亂改動止賺/止損 (-1R)', weightR: -1.0 },
    { code: 'E-05', label: 'E-05 注碼超出風控上限 / R:R 違規 (-2R)', weightR: -2.0 },
    { code: 'E-06', label: 'E-06 機會來到卻未執行 (-0.8R)', weightR: -0.8 },
    { code: 'E-07', label: 'E-07 沒有預設計劃衝動交易 IMPULSE (-2R)', weightR: -2.0 },
    { code: 'E-08', label: 'E-08 低流動性市價單/落錯盤 (-1R)', weightR: -1.0 },
    { code: 'E-09', label: 'E-09 被生活情緒干擾決策 (-1R)', weightR: -1.0 },
    { code: 'E-10', label: 'E-10 注碼過小低於標準 / 正 R 違規 (-0.5R)', weightR: -0.5 }
  ],

  // Part 4: Daily Pre-Market SOP (6 Mandatory Checkboxes)
  PRE_MARKET_SOP: [
    { id: 'sop_1', label: '檢查隔夜各指數變化 (S&P 500 / Nasdaq / HSI / 美債息 / 美元)' },
    { id: 'sop_2', label: '查找可交易股 (高流動性藍籌 / Stock-in-Play)' },
    { id: 'sop_3', label: '寫進 Trade Idea (明確劇本與觸發價位)' },
    { id: 'sop_4', label: '於 TradingView Set Alerts (價格與結構警報)' },
    { id: 'sop_5', label: '預掛單提交至券商 (Limit / Stop-Limit 條件單)' },
    { id: 'sop_6', label: '關注當下情緒 (完成下方 1–10 分心態基線評估)' }
  ],

  // Part 4: Post-Market 4 Execution Self-Reflection Questions
  POST_MARKET_REFLECTION: [
    { id: 'pm_1', label: '交易時能否控制好情緒？' },
    { id: 'pm_2', label: '是否正確管理好風險？' },
    { id: 'pm_3', label: '是否在盈利奏效時伺機加大倉位？' },
    { id: 'pm_4', label: '是否在有信心的交易中下了足夠大籌碼？' }
  ],

  // Part 4: 「伺機而發」7-Item Scoring (0-7)
  OPPORTUNITY_7_ITEMS: [
    { id: 'opp_1', label: '1. 合理的準備' },
    { id: 'opp_2', label: '2. 努力做足前期功課' },
    { id: 'opp_3', label: '3. 耐心等待最佳入場點' },
    { id: 'opp_4', label: '4. 有詳盡交易計劃' },
    { id: 'opp_5', label: '5. 嚴守紀律' },
    { id: 'opp_6', label: '6. 與其他交易員交流' },
    { id: 'opp_7', label: '7. 交易完結後復盤' }
  ],

  DEFAULT_SETTINGS: {
    accountEquity: 10000,       // Adjusted 投機倉現值
    riskPerTradePct: 1.0,       // 1R = 1.0% (機構級保守)
    maxTotalExposurePct: 6.0,   // 6% 總帳戶熔斷鎖
    monthlyRealizedLossPct: 0.0,// 本月已實現累計虧損 (%)
    benchmarkDrawdownPct: 0.0,  // 基準指數自高位回落 (%) — 觸發熊市階梯縮注
    smallCapitalThreshold: 250, // 小資金/低注碼提示門檻
    currency: 'USD',
    geminiApiKey: ''            // 選填，僅存於本地瀏覽器
  }
};
