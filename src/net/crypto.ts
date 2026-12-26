/**
 * Relays are public, so everything is encrypted with a key made from the party
 * code. Anyone with the code can read the party; nobody else can.
 */

// No 0/O, 1/I/L or U, to avoid mix-ups when a code is read aloud.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const CODE_LENGTH = 10;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function newPartyCode(): string {
  let out = '';
  while (out.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Reject the uneven tail so every letter is equally likely.
    if (byte < 256 - (256 % ALPHABET.length)) out += ALPHABET[byte % ALPHABET.length];
  }
  return out;
}

export function tidyCode(input: string): string {
  return input.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export function isPartyCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
}

/** ABCDE-FGHJK is easier to read than ten letters in a row. */
export const showCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

export interface PartyKeys {
  /** Public label used to find this party's messages. It does not reveal the code. */
  topic: string;
  key: CryptoKey;
}

export async function partyKeys(code: string): Promise<PartyKeys> {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('cap-the-flag/v1'), iterations: 310_000 },
      base,
      512,
    ),
  );
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const topic = [...bits.slice(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { topic, key };
}

const toBase64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function seal(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value))),
  );
  const out = new Uint8Array(12 + body.length);
  out.set(iv);
  out.set(body, 12);
  return toBase64(out);
}

/** Returns null for anything that was not sealed with this key. */
export async function open(key: CryptoKey, text: string): Promise<unknown | null> {
  try {
    const raw = fromBase64(text);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
    return JSON.parse(dec.decode(plain));
  } catch {
    return null;
  }
}
