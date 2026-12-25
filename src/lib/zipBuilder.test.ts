import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { buildZipArchive, crc32, sanitizeZipEntryName } from './zipBuilder';

test('crc32 matches standard IEEE test vector 123456789', () => {
  assert.equal(crc32(Buffer.from('123456789', 'utf-8')), 0xcbf43926);
});

test('sanitizeZipEntryName strips leading slashes and traversal segments', () => {
  assert.equal(sanitizeZipEntryName('/../../etc/passwd'), 'etc/passwd');
  assert.equal(sanitizeZipEntryName('MyApp.app\\Contents\\MacOS\\Run'), 'MyApp.app/Contents/MacOS/Run');
});

test('buildZipArchive writes valid PKZIP structure with Unix executable permissions', () => {
  const scriptContent = '#!/bin/bash\necho "Hello HashDesk"\n'.repeat(12);
  const zip = buildZipArchive([
    { name: 'Test.app/Contents/MacOS/Launch', data: scriptContent, mode: 0o755 },
    { name: 'Test.app/Contents/Info.plist', data: '<plist></plist>', mode: 0o644 },
  ]);

  // Verify local header signature at offset 0
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  // Verify EOCD signature at end of buffer
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
  // Entry count = 2
  assert.equal(zip.readUInt16LE(zip.length - 12), 2);

  // Locate Central Directory and verify executable Unix mode (0o100755) on first entry
  const cdOffset = zip.readUInt32LE(zip.length - 6);
  assert.equal(zip.readUInt32LE(cdOffset), 0x02014b50);
  const versionMadeBy = zip.readUInt16LE(cdOffset + 4);
  assert.equal(versionMadeBy >> 8, 3); // Unix
  const extAttr = zip.readUInt32LE(cdOffset + 38);
  assert.equal((extAttr >>> 16) & 0o777, 0o755);

  // Decompress first entry from local file header and verify exact content match
  const method = zip.readUInt16LE(8);
  const compSize = zip.readUInt32LE(18);
  const nameLen = zip.readUInt16LE(26);
  const extraLen = zip.readUInt16LE(28);
  const dataStart = 30 + nameLen + extraLen;
  const payload = zip.subarray(dataStart, dataStart + compSize);
  const restored = method === 8 ? zlib.inflateRawSync(payload) : payload;
  assert.equal(restored.toString('utf-8'), scriptContent);
});
