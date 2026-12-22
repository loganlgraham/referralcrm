import zipState from 'zip-state';
import { codes, lookup, lookupByState, type PostalLocation } from 'zipcodes';

import { openAIChatOptions } from '@/lib/openai-chat';

const stateCache = new Map<string, string>();
const locationZipCache = new Map<string, string[]>();
const locationTextStateCache = new Map<string, string>();

const stateNameToCode: Record<string, string> = {
  ALABAMA: 'AL',
  ALASKA: 'AK',
  ARIZONA: 'AZ',
  ARKANSAS: 'AR',
  CALIFORNIA: 'CA',
  COLORADO: 'CO',
  CONNECTICUT: 'CT',
  DELAWARE: 'DE',
  FLORIDA: 'FL',
  GEORGIA: 'GA',
  HAWAII: 'HI',
  IDAHO: 'ID',
  ILLINOIS: 'IL',
  INDIANA: 'IN',
  IOWA: 'IA',
  KANSAS: 'KS',
  KENTUCKY: 'KY',
  LOUISIANA: 'LA',
  MAINE: 'ME',
  MARYLAND: 'MD',
  MASSACHUSETTS: 'MA',
  MICHIGAN: 'MI',
  MINNESOTA: 'MN',
  MISSISSIPPI: 'MS',
  MISSOURI: 'MO',
  MONTANA: 'MT',
  NEBRASKA: 'NE',
  NEVADA: 'NV',
  NEW_HAMPSHIRE: 'NH',
  NEW_JERSEY: 'NJ',
  NEW_MEXICO: 'NM',
  NEW_YORK: 'NY',
  NORTH_CAROLINA: 'NC',
  NORTH_DAKOTA: 'ND',
  OHIO: 'OH',
  OKLAHOMA: 'OK',
  OREGON: 'OR',
  PENNSYLVANIA: 'PA',
  RHODE_ISLAND: 'RI',
  SOUTH_CAROLINA: 'SC',
  SOUTH_DAKOTA: 'SD',
  TENNESSEE: 'TN',
  TEXAS: 'TX',
  UTAH: 'UT',
  VERMONT: 'VT',
  VIRGINIA: 'VA',
  WASHINGTON: 'WA',
  WEST_VIRGINIA: 'WV',
  WISCONSIN: 'WI',
  WYOMING: 'WY',
  DISTRICT_OF_COLUMBIA: 'DC'
};

const extractStateCode = (content: string): string | null => {
  if (!content) return null;
  const match = content.toUpperCase().match(/\b([A-Z]{2})\b/);
  return match?.[1] ?? null;
};

/**
 * Maps a 5-digit US ZIP code to its two-letter state abbreviation.
 * Uses static lookup (no API). Returns null for invalid or unknown ZIPs.
 */
export function zipToState(zip: string): string | null {
  const trimmed = zip?.trim();
  if (!trimmed || !/^\d{5}$/.test(trimmed)) {
    return null;
  }
  const state = zipState(trimmed);
  return typeof state === 'string' ? state : null;
}

export function normalizeStateInput(location: string): string | null {
  if (!location) return null;
  const upper = location.toUpperCase();
  if (stateNameToCode[upper]) {
    return stateNameToCode[upper];
  }

  const condensed = upper.replace(/[^A-Z]/g, ' ').trim();
  if (stateNameToCode[condensed.replace(/\s+/g, '_')]) {
    return stateNameToCode[condensed.replace(/\s+/g, '_')];
  }

  if (/^[A-Z]{2}$/.test(upper)) {
    return upper;
  }

  return null;
}

export async function inferStateFromPostalCode(postalCode: string): Promise<string | null> {
  const trimmed = postalCode.trim();
  if (!trimmed) {
    return null;
  }

  const zip = trimmed.slice(0, 5);
  const cached = stateCache.get(zip);
  if (cached) {
    return cached;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return null;
  }

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        ...openAIChatOptions({ maxCompletionTokens: 12 }),
        messages: [
          {
            role: 'system',
            content:
              'You are a concise assistant that maps U.S. ZIP codes to their two-letter state abbreviation. Reply with only the two-letter state code.',
          },
          {
            role: 'user',
            content: `ZIP: ${zip}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      return null;
    }

    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content ?? '';
    const state = extractStateCode(content);
    if (state) {
      stateCache.set(zip, state);
    }
    return state ?? null;
  } catch (error) {
    console.error('Failed to infer state from ZIP', error);
    return null;
  }
}

export function knownZipCodes(values: readonly string[]): string[] {
  return [...new Set(values.map(value => value.trim())
    .filter(zip => /^\d{5}$/.test(zip) && lookup(zip)))];
}

/** Resolve unambiguous requests without relying on model-generated postal codes. */
export function localCoverage(description: string) {
  const input = description.trim();
  const postal = input.replace(/^(?:only\s+)?zip(?:\s+codes?)?s?[: ]+/i, '');
  if (/^\d{5}(?:-\d{4})?(?:[,;\s]+\d{5}(?:-\d{4})?)*$/.test(postal)) {
    const values = postal.split(/[,;\s]+/).map(value => value.slice(0, 5));
    const areas = new Map<string, string[]>();
    for (const zip of knownZipCodes(values)) {
      const place = lookup(zip);
      if (!place) continue;
      const label = place.city + ', ' + place.state;
      const codes = areas.get(label) ?? [];
      codes.push(zip);
      areas.set(label, codes);
    }
    return Array.from(areas, ([label, zipCodes]) => ({ label, zipCodes }));
  }

  const match = /^([^,]+?)(?:,\s*([a-z ]+)|\s+([a-z]{2}))$/i.exec(input);
  if (!match) return null;
  const state = normalizeStateInput(match[2] ?? match[3]);
  if (!state) return null;
  const city = match[1].trim().toLowerCase();
  const places = lookupByState(state).filter(place => /^\d{5}$/.test(place.zip) && place.city.toLowerCase() === city);
  if (!places.length) return null;
  return [{ label: places[0].city + ', ' + state, zipCodes: places.map(place => place.zip) }];
}

export async function inferZipCodesFromLocation(location: string): Promise<string[]> {
  const trimmed = location.trim();
  if (!trimmed) return [];
  const local = localCoverage(trimmed);
  if (local) return local.flatMap(area => area.zipCodes);
  const cached = locationZipCache.get(trimmed.toLowerCase());
  if (cached) return cached;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return [];

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        ...openAIChatOptions({ maxCompletionTokens: 512 }),
        messages: [
          {
            role: 'system',
            content:
              'Return at most 50 relevant U.S. ZIP codes for this city, state, county or ZIP description. Use only comma-separated five-digit ZIP codes.'
          },
          {
            role: 'user',
            content: `Location: ${trimmed}`,
          },
        ],
      }),
    });

    if (!response.ok) return [];
    const choice = (await response.json()).choices?.[0];
    if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') return [];
    const codes = knownZipCodes(choice.message.content.split(/[,\s]+/));
    if (codes.length) locationZipCache.set(trimmed.toLowerCase(), codes);
    return codes;
  } catch (error) {
    console.error('Failed to infer ZIPs from location', error);
    return [];
  }
}

/**
 * Infers the US state from freeform location text (e.g., propertyState, propertyAddress, borrowerCurrentAddress).
 * Uses OpenAI when regex parsing fails. Results are cached by normalized text.
 */
export async function inferStateFromLocationText(text: string): Promise<string | null> {
  const trimmed = text?.trim();
  if (!trimmed) {
    return null;
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = locationTextStateCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return null;
  }

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        ...openAIChatOptions({ maxCompletionTokens: 12 }),
        messages: [
          {
            role: 'system',
            content:
              'Extract the U.S. state from this text. Reply with only the two-letter state code (e.g., CA, TX). If unclear or not a US location, reply UNKNOWN.',
          },
          {
            role: 'user',
            content: trimmed,
          },
        ],
      }),
    });

    if (!response.ok) {
      return null;
    }

    const payload = await response.json();
    const content = payload?.choices?.[0]?.message?.content ?? '';
    const state = extractStateCode(content);
    if (state && state !== 'UNKNOWN') {
      locationTextStateCache.set(cacheKey, state);
      return state;
    }
    return null;
  } catch (error) {
    console.error('Failed to infer state from location text', error);
    return null;
  }
}

const radians = Math.PI / 180;
const radiusRadians = 25 / 3958.8;
const maxLatitudeChange = radiusRadians / radians;
const maxHaversine = Math.sin(radiusRadians / 2) ** 2;

function hasCenter(place: PostalLocation) {
  // The directory uses (0, 0) for some military ZIPs. Keep them only as exact matches.
  return Boolean(place.latitude && place.longitude);
}

// A city can have hundreds of ZIPs. Index once on first use to avoid scanning
// the entire national directory for every single origin.
const bands = new Map<number, PostalLocation[]>();
function latitudeBands() {
  if (bands.size) return bands;
  for (const place of Object.values(codes)) {
    if (!/^\d{5}$/.test(place.zip) || !hasCenter(place)) continue;
    const latitude = Math.floor(place.latitude);
    const band = bands.get(latitude) ?? [];
    band.push(place);
    bands.set(latitude, band);
  }
  return bands;
}

/** Include each original ZIP, then neighbors by distance to the nearest requested ZIP. */
export async function expandZipCodesBy25Miles(zipCodes: string[]): Promise<string[]> {
  const originals = knownZipCodes(zipCodes);
  if (!originals.length) return [];
  const index = latitudeBands();
  const distances = new Map(originals.map(zip => [zip, 0]));
  for (const zip of originals) {
    const origin = lookup(zip);
    if (!origin || !hasCenter(origin)) continue;
    const start = Math.floor(origin.latitude - maxLatitudeChange);
    const end = Math.floor(origin.latitude + maxLatitudeChange);
    const cosOrigin = Math.cos(origin.latitude * radians);
    for (let band = start; band <= end; band++) {
      for (const point of index.get(band) ?? []) {
        const lat = (point.latitude - origin.latitude) * radians;
        if (Math.abs(lat) > radiusRadians) continue;
        const lon = (point.longitude - origin.longitude) * radians;
        // zipcodes.radius rounds to whole miles. The haversine preserves the
        // unrounded great-circle cutoff and has the same ordering as distance.
        const haversine = Math.sin(lat / 2) ** 2 +
          cosOrigin * Math.cos(point.latitude * radians) * Math.sin(lon / 2) ** 2;
        if (haversine <= maxHaversine && haversine < (distances.get(point.zip) ?? Infinity)) {
          distances.set(point.zip, haversine);
        }
      }
    }
  }
  return [...distances].sort((a, b) => a[1] - b[1]).map(([zip]) => zip);
}
