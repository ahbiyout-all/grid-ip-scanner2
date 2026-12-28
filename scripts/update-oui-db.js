#!/usr/bin/env node
/**
 * Builds master_oui.txt exclusively from official IEEE Registration Authority registries:
 *   - MA-L (24-bit): https://standards-oui.ieee.org/oui/oui.txt
 *   - MA-M (28-bit): https://standards-oui.ieee.org/oui28/mam.txt
 *   - MA-S (36-bit): https://standards-oui.ieee.org/oui36/oui36.txt
 *   - IAB  (36-bit): https://standards-oui.ieee.org/iab/iab.txt
 *   - CID  (24-bit): https://standards-oui.ieee.org/cid/cid.txt
 *
 * Commercial-safe by design: omits GPL (Wireshark manuf) and NPSL (Nmap) data sources.
 *
 * Output format (compatible with main.go MapOUIProvider):
 *   XX:XX:XX\tManufacturer
 *   XX:XX:XX:Y0/28\tManufacturer
 *   XX:XX:XX:YZ:00/36\tManufacturer
 *
 * Usage:
 *   node scripts/update-oui-db.js --local-dir /tmp/ieee_sync
 *   node scripts/update-oui-db.js --no-legacy --output /tmp/master_oui.txt --min-entries 1
 *   node scripts/update-oui-db.js   (downloads directly from official IEEE registries)
 */

const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_OUTPUT_PATH = path.join(ROOT_DIR, 'master_oui.txt');

const SOURCES = {
  oui: 'https://standards-oui.ieee.org/oui/oui.txt',
  mam: 'https://standards-oui.ieee.org/oui28/mam.txt',
  oui36: 'https://standards-oui.ieee.org/oui36/oui36.txt',
  iab: 'https://standards-oui.ieee.org/iab/iab.txt',
  cid: 'https://standards-oui.ieee.org/cid/cid.txt',
};

function cleanVendor(raw) {
  return String(raw || '')
    .replace(/\t+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^"+|"+$/g, '')
    .trim();
}

function isIeeePlaceholderVendor(vendor) {
  const lower = String(vendor || '').toLowerCase();
  return !lower || lower === 'ieee registration authority' || lower === 'ieee registration authority.';
}

function formatMacBytes(hex) {
  const out = [];
  for (let i = 0; i < hex.length; i += 2) {
    out.push(hex.slice(i, i + 2));
  }
  return out.join(':');
}

function normalizePrefixKey(rawPrefix) {
  const trimmed = String(rawPrefix || '').trim().toUpperCase();
  if (!trimmed) return null;
  let bits = 0;
  let addrPart = trimmed;
  if (trimmed.includes('/')) {
    const [p, b] = trimmed.split('/', 2);
    addrPart = p;
    bits = Number.parseInt(b, 10) || 0;
  }
  const hex = addrPart.replace(/[^0-9A-F]/g, '');
  if (bits === 28 && hex.length >= 7) {
    const h7 = hex.slice(0, 7);
    return { mapKey: h7, formatted: `${formatMacBytes(h7 + '0')}/28`, bits: 28 };
  }
  if (bits === 36 && hex.length >= 9) {
    const h9 = hex.slice(0, 9);
    return { mapKey: h9, formatted: `${formatMacBytes(h9 + '0')}/36`, bits: 36 };
  }
  if ((bits === 24 || bits === 0) && hex.length >= 6) {
    const h6 = hex.slice(0, 6);
    return { mapKey: h6, formatted: formatMacBytes(h6), bits: 24 };
  }
  return null;
}

function parseExistingMaster(content, entries) {
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 2) continue;
    const keyInfo = normalizePrefixKey(parts[0]);
    const vendor = cleanVendor(parts[parts.length - 1]);
    if (!keyInfo || isIeeePlaceholderVendor(vendor)) continue;
    entries.set(keyInfo.mapKey, {
      formatted: keyInfo.formatted,
      vendor,
      bits: keyInfo.bits,
      source: 'legacy',
    });
  }
}

function parseIeeeOuiMal(content, entries, sourceTag = 'ieee-mal') {
  let count = 0;
  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const m = line.match(/^([0-9A-Fa-f]{2}-[0-9A-Fa-f]{2}-[0-9A-Fa-f]{2})\s+\(hex\)\s+(.+)$/);
    if (!m) continue;
    const hex6 = m[1].replace(/-/g, '').toUpperCase();
    const vendor = cleanVendor(m[2]);
    if (isIeeePlaceholderVendor(vendor)) continue;
    entries.set(hex6, {
      formatted: formatMacBytes(hex6),
      vendor,
      bits: 24,
      source: sourceTag,
    });
    count++;
  }
  return count;
}

function parseIeeeRanged(content, bits, entries, sourceTag) {
  const nibbleCount = bits === 28 ? 7 : 9;
  const suffixNibbles = nibbleCount - 6;
  const resolvedSource = sourceTag || (bits === 28 ? 'ieee-mam' : 'ieee-mas');
  let currentHex6 = '';
  let count = 0;

  for (const rawLine of String(content || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    const hexMatch = line.match(/^([0-9A-Fa-f]{2}-[0-9A-Fa-f]{2}-[0-9A-Fa-f]{2})\s+\(hex\)\s*(.*)$/);
    if (hexMatch) {
      currentHex6 = hexMatch[1].replace(/-/g, '').toUpperCase();
      continue;
    }
    const baseMatch = line.match(/^([0-9A-Fa-f]{6})-([0-9A-Fa-f]{6})\s+\(base 16\)\s+(.+)$/);
    if (baseMatch && currentHex6.length === 6) {
      const rangeStart = baseMatch[1].toUpperCase().slice(0, suffixNibbles);
      const vendor = cleanVendor(baseMatch[3]);
      if (isIeeePlaceholderVendor(vendor)) continue;
      const mapKey = currentHex6 + rangeStart;
      const padded = mapKey + '0';
      entries.set(mapKey, {
        formatted: `${formatMacBytes(padded)}/${bits}`,
        vendor,
        bits,
        source: resolvedSource,
      });
      count++;
    }
  }
  return count;
}

function downloadUrl(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'GridIPScanner2-OUI-Updater/2.17.0' } },
      (res) => {
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          resolve(downloadUrl(res.headers.location));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      }
    );
    req.setTimeout(60000, () => req.destroy(new Error(`Timeout downloading ${url}`)));
    req.on('error', reject);
  });
}

function readOptionalFile(filePath) {
  if (!fs.existsSync(filePath)) return '';
  return fs.readFileSync(filePath, 'utf8');
}

async function downloadOptionalUrl(url) {
  try {
    return await downloadUrl(url);
  } catch {
    return '';
  }
}

async function loadSources(localDir) {
  if (localDir) {
    return {
      oui: fs.readFileSync(path.join(localDir, 'oui.txt'), 'utf8'),
      mam: readOptionalFile(path.join(localDir, 'mam.txt')),
      oui36: readOptionalFile(path.join(localDir, 'oui36.txt')),
      iab: readOptionalFile(path.join(localDir, 'iab.txt')),
      cid: readOptionalFile(path.join(localDir, 'cid.txt')),
    };
  }
  const [oui, mam, oui36, iab, cid] = await Promise.all([
    downloadUrl(SOURCES.oui),
    downloadUrl(SOURCES.mam),
    downloadUrl(SOURCES.oui36),
    downloadOptionalUrl(SOURCES.iab),
    downloadOptionalUrl(SOURCES.cid),
  ]);
  return { oui, mam, oui36, iab, cid };
}

function buildIeeeMasterDatabase(rawSources, options = {}) {
  const entries = new Map();
  let legacyCount = 0;

  if (!options.noLegacy && options.existingContent) {
    parseExistingMaster(options.existingContent, entries);
    legacyCount = entries.size;
  }

  // Merge order (increasing authority):
  //   legacy (optional) -> IEEE CID (24-bit) -> IEEE MA-L (oui.txt) -> MA-M -> MA-S -> IAB
  const cidCount = parseIeeeOuiMal(rawSources.cid, entries, 'ieee-cid');
  const malCount = parseIeeeOuiMal(rawSources.oui, entries, 'ieee-mal');
  const mamCount = parseIeeeRanged(rawSources.mam, 28, entries, 'ieee-mam');
  const masCount = parseIeeeRanged(rawSources.oui36, 36, entries, 'ieee-mas');
  const iabCount = parseIeeeRanged(rawSources.iab, 36, entries, 'ieee-iab');

  const minEntries = Number.isFinite(options.minEntries) ? options.minEntries : 50000;
  if (entries.size < minEntries) {
    throw new Error(
      `Refusing to write master_oui.txt: unexpectedly low entry count (${entries.size} < ${minEntries})`
    );
  }

  const sorted = Array.from(entries.entries()).sort(([ka, va], [kb, vb]) => {
    if (va.bits !== vb.bits) return va.bits - vb.bits;
    return ka.localeCompare(kb);
  });

  const malTotal = sorted.filter(([, v]) => v.bits === 24).length;
  const mamTotal = sorted.filter(([, v]) => v.bits === 28).length;
  const masTotal = sorted.filter(([, v]) => v.bits === 36).length;

  const header = [
    '# OUI Master Database - Commercial-Safe IEEE Official Format',
    `# Generated: ${new Date().toISOString()}`,
    `# Total Entries: ${sorted.length} (MA-L/CID: ${malTotal}, MA-M: ${mamTotal}, MA-S/IAB: ${masTotal})`,
    `# Sources: Official IEEE Registration Authority (oui.txt, mam.txt, oui36.txt, iab.txt, cid.txt)${
      options.noLegacy ? '' : ' + existing entries preserved'
    }`,
    '# License Note: Built strictly from official public IEEE Registration Authority registries (no GPL/NPSL data sources).',
    '# Format: OUI<tab>Manufacturer',
    '# Prefixes follow standard /28 (MA-M) or /36 (MA-S/IAB) notation. Bare prefixes are 24-bit MA-L/CID.',
    '#',
  ];

  const content = header.concat(sorted.map(([, v]) => `${v.formatted}\t${v.vendor}`)).join('\n') + '\n';

  return {
    content,
    stats: {
      legacyBefore: legacyCount,
      parsed: {
        ieeeCid: cidCount,
        ieeeMal: malCount,
        ieeeMam: mamCount,
        ieeeMas: masCount,
        ieeeIab: iabCount,
      },
      written: { total: sorted.length, mal: malTotal, mam: mamTotal, mas: masTotal },
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const localIdx = args.indexOf('--local-dir');
  const localDir = localIdx >= 0 ? args[localIdx + 1] : null;
  const outputIdx = args.indexOf('--output');
  const outputPath = outputIdx >= 0 ? path.resolve(args[outputIdx + 1]) : DEFAULT_OUTPUT_PATH;
  const minIdx = args.indexOf('--min-entries');
  const minEntries = minIdx >= 0 ? Number.parseInt(args[minIdx + 1], 10) : 50000;
  const noLegacy = args.includes('--no-legacy');

  const existingContent =
    !noLegacy && fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : '';

  const raw = await loadSources(localDir);
  const { content, stats } = buildIeeeMasterDatabase(raw, {
    existingContent,
    noLegacy,
    minEntries,
  });

  fs.writeFileSync(outputPath, content, 'utf8');

  console.log(
    JSON.stringify(
      {
        output: outputPath,
        ...stats,
      },
      null,
      2
    )
  );
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  SOURCES,
  cleanVendor,
  isIeeePlaceholderVendor,
  normalizePrefixKey,
  parseExistingMaster,
  parseIeeeOuiMal,
  parseIeeeRanged,
  buildIeeeMasterDatabase,
};
