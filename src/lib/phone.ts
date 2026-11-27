/**
 * Phone number normalization (South Africa default +27) and free wa.me deep-link builder.
 */

export function normalizePhoneToE164(raw: string, defaultCountryCode = "27"): string {
  const trimmed = raw.trim();
  const digitsOnly = trimmed.replace(/\D/g, "");
  if (!digitsOnly) return "";

  if (trimmed.startsWith("+")) {
    return `+${digitsOnly}`;
  }
  if (digitsOnly.startsWith("00")) {
    return `+${digitsOnly.slice(2)}`;
  }
  // Local SA format e.g. 0821234567 -> +27821234567
  if (digitsOnly.startsWith("0") && digitsOnly.length === 10) {
    return `+${defaultCountryCode}${digitsOnly.slice(1)}`;
  }
  if (digitsOnly.startsWith(defaultCountryCode) && digitsOnly.length >= 11) {
    return `+${digitsOnly}`;
  }
  return `+${digitsOnly}`;
}

export function e164ToWhatsAppId(phoneE164: string): string {
  return phoneE164.replace(/\D/g, "");
}

export function buildWaMeLink(phoneE164: string, prefilledMessage: string): string {
  const waId = e164ToWhatsAppId(phoneE164);
  return `https://wa.me/${waId}?text=${encodeURIComponent(prefilledMessage)}`;
}

export function isWithinFree24hWindow(lastClientMessageAt: Date | null | undefined, now = new Date()): boolean {
  if (!lastClientMessageAt) return false;
  const diffMs = now.getTime() - lastClientMessageAt.getTime();
  return diffMs >= 0 && diffMs < 24 * 60 * 60 * 1000;
}
