export function normalizeBrazilPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length !== 10 && local.length !== 11) return null;
  if (local.startsWith("0")) return null;
  return `55${local}`;
}

export function formatBrazilPhone(normalized: string): string {
  const local = normalized.startsWith("55") ? normalized.slice(2) : normalized;
  const area = local.slice(0, 2);
  const number = local.slice(2);
  if (number.length === 9) return `(${area}) ${number.slice(0, 5)}-${number.slice(5)}`;
  return `(${area}) ${number.slice(0, 4)}-${number.slice(4)}`;
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
