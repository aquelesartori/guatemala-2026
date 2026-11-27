// Criptografia compartilhada pelos scripts (Node puro, sem pacotes).
// O app faz exatamente o mesmo no navegador (ver app.js): PBKDF2-SHA256 + AES-GCM 256.

import { webcrypto } from 'node:crypto';

const cripto = globalThis.crypto ?? webcrypto;
const subtle = cripto.subtle;

// A especificação pede pelo menos 250.000. 600.000 é a recomendação atual da OWASP
// e ainda abre rápido no iPhone (a senha só é verificada ao abrir o app).
export const ITERACOES = 600000;

// Espaços nas pontas, espaços repetidos e maiúsculas não importam.
// Assim o corretor do iPhone não atrapalha. O app usa a mesma regra.
export function normalizarSenha(senha) {
  return String(senha).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

const paraB64 = (bytes) => Buffer.from(bytes).toString('base64');
const deB64 = (texto) => new Uint8Array(Buffer.from(texto, 'base64'));

async function derivarChave(senha, salt, iteracoes, usos) {
  const base = await subtle.importKey(
    'raw', new TextEncoder().encode(normalizarSenha(senha)), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iteracoes },
    base, { name: 'AES-GCM', length: 256 }, false, usos);
}

export async function criptografar(texto, senha, iteracoes = ITERACOES) {
  const salt = cripto.getRandomValues(new Uint8Array(16));
  const iv = cripto.getRandomValues(new Uint8Array(12));
  const chave = await derivarChave(senha, salt, iteracoes, ['encrypt']);
  const ct = await subtle.encrypt({ name: 'AES-GCM', iv }, chave, new TextEncoder().encode(texto));
  return { v: 1, iter: iteracoes, salt: paraB64(salt), iv: paraB64(iv), ct: paraB64(new Uint8Array(ct)) };
}

// Lança erro se a senha estiver errada ou o arquivo estiver corrompido.
export async function descriptografar(envelope, senha) {
  if (!envelope || envelope.v !== 1) throw new Error('Formato de arquivo criptografado desconhecido.');
  const chave = await derivarChave(senha, deB64(envelope.salt), envelope.iter, ['decrypt']);
  const claro = await subtle.decrypt({ name: 'AES-GCM', iv: deB64(envelope.iv) }, chave, deB64(envelope.ct));
  return new TextDecoder().decode(claro);
}
