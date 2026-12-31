export function normalizePhoneNumber(rawPhone) {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return null;
  }

  const trimmed = rawPhone.trim();
  if (trimmed.endsWith('@g.us') || trimmed.endsWith('@s.whatsapp.net')) {
    const digits = trimmed.split('@')[0].replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 20) return null;
    return {
      digits,
      jid: trimmed,
      isGroup: trimmed.endsWith('@g.us'),
    };
  }

  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }

  if (digits.length < 7 || digits.length > 15) {
    return null;
  }

  return {
    digits,
    jid: `${digits}@s.whatsapp.net`,
    isGroup: false,
  };
}

export function extractPhoneFromJid(jid) {
  if (!jid || typeof jid !== 'string') return null;
  const userPart = jid.split('@')[0] || '';
  const phone = userPart.split(':')[0] || '';
  return phone.replace(/\D/g, '') || null;
}
