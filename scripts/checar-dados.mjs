#!/usr/bin/env node
// Valida dados/viagem.json antes de publicar.
// Uso (de qualquer pasta):  node app/scripts/checar-dados.mjs   ou   node scripts/checar-dados.mjs
// Erros impedem a publicação. Avisos são só para você conferir.

import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PASTA_SCRIPT = dirname(fileURLToPath(import.meta.url));
export const CAMINHO_DADOS = resolve(PASTA_SCRIPT, '../../dados/viagem.json');

const TIPOS = ['voo', 'transfer', 'passeio', 'refeicao', 'livre', 'reuniao', 'hospedagem'];
const STATUS_ITEM = ['a-definir', 'aguardando'];
const ORIGENS = ['giovanni', 'claude'];
const NIVEIS = ['info', 'atencao', 'risco'];
const CONFIANCAS = ['alta', 'media', 'baixa'];
const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];

const semAcento = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ehObjeto = (x) => x && typeof x === 'object' && !Array.isArray(x);

// JSON.parse aceita chaves repetidas e fica só com a última, sem avisar.
// Esta varredura acha esse problema (ex.: dois lugares com o mesmo id).
function chavesRepetidas(texto) {
  let i = 0;
  const achadas = [];
  const pularEspacos = () => { while (i < texto.length && ' \t\n\r'.includes(texto[i])) i++; };
  const lerString = () => {
    let s = '';
    i++;
    while (texto[i] !== '"') {
      if (texto[i] === '\\') { s += texto[i] + texto[i + 1]; i += 2; } else { s += texto[i++]; }
    }
    i++;
    return s;
  };
  const lerValor = (caminho) => {
    pularEspacos();
    const c = texto[i];
    if (c === '{') {
      i++;
      const vistas = new Set();
      pularEspacos();
      if (texto[i] === '}') { i++; return; }
      for (;;) {
        pularEspacos();
        const chave = lerString();
        if (vistas.has(chave)) achadas.push(`${caminho}.${chave}`);
        vistas.add(chave);
        pularEspacos();
        i++; // ':'
        lerValor(`${caminho}.${chave}`);
        pularEspacos();
        if (texto[i++] === ',') continue;
        return;
      }
    }
    if (c === '[') {
      i++;
      pularEspacos();
      if (texto[i] === ']') { i++; return; }
      for (let n = 0; ; n++) {
        lerValor(`${caminho}[${n}]`);
        pularEspacos();
        if (texto[i++] === ',') continue;
        return;
      }
    }
    if (c === '"') { lerString(); return; }
    while (i < texto.length && !',}] \t\n\r'.includes(texto[i])) i++;
  };
  lerValor('$');
  return achadas;
}

function dataValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [a, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
}
const horaValida = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
function fusoValido(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}
function luhn(numero) {
  let soma = 0;
  for (let i = 0; i < numero.length; i++) {
    let d = Number(numero[numero.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    soma += d;
  }
  return soma % 10 === 0;
}

export function checarDados(caminho = CAMINHO_DADOS) {
  const erros = [];
  const avisos = [];
  let texto;
  try {
    texto = readFileSync(caminho, 'utf8');
  } catch {
    return { erros: [`Não achei o arquivo ${caminho}`], avisos, dados: null };
  }
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch (e) {
    return { erros: [`O JSON está com erro de sintaxe (vírgula, aspas ou chave faltando): ${e.message}`], avisos, dados: null };
  }

  for (const c of chavesRepetidas(texto)) erros.push(`Chave repetida no JSON: ${c} (a segunda apaga a primeira)`);

  const lugares = ehObjeto(dados.lugares) ? dados.lugares : {};
  const regioes = ehObjeto(dados.regioes) ? dados.regioes : {};
  const hospedagens = ehObjeto(dados.hospedagens) ? dados.hospedagens : {};
  const dias = Array.isArray(dados.dias) ? dados.dias : [];
  if (!ehObjeto(dados.meta)) avisos.push('Falta o bloco "meta".');
  if (!dias.length) erros.push('Não há nenhum dia em "dias".');

  // ids únicos: os checks do app são salvos pelo id, então dois itens com o mesmo id
  // ficariam marcados juntos.
  const ids = new Map();
  const registrarId = (id, onde) => {
    if (typeof id !== 'string' || !id.trim()) { erros.push(`Item sem "id" em ${onde}`); return; }
    if (/\s/.test(id)) erros.push(`O id "${id}" (${onde}) tem espaço — use hífen.`);
    if (ids.has(id)) erros.push(`id repetido "${id}": em ${ids.get(id)} e em ${onde}`);
    else ids.set(id, onde);
  };
  const conferirLugar = (ref, onde) => {
    if (ref == null) return;
    if (!Object.hasOwn(lugares, ref)) erros.push(`${onde} aponta para o lugar "${ref}", que não existe em "lugares".`);
  };

  // Lugares
  for (const [id, l] of Object.entries(lugares)) {
    if (!ehObjeto(l)) { erros.push(`lugares.${id} não é um objeto.`); continue; }
    if (!l.nome) avisos.push(`lugares.${id} está sem "nome".`);
    if (!l.mapsQuery && !l.coords && !l.endereco) avisos.push(`lugares.${id} não tem mapsQuery, coords nem endereço — o botão "Ir" não vai saber para onde ir.`);
    if (l.coords != null) {
      const ok = Array.isArray(l.coords) && l.coords.length === 2 && l.coords.every((n) => typeof n === 'number')
        && Math.abs(l.coords[0]) <= 90 && Math.abs(l.coords[1]) <= 180;
      if (!ok) erros.push(`lugares.${id}.coords deve ser [latitude, longitude] com números.`);
    }
    if (l.confianca != null && !CONFIANCAS.includes(l.confianca)) avisos.push(`lugares.${id}.confianca "${l.confianca}" não é alta/media/baixa.`);
  }

  // Regiões
  for (const [id, r] of Object.entries(regioes)) {
    if (!ehObjeto(r)) { erros.push(`regioes.${id} não é um objeto.`); continue; }
    if (!r.nome) avisos.push(`regioes.${id} está sem "nome".`);
    for (const lista of ['explorar', 'restaurantes']) {
      if (r[lista] == null) continue;
      if (!Array.isArray(r[lista])) { erros.push(`regioes.${id}.${lista} deve ser uma lista.`); continue; }
      const vistos = new Set();
      for (const ref of r[lista]) {
        conferirLugar(ref, `regioes.${id}.${lista}`);
        if (vistos.has(ref)) avisos.push(`regioes.${id}.${lista} lista "${ref}" duas vezes.`);
        vistos.add(ref);
      }
    }
  }

  // Hospedagens
  for (const [id, h] of Object.entries(hospedagens)) {
    if (!ehObjeto(h)) { erros.push(`hospedagens.${id} não é um objeto.`); continue; }
    conferirLugar(h.lugar, `hospedagens.${id}`);
    const e = dataValida(h.entrada);
    const s = dataValida(h.saida);
    if (h.entrada != null && !e) erros.push(`hospedagens.${id}.entrada "${h.entrada}" não é uma data AAAA-MM-DD válida.`);
    if (h.saida != null && !s) erros.push(`hospedagens.${id}.saida "${h.saida}" não é uma data AAAA-MM-DD válida.`);
    if (e && s && s <= e) erros.push(`hospedagens.${id}: a saída (${h.saida}) não é depois da entrada (${h.entrada}).`);
  }

  // Voos
  const voos = Array.isArray(dados.voos) ? dados.voos : [];
  voos.forEach((v, n) => {
    registrarId(v.id, `voos[${n}]`);
    if (v.data != null && !dataValida(v.data)) erros.push(`voos[${n}].data "${v.data}" não é uma data válida.`);
    (Array.isArray(v.trechos) ? v.trechos : []).forEach((t, k) => {
      const onde = `voo ${t.voo || `voos[${n}].trechos[${k}]`}`;
      for (const campo of ['partida', 'chegada']) if (t[campo] != null && !horaValida(t[campo])) erros.push(`${onde}: ${campo} "${t[campo]}" não está no formato HH:MM.`);
      for (const campo of ['tzPartida', 'tzChegada']) if (t[campo] != null && !fusoValido(t[campo])) erros.push(`${onde}: fuso "${t[campo]}" desconhecido.`);
    });
  });

  // Dias
  let anterior = null;
  const datas = new Set();
  dias.forEach((dia, n) => {
    const onde = `dia ${dia.data || `#${n + 1}`}`;
    const dt = dataValida(dia.data);
    if (!dt) { erros.push(`${onde}: "data" deve ser AAAA-MM-DD válida.`); return; }
    if (datas.has(dia.data)) erros.push(`A data ${dia.data} aparece em dois dias.`);
    datas.add(dia.data);
    if (anterior) {
      const diff = Math.round((dt - anterior) / 86400000);
      if (diff <= 0) erros.push(`${onde}: os dias devem estar em ordem de data.`);
      else if (diff > 1) avisos.push(`Há um buraco de ${diff - 1} dia(s) antes de ${dia.data}.`);
    }
    anterior = dt;

    const semana = SEMANA[dt.getUTCDay()];
    if (dia.diaSemana == null) avisos.push(`${onde}: falta "diaSemana".`);
    else if (semAcento(dia.diaSemana).replace(/-feira$/, '') !== semana) {
      erros.push(`${onde}: diaSemana diz "${dia.diaSemana}", mas ${dia.data} cai numa ${semana}.`);
    }
    if (!dia.tz) erros.push(`${onde}: falta o fuso "tz".`);
    else if (!fusoValido(dia.tz)) erros.push(`${onde}: fuso "${dia.tz}" desconhecido.`);
    if (!dia.regiao) avisos.push(`${onde}: sem "regiao".`);
    else if (!Object.hasOwn(regioes, dia.regiao)) erros.push(`${onde}: região "${dia.regiao}" não existe em "regioes".`);
    if (!dia.titulo) avisos.push(`${onde}: sem "titulo".`);

    if (dia.dormir != null) {
      const h = hospedagens[dia.dormir];
      if (!h) erros.push(`${onde}: dormir "${dia.dormir}" não existe em "hospedagens".`);
      else if (h.entrada && h.saida && !(dia.data >= h.entrada && dia.data < h.saida)) {
        avisos.push(`${onde}: dorme em "${dia.dormir}", mas a reserva vai de ${h.entrada} a ${h.saida}.`);
      }
    } else if (!dia.dormirNota) {
      avisos.push(`${onde}: sem hospedagem e sem "dormirNota".`);
    }

    (Array.isArray(dia.agenda) ? dia.agenda : []).forEach((it, k) => {
      const o = `${onde}, agenda[${k}]${it.id ? ` (${it.id})` : ''}`;
      registrarId(it.id, o);
      if (!it.titulo) avisos.push(`${o}: sem "titulo".`);
      if (it.hora != null && !horaValida(it.hora)) erros.push(`${o}: hora "${it.hora}" não está no formato HH:MM.`);
      if (it.tz != null && !fusoValido(it.tz)) erros.push(`${o}: fuso "${it.tz}" desconhecido.`);
      if (it.tipo != null && !TIPOS.includes(it.tipo)) avisos.push(`${o}: tipo "${it.tipo}" desconhecido (o app mostra com ícone genérico).`);
      if (it.status != null && !STATUS_ITEM.includes(it.status)) avisos.push(`${o}: status "${it.status}" desconhecido.`);
      conferirLugar(it.lugar, o);
    });
    (Array.isArray(dia.lembretes) ? dia.lembretes : []).forEach((it, k) => {
      const o = `${onde}, lembretes[${k}]${it.id ? ` (${it.id})` : ''}`;
      registrarId(it.id, o);
      if (!it.texto) avisos.push(`${o}: sem "texto".`);
      if (it.alarme != null && !horaValida(it.alarme)) erros.push(`${o}: alarme "${it.alarme}" não está no formato HH:MM.`);
      if (it.origem != null && !ORIGENS.includes(it.origem)) avisos.push(`${o}: origem "${it.origem}" não é giovanni/claude.`);
      conferirLugar(it.lugar, o);
    });
    (Array.isArray(dia.alertas) ? dia.alertas : []).forEach((a, k) => {
      if (!NIVEIS.includes(a.nivel)) avisos.push(`${onde}, alertas[${k}]: nível "${a.nivel}" não é info/atencao/risco.`);
    });
  });

  // Checklist e pendências
  (Array.isArray(dados.checklistGeral) ? dados.checklistGeral : []).forEach((g, n) => {
    (Array.isArray(g.itens) ? g.itens : []).forEach((it, k) => {
      registrarId(it.id, `checklist "${g.grupo || n}", item ${k + 1}`);
      if (it.origem != null && !ORIGENS.includes(it.origem)) avisos.push(`checklist ${it.id}: origem "${it.origem}" não é giovanni/claude.`);
    });
  });
  (Array.isArray(dados.pendencias) ? dados.pendencias : []).forEach((p, n) => registrarId(p.id, `pendencias[${n}]`));

  // Dados pessoais que não devem estar aqui (o JSON vai para o celular e, criptografado, para o GitHub).
  if (/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(texto)) erros.push('Parece haver um CPF no JSON. Dados pessoais não devem entrar aqui.');
  for (const m of texto.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
    const digitos = m[0].replace(/\D/g, '');
    if (/[ -]/.test(m[0].trim()) && luhn(digitos)) avisos.push(`"${m[0].trim()}" parece um número de cartão. Confira se é mesmo para estar aqui.`);
  }
  for (const [rx, nome] of [[/\bcpf\b/i, 'CPF'], [/nascimento/i, 'data de nascimento'], [/\bPIN\b/, 'PIN']]) {
    if (rx.test(texto)) avisos.push(`O JSON menciona "${nome}". Dados pessoais não devem entrar aqui.`);
  }

  return { erros, avisos, dados, totais: { dias: dias.length, ids: ids.size, lugares: Object.keys(lugares).length, regioes: Object.keys(regioes).length, hospedagens: Object.keys(hospedagens).length } };
}

// Execução direta pelo terminal
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { erros, avisos, totais } = checarDados();
  console.log('Checando dados/viagem.json…');
  if (totais) console.log(`  ${totais.dias} dias · ${totais.ids} itens com id · ${totais.lugares} lugares · ${totais.regioes} regiões · ${totais.hospedagens} hospedagens`);
  if (avisos.length) {
    console.log(`\nAvisos (${avisos.length}) — não impedem a publicação:`);
    for (const a of avisos) console.log(`  • ${a}`);
  }
  if (erros.length) {
    console.log(`\nErros (${erros.length}) — corrija antes de publicar:`);
    for (const e of erros) console.log(`  ✗ ${e}`);
    process.exit(1);
  }
  console.log('\nTudo certo ✅');
}
