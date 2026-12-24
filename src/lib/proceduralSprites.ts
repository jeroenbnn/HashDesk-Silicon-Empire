/**
 * Procedural 2.5D Isometric Canvas sprite & animation generator for HashDesk: Silicon Empire.
 * Used both as an instant test-sheet generator in Tab 1 (Slicer/Auto-Align/Player)
 * and as crisp animated fallbacks in Tab 4 (Playable Sandbox) before AI PNGs are generated.
 */

export function drawIsometricBox(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  d: number,
  h: number,
  topColor: string,
  leftColor: string,
  rightColor: string,
  strokeColor = '#334155'
) {
  const isoX = (x: number, y: number) => cx + (x - y) * 0.866;
  const isoY = (x: number, y: number, z: number) => cy + (x + y) * 0.5 - z;

  const p0 = [isoX(0, 0), isoY(0, 0, h)];
  const p1 = [isoX(w, 0), isoY(w, 0, h)];
  const p2 = [isoX(w, d), isoY(w, d, h)];
  const p3 = [isoX(0, d), isoY(0, d, h)];

  const b1 = [isoX(w, 0), isoY(w, 0, 0)];
  const b2 = [isoX(w, d), isoY(w, d, 0)];
  const b3 = [isoX(0, d), isoY(0, d, 0)];

  // Top face
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(p3[0], p3[1]);
  ctx.closePath();
  ctx.fillStyle = topColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Left face
  ctx.beginPath();
  ctx.moveTo(p3[0], p3[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(b2[0], b2[1]);
  ctx.lineTo(b3[0], b3[1]);
  ctx.closePath();
  ctx.fillStyle = leftColor;
  ctx.fill();
  ctx.stroke();

  // Right face
  ctx.beginPath();
  ctx.moveTo(p1[0], p1[1]);
  ctx.lineTo(p2[0], p2[1]);
  ctx.lineTo(b2[0], b2[1]);
  ctx.lineTo(b1[0], b1[1]);
  ctx.closePath();
  ctx.fillStyle = rightColor;
  ctx.fill();
  ctx.stroke();
}

export function drawProceduralAssetFrame(
  ctx: CanvasRenderingContext2D,
  slug: string,
  frameIndex: number,
  frameCount: number,
  size: number
) {
  const phase = (frameIndex / Math.max(1, frameCount)) * Math.PI * 2;
  const cx = size / 2;
  const cy = size * 0.56;
  const s = size / 256;

  ctx.save();
  ctx.scale(s, s);
  const bx = 128;
  const by = 148;

  if (slug.includes('heater_gen')) {
    // Lvl 1: Heater-Gen Legacy Rig
    const jitter = Math.sin(phase * 2) * 1.2;
    drawIsometricBox(ctx, bx + jitter, by, 54, 42, 74, '#334155', '#1E293B', '#0F172A', '#475569');
    // Spinning copper fan on right face
    ctx.save();
    ctx.translate(bx + 24, by - 26);
    ctx.fillStyle = '#0B1120';
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F7931A';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const a = phase + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 12);
      ctx.stroke();
    }
    ctx.restore();
    // Amber heat LED
    ctx.fillStyle = frameIndex % 2 === 0 ? '#F7931A' : '#9A3412';
    ctx.beginPath();
    ctx.arc(bx - 16, by - 34, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (slug.includes('dual_gpu')) {
    // Lvl 2: Open-Frame Dual GPU Rig
    drawIsometricBox(ctx, bx, by + 6, 62, 46, 18, '#1E293B', '#141E30', '#0F172A', '#334155');
    // Two sleek GPU blades
    drawIsometricBox(ctx, bx - 14, by - 12, 46, 14, 52, '#334155', '#1E293B', '#0F172A', '#06B6D4');
    drawIsometricBox(ctx, bx + 12, by - 2, 46, 14, 52, '#334155', '#1E293B', '#0F172A', '#06B6D4');
    // Spinning twin cyan fan rings
    for (const offset of [-4, 24]) {
      ctx.save();
      ctx.translate(bx + offset, by - 20);
      ctx.strokeStyle = '#06B6D4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = phase * 2 + (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Amber power rail LED
    ctx.fillStyle = '#F7931A';
    ctx.fillRect(bx - 22, by - 4, 14, 3);
  } else if (slug.includes('quantum_silicon') || slug.includes('monolith')) {
    // Lvl 3: Quantum Silicon Monolith (Apple-Silicon inspired)
    const hover = Math.sin(phase) * 5;
    // Base pad
    drawIsometricBox(ctx, bx, by + 10, 56, 56, 10, '#1E293B', '#0F172A', '#090E1A', '#334155');
    // Machined obsidian monolith
    drawIsometricBox(ctx, bx, by - 4 + hover, 48, 48, 66, '#475569', '#1E293B', '#0F172A', '#64748B');
    // Holographic cyan core ring
    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(bx, by - 76 + hover, 28 + Math.sin(phase) * 3, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Glowing silicon core indicator
    ctx.fillStyle = '#06B6D4';
    ctx.beginPath();
    ctx.arc(bx, by - 36 + hover, 6 + Math.sin(phase) * 1.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (slug.includes('cryo_immersion') || slug.includes('cryo_tank')) {
    // Lvl 4: Cryo Immersion ASIC Tank
    drawIsometricBox(ctx, bx, by + 8, 66, 52, 16, '#1E293B', '#0F172A', '#0B1120', '#475569');
    // Dielectric cyan glass tank
    drawIsometricBox(
      ctx,
      bx,
      by - 8,
      58,
      44,
      62,
      'rgba(6, 182, 212, 0.35)',
      'rgba(6, 182, 212, 0.22)',
      'rgba(8, 145, 178, 0.3)',
      '#06B6D4'
    );
    // Submerged amber ASIC blades
    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = '#F7931A';
      ctx.fillRect(bx + i * 14 - 3, by - 48, 6, 32);
    }
    // Rising dielectric bubbles
    ctx.fillStyle = '#CFFAFE';
    for (let b = 0; b < 5; b++) {
      const yOffset = ((frameIndex * 11 + b * 17) % 44);
      const xOffset = Math.sin(phase + b * 2) * 18;
      ctx.beginPath();
      ctx.arc(bx + xOffset, by - 14 - yOffset, 2.5 + (b % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (slug.includes('coin')) {
    // HashCredit Coin Spin
    const scaleX = Math.max(0.18, Math.abs(Math.cos(phase)));
    ctx.save();
    ctx.translate(128, 128);
    ctx.scale(scaleX, 1);
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6;
      const rx = Math.cos(a) * 58;
      const ry = Math.sin(a) * 58;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F7931A';
    ctx.font = 'bold 42px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', 0, 2);
    ctx.restore();
  } else if (slug.includes('golden_satoshi')) {
    // Golden Satoshi Block Hover
    const bob = Math.sin(phase) * 9;
    drawIsometricBox(ctx, 128, 152 + bob, 50, 50, 50, '#FBBF24', '#F7931A', '#B45309', '#FEF3C7');
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 28px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('₿', 128, 114 + bob);
  } else if (slug.includes('cryo_burst') || slug.includes('ln2')) {
    // Liquid Nitrogen Cryo Burst VFX
    const progress = frameIndex / Math.max(1, frameCount - 1);
    const radius = 20 + progress * 75;
    const alpha = Math.max(0.12, 1 - progress * 0.85);
    ctx.strokeStyle = `rgba(6, 182, 212, ${alpha})`;
    ctx.lineWidth = 5 * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.arc(128, 128, radius, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + progress * 0.4;
      ctx.fillStyle = `rgba(165, 243, 252, ${alpha})`;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(a) * radius * 0.85, 128 + Math.sin(a) * radius * 0.85, 6 * (1 - progress * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (slug.includes('smoke') || slug.includes('overheat')) {
    // Overheat Smoke & Sparks VFX
    for (let i = 0; i < 4; i++) {
      const progress = ((frameIndex + i * 1.3) % frameCount) / frameCount;
      const y = 175 - progress * 110;
      const x = 128 + Math.sin(progress * 6 + i) * 24;
      ctx.fillStyle = `rgba(100, 116, 139, ${(1 - progress) * 0.65})`;
      ctx.beginPath();
      ctx.arc(x, y, 14 + progress * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    // Amber sparks
    ctx.fillStyle = '#F7931A';
    for (let sp = 0; sp < 5; sp++) {
      const a = phase + sp * 1.4;
      ctx.fillRect(128 + Math.cos(a) * 34, 130 + Math.sin(a * 2) * 28, 4, 4);
    }
  } else if (slug.includes('drone')) {
    // Sponsor Airdrop Drone
    const bob = Math.sin(phase) * 7;
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(74, 102 + bob);
    ctx.lineTo(182, 102 + bob);
    ctx.stroke();
    // Rotors
    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 3;
    for (const rx of [74, 182]) {
      const rw = 16 + (frameIndex % 2 === 0 ? 8 : 0);
      ctx.beginPath();
      ctx.moveTo(rx - rw, 94 + bob);
      ctx.lineTo(rx + rw, 94 + bob);
      ctx.stroke();
    }
    // Body + Airdrop Crate
    drawIsometricBox(ctx, 128, 120 + bob, 32, 22, 14, '#334155', '#1E293B', '#0F172A', '#94A3B8');
    drawIsometricBox(ctx, 128, 154 + bob, 26, 26, 22, '#FBBF24', '#F7931A', '#B45309', '#FEF3C7');
  } else if (slug.includes('menubar')) {
    // Monochrome macOS Menu Bar Template
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(128, 48);
    ctx.lineTo(196, 86);
    ctx.lineTo(196, 166);
    ctx.lineTo(128, 206);
    ctx.lineTo(60, 166);
    ctx.lineTo(60, 86);
    ctx.closePath();
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.font = 'bold 74px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('#', 128, 130);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    // Default static isometric icon / board / environment card preview
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(28, 28, 200, 200, 36);
    ctx.fill();
    ctx.stroke();
    drawIsometricBox(ctx, 128, 152, 54, 54, 48, '#334155', '#1E293B', '#0F172A', '#06B6D4');
    ctx.fillStyle = '#F7931A';
    ctx.beginPath();
    ctx.arc(128, 108, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  void cx;
  void cy;
}

/**
 * Renders a complete horizontal sprite sheet Data URL (frameCount * cellSize x cellSize)
 * with slight intentional offset variation so the user can see Auto-Align & Re-Pack snap it cleanly.
 */
export function createProceduralSpriteSheetDataUrl(
  slug: string,
  frameCount: number,
  cellSize = 256
): string {
  const canvas = document.createElement('canvas');
  canvas.width = cellSize * frameCount;
  canvas.height = cellSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < frameCount; i++) {
    ctx.save();
    ctx.translate(i * cellSize, 0);
    drawProceduralAssetFrame(ctx, slug, i, frameCount, cellSize);
    ctx.restore();
  }
  return canvas.toDataURL('image/png');
}
