export function normalizePhoneNumber(rawPhone, defaultCountryCode = '94') {
  if (!rawPhone) return null;
  const trimmed = String(rawPhone).trim();
  if (!trimmed) return null;

  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 10 && defaultCountryCode) {
    // Convenience for local Sri Lankan 07XXXXXXXX numbers
    digits = `${defaultCountryCode}${digits.slice(1)}`;
  }

  digits = digits.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;

  return {
    digits,
    e164: `+${digits}`,
  };
}

// Accurate GSM-7 vs UCS-2 SMS segment calculator
const GSM7_REGEX = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

export function calculateSmsSegments(text) {
  const str = String(text || '');
  if (!str.length) return 1;
  const isGsm = GSM7_REGEX.test(str);
  if (isGsm) {
    return str.length <= 160 ? 1 : Math.ceil(str.length / 153);
  }
  return str.length <= 70 ? 1 : Math.ceil(str.length / 67);
}
