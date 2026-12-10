import type { PixKeyType } from "./types";

export interface PixRequest {
  keyType: PixKeyType;
  key: string;
  name: string;
  city: string;
  amountCents: number;
  txid: string;
}

function field(id: string, value: string): string {
  const length = value.length;
  if (length > 99) throw new Error(`Campo Pix ${id} longo demais`);
  return id + String(length).padStart(2, "0") + value;
}

export function toPixText(value: string, maxLength: number): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, maxLength);
}

export function normalizePixKey(type: PixKeyType, raw: string): string | null {
  const value = raw.trim();
  const digits = value.replace(/\D/g, "");
  switch (type) {
    case "cpf":
      return digits.length === 11 ? digits : null;
    case "cnpj":
      return digits.length === 14 ? digits : null;
    case "phone": {
      const local = digits.startsWith("55") && digits.length >= 12 ? digits.slice(2) : digits;
      return local.length === 10 || local.length === 11 ? `+55${local}` : null;
    }
    case "email": {
      const lower = value.toLowerCase();
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower) && lower.length <= 77 ? lower : null;
    }
    case "random": {
      const lower = value.toLowerCase();
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(lower) ? lower : null;
    }
  }
}

export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let index = 0; index < payload.length; index++) {
    crc ^= payload.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildPixPayload(request: PixRequest): string {
  const key = normalizePixKey(request.keyType, request.key);
  if (!key) throw new Error("Chave Pix inválida");
  const name = toPixText(request.name, 25);
  const city = toPixText(request.city, 15);
  if (!name || !city) throw new Error("Nome e cidade do recebedor são obrigatórios");
  const txid = request.txid.replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const merchantAccount = field("00", "br.gov.bcb.pix") + field("01", key);
  const parts = [
    field("00", "01"),
    field("26", merchantAccount),
    field("52", "0000"),
    field("53", "986"),
  ];
  if (request.amountCents > 0) parts.push(field("54", (request.amountCents / 100).toFixed(2)));
  parts.push(field("58", "BR"), field("59", name), field("60", city), field("62", field("05", txid)));
  const withoutCrc = parts.join("") + "6304";
  return withoutCrc + crc16(withoutCrc);
}
