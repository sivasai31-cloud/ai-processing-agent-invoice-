const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const INDIAN_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Pre-division)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
};

export const GSTIN_FORMAT_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function computeGstinCheckDigit(prefix14: string): string | null {
  const normalized = prefix14.trim().toUpperCase();
  if (normalized.length !== 14) return null;

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_ALPHABET.indexOf(normalized[i]);
    if (codePoint === -1) return null;
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const hash = Math.floor(product / 36) + (product % 36);
    sum += hash;
  }

  const remainder = sum % 36;
  const checkCodePoint = (36 - remainder) % 36;
  return GSTIN_ALPHABET[checkCodePoint] ?? null;
}

export interface GstinVerificationResult {
  raw: string;
  normalized: string;
  formatValid: boolean;
  stateCodeValid: boolean;
  stateName: string | null;
  checksumValid: boolean;
  expectedCheckDigit: string | null;
  actualCheckDigit: string | null;
  note: string;
}

export function validateIndianGstin(gstin: string): GstinVerificationResult {
  const normalized = gstin.trim().toUpperCase().replace(/\s+/g, '');
  const formatValid = GSTIN_FORMAT_REGEX.test(normalized);
  const stateCode = normalized.slice(0, 2);
  const stateName = INDIAN_STATE_CODES[stateCode] ?? null;
  const stateCodeValid = Boolean(stateName);

  if (!formatValid) {
    return {
      raw: gstin,
      normalized,
      formatValid: false,
      stateCodeValid,
      stateName,
      checksumValid: false,
      expectedCheckDigit: null,
      actualCheckDigit: normalized.length === 15 ? normalized[14] : null,
      note: 'GSTIN does not match the 15-character Indian GSTIN structure.',
    };
  }

  const expectedCheckDigit = computeGstinCheckDigit(normalized.slice(0, 14));
  const actualCheckDigit = normalized[14];
  const checksumValid = expectedCheckDigit !== null && expectedCheckDigit === actualCheckDigit;

  return {
    raw: gstin,
    normalized,
    formatValid: true,
    stateCodeValid,
    stateName,
    checksumValid,
    expectedCheckDigit,
    actualCheckDigit,
    note: checksumValid && stateCodeValid
      ? `Format & MOD-36 checksum valid locally (${stateName}). Official GSTN portal registration status is not queried.`
      : !stateCodeValid
        ? `Invalid GST state code prefix "${stateCode}".`
        : `Checksum mismatch: expected check digit "${expectedCheckDigit}", found "${actualCheckDigit}".`,
  };
}
