import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Download,
  Flame,
  Globe,
  Laptop,
  Link2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Snowflake,
  Square,
  Tablet,
  Terminal,
  Zap,
} from 'lucide-react';
import type { GameConfig, PlatformKey } from '../lib/gameBible';
import { getEnvironmentSlugForTier } from '../lib/assetVault';
import { getActiveShortlinksForPlatform } from '../lib/economy';
import {
  DATACENTER_TIERS,
  applyActiveCool,
  checkCircuitSolved,
  createInitialCircuitPuzzle,
  evaluateHashBreakerHit,
  getTierForLevel,
  stepThermalAndHashrate,
  validateShortlinkCallback,
  type CircuitTile,
  type PlacedRig,
  type ShortlinkSessionRecord,
} from '../lib/sandboxEngine';
import { drawProceduralAssetFrame } from '../lib/proceduralSprites';
import type { ManifestAssetData } from './AssetStudioTab';

interface SandboxBuildTabProps {
  config: GameConfig;
  manifest: ManifestAssetData | null;
  onOpenMacOsDownload?: () => void;
}

interface ViewportProfile {
  id: string;
  label: string;
  platformKey: PlatformKey;
  widthClass: string;
  isMacDesktop?: boolean;
  isIpadSplit?: boolean;
}

const VIEWPORTS: ViewportProfile[] = [
  {
    id: 'macos_desktop',
    label: 'macOS Desktop (+ Menu Bar)',
    platformKey: 'macos_dmg',
    widthClass: 'w-full',
    isMacDesktop: true,
  },
  {
    id: 'iphone_portrait',
    label: 'iPhone Portrait',
    platformKey: 'ios',
    widthClass: 'max-w-[390px] mx-auto',
  },
  {
    id: 'ipad_split',
    label: 'iPad Split-View',
    platformKey: 'ipados',
    widthClass: 'w-full',
    isIpadSplit: true,
  },
  {
    id: 'android_play',
    label: 'Android Play',
    platformKey: 'android_play',
    widthClass: 'max-w-[412px] mx-auto',
  },
  {
    id: 'web_portal',
    label: 'Web Portal',
    platformKey: 'web',
    widthClass: 'w-full',
  },
];

const BUILD_BUTTONS = [
  { key: 'check_env', label: 'check_env' },
  { key: 'flutter_create', label: 'flutter_create' },
  { key: 'flutter_pub_get', label: 'flutter_pub_get' },
  { key: 'flutter_build_macos', label: 'flutter_build_macos' },
  { key: 'backend_install', label: 'backend_install' },
  { key: 'admin_install', label: 'admin_install' },
];

export const SandboxBuildTab: React.FC<SandboxBuildTabProps> = ({
  config,
  manifest,
  onOpenMacOsDownload,
}) => {
  const [viewportId, setViewportId] = useState<string>('macos_desktop');
  const activeViewport = VIEWPORTS.find((v) => v.id === viewportId) || VIEWPORTS[0];

  // Playable Sandbox state
  const [playerLevel, setPlayerLevel] = useState<number>(1);
  const [hcBalance, setHcBalance] = useState<number>(450);
  const [satBalance, setSatBalance] = useState<number>(120);
  const [tempC, setTempC] = useState<number>(48);
  const [coolingLevel, setCoolingLevel] = useState<number>(1);
  const [coolCooldown, setCoolCooldown] = useState<number>(0);
  const [blockProgress, setBlockProgress] = useState<number>(68);
  const [overclockSec, setOverclockSec] = useState<number>(0);
  const [ln2AdBoostSec, setLn2AdBoostSec] = useState<number>(0);
  const [cryoFlashTicks, setCryoFlashTicks] = useState<number>(0);
  const [rigs, setRigs] = useState<PlacedRig[]>([
    { uid: 'rig-start-1', minerId: 'heater_gen', slotIndex: 0 },
    { uid: 'rig-start-2', minerId: 'heater_gen', slotIndex: 1 },
  ]);
  const [droneVisible, setDroneVisible] = useState<boolean>(true);
  const [eventLog, setEventLog] = useState<string[]>([
    'Datacenter opgestart in Zolderkamer HQ (100% simulatie, geen on-device mining).',
  ]);

  // Mini-Game 1: Hash Breaker
  const [hashBreakerOpen, setHashBreakerOpen] = useState<boolean>(false);
  const [breakerPos, setBreakerPos] = useState<number>(10);
  const breakerDirRef = useRef<number>(1);

  // Mini-Game 2: Circuit Overclock (3x3 PCB)
  const [circuitOpen, setCircuitOpen] = useState<boolean>(false);
  const [circuitTiles, setCircuitTiles] = useState<CircuitTile[]>(createInitialCircuitPuzzle);
  const [circuitTimer, setCircuitTimer] = useState<number>(20);

  // Shortlink Anti-Cheat tester
  const [activeSession, setActiveSession] = useState<ShortlinkSessionRecord | null>(null);
  const [sessionElapsedSec, setSessionElapsedSec] = useState<number>(0);
  const [shortlinkMsg, setShortlinkMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Build Runner Streaming Console
  const [consoleLog, setConsoleLog] = useState<string>(
    'Build Runner gereed (strikt whitelisted zonder shell: true).\nKlik op "check_env" om Node, Flutter, Xcode en Docker te verifiëren.\n'
  );
  const [runningCmd, setRunningCmd] = useState<string>('');
  const [pipelineRunning, setPipelineRunning] = useState<boolean>(false);
  const pipelineCancelRef = useRef<boolean>(false);
  const activeEventSourceRef = useRef<EventSource | null>(null);
  const consolePreRef = useRef<HTMLPreElement | null>(null);

  // Loaded sprite sheets & static images cache from workspace manifest + IndexedDB vault
  const loadedSheetsRef = useRef<
    Record<string, { img: HTMLImageElement; frameCount: number; fps: number }>
  >({});
  const loadedImagesRef = useRef<Record<string, HTMLImageElement>>({});
  const [loadedAssetsVersion, setLoadedAssetsVersion] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const minersById = useMemo(
    () => Object.fromEntries(config.miners.map((m) => [m.id, m])),
    [config.miners]
  );

  const tier = getTierForLevel(playerLevel);
  const overclockMultiplier =
    (overclockSec > 0 ? 1.5 : 1) * (ln2AdBoostSec > 0 ? 2.0 : 1);

  const currentTelemetry = useMemo(
    () =>
      stepThermalAndHashrate({
        currentTempC: tempC,
        rigs,
        minersById,
        tier,
        coolingLevel,
        baseCoolingPower: config.global.baseCoolingPowerPerSec,
        overclockMultiplier,
        dtSec: 0,
      }),
    [tempC, rigs, minersById, tier, coolingLevel, config.global.baseCoolingPowerPerSec, overclockMultiplier]
  );

  function pushLog(msg: string) {
    setEventLog((prev) => [msg, ...prev].slice(0, 6));
  }

  // Preload ALL saved animated sprite sheets AND static images from manifest + IndexedDB vault
  useEffect(() => {
    if (!manifest) return;
    for (const anim of manifest.animations) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loadedSheetsRef.current[anim.name] = {
          img,
          frameCount: anim.atlas.frameCount,
          fps: anim.atlas.fps,
        };
        setLoadedAssetsVersion((v) => v + 1);
      };
      img.src = anim.inlineDataUrl || `${anim.sheetUrl}?t=${encodeURIComponent(manifest.updatedAt)}`;
    }
    for (const staticImg of manifest.images) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loadedImagesRef.current[staticImg.name] = img;
        setLoadedAssetsVersion((v) => v + 1);
      };
      img.src = staticImg.inlineDataUrl || `${staticImg.url}?t=${encodeURIComponent(manifest.updatedAt)}`;
    }
  }, [manifest]);

  // 1-second simulation tick (thermal, HC income, block progress, cooldowns, drone)
  const simStateRef = useRef({
    rigs,
    minersById,
    tier,
    coolingLevel,
    baseCoolingPower: config.global.baseCoolingPowerPerSec,
    overclockMultiplier,
  });
  simStateRef.current = {
    rigs,
    minersById,
    tier,
    coolingLevel,
    baseCoolingPower: config.global.baseCoolingPowerPerSec,
    overclockMultiplier,
  };

  useEffect(() => {
    const id = window.setInterval(() => {
      const s = simStateRef.current;
      setTempC((prevTemp) => {
        const res = stepThermalAndHashrate({
          currentTempC: prevTemp,
          rigs: s.rigs,
          minersById: s.minersById,
          tier: s.tier,
          coolingLevel: s.coolingLevel,
          baseCoolingPower: s.baseCoolingPower,
          overclockMultiplier: s.overclockMultiplier,
          dtSec: 0.5,
        });
        if (res.effectiveHashrateHS > 0) {
          setHcBalance((hc) => Math.round((hc + res.effectiveHashrateHS * 0.14) * 10) / 10);
          setBlockProgress((bp) => Math.min(100, bp + Math.max(1.5, res.effectiveHashrateHS * 0.045)));
        }
        return res.nextTempC;
      });
      setCoolCooldown((c) => Math.max(0, c - 0.5));
      setOverclockSec((o) => Math.max(0, o - 0.5));
      setLn2AdBoostSec((b) => Math.max(0, b - 0.5));
      setCryoFlashTicks((t) => Math.max(0, t - 1));
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  // Shortlink live elapsed timer
  useEffect(() => {
    if (!activeSession || activeSession.used) return;
    const id = window.setInterval(() => {
      setSessionElapsedSec(Math.floor((Date.now() - activeSession.startedAtMs) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [activeSession]);

  // Hash Breaker oscillating bar loop
  useEffect(() => {
    if (!hashBreakerOpen) return;
    const id = window.setInterval(() => {
      setBreakerPos((pos) => {
        let next = pos + breakerDirRef.current * 4.5;
        if (next >= 98) {
          next = 98;
          breakerDirRef.current = -1;
        } else if (next <= 2) {
          next = 2;
          breakerDirRef.current = 1;
        }
        return next;
      });
    }, 35);
    return () => window.clearInterval(id);
  }, [hashBreakerOpen]);

  // Circuit Overclock 20s countdown
  useEffect(() => {
    if (!circuitOpen) return;
    const id = window.setInterval(() => {
      setCircuitTimer((t) => {
        if (t <= 1) {
          setCircuitOpen(false);
          pushLog('Circuit Overclock verlopen (20s). Probeer opnieuw!');
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [circuitOpen]);

  // Live HTML5 Canvas animated datacenter renderer (capped ~20fps for crisp motion without hogging CPU)
  const renderRef = useRef({
    rigs,
    minersById,
    tier,
    tempC,
    droneVisible,
    cryoFlashTicks,
    overclockMultiplier,
  });
  renderRef.current = {
    rigs,
    minersById,
    tier,
    tempC,
    droneVisible,
    cryoFlashTicks,
    overclockMultiplier,
  };

  useEffect(() => {
    let rafId = 0;
    let lastDraw = 0;

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      if (now - lastDraw < 50) return; // ~20fps smooth playback
      lastDraw = now;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const st = renderRef.current;
      const W = canvas.width;
      const H = canvas.height;
      const sec = now / 1000;

      // Environment backdrop by Tier (real generated 16:9 image if saved, else sleek dark gradient)
      const envSlug = getEnvironmentSlugForTier(st.tier.id);
      const envImg = loadedImagesRef.current[envSlug];
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      if (st.tier.id === 'attic') {
        grad.addColorStop(0, '#131A2C');
        grad.addColorStop(1, '#0B1120');
      } else if (st.tier.id === 'bunker') {
        grad.addColorStop(0, '#0E1B29');
        grad.addColorStop(1, '#09101D');
      } else {
        grad.addColorStop(0, '#09142B');
        grad.addColorStop(1, '#060A15');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      if (envImg && envImg.complete && envImg.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(envImg, 0, 0, W, H);
        ctx.restore();
        const vignette = ctx.createLinearGradient(0, 0, 0, H);
        vignette.addColorStop(0, 'rgba(8, 13, 26, 0.45)');
        vignette.addColorStop(0.5, 'rgba(8, 13, 26, 0.12)');
        vignette.addColorStop(1, 'rgba(8, 13, 26, 0.52)');
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, W, H);
      }

      // Subtle isometric floor grid
      ctx.strokeStyle =
        st.tier.id === 'moonbase'
          ? 'rgba(6, 182, 212, 0.14)'
          : 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let i = -6; i <= 14; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 64, 110);
        ctx.lineTo(i * 64 - 180, H);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(i * 64, 110);
        ctx.lineTo(i * 64 + 180, H);
        ctx.stroke();
      }

      // Wall Sponsor Holo-Billboard (uses generated sponsor_holo_billboard image if saved)
      const billboardImg = loadedImagesRef.current['sponsor_holo_billboard'];
      if (billboardImg && billboardImg.complete && billboardImg.naturalWidth > 0) {
        ctx.drawImage(billboardImg, W - 235, 10, 220, 68);
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.strokeStyle = 'rgba(6, 182, 212, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(W - 235, 16, 218, 54, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#06B6D4';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText('HOLO-SPONSOR BILLBOARD', W - 222, 34);
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '500 11px "DM Sans", sans-serif';
        ctx.fillText('Silicon Cloud Hosting · +2x LN2', W - 222, 54);
      }

      // Environment badge text
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `${st.tier.name.toUpperCase()} · ${st.rigs.length}/${st.tier.maxSlots} RACKS`,
        16,
        28
      );

      // Draw Rack Slots + Rigs (either real saved *_sheet.png or procedural fallback)
      const cols = Math.min(4, st.tier.maxSlots);
      const rows = Math.ceil(st.tier.maxSlots / cols);
      const startX = 95;
      const startY = 128;
      const stepX = 148;
      const stepY = 92;

      for (let slot = 0; slot < st.tier.maxSlots; slot++) {
        const r = Math.floor(slot / cols);
        const c = slot % cols;
        const sx = startX + c * stepX + (r % 2 === 1 ? 26 : 0);
        const sy = startY + r * (rows > 2 ? 72 : stepY);

        // Floor pad
        ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
        ctx.strokeStyle = 'rgba(71, 85, 105, 0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(sx, sy + 28, 42, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const placed = st.rigs.find((item) => item.slotIndex === slot);
        if (!placed) {
          ctx.fillStyle = '#475569';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(`SLOT ${slot + 1}`, sx, sy + 32);
          ctx.textAlign = 'left';
          continue;
        }

        const minerDef = st.minersById[placed.minerId];
        const slug = minerDef?.assetSlug || 'rig_heater_gen_legacy';
        const loadedSheet = loadedSheetsRef.current[slug];

        if (loadedSheet) {
          const fIdx = Math.floor(sec * loadedSheet.fps) % loadedSheet.frameCount;
          const fw = loadedSheet.img.width / loadedSheet.frameCount;
          const fh = loadedSheet.img.height;
          ctx.drawImage(loadedSheet.img, fIdx * fw, 0, fw, fh, sx - 52, sy - 58, 104, 104);
        } else {
          const fIdx = Math.floor(sec * 10) % 8;
          ctx.save();
          ctx.translate(sx - 52, sy - 58);
          drawProceduralAssetFrame(ctx, slug, fIdx, 8, 104);
          ctx.restore();
        }

        // Overheat Smoke & Sparks VFX at >= 75C
        if (st.tempC >= 75) {
          const smokeSheet = loadedSheetsRef.current['vfx_overheat_smoke_sparks'];
          if (smokeSheet) {
            const fIdx = Math.floor(sec * smokeSheet.fps) % smokeSheet.frameCount;
            const fw = smokeSheet.img.width / smokeSheet.frameCount;
            ctx.drawImage(smokeSheet.img, fIdx * fw, 0, fw, smokeSheet.img.height, sx - 36, sy - 74, 72, 72);
          } else {
            const fIdx = Math.floor(sec * 12) % 4;
            ctx.save();
            ctx.translate(sx - 36, sy - 74);
            drawProceduralAssetFrame(ctx, 'vfx_overheat_smoke_sparks', fIdx, 4, 72);
            ctx.restore();
          }
        }
      }

      // Liquid Nitrogen Cryo Burst VFX overlay when cooled (real saved sheet if present)
      if (st.cryoFlashTicks > 0) {
        const cryoSheet = loadedSheetsRef.current['vfx_ln2_cryo_burst'];
        if (cryoSheet) {
          const fIdx = (8 - st.cryoFlashTicks) % cryoSheet.frameCount;
          const fw = cryoSheet.img.width / cryoSheet.frameCount;
          ctx.drawImage(
            cryoSheet.img,
            fIdx * fw,
            0,
            fw,
            cryoSheet.img.height,
            W / 2 - 110,
            H / 2 - 110,
            220,
            220
          );
        } else {
          const fIdx = (8 - st.cryoFlashTicks) % 8;
          ctx.save();
          ctx.translate(W / 2 - 100, H / 2 - 100);
          drawProceduralAssetFrame(ctx, 'vfx_ln2_cryo_burst', fIdx, 8, 200);
          ctx.restore();
        }
      }

      // Live HashCredit Coin & Golden Satoshi Block badges if generated
      const coinSheet = loadedSheetsRef.current['vfx_hashcredit_coin_spin'];
      if (coinSheet) {
        const fIdx = Math.floor(sec * coinSheet.fps) % coinSheet.frameCount;
        const fw = coinSheet.img.width / coinSheet.frameCount;
        ctx.drawImage(coinSheet.img, fIdx * fw, 0, fw, coinSheet.img.height, 14, H - 52, 40, 40);
      }
      const satBlockSheet = loadedSheetsRef.current['vfx_golden_satoshi_block'];
      if (satBlockSheet) {
        const fIdx = Math.floor(sec * satBlockSheet.fps) % satBlockSheet.frameCount;
        const fw = satBlockSheet.img.width / satBlockSheet.frameCount;
        ctx.drawImage(satBlockSheet.img, fIdx * fw, 0, fw, satBlockSheet.img.height, 58, H - 52, 40, 40);
      }

      // Sponsor Airdrop Drone flying across top corridor
      if (st.droneVisible) {
        const droneX = 70 + ((sec * 42) % (W - 140));
        const droneY = 58 + Math.sin(sec * 3) * 6;
        const droneSheet = loadedSheetsRef.current['vfx_sponsor_airdrop_drone'];
        if (droneSheet) {
          const fIdx = Math.floor(sec * droneSheet.fps) % droneSheet.frameCount;
          const fw = droneSheet.img.width / droneSheet.frameCount;
          ctx.drawImage(droneSheet.img, fIdx * fw, 0, fw, droneSheet.img.height, droneX - 34, droneY - 34, 68, 68);
        } else {
          const fIdx = Math.floor(sec * 12) % 4;
          ctx.save();
          ctx.translate(droneX - 34, droneY - 34);
          drawProceduralAssetFrame(ctx, 'vfx_sponsor_airdrop_drone', fIdx, 4, 68);
          ctx.restore();
        }
      }
    };

    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  function handleBuyRig(minerId: string) {
    const def = minersById[minerId];
    if (!def) return;
    if (rigs.length >= tier.maxSlots) {
      pushLog(`Geen vrije rack-slots in ${tier.name}. Upgrade eerst je datacenter.`);
      return;
    }
    if (hcBalance < def.costHC) {
      pushLog(`Onvoldoende HashCredits voor ${def.name} (nodig: ${def.costHC} HC).`);
      return;
    }
    const nextSlot = Array.from({ length: tier.maxSlots }, (_, i) => i).find(
      (slot) => !rigs.some((r) => r.slotIndex === slot)
    );
    if (nextSlot === undefined) return;
    setHcBalance((hc) => Math.round(hc - def.costHC));
    setRigs((prev) => [
      ...prev,
      { uid: `rig-${Date.now()}`, minerId, slotIndex: nextSlot },
    ]);
    pushLog(`${def.name} geplaatst op Slot ${nextSlot + 1} (+${def.hashrateHS} H/s).`);
  }

  function handleActiveCool() {
    if (coolCooldown > 0) return;
    setTempC((t) => applyActiveCool(t, config.global.activeCoolDropC));
    setCoolCooldown(config.global.activeCoolCooldownSec);
    setCryoFlashTicks(8);
    pushLog(`Actief gekoeld (-${config.global.activeCoolDropC}°C) met LN2 Cryo Burst.`);
  }

  function handleUpgradeDatacenter() {
    const nextTier =
      playerLevel < 4 ? DATACENTER_TIERS[1] : playerLevel < 7 ? DATACENTER_TIERS[2] : null;
    if (!nextTier) return;
    if (hcBalance < nextTier.upgradeCostHC) {
      pushLog(`Onvoldoende HC voor ${nextTier.name} (nodig: ${nextTier.upgradeCostHC} HC).`);
      return;
    }
    setHcBalance((hc) => Math.round(hc - nextTier.upgradeCostHC));
    setPlayerLevel(nextTier.minLevel);
    pushLog(`Datacenter geüpgraded naar ${nextTier.name} (${nextTier.maxSlots} slots, ${nextTier.powerCapacityW}W)!`);
  }

  function handleClaimDrone() {
    setDroneVisible(false);
    setSatBalance((s) => s + 15);
    setHcBalance((h) => Math.round(h + 220));
    pushLog('Sponsor Airdrop Drone geclaimd: +15 Sats en +220 HC!');
    window.setTimeout(() => setDroneVisible(true), 12000);
  }

  function handleRewardedAd() {
    setLn2AdBoostSec(120);
    setCryoFlashTicks(8);
    pushLog('Rewarded Video Ad voltooid: Liquid Nitrogen Overclock (2x H/s & 2x Golden Block kans) actief!');
  }

  function handleHashBreakerHit() {
    const res = evaluateHashBreakerHit(
      breakerPos,
      140,
      config.global.goldenBlockRewardSats,
      ln2AdBoostSec > 0
    );
    setHcBalance((h) => Math.round(h + res.hcReward));
    if (res.satsReward > 0) {
      setSatBalance((s) => s + res.satsReward);
    }
    setBlockProgress(0);
    setHashBreakerOpen(false);
    pushLog(
      res.isGoldenBlock
        ? `GOLDEN BLOCK gekraakt! +${res.hcReward} HC & +${res.satsReward} echte Sats!`
        : `Block bevestigd (${res.zone}): +${res.hcReward} HC.`
    );
  }

  function handleRotateCircuitTile(index: number) {
    setCircuitTiles((prev) => {
      const next = prev.map((t, i) =>
        i === index
          ? { ...t, rotation: (((t.rotation + 90) % 360) as 0 | 90 | 180 | 270) }
          : t
      );
      const check = checkCircuitSolved(next);
      if (check.solved) {
        setTempC(24);
        setOverclockSec(900);
        setCryoFlashTicks(8);
        setCircuitOpen(false);
        pushLog('Circuit Overclock opgelost! Temperatuur gereset naar 24°C + 15m 1.5x Overclock.');
      }
      return next;
    });
  }

  function handleStartShortlink(providerId: string) {
    const token =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `sess-${Date.now()}`;
    setActiveSession({
      token,
      providerId,
      platform: activeViewport.platformKey,
      startedAtMs: Date.now(),
      used: false,
    });
    setSessionElapsedSec(0);
    setShortlinkMsg({
      ok: true,
      text: `Redis sessie gestart (${token.slice(0, 8)}...). Wacht minimaal de minCompletionSeconds voordat je de callback test.`,
    });
  }

  function handleVerifyShortlinkCallback() {
    const res = validateShortlinkCallback({
      session: activeSession ?? undefined,
      config,
      nowMs: Date.now(),
    });
    setShortlinkMsg({ ok: res.ok, text: res.reason });
    if (res.ok && activeSession) {
      setActiveSession({ ...activeSession, used: true });
      setSatBalance((s) => s + res.rewardSats);
      setHcBalance((h) => Math.round(h + res.rewardHC));
      pushLog(`Shortlink geverifieerd via WebSocket: +${res.rewardSats} Sats & +${res.rewardHC} HC.`);
    }
  }

  function runSingleBuildCommandAsync(commandKey: string): Promise<number> {
    return new Promise((resolve) => {
      setRunningCmd(commandKey);
      setConsoleLog((prev) => `${prev}\n> Start whitelisted commando: ${commandKey}\n`);

      const evtSource = new EventSource(`/api/build/run/${encodeURIComponent(commandKey)}`);
      activeEventSourceRef.current = evtSource;

      evtSource.addEventListener('log', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data);
          setConsoleLog((prev) => prev + data.text);
          window.setTimeout(() => {
            if (consolePreRef.current) {
              consolePreRef.current.scrollTop = consolePreRef.current.scrollHeight;
            }
          }, 20);
        } catch {
          // Ignore parse error
        }
      });

      evtSource.addEventListener('done', (ev) => {
        evtSource.close();
        activeEventSourceRef.current = null;
        setRunningCmd('');
        let code = 0;
        try {
          code = Number(JSON.parse((ev as MessageEvent).data)?.exitCode ?? 0);
        } catch {
          code = 0;
        }
        resolve(code);
      });

      evtSource.onerror = () => {
        evtSource.close();
        activeEventSourceRef.current = null;
        setRunningCmd('');
        resolve(1);
      };
    });
  }

  function handleRunBuildCommand(commandKey: string) {
    if (runningCmd || pipelineRunning) return;
    void runSingleBuildCommandAsync(commandKey);
  }

  async function handleRunAllBuildSteps() {
    if (runningCmd || pipelineRunning) return;
    pipelineCancelRef.current = false;
    setPipelineRunning(true);
    setConsoleLog((prev) => `${prev}\n=== Start Volledige Build Pipeline (${BUILD_BUTTONS.length} stappen) ===\n`);

    for (let i = 0; i < BUILD_BUTTONS.length; i++) {
      if (pipelineCancelRef.current) break;
      const step = BUILD_BUTTONS[i];
      setConsoleLog((prev) => `${prev}\n[Stap ${i + 1}/${BUILD_BUTTONS.length}] ${step.key}\n`);
      await runSingleBuildCommandAsync(step.key);
    }

    setPipelineRunning(false);
    setConsoleLog((prev) =>
      pipelineCancelRef.current
        ? `${prev}\n=== Build Pipeline gestopt door gebruiker ===\n`
        : `${prev}\n=== Volledige Build Pipeline afgerond (${BUILD_BUTTONS.length}/${BUILD_BUTTONS.length} stappen) ===\n`
    );
  }

  function handleStopBuildPipeline() {
    pipelineCancelRef.current = true;
    activeEventSourceRef.current?.close();
    activeEventSourceRef.current = null;
    setRunningCmd('');
    setPipelineRunning(false);
  }

  const availableShortlinks = getActiveShortlinksForPlatform(config, activeViewport.platformKey);
  const circuitEvaluation = checkCircuitSolved(circuitTiles);
  const loadedCustomCount = useMemo(() => {
    void loadedAssetsVersion;
    return (
      Object.keys(loadedSheetsRef.current).length +
      Object.keys(loadedImagesRef.current).length
    );
  }, [loadedAssetsVersion]);
  const menuBarIconSrc =
    manifest?.images.find((i) => i.name === 'app_icon_squircle')?.inlineDataUrl ||
    manifest?.images.find((i) => i.name === 'app_icon_squircle')?.url ||
    manifest?.images.find((i) => i.name === 'macos_menubar_template')?.inlineDataUrl ||
    manifest?.images.find((i) => i.name === 'macos_menubar_template')?.url;
  const pcbBoardBgSrc =
    manifest?.images.find((i) => i.name === 'circuit_overclock_pcb_board')?.inlineDataUrl ||
    manifest?.images.find((i) => i.name === 'circuit_overclock_pcb_board')?.url;
  const thermalColor =
    currentTelemetry.thermalState === 'throttled'
      ? 'text-rose-400'
      : currentTelemetry.thermalState === 'warning'
      ? 'text-amber-400'
      : 'text-[#06B6D4]';

  return (
    <div className="space-y-6">
      {/* Viewport Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Playable Animated Sandbox & Build Runner</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Speelt jouw opgeslagen *_sheet.png + *_atlas.json live af · Test Platform Switches, Mini-Games en macOS/Mobile Builds
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-lg">
          {VIEWPORTS.map((vp) => {
            const active = vp.id === viewportId;
            return (
              <button
                key={vp.id}
                type="button"
                onClick={() => {
                  setViewportId(vp.id);
                  setActiveSession(null);
                  setShortlinkMsg(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1E293B] text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {vp.id === 'macos_desktop' && <Laptop className="w-3.5 h-3.5" />}
                {vp.id === 'iphone_portrait' && <Smartphone className="w-3.5 h-3.5" />}
                {vp.id === 'ipad_split' && <Tablet className="w-3.5 h-3.5" />}
                {vp.id === 'android_play' && <Smartphone className="w-3.5 h-3.5" />}
                {vp.id === 'web_portal' && <Globe className="w-3.5 h-3.5" />}
                <span>{vp.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Simulated Device Viewport Container */}
      <div className={`${activeViewport.widthClass} transition-all`}>
        <div className="bg-[#0F172A] border border-slate-800 rounded-xl overflow-hidden">
          {/* macOS Live Menu Bar Ticker when macOS Desktop viewport is active */}
          {activeViewport.isMacDesktop && (
            <div className="bg-[#080D1A] border-b border-slate-800 px-4 py-1.5 flex items-center justify-between text-[11px] font-mono text-slate-300">
              <div className="flex items-center gap-3">
                <span className="font-semibold text-white inline-flex items-center gap-1.5">
                  {menuBarIconSrc ? (
                    <img
                      src={menuBarIconSrc}
                      alt="HashDesk app icoon"
                      className="w-4 h-4 rounded-sm object-cover"
                    />
                  ) : (
                    <span></span>
                  )}
                  <span>HashDesk</span>
                </span>
                <span className="text-slate-500">Archief · Beeld · Venster</span>
                <span className="text-[#06B6D4]">· {loadedCustomCount} custom assets live</span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-[#06B6D4]">{currentTelemetry.effectiveHashrateHS} H/s</span>
                <span aria-hidden="true" className="text-slate-600">|</span>
                <span className={thermalColor}>{tempC.toFixed(1)}°C</span>
                <span aria-hidden="true" className="text-slate-600">|</span>
                <span className="text-[#F7931A]">{satBalance} Sats</span>
                <button
                  type="button"
                  onClick={handleActiveCool}
                  disabled={coolCooldown > 0}
                  className="ml-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[10px] text-[#67E8F9]"
                >
                  Quick-Cool
                </button>
              </div>
            </div>
          )}

          {/* Game Content Layout (adapts to iPad Split-View vs Portrait vs Desktop) */}
          <div
            className={`p-4 gap-5 ${
              activeViewport.isIpadSplit
                ? 'grid grid-cols-1 lg:grid-cols-[320px_1fr]'
                : activeViewport.id === 'iphone_portrait' || activeViewport.id === 'android_play'
                ? 'flex flex-col'
                : 'grid grid-cols-1 xl:grid-cols-[1.35fr_1fr]'
            }`}
          >
            {/* Left/Top: Live Datacenter Canvas + HUD */}
            <div className="space-y-3 min-w-0">
              {/* Top Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="bg-[#0B1120] border border-slate-800 rounded-md px-3 py-2">
                  <div className="text-slate-400">Hashrate</div>
                  <div className="font-mono text-sm font-semibold text-[#06B6D4] tabular-nums">
                    {currentTelemetry.effectiveHashrateHS} H/s
                  </div>
                </div>
                <div className="bg-[#0B1120] border border-slate-800 rounded-md px-3 py-2">
                  <div className="text-slate-400">Temperatuur</div>
                  <div className={`font-mono text-sm font-semibold tabular-nums ${thermalColor}`}>
                    {tempC.toFixed(1)}°C {currentTelemetry.thermalState === 'throttled' ? '(Throttle)' : ''}
                  </div>
                </div>
                <div className="bg-[#0B1120] border border-slate-800 rounded-md px-3 py-2">
                  <div className="text-slate-400">HashCredits</div>
                  <div className="font-mono text-sm font-semibold text-white tabular-nums">
                    {Math.floor(hcBalance).toLocaleString()} HC
                  </div>
                </div>
                <div className="bg-[#0B1120] border border-slate-800 rounded-md px-3 py-2">
                  <div className="text-slate-400">Loyalty Sats</div>
                  <div className="font-mono text-sm font-semibold text-[#F7931A] tabular-nums">
                    {satBalance} Sats
                  </div>
                </div>
              </div>

              {/* Animated Datacenter Canvas */}
              <div className="relative rounded-lg border border-slate-800 overflow-hidden bg-[#080D1A]">
                <canvas
                  ref={canvasRef}
                  width={680}
                  height={330}
                  data-testid="sandbox-datacenter-canvas"
                  className="w-full h-auto block"
                />
                {droneVisible && (
                  <button
                    type="button"
                    onClick={handleClaimDrone}
                    className="absolute top-2.5 left-3 px-2.5 py-1 rounded bg-[#F7931A] hover:bg-[#EA850C] text-[#0B1120] text-[11px] font-semibold shadow-sm transition-colors"
                  >
                    Claim Sponsor Drone (+15 Sats)
                  </button>
                )}
              </div>

              {/* Block Progress Bar + Active Controls */}
              <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Globale Block Progress</span>
                  <span className="font-mono text-slate-300 tabular-nums">{Math.round(blockProgress)}%</span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#F7931A] transition-all duration-300"
                    style={{ width: `${Math.min(100, blockProgress)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={coolCooldown > 0}
                    onClick={handleActiveCool}
                    className="px-3 py-2 rounded-md border border-[#06B6D4]/60 bg-[#06B6D4]/15 hover:bg-[#06B6D4]/25 disabled:opacity-45 text-[#67E8F9] text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Snowflake className="w-3.5 h-3.5" />
                    <span>
                      {coolCooldown > 0
                        ? `Koelen (${Math.ceil(coolCooldown)}s)`
                        : `Koel / Stof Wegblazen (-${config.global.activeCoolDropC}°C)`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHashBreakerOpen(true)}
                    className={`px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                      blockProgress >= 100
                        ? 'bg-[#F7931A] text-[#0B1120] hover:bg-[#EA850C]'
                        : 'border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Hash Breaker {blockProgress >= 100 ? '(KLAAR!)' : '(Test)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCircuitTiles(createInitialCircuitPuzzle());
                      setCircuitTimer(20);
                      setCircuitOpen(true);
                    }}
                    className="px-3 py-2 rounded-md border border-slate-700 bg-[#162033] hover:bg-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Cpu className="w-3.5 h-3.5" />
                    <span>Circuit Overclock (3×3)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRewardedAd}
                    className="px-3 py-2 rounded-md border border-slate-700 bg-[#162033] hover:bg-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 text-[#F7931A]" />
                    <span>Rewarded Ad (2x LN2)</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right/Bottom: Hardware Shop, Upgrades & Shortlink Anti-Cheat Tester */}
            <div className="space-y-4 min-w-0">
              {/* Shop & Datacenter Upgrade */}
              <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-white">Hardware & Datacenter Shop</h3>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {currentTelemetry.usedPowerW}W / {tier.powerCapacityW}W
                  </span>
                </div>

                <div className="space-y-1.5">
                  {config.miners.map((miner) => (
                    <div
                      key={miner.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-slate-800 bg-[#0F172A] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="text-slate-100 font-medium truncate">{miner.name}</div>
                        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                          +{miner.hashrateHS} H/s · +{miner.heatPerSec}°C/s · {miner.powerWatts}W
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBuyRig(miner.id)}
                        className="px-2.5 py-1.5 rounded bg-[#162033] hover:bg-[#1E293B] border border-slate-700 text-xs font-mono text-[#F7931A] whitespace-nowrap shrink-0"
                      >
                        Koop {miner.costHC} HC
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (hcBalance >= 200) {
                        setHcBalance((h) => h - 200);
                        setCoolingLevel((c) => c + 1);
                        pushLog(`Koelunit geüpgraded naar Level ${coolingLevel + 1}.`);
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded border border-slate-700 bg-[#162033] hover:bg-slate-800 text-xs text-slate-200 whitespace-nowrap"
                  >
                    Koeling Lvl {coolingLevel + 1} (200 HC)
                  </button>
                  {playerLevel < 7 && (
                    <button
                      type="button"
                      onClick={handleUpgradeDatacenter}
                      className="flex-1 px-2.5 py-1.5 rounded border border-[#F7931A]/50 bg-[#F7931A]/10 hover:bg-[#F7931A]/20 text-xs text-amber-200 whitespace-nowrap"
                    >
                      Upgrade naar {playerLevel < 4 ? 'Bunker' : 'Maanbasis'}
                    </button>
                  )}
                </div>
              </div>

              {/* Shortlink Anti-Cheat & Platform Switch Tester */}
              <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-[#06B6D4]" />
                    <span>Encrypted Data Routing ({activeViewport.platformKey})</span>
                  </h3>
                </div>

                {availableShortlinks.length === 0 ? (
                  <div className="text-xs text-slate-300 bg-[#0F172A] border border-slate-800 rounded p-3 flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-medium text-emerald-300">Store-Safe Modus Actief</div>
                      <p className="text-slate-400 mt-0.5">
                        Shortlinks zijn verborgen op <span className="font-mono">{activeViewport.platformKey}</span> conform Apple 3.1.5(v) & Google Play. Schakel naar <span className="font-mono text-slate-200">Web Portal</span> of <span className="font-mono text-slate-200">macOS Desktop</span> om ze te testen.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {availableShortlinks.map((sl) => (
                      <div
                        key={sl.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-slate-800 bg-[#0F172A] text-xs"
                      >
                        <div>
                          <div className="text-slate-100 font-medium">{sl.name}</div>
                          <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                            +{sl.rewardSats} Sats · +{sl.rewardHC} HC · min {sl.minCompletionSeconds}s
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleStartShortlink(sl.id)}
                          className="px-2.5 py-1.5 rounded bg-[#06B6D4]/15 hover:bg-[#06B6D4]/25 border border-[#06B6D4]/50 text-[#67E8F9] text-xs whitespace-nowrap shrink-0"
                        >
                          Start Route
                        </button>
                      </div>
                    ))}

                    {activeSession && !activeSession.used && (
                      <div className="p-2.5 rounded border border-slate-700 bg-[#0F172A] flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-slate-300 tabular-nums">
                          Timer: {sessionElapsedSec}s
                        </span>
                        <button
                          type="button"
                          onClick={handleVerifyShortlinkCallback}
                          className="px-3 py-1 rounded bg-[#F7931A] hover:bg-[#EA850C] text-[#0B1120] font-semibold text-xs whitespace-nowrap"
                        >
                          Verifieer Callback
                        </button>
                      </div>
                    )}

                    {shortlinkMsg && (
                      <div
                        className={`text-xs px-2.5 py-2 rounded border flex items-start gap-1.5 ${
                          shortlinkMsg.ok
                            ? 'bg-emerald-950/35 border-emerald-800/60 text-emerald-300'
                            : 'bg-rose-950/40 border-rose-800/60 text-rose-300'
                        }`}
                      >
                        {shortlinkMsg.ok ? (
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        )}
                        <span>{shortlinkMsg.text}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Recent Game Events */}
              <div className="bg-[#0B1120] border border-slate-800 rounded-lg p-3 space-y-1">
                <div className="text-[11px] font-medium text-slate-400">Live Activiteiten</div>
                {eventLog.map((line, i) => (
                  <div key={i} className="text-xs text-slate-300 truncate">
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Mac & Mobile Build Runner (Streaming Console) */}
      <section className="bg-[#0F172A] border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[#F7931A]" />
              <span>Mac & Mobile Build Runner (Whitelisted Streaming Console)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Voert uitsluitend goedgekeurde commando&apos;s uit zonder shell-injectie (<code className="font-mono text-slate-300">shell: false</code>) in <code className="font-mono text-slate-300">./workspace/</code>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenMacOsDownload && (
              <button
                type="button"
                onClick={onOpenMacOsDownload}
                className="px-3.5 py-1.5 rounded-md bg-[#F7931A] hover:bg-[#EA850C] text-[#0B1120] text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download macOS .app (.zip)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setConsoleLog('')}
              className="px-2.5 py-1.5 rounded border border-slate-700 text-xs text-slate-400 hover:text-white"
            >
              Wis Console
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pipelineRunning ? (
            <button
              type="button"
              onClick={handleStopBuildPipeline}
              className="px-3.5 py-2 rounded-md border border-rose-500/60 bg-rose-950/50 hover:bg-rose-950 text-rose-200 text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop Pipeline</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(runningCmd)}
              onClick={handleRunAllBuildSteps}
              className="px-3.5 py-2 rounded-md bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#080D1A] text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Alle Build Stappen</span>
            </button>
          )}
          {BUILD_BUTTONS.map((btn) => (
            <button
              key={btn.key}
              type="button"
              disabled={Boolean(runningCmd) || pipelineRunning}
              onClick={() => handleRunBuildCommand(btn.key)}
              className={`px-3 py-2 rounded-md border text-xs font-mono transition-colors whitespace-nowrap shrink-0 ${
                runningCmd === btn.key
                  ? 'border-[#F7931A] bg-[#F7931A]/15 text-[#F7931A]'
                  : 'border-slate-700 bg-[#162033] hover:bg-slate-800 text-slate-200 disabled:opacity-50'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <pre
          ref={consolePreRef}
          data-testid="build-runner-console"
          className="w-full h-52 overflow-y-auto bg-[#080D1A] border border-slate-800 rounded-md p-3.5 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed"
        >
          {consoleLog || '(Console is leeg)'}
        </pre>
      </section>

      {/* Mini-Game 1 Modal: Hash Breaker */}
      {hashBreakerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hash Breaker Mini-Game"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="bg-[#0F172A] border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Flame className="w-4 h-4 text-[#F7931A]" />
                <span>Hash Breaker — Block Kraken</span>
              </h3>
              <button
                type="button"
                onClick={() => setHashBreakerOpen(false)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Sluiten
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Druk op <span className="font-semibold text-[#F7931A]">Kraak Block</span> zodra de wijzer in de gouden middenzone staat voor 2× HashCredits + een Golden Satoshi Block!
            </p>

            {/* Timing Bar */}
            <div className="relative h-10 rounded-md bg-[#080D1A] border border-slate-700 overflow-hidden">
              {/* Good zone */}
              <div
                className="absolute top-0 bottom-0 bg-[#06B6D4]/20"
                style={{ left: '28%', width: '44%' }}
              />
              {/* Golden center zone */}
              <div
                className="absolute top-0 bottom-0 bg-[#F7931A]/45 border-x border-[#F7931A]"
                style={{ left: '42%', width: '16%' }}
              />
              {/* Moving marker */}
              <div
                className="absolute top-0 bottom-0 w-1.5 bg-white shadow"
                style={{ left: `calc(${breakerPos}% - 3px)` }}
              />
            </div>

            <button
              type="button"
              onClick={handleHashBreakerHit}
              className="w-full py-2.5 rounded-md bg-[#F7931A] hover:bg-[#EA850C] text-[#0B1120] font-semibold text-sm transition-colors"
            >
              Kraak Block Nu!
            </button>
          </div>
        </div>
      )}

      {/* Mini-Game 2 Modal: Circuit Overclock (3x3 PCB Puzzle) */}
      {circuitOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Circuit Overclock Mini-Game"
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div className="bg-[#0F172A] border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-white">Circuit Overclock (3×3 PCB)</h3>
                <p className="text-xs text-slate-400">
                  Verbind Links-Boven (IN) met Rechts-Onder (UIT) binnen 20s
                </p>
              </div>
              <div className="font-mono text-sm font-semibold text-[#F7931A] tabular-nums">
                {circuitTimer}s
              </div>
            </div>

            <div
              className="grid grid-cols-3 gap-2 bg-[#080D1A] p-3 rounded-lg border border-slate-800 bg-cover bg-center"
              style={
                pcbBoardBgSrc
                  ? {
                      backgroundImage: `linear-gradient(rgba(8,13,26,0.72), rgba(8,13,26,0.72)), url(${pcbBoardBgSrc})`,
                    }
                  : undefined
              }
            >
              {circuitTiles.map((tile, idx) => {
                const isLit = circuitEvaluation.energized[idx];
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Draai PCB tegel ${idx + 1}`}
                    onClick={() => handleRotateCircuitTile(idx)}
                    className={`aspect-square rounded-md border flex items-center justify-center relative transition-colors ${
                      isLit
                        ? 'bg-[#06B6D4]/15 border-[#06B6D4]'
                        : 'bg-[#0F172A] border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {idx === 0 && (
                      <span className="absolute top-1 left-1 text-[9px] font-mono text-[#F7931A]">
                        IN
                      </span>
                    )}
                    {idx === 8 && (
                      <span className="absolute bottom-1 right-1 text-[9px] font-mono text-emerald-400">
                        UIT
                      </span>
                    )}
                    <svg
                      viewBox="0 0 60 60"
                      className="w-12 h-12 transition-transform duration-150"
                      style={{ transform: `rotate(${tile.rotation}deg)` }}
                    >
                      {tile.kind === 'straight' && (
                        <line
                          x1="0"
                          y1="30"
                          x2="60"
                          y2="30"
                          stroke={isLit ? '#06B6D4' : '#94A3B8'}
                          strokeWidth="8"
                          strokeLinecap="round"
                        />
                      )}
                      {tile.kind === 'corner' && (
                        <path
                          d="M 60 30 L 30 30 L 30 60"
                          fill="none"
                          stroke={isLit ? '#06B6D4' : '#94A3B8'}
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {tile.kind === 'tee' && (
                        <path
                          d="M 0 30 L 60 30 M 30 30 L 30 60"
                          fill="none"
                          stroke={isLit ? '#06B6D4' : '#94A3B8'}
                          strokeWidth="8"
                          strokeLinecap="round"
                        />
                      )}
                      <circle cx="30" cy="30" r="5" fill={isLit ? '#F7931A' : '#475569'} />
                    </svg>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Klik op een tegel om 90° te draaien</span>
              <button
                type="button"
                onClick={() => setCircuitOpen(false)}
                className="px-3 py-1.5 rounded border border-slate-700 text-slate-300 hover:text-white"
              >
                Annuleren
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
