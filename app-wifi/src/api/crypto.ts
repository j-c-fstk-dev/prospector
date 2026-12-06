// Utilitários de criptografia usados no pareamento (WebCrypto).
// O código da etiqueta nunca trafega pela rede: só provas HMAC.

const enc = new TextEncoder();

export function hex(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function randomHex(n: number): string {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return hex(b);
}

export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}

export async function hmac(keyHex: string, msg: string): Promise<string> {
  const raw = new Uint8Array(keyHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}

// Comparação em tempo constante (evita vazar quantos caracteres batem).
export function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Código de pareamento da etiqueta: 16 caracteres base32 sem ambíguos (80 bits),
// impresso como XXXX-XXXX-XXXX-XXXX.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem I, L, O, 0, 1

export function gerarCodigo(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  const s = Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
  return s.match(/.{4}/g)!.join('-');
}

export function normalizarCodigo(c: string): string {
  return c.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Chave derivada do código. O firmware guarda só esta chave.
export async function chaveDoCodigo(codigo: string): Promise<string> {
  return sha256('prospector-pair-v1:' + normalizarCodigo(codigo));
}

// Conteúdo do QR da etiqueta: PRS1:<id>:<codigo>
export function lerQr(texto: string): { id: string; codigo: string } | null {
  const m = texto.trim().match(/^PRS1:([A-Z0-9-]+):([A-Z0-9-]+)$/i);
  if (!m) return null;
  return { id: m[1].toUpperCase(), codigo: m[2].toUpperCase() };
}

export function montarQr(id: string, codigo: string): string {
  return `PRS1:${id}:${codigo}`;
}
