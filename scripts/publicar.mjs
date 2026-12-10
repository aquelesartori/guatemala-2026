#!/usr/bin/env node
// Publica o roteiro (e o conteúdo da aba SOS) no app:
//   1. checa dados/viagem.json e dados/sos.json;
//   2. junta os dois num só pacote e criptografa para app/data.enc.json com a senha de dados/.senha-app;
//   3. confere que nada legível da viagem vai para o GitHub;
//   4. faz commit e push.
//
// Uso (de dentro de app/):   node scripts/publicar.mjs ["mensagem opcional"]
// Opções:
//   --so-criptografar   só gera data.enc.json (sem commit e sem push)
//   --trocar-senha      pergunta uma senha nova, salva em dados/.senha-app e publica

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { checarDados, checarSos, CAMINHO_DADOS } from './checar-dados.mjs';
import { criptografar, descriptografar } from './cripto.mjs';

const PASTA_APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CAMINHO_SENHA = resolve(PASTA_APP, '../dados/.senha-app');
const CAMINHO_ENC = resolve(PASTA_APP, 'data.enc.json');

const args = process.argv.slice(2);
const SO_CRIPTOGRAFAR = args.includes('--so-criptografar');
const TROCAR_SENHA = args.includes('--trocar-senha');
const mensagemLivre = args.find((a) => !a.startsWith('--'));

const parar = (msg) => { console.error(`\n✗ ${msg}`); process.exit(1); };
const git = (...a) => execFileSync('git', ['-C', PASTA_APP, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// Termos que nunca podem aparecer legíveis no repositório público.
// Ficam codificados aqui para que este próprio arquivo não os contenha.
const TERMOS_FIXOS = ['YWRyYQ==', 'QlBHR0NZ', 'NTIwNg==', 'R1lHMlE4NjZIWUhW', 'MTYwMjMtMDAwMw=='].map((b) => Buffer.from(b, 'base64').toString());

function termosSensiveis(dados, sos, senha) {
  const termos = new Set(TERMOS_FIXOS);
  const add = (t) => { if (t && String(t).trim().length >= 4) termos.add(String(t).trim()); };
  if (sos) {
    // Códigos de reserva e o número do bilhete do seguro (aba SOS)
    for (const r of sos.minhasReservas || []) {
      for (const m of String(r.codigos || '').matchAll(/[A-Z0-9][A-Z0-9.\-]{5,}/g)) { add(m[0]); add(m[0].replace(/[.\-]/g, '')); }
    }
    for (const m of JSON.stringify(sos).matchAll(/\d{5}-\d{4}(?:-\d+)*/g)) add(m[0]);
  }
  for (const v of dados.voos || []) add(v.reserva);
  for (const h of Object.values(dados.hospedagens || {})) {
    add(h.nome);
    for (const m of String(h.reserva || '').matchAll(/\d[\d.]{5,}\d/g)) { add(m[0]); add(m[0].replace(/\./g, '')); }
  }
  for (const l of Object.values(dados.lugares || {})) {
    if (l.telefone) { add(l.telefone); add(l.telefone.replace(/\D/g, '').slice(-8)); }
  }
  add(senha);
  return [...termos];
}

const contemTermo = (texto, termos) => termos.find((t) => texto.toLowerCase().includes(t.toLowerCase()));

// Quando o código do app muda, o nome do cache no sw.js muda junto (o iPhone baixa a versão nova).
// Mudar só o roteiro não troca o cache: os dados têm cache próprio.
const ARQUIVOS_CASCO = ['index.html', 'app.css', 'app.js', 'manifest.webmanifest',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/favicon-32.png',
  'fonts/AtkinsonHyperlegible-Regular.ttf', 'fonts/AtkinsonHyperlegible-Bold.ttf'];
function atualizarVersaoDoCache() {
  const hash = createHash('sha256');
  for (const f of ARQUIVOS_CASCO) hash.update(f).update(readFileSync(resolve(PASTA_APP, f)));
  const versao = hash.digest('hex').slice(0, 10);
  const caminhoSw = resolve(PASTA_APP, 'sw.js');
  const sw = readFileSync(caminhoSw, 'utf8');
  const novo = sw.replace(/^const VERSAO = '[^']*';$/m, `const VERSAO = '${versao}';`);
  if (novo !== sw) { writeFileSync(caminhoSw, novo); console.log(`  ✓ versão do app: ${versao}`); }
}

async function perguntarSenhaNova() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const a = (await rl.question('Senha nova do app: ')).trim();
  const b = (await rl.question('Repita a senha nova: ')).trim();
  rl.close();
  if (!a) parar('A senha não pode ficar vazia.');
  if (a !== b) parar('As duas senhas não são iguais. Nada foi alterado.');
  writeFileSync(CAMINHO_SENHA, a, { mode: 0o600 });
  console.log('✓ Senha nova salva em dados/.senha-app');
}

async function main() {
  // 1. Checagem
  console.log('1/4 Checando os dados…');
  const checagem = checarDados();
  const checagemSos = checarSos();
  const dados = checagem.dados;
  const sos = checagemSos.dados;
  const erros = [...checagem.erros, ...checagemSos.erros];
  for (const a of [...checagem.avisos, ...checagemSos.avisos]) console.log(`  • aviso: ${a}`);
  if (erros.length) {
    for (const e of erros) console.log(`  ✗ ${e}`);
    parar('Corrija os erros acima em dados/viagem.json ou dados/sos.json antes de publicar.');
  }
  console.log(`  ✓ dados válidos${sos ? ' (roteiro + SOS)' : ''}`);

  // 2. Criptografia
  if (TROCAR_SENHA) await perguntarSenhaNova();
  if (!existsSync(CAMINHO_SENHA)) parar('Não achei dados/.senha-app. Crie esse arquivo com a senha do app (só a senha, nada mais).');
  const senha = readFileSync(CAMINHO_SENHA, 'utf8').trim();
  if (!senha) parar('dados/.senha-app está vazio.');
  // Um só pacote criptografado: o roteiro e, se existir, o conteúdo da aba SOS.
  const viagem = JSON.parse(readFileSync(CAMINHO_DADOS, 'utf8'));
  const textoClaro = JSON.stringify(sos ? { ...viagem, sos } : viagem);
  const termos = termosSensiveis(dados, sos, senha);

  console.log('2/4 Criptografando…');
  let reaproveitar = false;
  if (existsSync(CAMINHO_ENC) && !TROCAR_SENHA) {
    try {
      const atual = JSON.parse(readFileSync(CAMINHO_ENC, 'utf8'));
      reaproveitar = (await descriptografar(atual, senha)) === textoClaro;
    } catch { /* senha trocada ou arquivo antigo: gera de novo */ }
  }
  if (reaproveitar) {
    console.log('  ✓ o roteiro e o SOS não mudaram desde a última publicação (arquivo mantido)');
  } else {
    let envelope;
    // O texto criptografado é aleatório; se por acaso formar um termo proibido, sorteia de novo.
    for (let tentativa = 0; tentativa < 50; tentativa++) {
      envelope = await criptografar(textoClaro, senha);
      envelope.publicadoEm = new Date().toISOString();
      if (!contemTermo(JSON.stringify(envelope), termos)) break;
      envelope = null;
    }
    if (!envelope) parar('Não consegui gerar um arquivo criptografado limpo. Tente de novo.');
    if ((await descriptografar(envelope, senha)) !== textoClaro) parar('A verificação da criptografia falhou. Nada foi publicado.');
    writeFileSync(CAMINHO_ENC, `${JSON.stringify(envelope)}\n`);
    console.log('  ✓ data.enc.json gerado e conferido');
  }
  atualizarVersaoDoCache();
  if (SO_CRIPTOGRAFAR) { console.log('\nPronto (só criptografei, sem commit e sem push).'); return; }

  // 3. Conferência de segurança antes do commit
  console.log('3/4 Conferindo que nada legível vai para o GitHub…');
  if (!existsSync(resolve(PASTA_APP, '.git'))) parar('A pasta app/ ainda não é um repositório git.');
  if (!existsSync(resolve(PASTA_APP, '.gitignore'))) parar('Falta o arquivo app/.gitignore.');
  git('add', '-A');
  const preparados = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
  const proibido = preparados.find((f) => /(^|\/)(dados|documentos)\//.test(f) || /viagem\.json$|\.senha|\.pdf$/i.test(f));
  if (proibido) { git('reset', '-q'); parar(`O arquivo "${proibido}" não pode ir para o GitHub. Nada foi enviado.`); }
  let vazou = '';
  try {
    vazou = git('grep', '--cached', '-i', '-I', '-l', '-F', ...termos.flatMap((t) => ['-e', t]));
  } catch { /* git grep sai com erro quando não acha nada: é o que queremos */ }
  if (vazou) { git('reset', '-q'); parar(`Achei dados da viagem em texto legível em: ${vazou.replace(/\n/g, ', ')}. Nada foi enviado.`); }
  console.log('  ✓ nenhum dado da viagem legível');

  // 4. Commit e push
  console.log('4/4 Enviando para o GitHub…');
  let houveCommit = false;
  try { git('diff', '--cached', '--quiet'); } catch { houveCommit = true; }
  if (houveCommit) {
    const quando = new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    git('commit', '-q', '-m', mensagemLivre || `Atualiza o app (${quando})`);
    console.log('  ✓ commit criado');
  } else {
    console.log('  • nada novo para salvar');
  }
  let temUpstream = true;
  try { git('rev-parse', '--abbrev-ref', '@{u}'); } catch { temUpstream = false; }
  try {
    execFileSync('git', ['-C', PASTA_APP, 'push', ...(temUpstream ? [] : ['-u', 'origin', 'HEAD'])], { stdio: 'inherit' });
  } catch {
    parar('O push falhou. Confira a internet e se você está logado no GitHub (gh auth status).');
  }
  const origem = git('remote', 'get-url', 'origin');
  const m = origem.match(/github\.com[/:]([^/]+)\/(.+?)(\.git)?$/);
  console.log('\nPublicado ✅');
  if (m) console.log(`O app atualiza em 1–2 minutos: https://${m[1].toLowerCase()}.github.io/${m[2]}/`);
  console.log('No iPhone, abra o app com internet para ele baixar o roteiro novo.');
}

main().catch((e) => parar(e.message || String(e)));
