import { describe, expect, it } from "vitest";
import { createVapidKeys, encryptPayload, fromBase64Url, isValidSubscription, vapidHeader } from "../src/worker/push";
import { toBase64Url } from "../src/worker/crypto";

const encoder = new TextEncoder();

async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

async function browser() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const publicRaw = new Uint8Array((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return { pair, publicRaw, auth, target: { endpoint: "https://push.exemplo.com/abc", p256dh: toBase64Url(publicRaw), auth: toBase64Url(auth) } };
}

async function decrypt(body: Uint8Array, client: Awaited<ReturnType<typeof browser>>) {
  const salt = body.slice(0, 16);
  const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idLength = body[20];
  const serverPublic = body.slice(21, 21 + idLength);
  const cipher = body.slice(21 + idLength);
  const serverKey = await crypto.subtle.importKey("raw", serverPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: serverKey } as unknown as SubtleCryptoDeriveKeyAlgorithm, client.pair.privateKey, 256));
  const info = new Uint8Array([...encoder.encode("WebPush: info\0"), ...client.publicRaw, ...serverPublic]);
  const ikm = await hkdf(client.auth, shared, info, 32);
  const key = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, aes, cipher));
  return { recordSize, idLength, plain };
}

describe("aviso no celular", () => {
  it("o celular consegue abrir a mensagem cifrada", async () => {
    const client = await browser();
    const message = JSON.stringify({ title: "Pedido novo #K7M2Q", body: "Ana · R$ 45,00", url: "/painel", tag: "pedido-K7M2Q" });
    const { recordSize, idLength, plain } = await decrypt(await encryptPayload(client.target, encoder.encode(message)), client);
    expect(recordSize).toBe(4096);
    expect(idLength).toBe(65);
    expect(plain[plain.length - 1]).toBe(2);
    expect(new TextDecoder().decode(plain.slice(0, -1))).toBe(message);
  });

  it("cada envio usa chave nova", async () => {
    const client = await browser();
    const first = await encryptPayload(client.target, encoder.encode("a"));
    const second = await encryptPayload(client.target, encoder.encode("a"));
    expect(toBase64Url(first.slice(21, 86))).not.toBe(toBase64Url(second.slice(21, 86)));
  });

  it("assinatura VAPID confere com a chave pública", async () => {
    const keys = await createVapidKeys();
    const header = await vapidHeader("https://fcm.googleapis.com/fcm/send/xyz", keys, "https://loja.exemplo.com", 1_800_000_000_000);
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const [, head, claims, signature, publicKey] = match!;
    expect(JSON.parse(new TextDecoder().decode(fromBase64Url(claims)))).toEqual({ aud: "https://fcm.googleapis.com", exp: 1_800_043_200, sub: "https://loja.exemplo.com" });
    const verifyKey = await crypto.subtle.importKey("raw", fromBase64Url(publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, verifyKey, fromBase64Url(signature), encoder.encode(`${head}.${claims}`));
    expect(ok).toBe(true);
  });

  it("recusa inscrição estranha", async () => {
    const client = await browser();
    expect(isValidSubscription(client.target)).toBe(true);
    expect(isValidSubscription({ ...client.target, endpoint: "http://push.exemplo.com" })).toBe(false);
    expect(isValidSubscription({ ...client.target, auth: "abc" })).toBe(false);
    expect(isValidSubscription({ ...client.target, endpoint: "nada" })).toBe(false);
  });
});
