import type { DeviceCategoryId } from './ouiClassifier';

export interface AppleHardwareIdentifierMatch {
  identifier: string;
  category: DeviceCategoryId;
  type: string;
  os: string;
  model: string;
}

interface AppleIdCatalogEntry {
  category: DeviceCategoryId;
  type: string;
  os: string;
  model: string;
}

/**
 * Compact Apple Hardware Model Identifier lookup (mDNS _device-info._tcp / Bonjour model strings).
 * Avoids bundling thousands of carrier variants by indexing hardware identifiers directly.
 */
const APPLE_HARDWARE_ID_TABLE: Record<string, AppleIdCatalogEntry> = {
  // iPhone
  'iphone10,1': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 8' },
  'iphone10,4': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 8' },
  'iphone10,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 8 Plus' },
  'iphone10,5': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 8 Plus' },
  'iphone10,3': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone X' },
  'iphone10,6': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone X' },
  'iphone11,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone XS' },
  'iphone11,4': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone XS Max' },
  'iphone11,6': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone XS Max' },
  'iphone11,8': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone XR' },
  'iphone12,1': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 11' },
  'iphone12,3': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 11 Pro' },
  'iphone12,5': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 11 Pro Max' },
  'iphone12,8': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone SE (2nd gen)' },
  'iphone13,1': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 12 mini' },
  'iphone13,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 12' },
  'iphone13,3': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 12 Pro' },
  'iphone13,4': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 12 Pro Max' },
  'iphone14,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 13 Pro' },
  'iphone14,3': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 13 Pro Max' },
  'iphone14,4': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 13 mini' },
  'iphone14,5': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 13' },
  'iphone14,6': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone SE (3rd gen)' },
  'iphone14,7': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 14' },
  'iphone14,8': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 14 Plus' },
  'iphone15,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 14 Pro' },
  'iphone15,3': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 14 Pro Max' },
  'iphone15,4': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 15' },
  'iphone15,5': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 15 Plus' },
  'iphone16,1': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 15 Pro' },
  'iphone16,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 15 Pro Max' },
  'iphone17,1': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 16 Pro' },
  'iphone17,2': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 16 Pro Max' },
  'iphone17,3': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 16' },
  'iphone17,4': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 16 Plus' },
  'iphone17,5': { category: 'apple_mobile', type: 'iPhone', os: 'Apple iOS', model: 'iPhone 16e' },

  // iPad
  'ipad11,6': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad (8th gen)' },
  'ipad11,7': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad (8th gen)' },
  'ipad12,1': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad (9th gen)' },
  'ipad12,2': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad (9th gen)' },
  'ipad13,18': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad (10th gen)' },
  'ipad13,19': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad (10th gen)' },
  'ipad13,1': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air (4th gen)' },
  'ipad13,2': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air (4th gen)' },
  'ipad13,16': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air (M1)' },
  'ipad13,17': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air (M1)' },
  'ipad14,8': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air 11 (M2)' },
  'ipad14,9': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air 11 (M2)' },
  'ipad14,10': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air 13 (M2)' },
  'ipad14,11': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Air 13 (M2)' },
  'ipad14,1': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad mini (6th gen)' },
  'ipad14,2': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad mini (6th gen)' },
  'ipad16,1': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad mini (A17 Pro)' },
  'ipad16,2': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad mini (A17 Pro)' },
  'ipad13,4': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 11 (M1)' },
  'ipad13,8': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 12.9 (M1)' },
  'ipad14,3': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 11 (M2)' },
  'ipad14,4': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 11 (M2)' },
  'ipad14,5': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 12.9 (M2)' },
  'ipad14,6': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 12.9 (M2)' },
  'ipad16,3': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 11 (M4)' },
  'ipad16,4': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 11 (M4)' },
  'ipad16,5': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 13 (M4)' },
  'ipad16,6': { category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad Pro 13 (M4)' },

  // Apple Silicon & Intel Macs
  'macbookair10,1': { category: 'macos', type: 'MacBook Air', os: 'macOS', model: 'MacBook Air (M1)' },
  'mac14,2': { category: 'macos', type: 'MacBook Air', os: 'macOS', model: 'MacBook Air 13 (M2)' },
  'mac14,15': { category: 'macos', type: 'MacBook Air', os: 'macOS', model: 'MacBook Air 15 (M2)' },
  'mac15,12': { category: 'macos', type: 'MacBook Air', os: 'macOS', model: 'MacBook Air 13 (M3)' },
  'mac15,13': { category: 'macos', type: 'MacBook Air', os: 'macOS', model: 'MacBook Air 15 (M3)' },
  'macbookpro17,1': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 13 (M1)' },
  'macbookpro18,1': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M1 Pro)' },
  'macbookpro18,2': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M1 Max)' },
  'macbookpro18,3': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M1 Pro)' },
  'macbookpro18,4': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M1 Max)' },
  'mac14,7': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 13 (M2)' },
  'mac14,5': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M2 Max)' },
  'mac14,9': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M2 Pro)' },
  'mac14,6': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M2 Max)' },
  'mac14,10': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M2 Pro)' },
  'mac15,3': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M3)' },
  'mac15,6': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M3 Pro/Max)' },
  'mac15,7': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M3 Pro/Max)' },
  'mac15,8': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M3 Max)' },
  'mac15,9': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M3 Max)' },
  'mac15,10': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M3 Pro)' },
  'mac15,11': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M3 Max)' },
  'mac16,1': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M4)' },
  'mac16,5': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M4 Pro/Max)' },
  'mac16,6': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M4 Pro/Max)' },
  'mac16,7': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 16 (M4 Pro/Max)' },
  'mac16,8': { category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro 14 (M4 Pro/Max)' },
  'macmini9,1': { category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini (M1)' },
  'mac14,3': { category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini (M2)' },
  'mac14,12': { category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini (M2 Pro)' },
  'mac16,10': { category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini (M4)' },
  'mac16,11': { category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini (M4 Pro)' },
  'mac13,1': { category: 'macos', type: 'Mac Studio', os: 'macOS', model: 'Mac Studio (M1 Max/Ultra)' },
  'mac13,2': { category: 'macos', type: 'Mac Studio', os: 'macOS', model: 'Mac Studio (M1 Ultra)' },
  'mac14,13': { category: 'macos', type: 'Mac Studio', os: 'macOS', model: 'Mac Studio (M2 Max)' },
  'mac14,14': { category: 'macos', type: 'Mac Studio', os: 'macOS', model: 'Mac Studio (M2 Ultra)' },
  'mac14,8': { category: 'macos', type: 'Mac Pro', os: 'macOS', model: 'Mac Pro (M2 Ultra)' },
  'imac21,1': { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac 24 (M1)' },
  'imac21,2': { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac 24 (M1)' },
  'mac15,4': { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac 24 (M3)' },
  'mac15,5': { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac 24 (M3)' },
  'mac16,2': { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac 24 (M4)' },
  'mac16,3': { category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac 24 (M4)' },

  // Apple TV / HomePod
  'appletv5,3': { category: 'media', type: 'Apple TV', os: 'tvOS', model: 'Apple TV HD' },
  'appletv6,2': { category: 'media', type: 'Apple TV', os: 'tvOS', model: 'Apple TV 4K (1st gen)' },
  'appletv11,1': { category: 'media', type: 'Apple TV', os: 'tvOS', model: 'Apple TV 4K (2nd gen)' },
  'appletv14,1': { category: 'media', type: 'Apple TV', os: 'tvOS', model: 'Apple TV 4K (3rd gen)' },
  'audioaccessory1,1': { category: 'media', type: 'HomePod', os: 'audioOS', model: 'HomePod (1st gen)' },
  'audioaccessory1,2': { category: 'media', type: 'HomePod', os: 'audioOS', model: 'HomePod (1st gen)' },
  'audioaccessory5,1': { category: 'media', type: 'HomePod mini', os: 'audioOS', model: 'HomePod mini' },
  'audioaccessory6,1': { category: 'media', type: 'HomePod', os: 'audioOS', model: 'HomePod (2nd gen)' },
};

const APPLE_HW_ID_PATTERN =
  /\b((?:iphone|ipad|macbookpro|macbookair|macmini|macstudio|macpro|imac|mac|appletv|audioaccessory|watch)\d{1,2},\d{1,2})\b/i;

export function resolveAppleHardwareIdentifier(corpus: string): AppleHardwareIdentifierMatch | null {
  if (!corpus) return null;
  const match = corpus.match(APPLE_HW_ID_PATTERN);
  if (!match) return null;

  const rawId = match[1].toLowerCase();
  const exact = APPLE_HARDWARE_ID_TABLE[rawId];
  if (exact) {
    return {
      identifier: match[1],
      ...exact,
    };
  }

  // Fallback by prefix when newer minor revisions appear (e.g., Mac17,x or AudioAccessory7,x)
  if (rawId.startsWith('macbookpro')) return { identifier: match[1], category: 'macos', type: 'MacBook Pro', os: 'macOS', model: 'MacBook Pro' };
  if (rawId.startsWith('macbookair')) return { identifier: match[1], category: 'macos', type: 'MacBook Air', os: 'macOS', model: 'MacBook Air' };
  if (rawId.startsWith('macmini')) return { identifier: match[1], category: 'macos', type: 'Mac mini', os: 'macOS', model: 'Mac mini' };
  if (rawId.startsWith('macstudio')) return { identifier: match[1], category: 'macos', type: 'Mac Studio', os: 'macOS', model: 'Mac Studio' };
  if (rawId.startsWith('macpro')) return { identifier: match[1], category: 'macos', type: 'Mac Pro', os: 'macOS', model: 'Mac Pro' };
  if (rawId.startsWith('imac')) return { identifier: match[1], category: 'macos', type: 'iMac', os: 'macOS', model: 'iMac' };
  if (rawId.startsWith('mac')) return { identifier: match[1], category: 'macos', type: 'Mac', os: 'macOS', model: `Mac (${match[1]})` };
  if (rawId.startsWith('appletv')) return { identifier: match[1], category: 'media', type: 'Apple TV', os: 'tvOS', model: 'Apple TV' };
  if (rawId.startsWith('audioaccessory')) return { identifier: match[1], category: 'media', type: 'HomePod', os: 'audioOS', model: 'HomePod' };
  if (rawId.startsWith('watch')) return { identifier: match[1], category: 'apple_mobile', type: 'Apple Watch', os: 'watchOS', model: 'Apple Watch' };
  if (rawId.startsWith('ipad')) return { identifier: match[1], category: 'apple_mobile', type: 'iPad', os: 'Apple iPadOS', model: 'iPad' };

  return null;
}
