#!/usr/bin/env node
// Gera docs/01-roteiro-dia-a-dia.md a partir de dados/viagem.json (texto para ler, com links "Ir").
// Uso: node app/scripts/gerar-docs.mjs            → grava o arquivo
//      node app/scripts/gerar-docs.mjs --conferir → só mostra se o arquivo está igual ao JSON

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CAMINHO_DOC = resolve(RAIZ, 'docs/01-roteiro-dia-a-dia.md');
const D = JSON.parse(readFileSync(resolve(RAIZ, 'dados/viagem.json'), 'utf8'));

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const EMOJI = { voo: '✈️', transfer: '🚐', passeio: '🥾', refeicao: '🍽️', livre: '🧭', reuniao: '👥', hospedagem: '🛏️' };
const ALERTA = { info: 'ℹ️:', atencao: '🟠 Atenção:', risco: '🔴 RISCO:' };
const dois = (n) => String(n).padStart(2, '0');

function ir(id) {
  const l = D.lugares[id];
  if (!l) return '';
  const destino = Array.isArray(l.coords) ? `${l.coords[0]},${l.coords[1]}` : (l.mapsQuery || [l.nome, l.endereco].filter(Boolean).join(', '));
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}`;
}
const links = (ids) => ids.filter((id) => D.lugares[id]).map((id) => `[${D.lugares[id].nome}](${ir(id)})`).join(', ');

function gerar(dataGeracao) {
  const [a, m, d] = dataGeracao.split('-');
  const linhas = [
    `# Roteiro dia a dia — ${D.meta?.titulo || 'Viagem'}`,
    '',
    `*Gerado a partir de \`dados/viagem.json\` em ${d}/${m}/${a}. Para mudar algo, edite o JSON (ou peça ao Claude) — não este arquivo.*`,
    '',
    '',
    'Legenda: ✅ seu pedido · 💡 sugestão do Claude · ⏳ a definir/aguardando · 🔔 alarme',
    '',
    '',
  ];
  D.dias.forEach((dia, n) => {
    const [, mm, dd] = dia.data.split('-').map(Number);
    const regiao = D.regioes[dia.regiao] || {};
    linhas.push(`## Dia ${n + 1} · ${dia.diaSemana}, ${dois(dd)}/${MESES[mm - 1]} — ${dia.titulo}`, '');
    linhas.push(`Região: **${regiao.nome || dia.regiao}** · Fuso: ${D.meta?.fusos?.[dia.tz] || dia.tz}`, '');
    for (const al of dia.alertas || []) linhas.push(`> ${ALERTA[al.nivel] || ALERTA.info} ${al.texto}`, '');
    linhas.push('');
    if ((dia.agenda || []).length) {
      linhas.push('**Agenda**', '');
      for (const it of dia.agenda) {
        linhas.push(`- ${it.hora || '—'} ${EMOJI[it.tipo] || '•'} ${it.titulo}${it.status ? ' ⏳' : ''}${it.detalhe ? ` — ${it.detalhe}` : ''}${it.lugar ? ` · [Ir](${ir(it.lugar)})` : ''}`);
      }
      linhas.push('');
    }
    if ((dia.lembretes || []).length) {
      linhas.push('**Não esquecer**', '');
      for (const l of dia.lembretes) {
        linhas.push(`- [ ] ${l.origem === 'claude' ? '💡' : '✅'} ${l.texto}${l.alarme ? ` 🔔 ${l.alarme}` : ''}${l.detalhe ? ` — ${l.detalhe}` : ''}`);
      }
      linhas.push('');
    }
    const h = D.hospedagens[dia.dormir];
    linhas.push(`**Dormir:** ${h ? `${h.nome} ([Ir](${ir(h.lugar)}))` : (dia.dormirNota || '—')}`, '');
    if ((regiao.explorar || []).length) linhas.push(`**Explorar na região:** ${links(regiao.explorar)}`, '');
    if ((regiao.restaurantes || []).length) linhas.push(`**Onde comer na região:** ${links(regiao.restaurantes)}`, '');
    if (dia.nota) linhas.push(`*${dia.nota}*`, '');
    linhas.push('');
  });
  return linhas.join('\n').replace(/\n+$/, '\n');
}

const atual = readFileSync(CAMINHO_DOC, 'utf8');
if (process.argv.includes('--conferir')) {
  const dataAtual = (atual.match(/em (\d{2})\/(\d{2})\/(\d{4})\./) || []).slice(1).reverse().join('-');
  const igual = gerar(dataAtual) === atual;
  console.log(igual ? 'docs/01 está igual ao JSON ✅' : 'docs/01 está desatualizado: rode sem --conferir para gerar de novo.');
  process.exit(igual ? 0 : 1);
}
const hoje = new Date();
writeFileSync(CAMINHO_DOC, gerar(`${hoje.getFullYear()}-${dois(hoje.getMonth() + 1)}-${dois(hoje.getDate())}`));
console.log('✓ docs/01-roteiro-dia-a-dia.md gerado');
