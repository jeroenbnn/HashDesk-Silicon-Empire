import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GAME_CONFIG } from './gameBible';
import {
  buildMacOsAppZip,
  generateInfoPlist,
  generateMacOsLauncherScript,
  generateStandaloneMacOsGameHtml,
  MACOS_APP_BUNDLE_DIR,
} from './macosAppBundler';

test('generateInfoPlist creates valid macOS bundle metadata', () => {
  const plist = generateInfoPlist('1.2.3');
  assert.ok(plist.includes('<key>CFBundleExecutable</key>'));
  assert.ok(plist.includes('<string>HashDesk</string>'));
  assert.ok(plist.includes('<string>1.2.3</string>'));
});

test('generateMacOsLauncherScript invokes native macOS Cocoa WKWebView + NSStatusBar', () => {
  const script = generateMacOsLauncherScript();
  assert.ok(script.startsWith('#!/bin/bash'));
  assert.ok(script.includes("ObjC.import('Cocoa')"));
  assert.ok(script.includes("ObjC.import('WebKit')"));
  assert.ok(script.includes('NSStatusBar'));
});

test('generateStandaloneMacOsGameHtml safely escapes script-breaking characters in config', () => {
  const evilConfig = {
    ...DEFAULT_GAME_CONFIG,
    miners: [
      {
        ...DEFAULT_GAME_CONFIG.miners[0],
        name: '</script><script>alert(1)</script>',
      },
    ],
  };
  const html = generateStandaloneMacOsGameHtml(evilConfig, {
    updatedAt: new Date().toISOString(),
    images: [],
    animations: [],
  });
  assert.ok(!html.includes('</script><script>alert(1)</script>'));
  assert.ok(html.includes('\\u003c/script\\u003e'));
});

test('buildMacOsAppZip bundles .app structure, executable launcher, and sanitized assets', () => {
  const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const res = buildMacOsAppZip({
    config: DEFAULT_GAME_CONFIG,
    manifest: {
      updatedAt: new Date().toISOString(),
      images: [
        {
          name: 'app_icon_squircle',
          category: 'icons',
          relativePath: 'game-client/assets/images/icons/app_icon_squircle.png',
          url: '/workspace-assets/images/icons/app_icon_squircle.png',
          sizeBytes: fakePng.length,
        },
      ],
      animations: [],
    },
    assetFiles: [
      {
        relativeAssetPath: 'images/icons/app_icon_squircle.png',
        data: fakePng,
      },
      {
        relativeAssetPath: '../../evil/escape.png',
        data: fakePng,
      },
    ],
  });

  assert.equal(res.filename, 'HashDesk-Silicon-Empire.app.zip');
  assert.equal(res.includedAssetsCount, 2);
  assert.ok(res.zipBuffer.length > 5000);
  // Confirm ZIP binary contains our .app paths and never contains raw '..' traversal
  const ascii = res.zipBuffer.toString('latin1');
  assert.ok(ascii.includes(`${MACOS_APP_BUNDLE_DIR}/Contents/Info.plist`));
  assert.ok(ascii.includes(`${MACOS_APP_BUNDLE_DIR}/Contents/MacOS/HashDesk`));
  assert.ok(ascii.includes(`${MACOS_APP_BUNDLE_DIR}/Contents/Resources/game/index.html`));
  assert.ok(ascii.includes(`${MACOS_APP_BUNDLE_DIR}/Contents/Resources/AppIcon.png`));
  assert.ok(!ascii.includes('../../evil'));
});
