import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import {
  ALL_PLATFORMS,
  DEFAULT_GAME_CONFIG,
  type GameConfig,
  type MinerConfig,
  type PlatformKey,
} from '../lib/gameBible';
import { simulate30DayEconomy } from '../lib/economy';

interface EconomyTabProps {
  config: GameConfig;
  onConfigChange: (config: GameConfig) => void;
  onSaveConfig: (config: GameConfig) => Promise<void>;
}

export const EconomyTab: React.FC<EconomyTabProps> = ({
  config,
  onConfigChange,
  onSaveConfig,
}) => {
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  const sim = useMemo(() => simulate30DayEconomy(config), [config]);

  function updateGlobal<K extends keyof GameConfig['global']>(
    key: K,
    value: GameConfig['global'][K]
  ) {
    onConfigChange({
      ...config,
      global: { ...config.global, [key]: value },
    });
  }

  function updateTreasury<K extends keyof GameConfig['treasury']>(
    key: K,
    value: GameConfig['treasury'][K]
  ) {
    onConfigChange({
      ...config,
      treasury: { ...config.treasury, [key]: value },
    });
  }

  function updateMiner(index: number, patch: Partial<MinerConfig>) {
    const next = config.miners.map((m, i) => (i === index ? { ...m, ...patch } : m));
    onConfigChange({ ...config, miners: next });
  }

  function addMiner() {
    const idx = config.miners.length + 1;
    const newMiner: MinerConfig = {
      id: `custom_rig_${idx}`,
      name: `Custom Silicon Rig #${idx}`,
      tier: 2,
      costHC: 1500,
      hashrateHS: 520,
      heatPerSec: 1.3,
      powerWatts: 90,
      unlockLevel: 4,
      assetSlug: 'rig_open_frame_dual_gpu',
      description: 'Aangepaste miner-configuratie.',
    };
    onConfigChange({ ...config, miners: [...config.miners, newMiner] });
  }

  function removeMiner(index: number) {
    if (config.miners.length <= 1) return;
    onConfigChange({
      ...config,
      miners: config.miners.filter((_, i) => i !== index),
    });
  }

  function toggleShortlinkPlatform(slIndex: number, platform: PlatformKey) {
    const next = config.shortlinks.map((s, i) => {
      if (i !== slIndex) return s;
      return {
        ...s,
        platforms: { ...s.platforms, [platform]: !s.platforms[platform] },
      };
    });
    onConfigChange({ ...config, shortlinks: next });
  }

  function updateShortlinkField(
    slIndex: number,
    field: 'name' | 'rpmUsd' | 'rewardSats' | 'rewardHC' | 'dailyLimit' | 'minCompletionSeconds' | 'enabled',
    value: string | number | boolean
  ) {
    const next = config.shortlinks.map((s, i) =>
      i === slIndex ? { ...s, [field]: value } : s
    );
    onConfigChange({ ...config, shortlinks: next });
  }

  async function handleSave() {
    setSaving(true);
    setSaveNotice('');
    try {
      await onSaveConfig(config);
      setSaveNotice('Opgeslagen in workspace/shared/game_config.json');
    } catch (err: any) {
      setSaveNotice(err?.message || 'Opslaan mislukt.');
    } finally {
      setSaving(false);
    }
  }

  // SVG chart scaling for 30-day revenue vs payout
  const maxDailyUsd = Math.max(
    10,
    ...sim.days.map((d) => Math.max(d.totalRevenueUsd, d.payoutLiabilityUsd))
  );
  const chartW = 720;
  const chartH = 210;
  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const toX = (dayIdx: number) => padL + (dayIdx / 29) * innerW;
  const toY = (val: number) => padT + innerH - (val / maxDailyUsd) * innerH;

  const revPoints = sim.days.map((d, i) => `${toX(i).toFixed(1)},${toY(d.totalRevenueUsd).toFixed(1)}`).join(' ');
  const payPoints = sim.days.map((d, i) => `${toX(i).toFixed(1)},${toY(d.payoutLiabilityUsd).toFixed(1)}`).join(' ');

  const inspectedDay = hoveredDay !== null ? sim.days[hoveredDay] : sim.days[29];

  return (
    <div className="space-y-6">
      {/* Top Action Header & KPI Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Economy & Balance Designer</h2>
          <p className="text-xs text-slate-400 mt-0.5 font-mono">
            workspace/shared/game_config.json · 30-dagen Cashflow & Treasury Simulator
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {saveNotice && (
            <span className="text-xs text-emerald-300 font-mono">{saveNotice}</span>
          )}
          <button
            type="button"
            onClick={() => onConfigChange(structuredClone(DEFAULT_GAME_CONFIG))}
            className="px-3.5 py-2 rounded-md border border-slate-700 bg-[#162033] hover:bg-slate-800 text-slate-200 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Standaardwaarden</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-4 py-2 rounded-md bg-[#F7931A] hover:bg-[#EA850C] disabled:opacity-50 text-[#0B1120] font-semibold text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Opslaan...' : 'Opslaan naar game_config.json'}</span>
          </button>
        </div>
      </div>

      {/* Warning Banner (Margin / Circuit-Breaker / Store Compliance) */}
      {sim.warnings.length > 0 ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/50 bg-amber-950/35 p-4 space-y-1.5"
        >
          <div className="flex items-center gap-2 text-amber-300 text-xs font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Winstmarge- & Compliance-waarschuwing ({sim.warnings.length})</span>
          </div>
          <ul className="space-y-1 text-xs text-amber-100/90 pl-6 list-disc">
            {sim.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-lg border border-emerald-800/50 bg-emerald-950/25 px-4 py-3 flex items-center gap-2 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Gezonde 30-dagen balans: winstmarge ({sim.profitMarginPct.toFixed(1)}%) boven doelgrens ({config.global.minTargetProfitMarginPct}%) · App Store & Play Store shortlink-compliance actief.
          </span>
        </div>
      )}

      {/* 5-Column Financial KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: '30d Totale Omzet',
            value: `$${sim.totalRevenue30dUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            sub: `Ads + Shortlinks + Sponsors`,
            tone: 'text-white',
          },
          {
            label: '30d Sats Uitbetalingen',
            value: `$${sim.totalPayout30dUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            sub: `${sim.payoutRatioPct.toFixed(1)}% payout ratio`,
            tone: sim.circuitBreakerTriggered ? 'text-rose-400' : 'text-amber-300',
          },
          {
            label: '30d Netto Winst',
            value: `${sim.totalNetProfit30dUsd >= 0 ? '+' : '-'}$${Math.abs(sim.totalNetProfit30dUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            sub: `Cumulatief dag 30`,
            tone: sim.totalNetProfit30dUsd >= 0 ? 'text-emerald-400' : 'text-rose-400',
          },
          {
            label: 'Winstmarge',
            value: `${sim.profitMarginPct.toFixed(1)}%`,
            sub: `Doel: ≥ ${config.global.minTargetProfitMarginPct}%`,
            tone:
              sim.profitMarginPct >= config.global.minTargetProfitMarginPct
                ? 'text-[#06B6D4]'
                : 'text-amber-400',
          },
          {
            label: 'Dagelijks Sats Budget',
            value: `${sim.dailySatsBudget.toLocaleString()} Sats`,
            sub: `${sim.avgSatsPerUserPerDay} Sats / DAU / dag`,
            tone: 'text-slate-100',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-[#0F172A] border border-slate-800 rounded-lg px-4 py-3.5"
          >
            <div className="text-xs text-slate-400">{kpi.label}</div>
            <div className={`text-xl font-semibold font-mono tabular-nums mt-1 ${kpi.tone}`}>
              {kpi.value}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
              {kpi.sub}
            </div>
          </div>
        ))}
      </div>

      {/* 30-Day Cashflow Chart + Global & Treasury Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-6 items-start">
        <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">30-Dagen Cashflow Projectie</h3>
              <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                Dag {inspectedDay.day}: {inspectedDay.activeUsers.toLocaleString()} DAU · Omzet ${inspectedDay.totalRevenueUsd.toFixed(2)} · Payout ${inspectedDay.payoutLiabilityUsd.toFixed(2)} · Netto ${inspectedDay.netCashflowUsd.toFixed(2)}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#06B6D4] inline-block" />
                Dagomzet (USD)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#F7931A] inline-block" />
                Uitbetaling (USD)
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full h-56"
              role="img"
              aria-label="30-dagen omzet versus uitbetalingsgrafiek"
            >
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                const y = padT + innerH * frac;
                const val = maxDailyUsd * (1 - frac);
                return (
                  <g key={frac}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={chartW - padR}
                      y2={y}
                      stroke="#1E293B"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      ${Math.round(val)}
                    </text>
                  </g>
                );
              })}

              {/* Revenue polyline */}
              <polyline
                fill="none"
                stroke="#06B6D4"
                strokeWidth="2.5"
                points={revPoints}
              />

              {/* Payout polyline */}
              <polyline
                fill="none"
                stroke="#F7931A"
                strokeWidth="2.5"
                strokeDasharray="5 3"
                points={payPoints}
              />

              {/* Interactive day hover zones */}
              {sim.days.map((d, i) => {
                const x = toX(i);
                return (
                  <g key={d.day}>
                    <rect
                      x={x - innerW / 60}
                      y={padT}
                      width={innerW / 30}
                      height={innerH}
                      fill="transparent"
                      onMouseEnter={() => setHoveredDay(i)}
                      onMouseLeave={() => setHoveredDay(null)}
                    />
                    {(d.day === 1 || d.day % 5 === 0) && (
                      <text
                        x={x}
                        y={chartH - 8}
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        D{d.day}
                      </text>
                    )}
                    {hoveredDay === i && (
                      <>
                        <line
                          x1={x}
                          y1={padT}
                          x2={x}
                          y2={padT + innerH}
                          stroke="#334155"
                          strokeWidth="1"
                        />
                        <circle cx={x} cy={toY(d.totalRevenueUsd)} r="4" fill="#06B6D4" />
                        <circle cx={x} cy={toY(d.payoutLiabilityUsd)} r="4" fill="#F7931A" />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Global Variables + Lightning Treasury */}
        <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Globale Economie & Lightning Treasury</h3>
          <div className="grid grid-cols-2 gap-3 text-xs">
            {[
              { label: 'BTC Prijs (USD)', key: 'btcPriceUsd', step: 1000 },
              { label: 'Start DAU (Spelers)', key: 'dau', step: 250 },
              { label: 'Rewarded Ad CPM ($)', key: 'adCpmUsd', step: 0.5 },
              { label: 'Ads / Speler / Dag', key: 'rewardedAdsPerDauPerDay', step: 0.1 },
              { label: 'Sponsor Omzet ($/mnd)', key: 'sponsorMonthlyUsd', step: 100 },
              { label: 'Shortlink Conv. (%)', key: 'shortlinkCompletionRatePct', step: 1 },
              { label: 'Golden Block (Sats)', key: 'goldenBlockRewardSats', step: 5 },
              { label: 'Doel Winstmarge (%)', key: 'minTargetProfitMarginPct', step: 5 },
            ].map((field) => (
              <div key={field.key}>
                <label
                  htmlFor={`econ-${field.key}`}
                  className="block text-slate-400 mb-1"
                >
                  {field.label}
                </label>
                <input
                  id={`econ-${field.key}`}
                  type="number"
                  step={field.step}
                  value={config.global[field.key as keyof GameConfig['global']]}
                  onChange={(e) =>
                    updateGlobal(
                      field.key as keyof GameConfig['global'],
                      Number(e.target.value)
                    )
                  }
                  className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 font-mono text-slate-100 tabular-nums"
                />
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-800 grid grid-cols-2 gap-3 text-xs">
            <div>
              <label htmlFor="ln-provider" className="block text-slate-400 mb-1">
                Lightning API Provider
              </label>
              <select
                id="ln-provider"
                value={config.treasury.lightningProvider}
                onChange={(e) =>
                  updateTreasury(
                    'lightningProvider',
                    e.target.value as GameConfig['treasury']['lightningProvider']
                  )
                }
                className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 text-slate-100"
              >
                <option value="ZBD">ZBD (Non-Custodial API)</option>
                <option value="Blink">Blink Lightning API</option>
                <option value="LNbits">LNbits Self-Hosted</option>
              </select>
            </div>
            <div>
              <label htmlFor="ln-auto" className="block text-slate-400 mb-1">
                Auto-Approve Max (Sats)
              </label>
              <input
                id="ln-auto"
                type="number"
                step={500}
                value={config.treasury.autoApproveMaxSats}
                onChange={(e) => updateTreasury('autoApproveMaxSats', Number(e.target.value))}
                className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 font-mono text-slate-100 tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ln-cb" className="block text-slate-400 mb-1">
                Circuit-Breaker Payout (%)
              </label>
              <input
                id="ln-cb"
                type="number"
                step={5}
                value={config.treasury.circuitBreakerPayoutRatioPct}
                onChange={(e) =>
                  updateTreasury('circuitBreakerPayoutRatioPct', Number(e.target.value))
                }
                className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 font-mono text-slate-100 tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ln-daily" className="block text-slate-400 mb-1">
                Hot Wallet Daglimiet (Sats)
              </label>
              <input
                id="ln-daily"
                type="number"
                step={50000}
                value={config.treasury.dailyHotWalletLimitSats}
                onChange={(e) =>
                  updateTreasury('dailyHotWalletLimitSats', Number(e.target.value))
                }
                className="w-full bg-[#0B1120] border border-slate-700 rounded-md px-2.5 py-1.5 font-mono text-slate-100 tabular-nums"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Miners Hardware Catalog Table */}
      <section className="bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Miner Hardware Catalogus</h3>
            <p className="text-xs text-slate-400">Balans voor HashCredits kosten, hashrate, warmte-opbouw en stroomverbruik</p>
          </div>
          <button
            type="button"
            onClick={addMiner}
            className="px-3 py-1.5 rounded-md border border-slate-700 bg-[#162033] hover:bg-slate-800 text-xs text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Miner toevoegen</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0B1120] text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-2.5 font-medium">Naam</th>
                <th className="px-3 py-2.5 font-medium text-right">Prijs (HC)</th>
                <th className="px-3 py-2.5 font-medium text-right">Hashrate (H/s)</th>
                <th className="px-3 py-2.5 font-medium text-right">Hitte (°C/s)</th>
                <th className="px-3 py-2.5 font-medium text-right">Stroom (W)</th>
                <th className="px-3 py-2.5 font-medium text-right">Unlock Lvl</th>
                <th className="px-3 py-2.5 font-medium">Asset Slug</th>
                <th className="px-3 py-2.5 text-right">Actie</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {config.miners.map((miner, idx) => (
                <tr key={miner.id} className="hover:bg-slate-800/30">
                  <td className="px-4 py-2">
                    <input
                      aria-label={`Miner naam ${miner.id}`}
                      type="text"
                      value={miner.name}
                      onChange={(e) => updateMiner(idx, { name: e.target.value })}
                      className="bg-transparent border border-slate-800 focus:border-[#06B6D4] rounded px-2 py-1 text-slate-100 w-52"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      aria-label={`Prijs HC ${miner.id}`}
                      type="number"
                      value={miner.costHC}
                      onChange={(e) => updateMiner(idx, { costHC: Number(e.target.value) })}
                      className="bg-[#0B1120] border border-slate-800 rounded px-2 py-1 text-right font-mono tabular-nums w-24 text-slate-100"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      aria-label={`Hashrate ${miner.id}`}
                      type="number"
                      value={miner.hashrateHS}
                      onChange={(e) => updateMiner(idx, { hashrateHS: Number(e.target.value) })}
                      className="bg-[#0B1120] border border-slate-800 rounded px-2 py-1 text-right font-mono tabular-nums w-24 text-[#06B6D4]"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      aria-label={`Hitte ${miner.id}`}
                      type="number"
                      step={0.1}
                      value={miner.heatPerSec}
                      onChange={(e) => updateMiner(idx, { heatPerSec: Number(e.target.value) })}
                      className="bg-[#0B1120] border border-slate-800 rounded px-2 py-1 text-right font-mono tabular-nums w-20 text-amber-300"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      aria-label={`Stroom ${miner.id}`}
                      type="number"
                      value={miner.powerWatts}
                      onChange={(e) => updateMiner(idx, { powerWatts: Number(e.target.value) })}
                      className="bg-[#0B1120] border border-slate-800 rounded px-2 py-1 text-right font-mono tabular-nums w-20 text-slate-200"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <input
                      aria-label={`Unlock level ${miner.id}`}
                      type="number"
                      min={1}
                      value={miner.unlockLevel}
                      onChange={(e) => updateMiner(idx, { unlockLevel: Number(e.target.value) })}
                      className="bg-[#0B1120] border border-slate-800 rounded px-2 py-1 text-right font-mono tabular-nums w-16 text-slate-200"
                    />
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-400">{miner.assetSlug}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      aria-label={`Verwijder ${miner.name}`}
                      onClick={() => removeMiner(idx)}
                      className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Shortlinks & Store-Safe Platform Switches */}
      <section className="bg-[#0F172A] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-white">
            Shortlinks (&ldquo;Encrypted Data Routing&rdquo;) & Store-Safe Platform Switches
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Conform Apple 3.1.5(v) & Google Play standaard uit op App Store / Play Store, actief op Web Portal, macOS .dmg en Android APK.
          </p>
        </div>

        <div className="divide-y divide-slate-800">
          {config.shortlinks.map((sl, idx) => (
            <div key={sl.id} className="p-4 space-y-3">
              <div className="grid grid-cols-2 md:grid-cols-6 gap-3 items-end text-xs">
                <div className="col-span-2 md:col-span-1">
                  <label className="block text-slate-400 mb-1">Provider</label>
                  <input
                    aria-label={`Shortlink naam ${sl.id}`}
                    type="text"
                    value={sl.name}
                    onChange={(e) => updateShortlinkField(idx, 'name', e.target.value)}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">RPM ($)</label>
                  <input
                    aria-label={`RPM ${sl.id}`}
                    type="number"
                    step={0.5}
                    value={sl.rpmUsd}
                    onChange={(e) => updateShortlinkField(idx, 'rpmUsd', Number(e.target.value))}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Beloning Sats</label>
                  <input
                    aria-label={`Reward Sats ${sl.id}`}
                    type="number"
                    value={sl.rewardSats}
                    onChange={(e) => updateShortlinkField(idx, 'rewardSats', Number(e.target.value))}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums text-[#F7931A]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Beloning HC</label>
                  <input
                    aria-label={`Reward HC ${sl.id}`}
                    type="number"
                    value={sl.rewardHC}
                    onChange={(e) => updateShortlinkField(idx, 'rewardHC', Number(e.target.value))}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums text-[#06B6D4]"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Min Tijd (sec)</label>
                  <input
                    aria-label={`Min completion seconds ${sl.id}`}
                    type="number"
                    value={sl.minCompletionSeconds}
                    onChange={(e) =>
                      updateShortlinkField(idx, 'minCompletionSeconds', Number(e.target.value))
                    }
                    className="w-full bg-[#0B1120] border border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Daglimiet</label>
                  <input
                    aria-label={`Daily limit ${sl.id}`}
                    type="number"
                    value={sl.dailyLimit}
                    onChange={(e) => updateShortlinkField(idx, 'dailyLimit', Number(e.target.value))}
                    className="w-full bg-[#0B1120] border border-slate-700 rounded px-2 py-1.5 font-mono tabular-nums text-slate-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-400 mr-1">Platform Switch:</span>
                {ALL_PLATFORMS.map((p) => {
                  const active = Boolean(sl.platforms[p.key]);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => toggleShortlinkPlatform(idx, p.key)}
                      className={`px-2.5 py-1 rounded text-xs font-mono transition-colors border whitespace-nowrap shrink-0 ${
                        active
                          ? p.storeSafeDefault
                            ? 'bg-[#06B6D4]/15 border-[#06B6D4]/60 text-[#67E8F9]'
                            : 'bg-amber-950/60 border-amber-500/70 text-amber-300'
                          : 'bg-[#0B1120] border-slate-800 text-slate-500 hover:text-slate-300'
                      }`}
                    >
                      {p.key}: {active ? 'AAN' : 'UIT'}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
