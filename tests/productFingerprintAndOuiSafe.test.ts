import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolveProductFingerprint, EXTENDED_IANA_PEN_CATALOG } from '../services/productFingerprintCatalog';
import { classifyDeviceHybrid } from '../services/ouiClassifier';

const require = createRequire(import.meta.url);
const ouiUpdater = require('../scripts/update-oui-db.js');

const KO_STRINGS = {
  lang: 'ko',
  deviceTypes: {
    router: '공유기 / 방화벽 / AP',
    nas: 'NAS 서버',
    printer: '네트워크 프린터',
    copier: '복사기 / 복합기 (MFP)',
    cctv: 'IP 카메라 / CCTV',
    power: '전력제어 / UPS / PDU',
    iot: 'IoT / 스마트홈',
    linux: '리눅스/서버',
  },
};

test('IANA PEN catalog and Recog-style banner matcher identify product vendor and model', () => {
  assert.equal(EXTENDED_IANA_PEN_CATALOG[318].vendor, 'APC / Schneider Electric');
  assert.equal(EXTENDED_IANA_PEN_CATALOG[6574].category, 'nas');
  assert.equal(EXTENDED_IANA_PEN_CATALOG[1602].category, 'copier');

  const apcMatch = resolveProductFingerprint({
    snmpSysObjectId: '1.3.6.1.4.1.318.1.3.27',
    snmpSysDescr: 'APC Web/SNMP Management Card Smart-UPS SRT 3000',
  });
  assert.equal(apcMatch.matched, true);
  assert.equal(apcMatch.pen, 318);
  assert.equal(apcMatch.vendor, 'APC / Schneider Electric');
  assert.equal(apcMatch.category, 'power');
  assert.match(apcMatch.model || '', /Smart-UPS SRT 3000/i);

  const iptimeMatch = resolveProductFingerprint({
    webTitle: 'ipTIME AX8004M Wireless Router',
  });
  assert.equal(iptimeMatch.matched, true);
  assert.equal(iptimeMatch.vendor, 'EFM Networks (ipTIME)');
  assert.equal(iptimeMatch.category, 'router');
  assert.equal(iptimeMatch.model, 'ipTIME AX8004M');
});

test('classifyDeviceHybrid upgrades chipset OEM and LAA devices using commercial-safe product fingerprints', () => {
  // Realtek chipset NIC on a Synology NAS
  const nasResult = classifyDeviceHybrid('Realtek Semiconductor Corp.', [22, 5000, 5001], KO_STRINGS, {
    mac: '00:E0:4C:11:22:33',
    ip: '192.168.0.50',
    hostname: 'synology-nas',
    webTitle: 'Synology DiskStation DS923+ DSM',
    snmpSysObjectId: '1.3.6.1.4.1.6574.1',
    lang: 'ko',
  });
  assert.equal(nasResult.deviceCategory, 'nas');
  assert.equal(nasResult.realVendor, 'Synology Inc.');
  assert.equal(nasResult.model, 'Synology DS923+');
  assert.match(nasResult.vendorSource || '', /IANA PEN 6574/);

  // Hikvision NVR/Camera behind generic Intel MAC
  const camResult = classifyDeviceHybrid('Intel Corporate', [80, 554], KO_STRINGS, {
    mac: '3C:6A:A7:01:02:03',
    ip: '192.168.0.70',
    webTitle: 'Hikvision DS-2CD2087G2-LU',
    lang: 'ko',
  });
  assert.equal(camResult.deviceCategory, 'cctv');
  assert.equal(camResult.realVendor, 'Hikvision');
  assert.equal(camResult.model, 'Hikvision DS-2CD2087G2-LU');

  // Office MFP Copier identified via IANA PEN 367 + Ricoh model banner
  const copierResult = classifyDeviceHybrid('Unknown Vendor', [80, 161, 9100], KO_STRINGS, {
    mac: '02:AB:CD:12:34:56',
    ip: '192.168.0.99',
    snmpSysObjectId: '1.3.6.1.4.1.367.1.1',
    snmpSysDescr: 'RICOH IM C4500 Multifunction Printer',
    lang: 'ko',
  });
  assert.equal(copierResult.deviceCategory, 'copier');
  assert.equal(copierResult.realVendor, 'Ricoh');
  assert.equal(copierResult.model, 'Ricoh IM C4500');
});

test('update-oui-db uses strictly commercial-safe official IEEE 5-registry sources without GPL/NPSL', () => {
  const sourceUrls = Object.values(ouiUpdater.SOURCES) as string[];
  assert.equal(sourceUrls.length, 5);
  for (const url of sourceUrls) {
    assert.ok(url.startsWith('https://standards-oui.ieee.org/'), `Unexpected non-IEEE URL: ${url}`);
    assert.equal(url.includes('wireshark'), false);
    assert.equal(url.includes('nmap'), false);
  }

  const { content, stats } = ouiUpdater.buildIeeeMasterDatabase(
    {
      cid: '02-00-01   (hex)\t\tTest CID Corp\n00-11-22   (hex)\t\tCID Shadow Vendor\n',
      oui: '00-11-22   (hex)\t\tOfficial MA-L Corp\nAA-BB-CC   (hex)\t\tIEEE Registration Authority\n',
      mam: 'AA-BB-CC   (hex)\t\tIEEE Registration Authority\n100000-1FFFFF     (base 16)\t\tTest MA-M Vendor\n',
      oui36: '70-B3-D5   (hex)\t\tIEEE Registration Authority\n024000-024FFF     (base 16)\t\tTest MA-S Vendor\n',
      iab: '00-50-C2   (hex)\t\tIEEE Registration Authority\n123000-123FFF     (base 16)\t\tLegacy IAB Vendor\n',
    },
    { noLegacy: true, minEntries: 1 }
  );

  assert.equal(stats.parsed.ieeeCid, 2);
  assert.equal(stats.parsed.ieeeMal, 1);
  assert.equal(stats.parsed.ieeeMam, 1);
  assert.equal(stats.parsed.ieeeMas, 1);
  assert.equal(stats.parsed.ieeeIab, 1);
  assert.equal(stats.written.total, 5);

  assert.match(content, /^00:11:22\tOfficial MA-L Corp$/m);
  assert.match(content, /^02:00:01\tTest CID Corp$/m);
  assert.match(content, /^AA:BB:CC:10\/28\tTest MA-M Vendor$/m);
  assert.match(content, /^70:B3:D5:02:40\/36\tTest MA-S Vendor$/m);
  assert.match(content, /^00:50:C2:12:30\/36\tLegacy IAB Vendor$/m);
  assert.equal(content.includes('IEEE Registration Authority\n'), false);
  assert.equal(content.toLowerCase().includes('wireshark'), false);
});

test('classifyDeviceHybrid identifies newly researched Korean, multi-gig 2.5G/10G, and industrial switching hubs accurately', () => {
  // Piolink TiFRONT via IANA PEN 10188
  const piolink = classifyDeviceHybrid('Piolink', [22, 80, 161], KO_STRINGS, {
    mac: '00:0E:AA:11:22:33',
    ip: '10.10.1.2',
    snmpSysObjectId: '1.3.6.1.4.1.10188.1.10',
    snmpSysDescr: 'PIOLINK TiFRONT-CS2428G PLOS',
    lang: 'ko',
  });
  assert.equal(piolink.deviceCategory, 'switch');
  assert.match(piolink.model || '', /TiFRONT/i);

  // ipTIME SG2400M switching hub must NOT misclassify as router
  const iptimeSwitch = classifyDeviceHybrid('EFM Networks', [80], KO_STRINGS, {
    mac: '88:36:6C:11:22:33',
    ip: '192.168.0.2',
    webTitle: 'ipTIME SG2400M Managed Switch',
    lang: 'ko',
  });
  assert.equal(iptimeSwitch.deviceCategory, 'switch');
  assert.equal(iptimeSwitch.model, 'ipTIME SG2400M');

  // netis ST3108S switching hub
  const netisSwitch = classifyDeviceHybrid('SHENZHEN NETIS TECHNOLOGY', [], KO_STRINGS, {
    mac: '04:5E:A4:11:22:33',
    ip: '192.168.0.15',
    hostname: 'netis-st3108s',
    lang: 'ko',
  });
  assert.equal(netisSwitch.deviceCategory, 'switch');

  // QNAP QSW-M2106 must classify as switch, while QNAP TS-464 stays NAS
  const qnapSwitch = classifyDeviceHybrid('QNAP Systems, Inc.', [80, 443], KO_STRINGS, {
    mac: '24:5E:BE:00:11:22',
    ip: '192.168.1.20',
    webTitle: 'QSW-M2106-4C QSS',
    lang: 'ko',
  });
  assert.equal(qnapSwitch.deviceCategory, 'switch');
  assert.equal(qnapSwitch.model, 'QNAP QSW-M2106-4C');

  // Aruba Instant On 1930 (JL682A) + Cisco CBS350 + Community 2.5G switch + Asustor NAS guardrail
  const aruba1930 = classifyDeviceHybrid('Hewlett Packard Enterprise', [80, 443, 161], KO_STRINGS, {
    mac: '90:20:C2:00:11:22',
    ip: '192.168.1.3',
    snmpSysObjectId: '1.3.6.1.4.1.14823.1.1',
    snmpSysDescr: 'Aruba Instant On 1930 24G 4SFP+ JL682A',
    lang: 'ko',
  });
  assert.equal(aruba1930.deviceCategory, 'switch');

  const cbs350 = classifyDeviceHybrid('Cisco Systems, Inc', [22, 80, 161], KO_STRINGS, {
    mac: '00:1A:2B:00:11:22',
    ip: '192.168.1.4',
    snmpSysObjectId: '1.3.6.1.4.1.9.6.1.104',
    snmpSysDescr: 'CBS350-24P-4G 24-Port PoE+ Managed Switch',
    lang: 'ko',
  });
  assert.equal(cbs350.deviceCategory, 'switch');
  assert.match(cbs350.model || '', /CBS350-24P-4G/);

  const keeplink = classifyDeviceHybrid('Realtek Semiconductor Corp.', [80], KO_STRINGS, {
    mac: '00:E0:4C:99:88:77',
    ip: '192.168.1.8',
    webTitle: 'KeepLink KP9000-9XH-X 2.5G Switch',
    lang: 'ko',
  });
  assert.equal(keeplink.deviceCategory, 'switch');

  const asustorNas = classifyDeviceHybrid('ASUSTOR Inc.', [80, 445], KO_STRINGS, {
    mac: '10:BF:48:00:11:22',
    ip: '192.168.1.55',
    hostname: 'ASUSTOR-AS5402T',
    lang: 'ko',
  });
  assert.equal(asustorNas.deviceCategory, 'nas');
});

test('classifyDeviceHybrid distinguishes international switching hubs from same-vendor routers, VoIP phones, and PLCs', () => {
  // Grandstream GWN7803 switch vs Grandstream GXP2130 VoIP phone
  const gwnSwitch = classifyDeviceHybrid('Grandstream Networks, Inc.', [80, 443, 161], KO_STRINGS, {
    mac: 'C0:74:AD:00:11:22',
    ip: '192.168.10.2',
    snmpSysObjectId: '1.3.6.1.4.1.42397.1.1',
    snmpSysDescr: 'Grandstream GWN7803 L2+ Managed Switch',
    lang: 'ko',
  });
  assert.equal(gwnSwitch.deviceCategory, 'switch');
  assert.equal(gwnSwitch.model, 'Grandstream GWN7803');

  const gxpPhone = classifyDeviceHybrid('Grandstream Networks, Inc.', [80, 5060], KO_STRINGS, {
    mac: 'C0:74:AD:00:11:33',
    ip: '192.168.10.55',
    webTitle: 'Grandstream GXP2130 IP Phone',
    lang: 'ko',
  });
  assert.notEqual(gxpPhone.deviceCategory, 'switch');

  // Teltonika TSW202 industrial switch vs Teltonika RUT950 router
  const tswSwitch = classifyDeviceHybrid('Teltonika UAB', [80, 443, 161], KO_STRINGS, {
    mac: '00:1E:42:00:11:22',
    ip: '192.168.10.3',
    snmpSysObjectId: '1.3.6.1.4.1.48690.2.1',
    snmpSysDescr: 'Teltonika TSW202 Managed Switch TSWOS',
    lang: 'ko',
  });
  assert.equal(tswSwitch.deviceCategory, 'switch');

  const rutRouter = classifyDeviceHybrid('Teltonika UAB', [80, 443, 161], KO_STRINGS, {
    mac: '00:1E:42:00:11:44',
    ip: '192.168.10.1',
    snmpSysObjectId: '1.3.6.1.4.1.48690.1.1',
    snmpSysDescr: 'Teltonika RUT950 LTE Router',
    lang: 'ko',
  });
  assert.equal(rutRouter.deviceCategory, 'router');

  // DrayTek VigorSwitch P1282 vs DrayTek Vigor2962 router
  const vigorSwitch = classifyDeviceHybrid('DrayTek Corp.', [80, 443, 161], KO_STRINGS, {
    mac: '00:50:7F:00:11:22',
    ip: '192.168.10.4',
    snmpSysObjectId: '1.3.6.1.4.1.7367.2.1',
    snmpSysDescr: 'VigorSwitch P1282 Managed PoE Switch',
    lang: 'ko',
  });
  assert.equal(vigorSwitch.deviceCategory, 'switch');
  assert.match(vigorSwitch.model || '', /VigorSwitch P1282/);

  const vigorRouter = classifyDeviceHybrid('DrayTek Corp.', [80, 443, 161], KO_STRINGS, {
    mac: '00:50:7F:00:11:55',
    ip: '192.168.10.1',
    snmpSysObjectId: '1.3.6.1.4.1.7367.1.1',
    snmpSysDescr: 'DrayTek Vigor2962 Dual-WAN Router',
    lang: 'ko',
  });
  assert.equal(vigorRouter.deviceCategory, 'router');

  // North America / EU / JP / Open-Networking switch families
  const altaSwitch = classifyDeviceHybrid('Alta Labs', [80, 443], KO_STRINGS, {
    mac: '70:B3:D5:00:11:22',
    ip: '192.168.10.5',
    hostname: 'alta-s24-poe',
    lang: 'ko',
  });
  assert.equal(altaSwitch.deviceCategory, 'switch');
  assert.equal(altaSwitch.model, 'Alta Labs S24-POE');

  const araknisSwitch = classifyDeviceHybrid('Snap One', [80, 443, 161], KO_STRINGS, {
    mac: '00:1B:63:00:11:22',
    ip: '192.168.10.6',
    snmpSysObjectId: '1.3.6.1.4.1.46419.1.1',
    snmpSysDescr: 'Araknis AN-520-SW-F-24 OvrC Switch',
    lang: 'ko',
  });
  assert.equal(araknisSwitch.deviceCategory, 'switch');

  const lancomSwitch = classifyDeviceHybrid('LANCOM Systems GmbH', [22, 443, 161], KO_STRINGS, {
    mac: '00:A0:57:00:11:22',
    ip: '192.168.10.7',
    snmpSysObjectId: '1.3.6.1.4.1.2356.1.1',
    snmpSysDescr: 'LANCOM GS-3126X Managed Switch',
    lang: 'ko',
  });
  assert.equal(lancomSwitch.deviceCategory, 'switch');
  assert.equal(lancomSwitch.model, 'LANCOM GS-3126X');

  const ruggedcomSwitch = classifyDeviceHybrid('Siemens AG', [22, 443, 161], KO_STRINGS, {
    mac: '00:0A:DC:00:11:22',
    ip: '192.168.10.8',
    snmpSysObjectId: '1.3.6.1.4.1.15004.1.1',
    snmpSysDescr: 'RUGGEDCOM RS900 Substation Switch',
    lang: 'ko',
  });
  assert.equal(ruggedcomSwitch.deviceCategory, 'switch');

  const alaxalaSwitch = classifyDeviceHybrid('ALAXALA Networks', [22, 161], KO_STRINGS, {
    mac: '00:12:E2:00:11:22',
    ip: '192.168.10.9',
    snmpSysObjectId: '1.3.6.1.4.1.21839.1.1',
    snmpSysDescr: 'ALAXALA AX2500S Core Switch',
    lang: 'ko',
  });
  assert.equal(alaxalaSwitch.deviceCategory, 'switch');

  const ufispaceSwitch = classifyDeviceHybrid('UfiSpace Co., Ltd.', [22, 161], KO_STRINGS, {
    mac: '8C:EA:1B:00:11:22',
    ip: '192.168.10.10',
    snmpSysObjectId: '1.3.6.1.4.1.51242.1.1',
    snmpSysDescr: 'UfiSpace S9600-32X SONiC Open Networking Switch',
    lang: 'ko',
  });
  assert.equal(ufispaceSwitch.deviceCategory, 'switch');

  const netonixSwitch = classifyDeviceHybrid('Netonix', [80, 443, 161], KO_STRINGS, {
    mac: 'EC:13:B2:00:11:22',
    ip: '192.168.10.11',
    snmpSysObjectId: '1.3.6.1.4.1.46242.1.1',
    snmpSysDescr: 'Netonix WS-12-250-DC WISP Switch',
    lang: 'ko',
  });
  assert.equal(netonixSwitch.deviceCategory, 'switch');
});

test('SNMP product OID subtrees disambiguate multi-product vendors (HP Printer vs ProCurve, Cisco ISR vs Catalyst, Dell iDRAC vs Switch)', () => {
  // HP JetDirect Printer (PEN 11 subtree .2.3.9.1) must NOT misclassify as HPE ProCurve switch even with generic ports
  const hpPrinter = classifyDeviceHybrid('Hewlett Packard', [80, 161], KO_STRINGS, {
    mac: '00:11:0A:22:33:44',
    ip: '192.168.20.30',
    snmpSysObjectId: '1.3.6.1.4.1.11.2.3.9.1',
    lang: 'ko',
  });
  assert.equal(hpPrinter.deviceCategory, 'printer');
  assert.match(hpPrinter.model || '', /LaserJet|JetDirect/i);

  const procurveSwitch = classifyDeviceHybrid('Hewlett Packard', [22, 161], KO_STRINGS, {
    mac: '00:11:0A:22:33:45',
    ip: '192.168.20.2',
    snmpSysObjectId: '1.3.6.1.4.1.11.2.3.7.11.160',
    lang: 'ko',
  });
  assert.equal(procurveSwitch.deviceCategory, 'switch');

  // Cisco ISR Router (PEN 9 subtree .1.1045) vs Catalyst Switch (.1.1745)
  const ciscoRouter = classifyDeviceHybrid('Cisco Systems, Inc', [22, 161], KO_STRINGS, {
    mac: '00:1A:2B:33:44:55',
    ip: '192.168.20.1',
    snmpSysObjectId: '1.3.6.1.4.1.9.1.1045',
    lang: 'ko',
  });
  assert.equal(ciscoRouter.deviceCategory, 'router');
  assert.match(ciscoRouter.model || '', /ISR/i);

  // Dell PowerEdge iDRAC (674.10892) vs Dell PowerSwitch (674.10895)
  const dellServer = classifyDeviceHybrid('Dell Inc.', [443, 161], KO_STRINGS, {
    mac: '18:66:DA:00:11:22',
    ip: '192.168.20.50',
    snmpSysObjectId: '1.3.6.1.4.1.674.10892.5',
    lang: 'ko',
  });
  assert.equal(dellServer.deviceCategory, 'linux');

  const dellSwitch = classifyDeviceHybrid('Dell Inc.', [22, 161], KO_STRINGS, {
    mac: '18:66:DA:00:11:33',
    ip: '192.168.20.3',
    snmpSysObjectId: '1.3.6.1.4.1.674.10895.3000',
    lang: 'ko',
  });
  assert.equal(dellSwitch.deviceCategory, 'switch');
});

test('Apple Hardware Model Identifiers and expanded series patterns populate exact models cleanly', () => {
  const macbookM3 = classifyDeviceHybrid('Unknown Vendor', [], KO_STRINGS, {
    mac: 'FA:22:33:44:55:66',
    isRandomizedMac: true,
    ip: '192.168.30.10',
    mdns: 'MacBook-Pro (model=Mac15,6)',
    mdnsServices: ['_companion-link._tcp.local'],
    lang: 'ko',
  });
  assert.equal(macbookM3.deviceCategory, 'macos');
  assert.equal(macbookM3.model, 'MacBook Pro 14 (M3 Pro/Max)');

  const iphone15pm = classifyDeviceHybrid('Apple, Inc.', [], KO_STRINGS, {
    mac: 'AC:BC:32:11:22:33',
    ip: '192.168.30.11',
    mdns: 'iPhone (model=iPhone16,2)',
    lang: 'ko',
  });
  assert.equal(iphone15pm.deviceCategory, 'apple_mobile');
  assert.equal(iphone15pm.model, 'iPhone 15 Pro Max');

  const homepod = classifyDeviceHybrid('Apple, Inc.', [], KO_STRINGS, {
    mac: 'AC:BC:32:11:22:44',
    ip: '192.168.30.12',
    mdns: 'Living Room (model=AudioAccessory6,1)',
    mdnsServices: ['_companion-link._tcp.local', '_airplay._tcp.local'],
    lang: 'ko',
  });
  assert.equal(homepod.deviceCategory, 'media');
  assert.equal(homepod.model, 'HomePod (2nd gen)');

  // Palo Alto firewall, Xerox copier, and WSD ONVIF model extraction
  const paFw = classifyDeviceHybrid('Palo Alto Networks', [443, 22], KO_STRINGS, {
    ip: '192.168.30.254',
    hostname: 'PA-440-HQ',
    lang: 'ko',
  });
  assert.equal(paFw.deviceCategory, 'router');
  assert.match(paFw.model || '', /PA-440/i);

  const xerox = classifyDeviceHybrid('Xerox Corporation', [80, 631, 9100], KO_STRINGS, {
    ip: '192.168.30.40',
    webTitle: 'Xerox VersaLink C405',
    lang: 'ko',
  });
  assert.equal(xerox.deviceCategory, 'copier');
  assert.match(xerox.model || '', /VersaLink C405/i);

  const onvifCam = classifyDeviceHybrid('Unknown Vendor', [80, 554], KO_STRINGS, {
    ip: '192.168.30.60',
    wsdInfo: 'onvif-hw:DS-2CD2143G2 | types:dn:NetworkVideoTransmitter',
    lang: 'ko',
  });
  assert.equal(onvifCam.deviceCategory, 'cctv');
  assert.equal(onvifCam.model, 'Hikvision DS-2CD2143G2');
});


