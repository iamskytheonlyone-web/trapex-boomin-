import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Copy,
  Delete,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { Beat, DiscountCode, LicensePackage, Order } from '../types';
import { formatMoney, ugxToUsd, usdToUgx } from '../data/initialCatalog';

interface AdminBusinessCalculatorProps {
  beats: Beat[];
  licenses: LicensePackage[];
  orders: Order[];
  discounts: DiscountCode[];
}

type CalcMode = 'split' | 'quote' | 'goals' | 'keypad';

interface QuoteItem {
  id: string;
  label: string;
  licenseName: string;
  priceUgx: string;
  qty: number;
}

interface CalcHistoryEntry {
  expression: string;
  result: string;
}

function parseNumericUgx(raw: string): number {
  const cleaned = String(raw || '').replace(/,/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function formatUgxRaw(amount: number): string {
  return `${Math.round(amount).toLocaleString()} UGX`;
}

function evaluateSafeArithmetic(expr: string): number | null {
  const sanitized = expr
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '')
    .trim();
  if (!sanitized || !/^[0-9+\-*/.%()\s]+$/.test(sanitized)) return null;

  // Replace trailing percentage operations like "100+10%" or "200*15%" or standalone "50%"
  const normalized = sanitized.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');

  // Recursive descent parser (no eval / Function)
  let pos = 0;
  const peek = () => normalized[pos];
  const skipWs = () => {
    while (pos < normalized.length && /\s/.test(normalized[pos])) pos++;
  };

  const parseNumber = (): number | null => {
    skipWs();
    const start = pos;
    let hasDot = false;
    while (pos < normalized.length) {
      const ch = normalized[pos];
      if (ch >= '0' && ch <= '9') {
        pos++;
      } else if (ch === '.' && !hasDot) {
        hasDot = true;
        pos++;
      } else {
        break;
      }
    }
    if (pos === start) return null;
    const val = Number(normalized.slice(start, pos));
    return Number.isFinite(val) ? val : null;
  };

  const parseFactor = (): number | null => {
    skipWs();
    if (peek() === '+') {
      pos++;
      return parseFactor();
    }
    if (peek() === '-') {
      pos++;
      const inner = parseFactor();
      return inner === null ? null : -inner;
    }
    if (peek() === '(') {
      pos++;
      const inner = parseExpr();
      skipWs();
      if (peek() !== ')') return null;
      pos++;
      return inner;
    }
    return parseNumber();
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = peek();
      if (op === '*' || op === '/') {
        pos++;
        const right = parseFactor();
        if (right === null) return null;
        if (op === '/') {
          if (right === 0) return null;
          left /= right;
        } else {
          left *= right;
        }
      } else {
        break;
      }
    }
    return left;
  };

  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (true) {
      skipWs();
      const op = peek();
      if (op === '+' || op === '-') {
        pos++;
        const right = parseTerm();
        if (right === null) return null;
        left = op === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  };

  const result = parseExpr();
  skipWs();
  if (result === null || pos !== normalized.length || !Number.isFinite(result)) return null;
  return result;
}

export const AdminBusinessCalculator: React.FC<AdminBusinessCalculatorProps> = ({
  beats,
  licenses,
  orders,
  discounts,
}) => {
  const [mode, setMode] = useState<CalcMode>('split');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Live store aggregates for instant loading
  const stats = useMemo(() => {
    const paidOrders = orders.filter((o) => o.status === 'paid');
    const pendingOrders = orders.filter((o) => o.status !== 'paid' && o.status !== 'failed');
    const totalRevenueUsd = paidOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const pendingRevenueUsd = pendingOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    const avgOrderUsd = paidOrders.length > 0 ? totalRevenueUsd / paidOrders.length : 0;
    const paidRate = orders.length > 0 ? (paidOrders.length / orders.length) * 100 : 0;
    const totalPlays = beats.reduce((s, b) => s + Number(b.plays || 0), 0);

    return {
      paidCount: paidOrders.length,
      pendingCount: pendingOrders.length,
      totalRevenueUsd,
      totalRevenueUgx: usdToUgx(totalRevenueUsd),
      pendingRevenueUsd,
      pendingRevenueUgx: usdToUgx(pendingRevenueUsd),
      avgOrderUsd,
      avgOrderUgx: usdToUgx(avgOrderUsd),
      paidRate,
      totalPlays,
    };
  }, [beats, orders]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  // --- Mode 1: Profit & Split ---
  const [grossUgx, setGrossUgx] = useState<string>(() =>
    String(stats.totalRevenueUgx > 0 ? stats.totalRevenueUgx : 180000)
  );
  const [discountPct, setDiscountPct] = useState<string>('0');
  const [feePct, setFeePct] = useState<string>('3');
  const [expenseUgx, setExpenseUgx] = useState<string>('0');
  const [producerSplitPct, setProducerSplitPct] = useState<string>('30');
  const [cashierSplitPct, setCashierSplitPct] = useState<string>('10');

  const splitResult = useMemo(() => {
    const gross = parseNumericUgx(grossUgx);
    const discRate = Math.min(100, Math.max(0, parseNumericUgx(discountPct)));
    const feeRate = Math.min(100, Math.max(0, parseNumericUgx(feePct)));
    const expenses = parseNumericUgx(expenseUgx);
    const prodRate = Math.min(100, Math.max(0, parseNumericUgx(producerSplitPct)));
    const cashRate = Math.min(100, Math.max(0, parseNumericUgx(cashierSplitPct)));

    const discountAmt = (gross * discRate) / 100;
    const afterDiscount = Math.max(0, gross - discountAmt);
    const feeAmt = (afterDiscount * feeRate) / 100;
    const totalDeductions = feeAmt + expenses;
    const netProfit = afterDiscount - totalDeductions;
    const positiveProfit = Math.max(0, netProfit);

    const effectiveTotalSplit = prodRate + cashRate;
    const producerShare = (positiveProfit * prodRate) / 100;
    const cashierShare = (positiveProfit * cashRate) / 100;
    const adminKeeps = netProfit - producerShare - cashierShare;
    const adminPct = Math.max(0, 100 - effectiveTotalSplit);

    return {
      gross,
      discountAmt,
      afterDiscount,
      feeAmt,
      expenses,
      totalDeductions,
      netProfit,
      producerShare,
      cashierShare,
      adminKeeps,
      prodRate,
      cashRate,
      adminPct,
      overAllocated: effectiveTotalSplit > 100,
    };
  }, [grossUgx, discountPct, feePct, expenseUgx, producerSplitPct, cashierSplitPct]);

  // --- Mode 2: Customer Quote / Bundle Estimator ---
  const [selectedBeatId, setSelectedBeatId] = useState<string>(() => beats[0]?.id || '');
  const [selectedLicId, setSelectedLicId] = useState<string>(() => licenses[0]?.id || '');
  const [customLineName, setCustomLineName] = useState('');
  const [customLineUgx, setCustomLineUgx] = useState('');
  const [quoteItems, setQuoteItems] = useState<QuoteItem[]>([]);
  const [quoteDiscountPct, setQuoteDiscountPct] = useState<string>('0');
  const [quoteExtraFeeUgx, setQuoteExtraFeeUgx] = useState<string>('0');

  const handleAddBeatToQuote = () => {
    const beat = beats.find((b) => b.id === selectedBeatId);
    const lic = licenses.find((l) => l.id === selectedLicId);
    if (!beat && !lic) return;
    const baseUsd = lic
      ? lic.tierKey === 'mp3'
        ? beat?.basePrice ?? lic.price
        : lic.price
      : beat?.basePrice ?? 0;
    setQuoteItems((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: beat?.title || 'Beat Lease',
        licenseName: lic?.name || 'Standard License',
        priceUgx: String(usdToUgx(baseUsd)),
        qty: 1,
      },
    ]);
  };

  const handleAddCustomLine = () => {
    const name = customLineName.trim();
    const price = parseNumericUgx(customLineUgx);
    if (!name && price <= 0) return;
    setQuoteItems((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: name || 'Studio Service',
        licenseName: 'Custom',
        priceUgx: String(price),
        qty: 1,
      },
    ]);
    setCustomLineName('');
    setCustomLineUgx('');
  };

  const quoteSummary = useMemo(() => {
    const subtotal = quoteItems.reduce(
      (sum, item) => sum + parseNumericUgx(item.priceUgx) * Math.max(1, item.qty),
      0
    );
    const discPct = Math.min(100, Math.max(0, parseNumericUgx(quoteDiscountPct)));
    const discAmt = (subtotal * discPct) / 100;
    const extraFee = parseNumericUgx(quoteExtraFeeUgx);
    const grandTotal = Math.max(0, subtotal - discAmt + extraFee);
    return { subtotal, discPct, discAmt, extraFee, grandTotal };
  }, [quoteItems, quoteDiscountPct, quoteExtraFeeUgx]);

  // --- Mode 3: Goals & Break-Even ---
  const [goalRevenueUgx, setGoalRevenueUgx] = useState<string>('2000000');
  const [monthlyCostsUgx, setMonthlyCostsUgx] = useState<string>('500000');
  const [avgBeatPriceUgx, setAvgBeatPriceUgx] = useState<string>(() =>
    String(stats.avgOrderUgx > 0 ? stats.avgOrderUgx : 100000)
  );

  const goalsResult = useMemo(() => {
    const goal = parseNumericUgx(goalRevenueUgx);
    const costs = parseNumericUgx(monthlyCostsUgx);
    const avgPrice = parseNumericUgx(avgBeatPriceUgx);
    const current = stats.totalRevenueUgx;

    const beatsToBreakEven = avgPrice > 0 ? Math.ceil(costs / avgPrice) : 0;
    const beatsForGoal = avgPrice > 0 ? Math.ceil(goal / avgPrice) : 0;
    const remainingUgx = Math.max(0, goal - current);
    const remainingBeats = avgPrice > 0 ? Math.ceil(remainingUgx / avgPrice) : 0;
    const progressPct = goal > 0 ? Math.min(100, (current / goal) * 100) : 0;
    const projectedProfitAtGoal = goal - costs;

    return {
      goal,
      costs,
      avgPrice,
      current,
      beatsToBreakEven,
      beatsForGoal,
      remainingUgx,
      remainingBeats,
      progressPct,
      projectedProfitAtGoal,
    };
  }, [goalRevenueUgx, monthlyCostsUgx, avgBeatPriceUgx, stats.totalRevenueUgx]);

  // --- Mode 4: Quick Keypad Calculator ---
  const [expr, setExpr] = useState<string>('');
  const [keypadError, setKeypadError] = useState<string>('');
  const [calcUnit, setCalcUnit] = useState<'UGX' | 'USD'>('UGX');
  const [history, setHistory] = useState<CalcHistoryEntry[]>([]);

  const livePreview = useMemo(() => {
    if (!expr.trim()) return null;
    return evaluateSafeArithmetic(expr);
  }, [expr]);

  const handleKeypadPress = (key: string) => {
    setKeypadError('');
    if (key === 'C') {
      setExpr('');
      return;
    }
    if (key === 'BACK') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    if (key === '=') {
      if (!expr.trim()) return;
      const val = evaluateSafeArithmetic(expr);
      if (val === null) {
        setKeypadError('Invalid expression');
        return;
      }
      const formatted = Number.isInteger(val)
        ? String(val)
        : val.toFixed(4).replace(/\.?0+$/, '');
      setHistory((prev) => [{ expression: expr, result: formatted }, ...prev].slice(0, 8));
      setExpr(formatted);
      return;
    }
    setExpr((prev) => prev + key);
  };

  const modeTabs: { id: CalcMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'split', label: 'Profit & Split', icon: Percent },
    { id: 'quote', label: 'Customer Quote', icon: Receipt },
    { id: 'goals', label: 'Goals & Break-Even', icon: Target },
    { id: 'keypad', label: 'Quick Calculator', icon: Calculator },
  ];

  const handleSplitSummaryCopy = () => {
    const lines = [
      'TRAPEX BOOMIN — Business Calculation',
      `Gross Amount: ${formatUgxRaw(splitResult.gross)} (${formatMoney(ugxToUsd(splitResult.gross), 'USD')})`,
      `Discount (${discountPct || 0}%): -${formatUgxRaw(splitResult.discountAmt)}`,
      `After Discount: ${formatUgxRaw(splitResult.afterDiscount)}`,
      `Platform / MoMo Fee (${feePct || 0}%): -${formatUgxRaw(splitResult.feeAmt)}`,
      `Studio Expenses: -${formatUgxRaw(splitResult.expenses)}`,
      `Net Profit: ${formatUgxRaw(splitResult.netProfit)} (${formatMoney(ugxToUsd(splitResult.netProfit), 'USD')})`,
      `Producer Share (${splitResult.prodRate}%): ${formatUgxRaw(splitResult.producerShare)}`,
      `Cashier / Partner (${splitResult.cashRate}%): ${formatUgxRaw(splitResult.cashierShare)}`,
      `Studio Keeps: ${formatUgxRaw(splitResult.adminKeeps)} (${formatMoney(ugxToUsd(splitResult.adminKeeps), 'USD')})`,
    ];
    copyText('split', lines.join('\n'));
  };

  const handleQuoteCopy = () => {
    const itemLines = quoteItems.map(
      (item, idx) =>
        `${idx + 1}. ${item.label} (${item.licenseName}) ×${item.qty} — ${formatUgxRaw(
          parseNumericUgx(item.priceUgx) * item.qty
        )}`
    );
    const lines = [
      'TRAPEX BOOMIN — Beat Quote',
      ...itemLines,
      `Subtotal: ${formatUgxRaw(quoteSummary.subtotal)}`,
      ...(quoteSummary.discAmt > 0
        ? [`Discount (${quoteSummary.discPct}%): -${formatUgxRaw(quoteSummary.discAmt)}`]
        : []),
      ...(quoteSummary.extraFee > 0
        ? [`Service / Extra Fee: +${formatUgxRaw(quoteSummary.extraFee)}`]
        : []),
      `TOTAL: ${formatUgxRaw(quoteSummary.grandTotal)} (${formatMoney(
        ugxToUsd(quoteSummary.grandTotal),
        'USD'
      )})`,
    ];
    copyText('quote', lines.join('\n'));
  };

  const displayNumericValue = livePreview ?? 0;

  return (
    <div className="space-y-6">
      {/* Live Quick-Fill Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setGrossUgx(String(stats.totalRevenueUgx));
            setMode('split');
          }}
          className="text-left bg-[#111114] hover:bg-[#17171C] border border-white/[0.08] hover:border-[#E53935]/50 rounded-xl p-4 transition-colors space-y-1"
        >
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
            Verified Revenue · Load
          </p>
          <p className="font-mono tabular-nums font-bold text-lg text-[#F4F4F6]">
            {formatUgxRaw(stats.totalRevenueUgx)}
          </p>
          <p className="text-[11px] font-mono text-[#EF4444]">
            ≈ {formatMoney(stats.totalRevenueUsd, 'USD')}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setGrossUgx(String(stats.pendingRevenueUgx));
            setMode('split');
          }}
          className="text-left bg-[#111114] hover:bg-[#17171C] border border-white/[0.08] hover:border-[#E53935]/50 rounded-xl p-4 transition-colors space-y-1"
        >
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
            Pending Orders · Load
          </p>
          <p className="font-mono tabular-nums font-bold text-lg text-amber-300">
            {formatUgxRaw(stats.pendingRevenueUgx)}
          </p>
          <p className="text-[11px] font-mono text-[#A1A1AA]">
            {stats.pendingCount} pending order{stats.pendingCount === 1 ? '' : 's'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setGrossUgx(String(stats.avgOrderUgx));
            setAvgBeatPriceUgx(String(stats.avgOrderUgx));
          }}
          className="text-left bg-[#111114] hover:bg-[#17171C] border border-white/[0.08] hover:border-[#E53935]/50 rounded-xl p-4 transition-colors space-y-1"
        >
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
            Avg Order Value · Load
          </p>
          <p className="font-mono tabular-nums font-bold text-lg text-[#F4F4F6]">
            {formatUgxRaw(stats.avgOrderUgx)}
          </p>
          <p className="text-[11px] font-mono text-[#A1A1AA]">
            ≈ {formatMoney(stats.avgOrderUsd, 'USD')}
          </p>
        </button>

        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-4 space-y-1">
          <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
            Paid Conversion Rate
          </p>
          <p className="font-mono tabular-nums font-bold text-lg text-emerald-400">
            {stats.paidRate.toFixed(1)}%
          </p>
          <p className="text-[11px] font-mono text-[#A1A1AA]">
            {stats.paidCount} paid / {orders.length} total
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {modeTabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setMode(t.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                mode === t.id
                  ? 'bg-[#E53935] border-[#E53935] text-white'
                  : 'bg-[#111114] border-white/10 text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. PROFIT & SPLIT CALCULATOR */}
      {mode === 'split' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                Profit, Fees &amp; Split Calculator
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Enter any sale amount or revenue total to instantly break down discounts, fees, expenses, and partner shares.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="calc-gross" className="text-xs text-[#A1A1AA]">
                Gross Amount / Revenue (UGX)
              </label>
              <input
                id="calc-gross"
                type="text"
                inputMode="decimal"
                placeholder="Enter any amount (e.g. 350000)"
                value={grossUgx}
                onChange={(e) => {
                  if (/^[0-9,.\s]*$/.test(e.target.value)) setGrossUgx(e.target.value);
                }}
                className="w-full px-3.5 py-2.5 text-base bg-[#0A0A0C] border border-white/15 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-mono text-[#EF4444]">
                  ≈ {formatMoney(ugxToUsd(splitResult.gross), 'USD')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[100000, 180000, 350000, 700000, 2500000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setGrossUgx(String(amt))}
                      className="px-2 py-1 text-[10px] font-mono bg-[#17171C] hover:bg-[#24242C] text-[#D4D4D8] border border-white/10 rounded"
                    >
                      {amt >= 1000000 ? `${amt / 1000000}M` : `${amt / 1000}K`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="calc-discount" className="text-xs text-[#A1A1AA]">
                  Discount (%)
                </label>
                <input
                  id="calc-discount"
                  type="text"
                  inputMode="decimal"
                  value={discountPct}
                  onChange={(e) => {
                    if (/^[0-9.]*$/.test(e.target.value)) setDiscountPct(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="calc-fee" className="text-xs text-[#A1A1AA]">
                  MoMo / Transaction Fee (%)
                </label>
                <input
                  id="calc-fee"
                  type="text"
                  inputMode="decimal"
                  value={feePct}
                  onChange={(e) => {
                    if (/^[0-9.]*$/.test(e.target.value)) setFeePct(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="calc-expenses" className="text-xs text-[#A1A1AA]">
                  Studio / Promo Expenses (UGX)
                </label>
                <input
                  id="calc-expenses"
                  type="text"
                  inputMode="decimal"
                  value={expenseUgx}
                  onChange={(e) => {
                    if (/^[0-9,.\s]*$/.test(e.target.value)) setExpenseUgx(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
                <p className="text-[11px] font-mono text-[#A1A1AA]">
                  ≈ {formatMoney(ugxToUsd(splitResult.expenses), 'USD')}
                </p>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="calc-prod-split" className="text-xs text-[#A1A1AA]">
                  Producer Split (%)
                </label>
                <input
                  id="calc-prod-split"
                  type="text"
                  inputMode="decimal"
                  value={producerSplitPct}
                  onChange={(e) => {
                    if (/^[0-9.]*$/.test(e.target.value)) setProducerSplitPct(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="calc-cash-split" className="text-xs text-[#A1A1AA]">
                  Cashier / Partner Split (%)
                </label>
                <input
                  id="calc-cash-split"
                  type="text"
                  inputMode="decimal"
                  value={cashierSplitPct}
                  onChange={(e) => {
                    if (/^[0-9.]*$/.test(e.target.value)) setCashierSplitPct(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
              </div>
            </div>

            {splitResult.overAllocated && (
              <p className="text-xs text-amber-300 font-mono">
                Note: Combined producer + cashier splits exceed 100%.
              </p>
            )}
          </div>

          <div className="lg:col-span-6 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display font-bold text-lg text-[#F4F4F6]">Live Breakdown</h3>
                <button
                  type="button"
                  onClick={handleSplitSummaryCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-[#F4F4F6] border border-white/10 rounded-lg"
                >
                  {copiedKey === 'split' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Summary</span>
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between py-2 border-b border-white/[0.06]">
                  <span className="text-[#A1A1AA]">Gross Amount</span>
                  <span className="font-mono tabular-nums text-[#F4F4F6]">
                    {formatUgxRaw(splitResult.gross)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-white/[0.06]">
                  <span className="text-[#A1A1AA]">Discount ({discountPct || 0}%)</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    -{formatUgxRaw(splitResult.discountAmt)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-white/[0.06]">
                  <span className="text-[#A1A1AA]">Transaction Fee ({feePct || 0}%)</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    -{formatUgxRaw(splitResult.feeAmt)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-white/[0.06]">
                  <span className="text-[#A1A1AA]">Studio Expenses</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    -{formatUgxRaw(splitResult.expenses)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5 border-b border-white/10">
                  <span className="font-semibold text-[#F4F4F6]">Net Profit</span>
                  <div className="text-right">
                    <p
                      className={`font-mono tabular-nums font-bold text-base ${
                        splitResult.netProfit >= 0 ? 'text-emerald-400' : 'text-[#EF4444]'
                      }`}
                    >
                      {formatUgxRaw(splitResult.netProfit)}
                    </p>
                    <p className="text-[11px] font-mono text-[#A1A1AA]">
                      ≈ {formatMoney(ugxToUsd(splitResult.netProfit), 'USD')}
                    </p>
                  </div>
                </div>
              </div>

              {/* Split Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="bg-[#0A0A0C] border border-[#E53935]/40 rounded-xl p-3.5 space-y-1">
                  <p className="text-[11px] font-mono text-[#EF4444] uppercase">
                    Admin Keeps ({splitResult.adminPct.toFixed(0)}%)
                  </p>
                  <p className="font-mono tabular-nums font-bold text-sm text-[#F4F4F6]">
                    {formatUgxRaw(splitResult.adminKeeps)}
                  </p>
                  <p className="text-[10px] font-mono text-[#A1A1AA]">
                    ≈ {formatMoney(ugxToUsd(splitResult.adminKeeps), 'USD')}
                  </p>
                </div>

                <div className="bg-[#0A0A0C] border border-white/10 rounded-xl p-3.5 space-y-1">
                  <p className="text-[11px] font-mono text-[#3B82F6] uppercase">
                    Producer ({splitResult.prodRate}%)
                  </p>
                  <p className="font-mono tabular-nums font-bold text-sm text-[#F4F4F6]">
                    {formatUgxRaw(splitResult.producerShare)}
                  </p>
                  <p className="text-[10px] font-mono text-[#A1A1AA]">
                    ≈ {formatMoney(ugxToUsd(splitResult.producerShare), 'USD')}
                  </p>
                </div>

                <div className="bg-[#0A0A0C] border border-white/10 rounded-xl p-3.5 space-y-1">
                  <p className="text-[11px] font-mono text-emerald-400 uppercase">
                    Cashier ({splitResult.cashRate}%)
                  </p>
                  <p className="font-mono tabular-nums font-bold text-sm text-[#F4F4F6]">
                    {formatUgxRaw(splitResult.cashierShare)}
                  </p>
                  <p className="text-[10px] font-mono text-[#A1A1AA]">
                    ≈ {formatMoney(ugxToUsd(splitResult.cashierShare), 'USD')}
                  </p>
                </div>
              </div>
            </div>

            {/* Visual Split Distribution Bar */}
            <div className="space-y-2">
              <div className="flex justify-between text-[11px] font-mono text-[#A1A1AA]">
                <span>Profit Split Allocation</span>
                <span>100%</span>
              </div>
              <div className="h-3 w-full bg-[#0A0A0C] rounded-full overflow-hidden flex border border-white/10">
                <div
                  className="bg-[#E53935] h-full transition-all duration-300"
                  style={{ width: `${Math.min(100, splitResult.adminPct)}%` }}
                />
                <div
                  className="bg-[#3B82F6] h-full transition-all duration-300"
                  style={{ width: `${Math.min(100, splitResult.prodRate)}%` }}
                />
                <div
                  className="bg-emerald-500 h-full transition-all duration-300"
                  style={{ width: `${Math.min(100, splitResult.cashRate)}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. CUSTOMER QUOTE / BUNDLE ESTIMATOR */}
      {mode === 'quote' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                Multi-Beat Bundle &amp; Quote Estimator
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Build a quick bundle price with discounts or extra studio services and copy it straight for WhatsApp or DM.
              </p>
            </div>

            {/* Add From Catalog */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <select
                value={selectedBeatId}
                onChange={(e) => setSelectedBeatId(e.target.value)}
                className="sm:col-span-5 px-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] outline-none"
              >
                {beats.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({formatMoney(b.basePrice, 'UGX')})
                  </option>
                ))}
              </select>
              <select
                value={selectedLicId}
                onChange={(e) => setSelectedLicId(e.target.value)}
                className="sm:col-span-4 px-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] outline-none"
              >
                {licenses.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddBeatToQuote}
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] text-white rounded-lg min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Beat</span>
              </button>
            </div>

            {/* Add Custom Item */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-white/[0.06]">
              <input
                type="text"
                placeholder="Custom item (e.g. Mixing & Mastering)"
                value={customLineName}
                onChange={(e) => setCustomLineName(e.target.value)}
                className="sm:col-span-6 px-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] outline-none"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Price UGX"
                value={customLineUgx}
                onChange={(e) => {
                  if (/^[0-9,.\s]*$/.test(e.target.value)) setCustomLineUgx(e.target.value);
                }}
                className="sm:col-span-3 px-3 py-2 text-xs bg-[#0A0A0C] border border-white/10 rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomLine}
                className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] text-white border border-white/10 rounded-lg min-h-[38px]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom</span>
              </button>
            </div>

            {/* Line Items */}
            {quoteItems.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-white/10 rounded-xl text-xs text-[#A1A1AA]">
                No beats or custom items added yet. Pick a beat above to start building a quote.
              </div>
            ) : (
              <div className="space-y-2.5">
                {quoteItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center gap-2.5 p-3 bg-[#0A0A0C] border border-white/[0.08] rounded-xl"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-[#F4F4F6] truncate">{item.label}</p>
                      <p className="text-[11px] font-mono text-[#A1A1AA]">{item.licenseName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`${item.label} price in UGX`}
                        value={item.priceUgx}
                        onChange={(e) => {
                          if (!/^[0-9,.\s]*$/.test(e.target.value)) return;
                          setQuoteItems((prev) =>
                            prev.map((q) => (q.id === item.id ? { ...q, priceUgx: e.target.value } : q))
                          );
                        }}
                        className="w-28 px-2.5 py-1.5 text-xs bg-[#111114] border border-white/10 rounded-lg text-[#F4F4F6] font-mono outline-none"
                      />
                      <span className="text-xs text-[#A1A1AA]">×</span>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        aria-label={`${item.label} quantity`}
                        value={item.qty}
                        onChange={(e) => {
                          const qty = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                          setQuoteItems((prev) =>
                            prev.map((q) => (q.id === item.id ? { ...q, qty } : q))
                          );
                        }}
                        className="w-14 px-2 py-1.5 text-xs bg-[#111114] border border-white/10 rounded-lg text-[#F4F4F6] font-mono outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setQuoteItems((prev) => prev.filter((q) => q.id !== item.id))
                        }
                        className="p-1.5 text-[#A1A1AA] hover:text-red-400"
                        aria-label={`Remove ${item.label}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-4">
            <h3 className="font-display font-bold text-lg text-[#F4F4F6]">Quote Summary</h3>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label htmlFor="quote-disc" className="text-xs text-[#A1A1AA]">
                  Bundle Discount (%)
                </label>
                <input
                  id="quote-disc"
                  type="text"
                  inputMode="decimal"
                  value={quoteDiscountPct}
                  onChange={(e) => {
                    if (/^[0-9.]*$/.test(e.target.value)) setQuoteDiscountPct(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
                {discounts.filter((d) => d.isActive).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {discounts
                      .filter((d) => d.isActive)
                      .slice(0, 5)
                      .map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setQuoteDiscountPct(String(d.percentOff))}
                          className="px-2 py-1 text-[10px] font-mono bg-[#17171C] hover:bg-[#24242C] text-[#EF4444] border border-[#E53935]/30 rounded"
                        >
                          {d.code} (-{d.percentOff}%)
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="quote-extra" className="text-xs text-[#A1A1AA]">
                  Extra Fee / Rush Delivery (UGX)
                </label>
                <input
                  id="quote-extra"
                  type="text"
                  inputMode="decimal"
                  value={quoteExtraFeeUgx}
                  onChange={(e) => {
                    if (/^[0-9,.\s]*$/.test(e.target.value)) setQuoteExtraFeeUgx(e.target.value);
                  }}
                  className="w-full px-3 py-2 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
                />
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-white/[0.08] text-sm">
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Subtotal</span>
                <span className="font-mono tabular-nums text-[#F4F4F6]">
                  {formatUgxRaw(quoteSummary.subtotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Discount ({quoteSummary.discPct}%)</span>
                <span className="font-mono tabular-nums text-amber-300">
                  -{formatUgxRaw(quoteSummary.discAmt)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#A1A1AA]">Extra Fee</span>
                <span className="font-mono tabular-nums text-[#F4F4F6]">
                  +{formatUgxRaw(quoteSummary.extraFee)}
                </span>
              </div>
              <div className="flex justify-between items-end pt-3 border-t border-white/10">
                <span className="font-semibold text-[#F4F4F6]">Customer Total</span>
                <div className="text-right">
                  <p className="font-mono tabular-nums font-bold text-xl text-emerald-400">
                    {formatUgxRaw(quoteSummary.grandTotal)}
                  </p>
                  <p className="text-xs font-mono text-[#EF4444]">
                    ≈ {formatMoney(ugxToUsd(quoteSummary.grandTotal), 'USD')}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={quoteItems.length === 0}
                onClick={handleQuoteCopy}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-40 text-white rounded-lg min-h-[42px]"
              >
                {copiedKey === 'quote' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Quote Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy Customer Quote</span>
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={quoteItems.length === 0}
                onClick={() => setQuoteItems([])}
                className="px-3.5 py-2.5 text-xs font-semibold bg-[#17171C] hover:bg-[#24242C] disabled:opacity-40 text-[#D4D4D8] border border-white/10 rounded-lg min-h-[42px]"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. REVENUE GOALS & BREAK-EVEN */}
      {mode === 'goals' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">
                Target &amp; Break-Even Planner
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                See exactly how many beat sales are needed to cover studio expenses and hit your target revenue.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-rev" className="text-xs text-[#A1A1AA]">
                Revenue Goal (UGX)
              </label>
              <input
                id="goal-rev"
                type="text"
                inputMode="decimal"
                value={goalRevenueUgx}
                onChange={(e) => {
                  if (/^[0-9,.\s]*$/.test(e.target.value)) setGoalRevenueUgx(e.target.value);
                }}
                className="w-full px-3 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
              <p className="text-[11px] font-mono text-[#EF4444]">
                ≈ {formatMoney(ugxToUsd(goalsResult.goal), 'USD')}
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="goal-cost" className="text-xs text-[#A1A1AA]">
                Studio Expenses / Rent / Data (UGX)
              </label>
              <input
                id="goal-cost"
                type="text"
                inputMode="decimal"
                value={monthlyCostsUgx}
                onChange={(e) => {
                  if (/^[0-9,.\s]*$/.test(e.target.value)) setMonthlyCostsUgx(e.target.value);
                }}
                className="w-full px-3 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
              <p className="text-[11px] font-mono text-[#A1A1AA]">
                ≈ {formatMoney(ugxToUsd(goalsResult.costs), 'USD')}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="goal-avg" className="text-xs text-[#A1A1AA]">
                  Average Price per Beat (UGX)
                </label>
                {stats.avgOrderUgx > 0 && (
                  <button
                    type="button"
                    onClick={() => setAvgBeatPriceUgx(String(stats.avgOrderUgx))}
                    className="text-[10px] font-mono text-[#EF4444] hover:underline"
                  >
                    Use Avg Sale
                  </button>
                )}
              </div>
              <input
                id="goal-avg"
                type="text"
                inputMode="decimal"
                value={avgBeatPriceUgx}
                onChange={(e) => {
                  if (/^[0-9,.\s]*$/.test(e.target.value)) setAvgBeatPriceUgx(e.target.value);
                }}
                className="w-full px-3 py-2.5 text-sm bg-[#0A0A0C] border border-white/10 focus:border-[#E53935] rounded-lg text-[#F4F4F6] font-mono outline-none"
              />
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-6">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#EF4444]" />
              <h3 className="font-display font-bold text-lg text-[#F4F4F6]">Target Progress</h3>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono">
                <span className="text-[#D4D4D8]">
                  Current Verified: {formatUgxRaw(goalsResult.current)}
                </span>
                <span className="text-emerald-400 font-bold">
                  {goalsResult.progressPct.toFixed(1)}%
                </span>
              </div>
              <div className="h-3.5 w-full bg-[#0A0A0C] rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-[#E53935] to-emerald-400 transition-all duration-500"
                  style={{ width: `${goalsResult.progressPct}%` }}
                />
              </div>
              <p className="text-[11px] font-mono text-[#A1A1AA]">
                Goal: {formatUgxRaw(goalsResult.goal)} (≈ {formatMoney(ugxToUsd(goalsResult.goal), 'USD')})
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#0A0A0C] border border-white/10 rounded-xl p-4 space-y-1">
                <p className="text-xs text-[#A1A1AA]">Sales to Break Even</p>
                <p className="font-mono tabular-nums font-bold text-2xl text-[#F4F4F6]">
                  {goalsResult.beatsToBreakEven} beats
                </p>
                <p className="text-[11px] font-mono text-[#A1A1AA]">
                  Covers {formatUgxRaw(goalsResult.costs)} expenses
                </p>
              </div>

              <div className="bg-[#0A0A0C] border border-white/10 rounded-xl p-4 space-y-1">
                <p className="text-xs text-[#A1A1AA]">Total Sales for Goal</p>
                <p className="font-mono tabular-nums font-bold text-2xl text-[#F4F4F6]">
                  {goalsResult.beatsForGoal} beats
                </p>
                <p className="text-[11px] font-mono text-emerald-400">
                  Profit at goal: {formatUgxRaw(goalsResult.projectedProfitAtGoal)}
                </p>
              </div>

              <div className="bg-[#0A0A0C] border border-[#E53935]/30 rounded-xl p-4 space-y-1 sm:col-span-2">
                <p className="text-xs text-[#A1A1AA]">Remaining to Hit Target</p>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-mono tabular-nums font-bold text-2xl text-[#EF4444]">
                    {formatUgxRaw(goalsResult.remainingUgx)}
                  </p>
                  <p className="font-mono text-sm text-[#D4D4D8]">
                    {goalsResult.remainingBeats === 0
                      ? 'Goal reached!'
                      : `≈ ${goalsResult.remainingBeats} more beat sale${
                          goalsResult.remainingBeats === 1 ? '' : 's'
                        }`}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. QUICK ARITHMETIC KEYPAD */}
      {mode === 'keypad' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-[#F4F4F6]">Quick Calculator</h2>
              <button
                type="button"
                onClick={() => setCalcUnit((u) => (u === 'UGX' ? 'USD' : 'UGX'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono bg-[#17171C] hover:bg-[#24242C] text-[#F4F4F6] border border-white/10 rounded-lg"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#EF4444]" />
                <span>{calcUnit} → {calcUnit === 'UGX' ? 'USD' : 'UGX'}</span>
              </button>
            </div>

            {/* Display */}
            <div className="bg-[#0A0A0C] border border-white/10 rounded-xl p-4 space-y-2">
              <input
                type="text"
                aria-label="Calculator expression"
                value={expr}
                placeholder="0"
                onChange={(e) => {
                  setKeypadError('');
                  if (/^[0-9+\-*/.%()×÷−,\s]*$/.test(e.target.value)) {
                    setExpr(e.target.value);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleKeypadPress('=');
                  }
                }}
                className="w-full text-right bg-transparent font-mono text-2xl sm:text-3xl font-bold text-[#F4F4F6] outline-none"
              />
              <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-white/[0.06]">
                <span className={keypadError ? 'text-[#EF4444]' : 'text-[#A1A1AA]'}>
                  {keypadError
                    ? keypadError
                    : livePreview !== null
                    ? `= ${livePreview.toLocaleString(undefined, { maximumFractionDigits: 4 })}`
                    : 'Type or tap keys'}
                </span>
                <span className="text-[#EF4444]">
                  {calcUnit === 'UGX'
                    ? `≈ ${formatMoney(ugxToUsd(Math.max(0, displayNumericValue)), 'USD')}`
                    : `≈ ${formatUgxRaw(usdToUgx(Math.max(0, displayNumericValue)))}`}
                </span>
              </div>
            </div>

            {/* Keypad Grid */}
            <div className="grid grid-cols-4 gap-2">
              {['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '%', '='].map(
                (key) => {
                  const isOp = ['÷', '×', '−', '+'].includes(key);
                  const isEq = key === '=';
                  const isClear = key === 'C';
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleKeypadPress(key)}
                      className={`h-12 rounded-xl font-mono text-base font-bold border transition-colors ${
                        isEq
                          ? 'bg-[#E53935] hover:bg-[#D32F2F] border-[#E53935] text-white'
                          : isOp
                          ? 'bg-[#17171C] hover:bg-[#24242C] border-white/15 text-[#EF4444]'
                          : isClear
                          ? 'bg-[#17171C] hover:bg-[#24242C] border-white/15 text-amber-300'
                          : 'bg-[#0A0A0C] hover:bg-[#17171C] border-white/10 text-[#F4F4F6]'
                      }`}
                    >
                      {key}
                    </button>
                  );
                }
              )}
            </div>

            <button
              type="button"
              onClick={() => handleKeypadPress('BACK')}
              className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-xl bg-[#17171C] hover:bg-[#24242C] border border-white/10 text-xs font-mono text-[#D4D4D8]"
            >
              <Delete className="w-4 h-4" />
              <span>Backspace</span>
            </button>
          </div>

          <div className="lg:col-span-6 bg-[#111114] border border-white/[0.08] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-[#F4F4F6]">Calculation Tape</h3>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHistory([])}
                  className="text-xs font-mono text-[#A1A1AA] hover:text-white"
                >
                  Clear Tape
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-white/10 rounded-xl text-xs text-[#A1A1AA]">
                Press = after any calculation to save it here. Tap any past result to reuse it.
              </div>
            ) : (
              <div className="space-y-2">
                {history.map((entry, idx) => (
                  <button
                    key={`${entry.expression}-${idx}`}
                    type="button"
                    onClick={() => setExpr(entry.result)}
                    className="w-full flex items-center justify-between p-3 bg-[#0A0A0C] hover:bg-[#17171C] border border-white/[0.08] rounded-xl text-left transition-colors"
                  >
                    <span className="font-mono text-xs text-[#A1A1AA] truncate pr-3">
                      {entry.expression}
                    </span>
                    <span className="font-mono text-sm font-bold text-[#F4F4F6] shrink-0">
                      = {Number(entry.result).toLocaleString(undefined, { maximumFractionDigits: 4 })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
