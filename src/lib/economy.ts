import type { GameConfig, PlatformKey } from './gameBible';

export interface DailyProjection {
  day: number;
  activeUsers: number;
  adRevenueUsd: number;
  shortlinkRevenueUsd: number;
  sponsorRevenueUsd: number;
  totalRevenueUsd: number;
  satsDistributed: number;
  payoutLiabilityUsd: number;
  netCashflowUsd: number;
  cumulativeProfitUsd: number;
}

export interface EconomySimulationResult {
  days: DailyProjection[];
  totalRevenue30dUsd: number;
  totalPayout30dUsd: number;
  totalNetProfit30dUsd: number;
  profitMarginPct: number;
  payoutRatioPct: number;
  dailySatsBudget: number;
  avgSatsPerUserPerDay: number;
  warnings: string[];
  circuitBreakerTriggered: boolean;
}

export function satsToUsd(sats: number, btcPriceUsd: number): number {
  return (sats / 100_000_000) * btcPriceUsd;
}

export function usdToSats(usd: number, btcPriceUsd: number): number {
  if (btcPriceUsd <= 0) return 0;
  return Math.round((usd / btcPriceUsd) * 100_000_000);
}

export function getActiveShortlinksForPlatform(
  config: GameConfig,
  platform: PlatformKey
) {
  return config.shortlinks.filter((s) => s.enabled && Boolean(s.platforms[platform]));
}

export function simulate30DayEconomy(config: GameConfig): EconomySimulationResult {
  const { global, shortlinks, treasury } = config;
  const days: DailyProjection[] = [];

  const activeShortlinks = shortlinks.filter((s) => s.enabled);
  const avgShortlinkRpm =
    activeShortlinks.length > 0
      ? activeShortlinks.reduce((sum, s) => sum + s.rpmUsd, 0) / activeShortlinks.length
      : 0;
  const totalShortlinkSatsPotential = activeShortlinks.reduce(
    (sum, s) => sum + s.rewardSats * Math.min(s.dailyLimit, 2),
    0
  );

  let cumulativeProfitUsd = 0;
  let totalRevenue30dUsd = 0;
  let totalPayout30dUsd = 0;
  let totalSats30d = 0;

  // Assume mild 1.2% compounding DAU organic curve over 30 days
  for (let day = 1; day <= 30; day++) {
    const growthFactor = 1 + ((day - 1) / 29) * 0.28;
    const activeUsers = Math.round(global.dau * growthFactor);

    // Revenue streams
    const adImpressions = activeUsers * global.rewardedAdsPerDauPerDay;
    const adRevenueUsd = (adImpressions / 1000) * global.adCpmUsd;

    // Only ~45% of users are on Web / macOS DMG / Android APK where shortlinks are active
    const eligibleShortlinkUsers = activeUsers * 0.45;
    const shortlinkCompletions =
      eligibleShortlinkUsers * (global.shortlinkCompletionRatePct / 100) * Math.max(1, activeShortlinks.length * 0.65);
    const shortlinkRevenueUsd = (shortlinkCompletions / 1000) * avgShortlinkRpm;

    const sponsorRevenueUsd = global.sponsorMonthlyUsd / 30;
    const totalRevenueUsd = adRevenueUsd + shortlinkRevenueUsd + sponsorRevenueUsd;

    // Payout liabilities (Golden blocks + Shortlink sats + Weekly leaderboard amortized daily)
    const goldenBlocksPerUser = (global.goldenBlockChancePct / 100) * 0.45;
    const goldenBlockSats = activeUsers * goldenBlocksPerUser * global.goldenBlockRewardSats;
    const shortlinkSats =
      eligibleShortlinkUsers * (global.shortlinkCompletionRatePct / 100) * (totalShortlinkSatsPotential * 0.45);
    const leaderboardDailySats = global.weeklyLeaderboardPotSats / 7;

    const satsDistributed = Math.round(goldenBlockSats + shortlinkSats + leaderboardDailySats);
    const rawPayoutUsd = satsToUsd(satsDistributed, global.btcPriceUsd);
    const payoutLiabilityUsd = rawPayoutUsd * (1 + treasury.feeReservePct / 100);

    const netCashflowUsd = totalRevenueUsd - payoutLiabilityUsd;
    cumulativeProfitUsd += netCashflowUsd;
    totalRevenue30dUsd += totalRevenueUsd;
    totalPayout30dUsd += payoutLiabilityUsd;
    totalSats30d += satsDistributed;

    days.push({
      day,
      activeUsers,
      adRevenueUsd: round2(adRevenueUsd),
      shortlinkRevenueUsd: round2(shortlinkRevenueUsd),
      sponsorRevenueUsd: round2(sponsorRevenueUsd),
      totalRevenueUsd: round2(totalRevenueUsd),
      satsDistributed,
      payoutLiabilityUsd: round2(payoutLiabilityUsd),
      netCashflowUsd: round2(netCashflowUsd),
      cumulativeProfitUsd: round2(cumulativeProfitUsd),
    });
  }

  const totalNetProfit30dUsd = round2(totalRevenue30dUsd - totalPayout30dUsd);
  const profitMarginPct =
    totalRevenue30dUsd > 0 ? round2((totalNetProfit30dUsd / totalRevenue30dUsd) * 100) : 0;
  const payoutRatioPct =
    totalRevenue30dUsd > 0 ? round2((totalPayout30dUsd / totalRevenue30dUsd) * 100) : 0;
  const dailySatsBudget = Math.round(totalSats30d / 30);
  const avgSatsPerUserPerDay =
    global.dau > 0 ? round2(dailySatsBudget / global.dau) : 0;

  const warnings: string[] = [];
  const circuitBreakerTriggered = payoutRatioPct >= treasury.circuitBreakerPayoutRatioPct;

  if (totalNetProfit30dUsd < 0) {
    warnings.push(
      `Negatieve cashflow: 30-dagen nettoresultaat is -$${Math.abs(totalNetProfit30dUsd).toFixed(2)}. Verlaag Sats-beloningen of verhoog Ad CPM.`
    );
  } else if (profitMarginPct < global.minTargetProfitMarginPct) {
    warnings.push(
      `Winstmarge (${profitMarginPct.toFixed(1)}%) ligt onder de doelgrens van ${global.minTargetProfitMarginPct}%.`
    );
  }

  if (circuitBreakerTriggered) {
    warnings.push(
      `Treasury Circuit-Breaker geactiveerd: uitbetalingsratio (${payoutRatioPct.toFixed(1)}%) overschrijdt de limiet van ${treasury.circuitBreakerPayoutRatioPct}%.`
    );
  }

  if (dailySatsBudget > treasury.dailyHotWalletLimitSats) {
    warnings.push(
      `Dagelijkse Sats-distributie (${dailySatsBudget.toLocaleString()} Sats) overschrijdt hot-wallet limiet (${treasury.dailyHotWalletLimitSats.toLocaleString()} Sats).`
    );
  }

  // Compliance check: warn if any store platform has shortlinks enabled
  const storeViolations = shortlinks.filter(
    (s) =>
      s.enabled &&
      (s.platforms.ios || s.platforms.ipados || s.platforms.macos_store || s.platforms.android_play)
  );
  if (storeViolations.length > 0) {
    warnings.push(
      `Store Compliance waarschuwing: ${storeViolations.length} shortlink provider(s) staan aan op App Store / Play Store. Schakel deze uit voor Apple 3.1.5(v) & Google Play compliance.`
    );
  }

  return {
    days,
    totalRevenue30dUsd: round2(totalRevenue30dUsd),
    totalPayout30dUsd: round2(totalPayout30dUsd),
    totalNetProfit30dUsd,
    profitMarginPct,
    payoutRatioPct,
    dailySatsBudget,
    avgSatsPerUserPerDay,
    warnings,
    circuitBreakerTriggered,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
