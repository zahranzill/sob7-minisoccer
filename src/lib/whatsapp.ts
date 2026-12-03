/**
 * Membuat tautan WhatsApp (wa.me) untuk menghubungi admin SOB.7 Mini Soccer.
 */
export function buildWhatsAppUrl(whatsappNumber: string, message?: string): string {
  const digits = whatsappNumber.replace(/[^\d]/g, '');
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  const base = `https://wa.me/${normalized}`;
  if (!message) {
    return base;
  }
  return `${base}?text=${encodeURIComponent(message)}`;
}
