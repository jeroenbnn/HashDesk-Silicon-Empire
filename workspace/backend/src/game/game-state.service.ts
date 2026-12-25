import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

interface TierConfig {
  name: string;
  maxSlots: number;
  powerCapWatts: number;
  ambientHeatPerSec: number;
  upgradeCostHC: number;
}

const DATACENTER_TIERS: Record<number, TierConfig> = {
  1: { name: 'Attic HQ', maxSlots: 4, powerCapWatts: 100, ambientHeatPerSec: 0.5, upgradeCostHC: 0 },
  2: { name: 'Attic HQ II', maxSlots: 4, powerCapWatts: 150, ambientHeatPerSec: 0.4, upgradeCostHC: 500 },
  3: { name: 'Attic HQ III', maxSlots: 4, powerCapWatts: 220, ambientHeatPerSec: 0.3, upgradeCostHC: 1200 },
  4: { name: 'Underground Bunker', maxSlots: 8, powerCapWatts: 500, ambientHeatPerSec: 0.1, upgradeCostHC: 2800 },
  5: { name: 'Underground Bunker II', maxSlots: 8, powerCapWatts: 750, ambientHeatPerSec: 0.05, upgradeCostHC: 6000 },
  6: { name: 'Underground Bunker III', maxSlots: 8, powerCapWatts: 1000, ambientHeatPerSec: 0, upgradeCostHC: 11000 },
  7: { name: 'Lunar Glass-Dome', maxSlots: 12, powerCapWatts: 2000, ambientHeatPerSec: 0, upgradeCostHC: 22000 },
};

@Injectable()
export class GameStateService {
  constructor(private readonly prisma: PrismaService) {}

  private getTier(level: number): TierConfig {
    if (level >= 7) return DATACENTER_TIERS[7];
    return DATACENTER_TIERS[level] ?? DATACENTER_TIERS[1];
  }

  async getState(userId: string) {
    const state = await this.prisma.datacenterState.findUnique({
      where: { userId },
      include: { user: { include: { rigs: { include: { miner: true } } } } },
    });
    if (!state) throw new NotFoundException('Datacenter state not found');

    const tier = this.getTier(state.level);
    const isBoosted = Boolean(state.boostUntil && state.boostUntil.getTime() > Date.now());
    const rawHashrate = state.user.rigs.reduce((sum, r) => sum + r.miner.hashrateHS * r.quantity, 0);
    const heatLoad = state.user.rigs.reduce((sum, r) => sum + r.miner.heatPerSec * r.quantity, 0);
    const throttleFactor = state.tempC >= 90 ? 0.4 : 1;
    const effectiveHashrate = Math.round(rawHashrate * throttleFactor * (isBoosted ? 2 : 1));

    return {
      level: state.level,
      tierName: tier.name,
      maxSlots: tier.maxSlots,
      powerCapWatts: tier.powerCapWatts,
      tempC: state.tempC,
      coolingPower: state.coolingPower,
      heatLoadPerSec: Number((heatLoad + tier.ambientHeatPerSec).toFixed(2)),
      hcBalance: state.hcBalance,
      satBalance: state.satBalance,
      effectiveHashrateHS: effectiveHashrate,
      isThrottled: state.tempC >= 90,
      isBoosted,
      boostUntil: state.boostUntil,
      offlineCapHours: state.offlineCapHours,
      lastIdleSync: state.lastIdleSync,
      rigs: state.user.rigs.map((r) => ({
        minerId: r.minerId,
        name: r.miner.name,
        quantity: r.quantity,
        hashrateHS: r.miner.hashrateHS,
        heatPerSec: r.miner.heatPerSec,
      })),
    };
  }

  async syncIdle(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const state = await tx.datacenterState.findUnique({
        where: { userId },
        include: { user: { include: { rigs: { include: { miner: true } } } } },
      });
      if (!state) throw new NotFoundException('Datacenter state not found');

      const now = new Date();
      const elapsedSec = Math.max(0, Math.floor((now.getTime() - state.lastIdleSync.getTime()) / 1000));
      const capHours = Math.min(Math.max(state.offlineCapHours || 4, 4), 8);
      const effectiveSec = Math.min(elapsedSec, capHours * 3600);

      const tier = this.getTier(state.level);
      const rawHashrate = state.user.rigs.reduce((sum, r) => sum + r.miner.hashrateHS * r.quantity, 0);
      const heatLoad = state.user.rigs.reduce((sum, r) => sum + r.miner.heatPerSec * r.quantity, 0);
      const netHeatPerSec = heatLoad + tier.ambientHeatPerSec - state.coolingPower;
      const nextTemp = Math.min(100, Math.max(24, Number((state.tempC + netHeatPerSec * Math.min(elapsedSec, 60)).toFixed(2))));

      const canEarnOffline = state.tempC < 90 && effectiveSec > 0;
      const isBoosted = Boolean(state.boostUntil && state.boostUntil.getTime() > now.getTime());
      const earnedHC = canEarnOffline ? Math.floor((rawHashrate * effectiveSec * (isBoosted ? 2 : 1)) / 100) : 0;

      await tx.datacenterState.update({
        where: { userId },
        data: {
          tempC: nextTemp,
          hcBalance: { increment: earnedHC },
          lastIdleSync: now,
        },
      });

      return { earnedHC, elapsedSec: effectiveSec, capHours, tempC: nextTemp, throttled: nextTemp >= 90 };
    });
  }

  async buyRig(userId: string, minerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const [state, miner, currentRigs] = await Promise.all([
        tx.datacenterState.findUnique({ where: { userId } }),
        tx.minerCatalog.findUnique({ where: { id: minerId } }),
        tx.userRig.findMany({ where: { userId } }),
      ]);
      if (!state) throw new NotFoundException('Datacenter state not found');
      if (!miner) throw new NotFoundException('Miner not found');

      const tier = this.getTier(state.level);
      const totalSlotsUsed = currentRigs.reduce((sum, r) => sum + r.quantity, 0);
      if (totalSlotsUsed >= tier.maxSlots) {
        throw new BadRequestException('No rack slots available; upgrade datacenter first');
      }
      if (state.hcBalance < miner.costHC) {
        throw new BadRequestException('Insufficient HashCredits');
      }

      await tx.datacenterState.update({
        where: { userId },
        data: { hcBalance: { decrement: miner.costHC } },
      });

      const rig = await tx.userRig.upsert({
        where: { userId_minerId: { userId, minerId } },
        update: { quantity: { increment: 1 } },
        create: { userId, minerId, quantity: 1 },
      });

      return { rig, hcSpent: miner.costHC, newBalanceHC: state.hcBalance - miner.costHC };
    });
  }

  async upgradeDatacenter(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const state = await tx.datacenterState.findUnique({ where: { userId } });
      if (!state) throw new NotFoundException('Datacenter state not found');

      const nextLevel = state.level + 1;
      const nextTier = this.getTier(nextLevel);
      if (nextLevel > 7) {
        throw new BadRequestException('Maximum datacenter tier reached');
      }
      if (state.hcBalance < nextTier.upgradeCostHC) {
        throw new BadRequestException('Insufficient HashCredits for upgrade');
      }

      const updated = await tx.datacenterState.update({
        where: { userId },
        data: {
          level: nextLevel,
          powerCapWatts: nextTier.powerCapWatts,
          hcBalance: { decrement: nextTier.upgradeCostHC },
        },
      });

      return { level: updated.level, tierName: nextTier.name, maxSlots: nextTier.maxSlots, hcBalance: updated.hcBalance };
    });
  }

  async activeCool(userId: string) {
    const state = await this.prisma.datacenterState.findUnique({ where: { userId } });
    if (!state) throw new NotFoundException('Datacenter state not found');

    const nextTemp = Math.max(24, Number((state.tempC - 20).toFixed(2)));
    await this.prisma.datacenterState.update({
      where: { userId },
      data: { tempC: nextTemp },
    });
    return { tempC: nextTemp, cooledByC: 20 };
  }
}
