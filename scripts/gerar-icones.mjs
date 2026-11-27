#!/usr/bin/env node
// Gera os ícones PNG do app (vulcão com fumaça sobre um lago, ao nascer do sol).
// Node puro: desenha pixel a pixel com antisserrilhado e grava PNG com node:zlib.
// Uso: node scripts/gerar-icones.mjs   (só precisa rodar de novo se mudar o desenho)

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const PASTA = resolve(dirname(fileURLToPath(import.meta.url)), '../icons');

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mistura = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const CEU_TOPO = hex('#fde68a');
const CEU_BAIXO = hex('#f97316');
const LAGO = hex('#0e7490');

function dentroPoligono(x, y, pts) {
  let dentro = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

// Camadas, de trás para a frente. Coordenadas de 0 a 1 (y para baixo).
const CAMADAS = [
  { cor: hex('#fff7d6'), alfa: 0.95, circulo: [0.70, 0.42, 0.12] },
  { cor: hex('#7c4a2d'), alfa: 1, poligono: [[-0.10, 0.80], [0.16, 0.50], [0.22, 0.50], [0.46, 0.80]] },
  { cor: hex('#2b211c'), alfa: 1, poligono: [[0.04, 0.80], [0.40, 0.31], [0.53, 0.31], [0.96, 0.80]] },
  { cor: hex('#1a1411'), alfa: 1, poligono: [[0.49, 0.31], [0.53, 0.31], [0.96, 0.80], [0.66, 0.80]] },
  { cor: hex('#ef4444'), alfa: 1, poligono: [[0.415, 0.31], [0.515, 0.31], [0.50, 0.335], [0.43, 0.335]] },
  { cor: hex('#ffffff'), alfa: 0.95, circulo: [0.46, 0.24, 0.06] },
  { cor: hex('#ffffff'), alfa: 0.95, circulo: [0.53, 0.17, 0.075] },
  { cor: hex('#ffffff'), alfa: 0.95, circulo: [0.63, 0.11, 0.06] },
  { cor: LAGO, alfa: 1, retangulo: [-1, 0.80, 2, 2] },
  { cor: hex('#67e8f9'), alfa: 0.55, retangulo: [0.22, 0.865, 0.78, 0.882] },
  { cor: hex('#67e8f9'), alfa: 0.4, retangulo: [0.34, 0.925, 0.66, 0.94] },
];

function corNoPonto(x, y) {
  let cor = mistura(CEU_TOPO, CEU_BAIXO, Math.min(1, Math.max(0, y / 0.8)));
  for (const c of CAMADAS) {
    let dentro = false;
    if (c.circulo) { const [cx, cy, r] = c.circulo; dentro = (x - cx) ** 2 + (y - cy) ** 2 <= r * r; }
    else if (c.poligono) dentro = dentroPoligono(x, y, c.poligono);
    else if (c.retangulo) { const [x0, y0, x1, y1] = c.retangulo; dentro = x >= x0 && x <= x1 && y >= y0 && y <= y1; }
    if (dentro) cor = mistura(cor, c.cor, c.alfa);
  }
  return cor;
}

function desenhar(tamanho, escala = 1) {
  const AMOSTRAS = 4;
  const px = Buffer.alloc(tamanho * tamanho * 3);
  for (let py = 0; py < tamanho; py++) {
    for (let pxl = 0; pxl < tamanho; pxl++) {
      const soma = [0, 0, 0];
      for (let sy = 0; sy < AMOSTRAS; sy++) {
        for (let sx = 0; sx < AMOSTRAS; sx++) {
          const u = (pxl + (sx + 0.5) / AMOSTRAS) / tamanho;
          const v = (py + (sy + 0.5) / AMOSTRAS) / tamanho;
          // escala < 1 encolhe o desenho para a "zona segura" dos ícones maskable
          const c = corNoPonto((u - 0.5) / escala + 0.5, (v - 0.5) / escala + 0.5);
          soma[0] += c[0]; soma[1] += c[1]; soma[2] += c[2];
        }
      }
      const i = (py * tamanho + pxl) * 3;
      for (let k = 0; k < 3; k++) px[i + k] = Math.round(soma[k] / (AMOSTRAS * AMOSTRAS));
    }
  }
  return px;
}

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABELA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloco(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii');
  const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, crc]);
}
function png(tamanho, rgb) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0); ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8 bits, RGB (opaco: o iOS exige ícone sem transparência)
  const linhas = Buffer.alloc(tamanho * (tamanho * 3 + 1));
  for (let y = 0; y < tamanho; y++) {
    linhas[y * (tamanho * 3 + 1)] = 0;
    rgb.copy(linhas, y * (tamanho * 3 + 1) + 1, y * tamanho * 3, (y + 1) * tamanho * 3);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr), bloco('IDAT', deflateSync(linhas, { level: 9 })), bloco('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(PASTA, { recursive: true });
for (const [nome, tamanho, escala] of [
  ['apple-touch-icon.png', 180, 1],
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78],
  ['favicon-32.png', 32, 1],
]) {
  writeFileSync(resolve(PASTA, nome), png(tamanho, desenhar(tamanho, escala)));
  console.log(`✓ icons/${nome}`);
}
