/* Guatemala 2026–27 — app de bolso (PWA). JavaScript puro, sem dependências.
 * Os dados chegam criptografados (data.enc.json) e são abertos aqui com a senha.
 * Os checks ficam só neste aparelho (localStorage), salvos pelo id de cada item. */
'use strict';

(() => {
  const VERSAO_APP = '1.0';
  const CHAVE_SENHA = 'gt.senha';
  const CHAVE_ESTADO = 'gt.estado.v1';
  const CHAVE_ENC = 'gt.dadosEnc';

  // ---------------------------------------------------------------- utilidades
  const $ = (sel, raiz = document) => raiz.querySelector(sel);
  const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];
  const lista = (x) => (Array.isArray(x) ? x : []);
  const objeto = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
  const dois = (n) => String(n).padStart(2, '0');
  const horaValida = (h) => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
  const cssId = (id) => (window.CSS && CSS.escape ? CSS.escape(id) : String(id).replace(/["\\]/g, '\\$&'));

  function lerLocal(chave) { try { return localStorage.getItem(chave); } catch { return null; } }
  function gravarLocal(chave, valor) { try { localStorage.setItem(chave, valor); return true; } catch { return false; } }
  function apagarLocal(chave) { try { localStorage.removeItem(chave); } catch { /* nada */ } }

  let temporizadorAviso = 0;
  function avisar(msg) {
    const el = $('#aviso');
    el.textContent = msg;
    el.classList.add('visivel');
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(() => el.classList.remove('visivel'), 3200);
  }

  // ---------------------------------------------------------------- estado (checks)
  function normalizarEstado(e) {
    const prefs = objeto(e && e.prefs);
    return {
      v: 1,
      checks: { ...objeto(e && e.checks) },
      visitados: { ...objeto(e && e.visitados) },
      prefs: { ocultarFeitos: !!prefs.ocultarFeitos, mapas: prefs.mapas === 'apple' ? 'apple' : 'google' },
    };
  }
  let estado = (() => {
    try { return normalizarEstado(JSON.parse(lerLocal(CHAVE_ESTADO) || '{}')); } catch { return normalizarEstado({}); }
  })();
  function salvarEstado() {
    if (!gravarLocal(CHAVE_ESTADO, JSON.stringify(estado))) avisar('Não consegui salvar no aparelho.');
  }
  const feito = (id) => !!(id && estado.checks[id]);
  const visitado = (id) => !!estado.visitados[id];

  // ---------------------------------------------------------------- criptografia (igual a scripts/cripto.mjs)
  const normalizarSenha = (s) => String(s).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function descriptografar(env, senha) {
    if (!env || env.v !== 1) throw new Error('formato');
    const subtle = window.crypto && window.crypto.subtle;
    if (!subtle) throw new Error('sem-webcrypto');
    const base = await subtle.importKey('raw', new TextEncoder().encode(normalizarSenha(senha)), 'PBKDF2', false, ['deriveKey']);
    const chave = await subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt: deB64(env.salt), iterations: env.iter },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const claro = await subtle.decrypt({ name: 'AES-GCM', iv: deB64(env.iv) }, chave, deB64(env.ct));
    return new TextDecoder().decode(claro);
  }

  // ---------------------------------------------------------------- datas e fusos
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MESES_C = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const SEMANA_C = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  // Reserva caso o aparelho não saiba o fuso (nenhum destes tem horário de verão em dez/jan).
  const OFFSET_FIXO = { 'America/Sao_Paulo': -180, 'America/Guatemala': -360, 'America/Bogota': -300 };

  function partesData(s) {
    const [a, m, d] = s.split('-').map(Number);
    return { a, m, d, sem: new Date(Date.UTC(a, m - 1, d)).getUTCDay() };
  }
  const diasEntre = (a, b) => {
    const pa = partesData(a);
    const pb = partesData(b);
    return Math.round((Date.UTC(pb.a, pb.m - 1, pb.d) - Date.UTC(pa.a, pa.m - 1, pa.d)) / 86400000);
  };
  const somarDias = (s, n) => {
    const p = partesData(s);
    const dt = new Date(Date.UTC(p.a, p.m - 1, p.d + n));
    return `${dt.getUTCFullYear()}-${dois(dt.getUTCMonth() + 1)}-${dois(dt.getUTCDate())}`;
  };
  const dataCurta = (s) => { const p = partesData(s); return `${dois(p.d)}/${dois(p.m)}`; };
  const dataMedia = (s) => { const p = partesData(s); return `${SEMANA_C[p.sem]} ${dois(p.d)}/${dois(p.m)}`; };
  const tituloData = (s) => { const p = partesData(s); return `${SEMANA[p.sem]}, ${p.d} de ${MESES[p.m - 1]}`; };

  const formatadores = {};
  function partesNoFuso(ms, tz) {
    const f = formatadores[tz] || (formatadores[tz] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }));
    const p = {};
    for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
    return { a: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  }
  function offsetMin(ms, tz) {
    try {
      const p = partesNoFuso(ms, tz);
      return Math.round((Date.UTC(p.a, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000) / 60000);
    } catch {
      return OFFSET_FIXO[tz] ?? 0;
    }
  }
  // "2026-12-21" + "20:00" no fuso da Guatemala → instante (ms desde 1970, UTC)
  function instante(data, hhmm, tz) {
    const p = partesData(data);
    const [h, mi] = hhmm.split(':').map(Number);
    const local = Date.UTC(p.a, p.m - 1, p.d, h, mi);
    let ms = local - offsetMin(local, tz) * 60000;
    ms = local - offsetMin(ms, tz) * 60000;
    return ms;
  }
  function dataNoFuso(ms, tz) {
    try { const p = partesNoFuso(ms, tz); return `${p.a}-${dois(p.m)}-${dois(p.d)}`; } catch {
      const dt = new Date(ms + (OFFSET_FIXO[tz] ?? 0) * 60000);
      return dt.toISOString().slice(0, 10);
    }
  }
  function horaNoFuso(ms, tz) {
    try { const p = partesNoFuso(ms, tz); return `${dois(p.h)}:${dois(p.mi)}`; } catch {
      return new Date(ms + (OFFSET_FIXO[tz] ?? 0) * 60000).toISOString().slice(11, 16);
    }
  }

  // ?hoje=AAAA-MM-DD simula o dia atual; ?agora=HH:MM simula a hora (testes e pré-visualização).
  const parametros = new URLSearchParams(location.search);
  const HOJE_FORCADO = /^\d{4}-\d{2}-\d{2}$/.test(parametros.get('hoje') || '') ? parametros.get('hoje') : null;
  const AGORA_FORCADO = horaValida(parametros.get('agora')) ? parametros.get('agora') : null;

  // ---------------------------------------------------------------- dados
  let D = null; // dados preparados
  let fonte = { origem: 'rede', publicadoEm: null }; // de onde vieram os dados

  const PALETA = [
    ['#5b6b80', '#9fb0c6'], ['#b93c0b', '#fb8f4b'], ['#0b6aa2', '#4cc0f5'], ['#18794e', '#57d68d'],
    ['#9d1fa6', '#e588ef'], ['#a1520a', '#f5b041'], ['#b4163f', '#fb7d99'], ['#4d7a12', '#a6e05a'],
  ];

  function prepararDados(bruto) {
    const meta = objeto(bruto.meta);
    const lugares = objeto(bruto.lugares);
    const regioes = objeto(bruto.regioes);
    const hospedagens = objeto(bruto.hospedagens);
    const fusoBase = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'UTC'; } })();
    const dias = lista(bruto.dias)
      .filter((d) => d && typeof d.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.data))
      .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0))
      .map((d, i, todos) => ({
        ...d,
        tz: d.tz || (i > 0 ? todos[i - 1].tz : null) || fusoBase,
        agenda: lista(d.agenda).filter((x) => x && typeof x === 'object'),
        lembretes: lista(d.lembretes).filter((x) => x && typeof x === 'object'),
        alertas: lista(d.alertas).filter((x) => x && typeof x === 'object'),
      }));
    for (const d of dias) if (!d.tz) d.tz = fusoBase;

    // Cor por região: regiões com o mesmo sufixo ("… · Lago Atitlán") dividem a cor.
    const grupoDe = (id) => {
      const nome = objeto(regioes[id]).nome || id || '';
      return nome.includes(' · ') ? nome.split(' · ').pop() : nome;
    };
    const ordemGrupos = [];
    for (const id of [...dias.map((d) => d.regiao), ...Object.keys(regioes)]) {
      const g = grupoDe(id);
      if (!ordemGrupos.includes(g)) ordemGrupos.push(g);
    }
    const corDe = (id) => PALETA[ordemGrupos.indexOf(grupoDe(id)) % PALETA.length] || PALETA[0];

    // Fuso "principal" (o mais comum): os outros aparecem destacados.
    const contagemTz = {};
    for (const d of dias) contagemTz[d.tz] = (contagemTz[d.tz] || 0) + 1;
    const tzPrincipal = Object.keys(contagemTz).sort((a, b) => contagemTz[b] - contagemTz[a])[0];

    return {
      meta, lugares, regioes, hospedagens, dias, tzPrincipal, corDe,
      voos: lista(bruto.voos).filter((v) => v && typeof v === 'object'),
      checklist: lista(bruto.checklistGeral).filter((g) => g && typeof g === 'object'),
      pendencias: lista(bruto.pendencias).filter((p) => p && typeof p === 'object'),
    };
  }

  const regiao = (id) => ({ nome: id || '', explorar: [], restaurantes: [], ...objeto(D.regioes[id]) });
  const nomeCurtoRegiao = (id) => (regiao(id).nome || '').split(' · ')[0];
  const lugar = (id) => (id && D.lugares[id] && typeof D.lugares[id] === 'object' ? D.lugares[id] : null);
  const estiloReg = (id) => { const [c, cd] = D.corDe(id); return `--rc:${c};--rcd:${cd}`; };

  function nomeFuso(tz) {
    const rotulo = objeto(D && D.meta.fusos)[tz];
    if (rotulo) return String(rotulo).split(' (')[0].split(' —')[0].trim();
    return String(tz || '').split('/').pop().replace(/_/g, ' ');
  }
  const horaDoFuso = (tz) => { const n = nomeFuso(tz); return `hora ${/a$/i.test(n) ? 'da' : 'do'} ${n}`; };

  // ---------------------------------------------------------------- "hoje"
  function agoraMs() {
    if (!HOJE_FORCADO) return Date.now();
    const dia = D.dias.find((d) => d.data === HOJE_FORCADO);
    const tz = dia ? dia.tz : (D.dias[0] ? D.dias[0].tz : 'UTC');
    return instante(HOJE_FORCADO, AGORA_FORCADO || horaNoFuso(Date.now(), tz), tz);
  }

  // Retorna { i: dia a abrir, fase: 'antes' | 'durante' | 'depois', faltam }
  function situacao() {
    const dias = D.dias;
    if (!dias.length) return { i: 0, fase: 'antes', faltam: 0 };
    const ultimo = dias.length - 1;
    if (HOJE_FORCADO) {
      const i = dias.findIndex((d) => d.data === HOJE_FORCADO);
      if (i >= 0) return { i, fase: 'durante' };
      if (HOJE_FORCADO < dias[0].data) return { i: 0, fase: 'antes', faltam: diasEntre(HOJE_FORCADO, dias[0].data) };
      if (HOJE_FORCADO > dias[ultimo].data) return { i: ultimo, fase: 'depois' };
    }
    const agora = agoraMs();
    // Para cada dia, a data de agora no fuso daquele dia; o primeiro que bater é hoje.
    for (let i = 0; i < dias.length; i++) if (dataNoFuso(agora, dias[i].tz) === dias[i].data) return { i, fase: 'durante' };
    if (agora < instante(dias[0].data, '00:00', dias[0].tz)) {
      return { i: 0, fase: 'antes', faltam: Math.max(1, diasEntre(dataNoFuso(agora, dias[0].tz), dias[0].data)) };
    }
    if (agora >= instante(dias[ultimo].data, '23:59', dias[ultimo].tz) + 60000) return { i: ultimo, fase: 'depois' };
    // Troca de fuso (ex.: madrugada no avião): fica no último dia que já começou.
    let i = 0;
    for (let k = 0; k < dias.length; k++) if (instante(dias[k].data, '00:00', dias[k].tz) <= agora) i = k;
    return { i, fase: 'durante' };
  }

  let sit = null; // situação atual
  let sel = 0; // dia selecionado na aba Hoje
  let aba = 'hoje';
  const hojeIdx = () => (sit && sit.fase === 'durante' ? sit.i : -1);

  // ---------------------------------------------------------------- progresso
  function idsDoDia(d) {
    return [...d.agenda, ...d.lembretes].map((x) => x.id).filter(Boolean);
  }
  function progressoDia(d) {
    const ids = idsDoDia(d);
    return { feitos: ids.filter(feito).length, total: ids.length };
  }

  // ---------------------------------------------------------------- mapas
  function destino(l) {
    if (Array.isArray(l.coords) && l.coords.length === 2) return `${l.coords[0]},${l.coords[1]}`;
    return l.mapsQuery || [l.nome, l.endereco].filter(Boolean).join(', ');
  }
  const urlGoogle = (l) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino(l))}`;
  const urlApple = (l) => `https://maps.apple.com/?daddr=${encodeURIComponent(destino(l))}${l.nome ? `&q=${encodeURIComponent(l.nome)}` : ''}`;
  function botaoIr(l, rotulo = 'Ir') {
    const apple = estado.prefs.mapas === 'apple';
    return `<a class="btn-ir" href="${esc(apple ? urlApple(l) : urlGoogle(l))}" target="_blank" rel="noopener" aria-label="${esc(`${rotulo}: rota até ${l.nome || 'o local'}`)}">${esc(rotulo)}</a>`;
  }
  function linkAlternativo(l) {
    const apple = estado.prefs.mapas === 'apple';
    return `<a class="link-alt" href="${esc(apple ? urlGoogle(l) : urlApple(l))}" target="_blank" rel="noopener">${apple ? 'Google Maps' : 'Apple Maps'}</a>`;
  }
  const linkTel = (t) => `<a class="tel" href="tel:${esc(String(t).replace(/[^\d+]/g, ''))}">${esc(t)}</a>`;

  // ---------------------------------------------------------------- pedaços de HTML
  const ICONES = { voo: '✈️', transfer: '🚐', passeio: '🥾', refeicao: '🍽️', livre: '🧭', reuniao: '👥', hospedagem: '🛏️' };
  const icone = (tipo) => ICONES[tipo] || '•';
  const ROTULO_STATUS = { 'a-definir': 'a definir', aguardando: 'aguardando' };

  function caixaCheck(id, rotulo) {
    if (!id) return '<span></span>';
    return `<label class="chk"><input type="checkbox" data-check="${esc(id)}" ${feito(id) ? 'checked' : ''} aria-label="${esc(`Feito: ${rotulo || ''}`)}"><span class="caixa" aria-hidden="true"></span></label>`;
  }

  function anel(feitos, total, numero) {
    const pct = total ? Math.round((feitos / total) * 100) : 0;
    return `<span class="anel-caixa"><svg class="anel" viewBox="0 0 36 36" aria-hidden="true"><circle class="anel-fundo" cx="18" cy="18" r="15.5"/><circle class="anel-prog" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${pct} 100"/></svg><span class="anel-num">${numero}</span></span>`;
  }

  function faixaDias() {
    const h = hojeIdx();
    return `<nav class="faixa" id="faixa" aria-label="Dias da viagem">${D.dias.map((d, i) => {
      const p = partesData(d.data);
      const { feitos, total } = progressoDia(d);
      const classes = ['chip-dia', 'reg', i === sel && 'sel', i === h && 'hoje', h >= 0 && i < h && 'passado', total && feitos === total && 'completo'].filter(Boolean).join(' ');
      const mes = i === 0 || p.d === 1 ? MESES_C[p.m - 1] : '';
      return `<button class="${classes}" style="${estiloReg(d.regiao)}" data-acao="ir-dia" data-i="${i}" data-chip="${i}" aria-label="${esc(`${tituloData(d.data)}${i === h ? ' (hoje)' : ''}`)}"${i === sel ? ' aria-current="date"' : ''}>
        <span class="chip-sem">${i === h ? 'hoje' : SEMANA_C[p.sem]}</span>${anel(feitos, total, p.d)}<span class="chip-mes">${mes || '&nbsp;'}</span></button>`;
    }).join('')}</nav>`;
  }

  function rotuloRelativo(i) {
    const h = sit.fase === 'durante' ? sit.i : null;
    if (h === null) return '';
    const n = i - h;
    if (n === 0) return '<span class="relativo selo-hoje">Hoje</span>';
    if (n === 1) return '<span class="relativo">amanhã</span>';
    if (n === -1) return '<span class="relativo">ontem</span>';
    return `<span class="relativo">${n > 0 ? `daqui a ${n} dias` : `há ${-n} dias`}</span>`;
  }

  function relogioHTML(dia) {
    return `<span class="relogio" id="relogio">🕒 Agora <b>${horaNoFuso(agoraMs(), dia.tz)}</b> · ${esc(horaDoFuso(dia.tz))}</span>`;
  }

  function alertasHTML(dia) {
    if (!dia.alertas.length) return '';
    const NOME = { info: 'Informação', atencao: 'Atenção', risco: 'Risco' };
    const SIMBOLO = { info: 'ℹ️', atencao: '⚠️', risco: '⛔' };
    return `<div class="alertas">${dia.alertas.map((a) => {
      const n = NOME[a.nivel] ? a.nivel : 'info';
      return `<div class="alerta ${n}" role="note"><span aria-hidden="true">${SIMBOLO[n]}</span><div><span class="alerta-nivel">${NOME[n]}</span>${esc(a.texto)}</div></div>`;
    }).join('')}</div>`;
  }

  function lugarResumo(it) {
    const l = lugar(it.lugar);
    if (!l || !l.nome) return '';
    const titulo = String(it.titulo || it.texto || '').toLowerCase();
    const jaDito = titulo.includes(String(l.nome).toLowerCase().split(' (')[0].split(' —')[0]);
    const aviso = l.confianca === 'baixa' ? ' · <span class="aviso-end">endereço a confirmar</span>' : '';
    return jaDito && !aviso ? '' : `<div class="onde">📍 ${esc(l.nome)}${aviso}</div>`;
  }

  function lugaresDaRegiao(dia, tipo) {
    return lista(regiao(dia.regiao)[tipo]).filter((id) => lugar(id))
      .map((id, ordem) => ({ id, l: lugar(id), ordem }))
      .sort((a, b) => (visitado(a.id) - visitado(b.id)) || (a.ordem - b.ordem));
  }
  const MSG_VAZIA = {
    explorar: 'Nenhum lugar salvo ainda — peça ao Claude para adicionar.',
    restaurantes: 'Nenhum restaurante salvo ainda — peça ao Claude para adicionar.',
  };

  function lugarHTML(id, l, compacto = false) {
    const v = visitado(id);
    const info = [l.horario && `🕘 ${esc(l.horario)}`, l.preco && `💲 ${esc(l.preco)}`].filter(Boolean);
    return `<li class="lugar ${v ? 'visitado' : ''}">
      <div class="lugar-nome">${esc(l.nome || id)}</div>
      ${l.endereco ? `<div class="lugar-end">${esc(l.endereco)}</div>` : ''}
      ${l.confianca === 'baixa' ? '<div class="aviso-end">⚠︎ endereço a confirmar</div>' : ''}
      ${!compacto && info.length ? `<div class="lugar-info">${info.map((x) => `<span>${x}</span>`).join('')}</div>` : ''}
      ${!compacto && l.nota ? `<div class="lugar-nota">${esc(l.nota)}</div>` : ''}
      ${!compacto && l.telefone ? `<div>📞 ${linkTel(l.telefone)}</div>` : ''}
      <div class="acoes">${botaoIr(l)}${compacto ? '' : linkAlternativo(l)}
        <button class="btn-jafui" data-acao="visitado" data-lugar="${esc(id)}" aria-pressed="${v}">${v ? '✓ já fui' : 'já fui?'}</button></div>
    </li>`;
  }

  function itemAgendaHTML(it, dia) {
    const tzProprio = it.tz && it.tz !== dia.tz ? it.tz : null;
    const hora = horaValida(it.hora)
      ? `<span class="hora">${esc(it.hora)}</span>${tzProprio ? `<span class="hora-fuso">${esc(nomeFuso(tzProprio))}</span>` : ''}`
      : '<span class="hora sem-hora" aria-label="sem horário">—</span>';
    const status = it.status ? `<span class="selo ${esc(it.status)}">${esc(ROTULO_STATUS[it.status] || it.status)}</span>` : '';
    const l = lugar(it.lugar);
    const acoes = [];
    if (l) acoes.push(botaoIr(l));
    let expansao = '';
    const tipoLista = it.tipo === 'refeicao' ? 'restaurantes' : it.tipo === 'livre' ? 'explorar' : null;
    if (tipoLista && it.id) {
      const itens = lugaresDaRegiao(dia, tipoLista);
      const idExp = `exp-${it.id}`;
      acoes.push(`<button class="btn-texto" data-acao="expandir" aria-expanded="false" aria-controls="${esc(idExp)}">${tipoLista === 'restaurantes' ? 'Ver restaurantes' : 'Ver lugares'}${itens.length ? ` (${itens.length})` : ''}</button>`);
      expansao = `<div class="expande" id="${esc(idExp)}" hidden>${itens.length ? `<ul>${itens.map((x) => lugarHTML(x.id, x.l, true)).join('')}</ul>` : `<p class="dica" style="margin:0">${MSG_VAZIA[tipoLista]}</p>`}</div>`;
    }
    return `<li class="item ${feito(it.id) ? 'feito' : ''}" ${it.id ? `data-item="${esc(it.id)}"` : ''}>
      <div class="col-hora">${hora}</div>
      <div class="col-corpo">
        <div class="item-titulo"><span class="ic" aria-hidden="true">${icone(it.tipo)}</span>${esc(it.titulo)}</div>
        ${it.detalhe ? `<div class="detalhe">${esc(it.detalhe)}</div>` : ''}
        ${tzProprio ? `<div class="detalhe">Horário: ${esc(horaDoFuso(tzProprio))}</div>` : ''}
        ${lugarResumo(it)}
        ${status ? `<div class="meta">${status}</div>` : ''}
        ${acoes.length ? `<div class="acoes">${acoes.join('')}</div>` : ''}
        ${expansao}
      </div>
      ${caixaCheck(it.id, it.titulo)}
    </li>`;
  }

  function lembreteHTML(l, compacto = false) {
    const sugestao = l.origem === 'claude';
    const meta = [
      horaValida(l.alarme) && `<span class="selo alarme">🔔 ${esc(l.alarme)}</span>`,
      l.quando === 'noite' && '<span class="selo">à noite</span>',
      sugestao && '<span class="tag-sugestao">sugestão</span>',
    ].filter(Boolean);
    const lg = lugar(l.lugar);
    return `<li class="item ${sugestao ? 'sugestao' : ''} ${feito(l.id) ? 'feito' : ''}" ${l.id ? `data-item="${esc(l.id)}"` : ''}>
      ${caixaCheck(l.id, l.texto)}
      <div class="col-corpo">
        <div class="item-titulo">${esc(l.texto)}</div>
        ${l.detalhe ? `<div class="detalhe">${esc(l.detalhe)}</div>` : ''}
        ${meta.length ? `<div class="meta">${meta.join('')}</div>` : ''}
        ${lg && !compacto ? `${lugarResumo(l)}<div class="acoes">${botaoIr(lg)}</div>` : ''}
      </div>
    </li>`;
  }

  // Próximo item com hora (hoje ou amanhã), ignorando os já marcados.
  function proximoItem() {
    const h = hojeIdx();
    if (h < 0) return null;
    const agora = agoraMs();
    let melhor = null;
    for (const i of [h, h + 1]) {
      const d = D.dias[i];
      if (!d) continue;
      for (const it of d.agenda) {
        if (!horaValida(it.hora) || feito(it.id)) continue;
        const ms = instante(d.data, it.hora, it.tz || d.tz);
        if (ms > agora && (!melhor || ms < melhor.ms)) melhor = { it, d, ms, amanha: i !== h };
      }
    }
    return melhor;
  }
  function contagem(ms) {
    const min = Math.round((ms - agoraMs()) / 60000);
    if (min <= 0) return 'agora';
    if (min < 60) return `em ${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `em ${h}h${dois(m)}` : `em ${h}h`;
  }
  function proximoHTML() {
    const p = proximoItem();
    if (!p) return '<section class="proximo vazio">Nada mais com horário por hoje. ✨</section>';
    const tz = p.it.tz || p.d.tz;
    const l = lugar(p.it.lugar);
    return `<section class="proximo" aria-label="Próximo compromisso">
      <div class="proximo-rotulo">Próximo</div>
      <div class="proximo-quando">${contagem(p.ms)}</div>
      <div class="proximo-titulo"><span class="ic" aria-hidden="true">${icone(p.it.tipo)}</span>${esc(p.it.titulo)}</div>
      <div class="proximo-hora">${p.amanha ? 'amanhã, ' : ''}às <b>${esc(p.it.hora)}</b>${tz !== p.d.tz || tz !== D.dias[hojeIdx()].tz ? ` (${esc(horaDoFuso(tz))})` : ''}</div>
      ${l ? `<div class="acoes">${botaoIr(l)}</div>` : ''}
    </section>`;
  }

  function pendentesHTML() {
    const h = hojeIdx();
    const grupos = [];
    for (let i = 0; i < h; i++) {
      const itens = D.dias[i].lembretes.filter((l) => l.id && !feito(l.id));
      if (itens.length) grupos.push({ d: D.dias[i], itens });
    }
    if (!grupos.length) return '';
    const total = grupos.reduce((s, g) => s + g.itens.length, 0);
    const grupoHTML = (g) => `<h3 class="sub-grupo">${esc(dataMedia(g.d.data))} · ${esc(g.d.titulo || '')}</h3><ul class="lista lista-esq">${g.itens.map((l) => lembreteHTML(l, true)).join('')}</ul>`;
    // Os 2 dias mais recentes ficam abertos; os mais antigos, recolhidos (com a contagem à vista).
    const antigos = grupos.slice(0, -2);
    const recentes = grupos.slice(-2);
    const nAntigos = antigos.reduce((s, g) => s + g.itens.length, 0);
    return `<section class="secao pendentes" id="pendentes">
      <h2>⏮ Ficou pendente <span class="contador">${total}</span></h2>
      <p class="dica">Lembretes de dias anteriores que você não marcou.</p>
      ${antigos.length ? `<details class="mais-antigos"><summary>+ ${nAntigos} ${nAntigos === 1 ? 'lembrete' : 'lembretes'} de ${esc(dataCurta(antigos[0].d.data))} a ${esc(dataCurta(antigos[antigos.length - 1].d.data))}</summary>${antigos.map(grupoHTML).join('')}</details>` : ''}
      ${recentes.map(grupoHTML).join('')}
    </section>`;
  }

  function dormirHTML(dia) {
    const h = objeto(D.hospedagens[dia.dormir]);
    const titulo = '<h2>🛏️ Onde durmo hoje</h2>';
    if (!dia.dormir || !D.hospedagens[dia.dormir]) {
      return `<section class="secao">${titulo}<div class="card">${esc(dia.dormirNota || 'Sem hospedagem registrada para esta noite.')}</div></section>`;
    }
    const l = lugar(h.lugar) || {};
    const selos = [];
    if (h.entrada && h.saida) {
      const total = diasEntre(h.entrada, h.saida);
      const n = diasEntre(h.entrada, dia.data) + 1;
      if (n >= 1 && n <= total) selos.push(`<span class="selo">noite ${n} de ${total}</span>`);
      if (h.entrada === dia.data) selos.push('<span class="selo ok">chegada hoje</span>');
      if (h.saida === somarDias(dia.data, 1)) selos.push('<span class="selo a-definir">saída amanhã</span>');
    }
    const linhas = [
      ['Check-in', h.checkin], ['Check-out', h.checkout], ['Quarto', h.quarto], ['Reserva', h.reserva],
      ['Pagamento', h.pagamento], ['Cancelar', h.cancelamento],
    ].filter(([, v]) => v);
    const telefone = h.telefone || l.telefone;
    return `<section class="secao">${titulo}<div class="card">
      <div class="hosp-nome">${esc(h.nome || l.nome || dia.dormir)}</div>
      ${l.endereco ? `<div class="lugar-end">${esc(l.endereco)}</div>` : ''}
      ${l.confianca === 'baixa' ? '<div class="aviso-end">⚠︎ endereço a confirmar</div>' : ''}
      ${selos.length ? `<div class="meta">${selos.join('')}</div>` : ''}
      <dl class="dados-lista">
        ${linhas.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}
        ${telefone ? `<dt>Telefone</dt><dd>${linkTel(telefone)}</dd>` : ''}
      </dl>
      ${h.notas ? `<p class="nota">${esc(h.notas)}</p>` : ''}
      ${dia.dormirNota ? `<p class="nota">${esc(dia.dormirNota)}</p>` : ''}
      ${l.nome || l.mapsQuery || l.coords ? `<div class="acoes">${botaoIr(l)}${linkAlternativo(l)}</div>` : ''}
    </div></section>`;
  }

  function secaoLugaresHTML(dia, tipo) {
    const itens = lugaresDaRegiao(dia, tipo);
    const temItem = dia.agenda.some((it) => it.tipo === (tipo === 'explorar' ? 'livre' : 'refeicao'));
    if (!itens.length && !temItem) return '';
    const nome = nomeCurtoRegiao(dia.regiao);
    const titulo = tipo === 'explorar' ? `🧭 Explorar em ${esc(nome)}` : `🍽️ Onde comer em ${esc(nome)}`;
    return `<section class="secao" id="sec-${tipo}"><h2>${titulo}${itens.length ? ` <span class="contador">${itens.length}</span>` : ''}</h2>
      ${itens.length ? `<ul class="lista">${itens.map((x) => lugarHTML(x.id, x.l)).join('')}</ul>` : `<p class="vazio">${MSG_VAZIA[tipo]}</p>`}
    </section>`;
  }

  // ---------------------------------------------------------------- aba Hoje
  function renderHoje() {
    const dia = D.dias[sel];
    if (!dia) return '<p class="vazio">Nenhum dia no roteiro.</p>';
    const ehHoje = sel === hojeIdx();
    const faixas = [];
    if (HOJE_FORCADO) faixas.push(`<div class="faixa-info">Simulação: hoje = ${esc(dataCurta(HOJE_FORCADO))}${AGORA_FORCADO ? ` às ${esc(AGORA_FORCADO)}` : ''} · <a href="./">sair</a></div>`);
    if (sit.fase === 'antes') faixas.push(`<div class="faixa-info destaque">${sit.faltam === 1 ? 'Falta 1 dia' : `Faltam ${sit.faltam} dias`} para a viagem ✈️</div>`);
    if (sit.fase === 'depois') faixas.push('<div class="faixa-info">A viagem terminou. Bem-vindo de volta! 🏠</div>');
    if (fonte.origem === 'cache') faixas.push(`<div class="faixa-info">📴 Sem internet · usando o roteiro salvo${D.meta.atualizadoEm ? ` (dados de ${esc(dataCurta(D.meta.atualizadoEm))})` : ''}</div>`);

    return `
      <header>
        <div class="nav-dia">
          <button class="seta" data-acao="anterior" aria-label="Dia anterior" ${sel === 0 ? 'disabled' : ''}>‹</button>
          <div class="titulo-dia">
            ${rotuloRelativo(sel)}
            <h1>${esc(tituloData(dia.data))}</h1>
            <p class="sub reg" style="${estiloReg(dia.regiao)}"><span class="ponto"></span>Dia ${sel + 1} de ${D.dias.length} · ${esc(regiao(dia.regiao).nome)}</p>
          </div>
          <button class="seta" data-acao="proximo" aria-label="Próximo dia" ${sel === D.dias.length - 1 ? 'disabled' : ''}>›</button>
        </div>
        ${dia.titulo ? `<p class="titulo-roteiro">${esc(dia.titulo)}</p>` : ''}
        ${!ehHoje && hojeIdx() >= 0 ? '<div class="linha-hoje"><button class="btn" data-acao="hoje">↩ Voltar para hoje</button></div>' : ''}
      </header>
      ${faixaDias()}
      <div class="relogio-linha">${relogioHTML(dia)}</div>
      ${faixas.join('')}
      ${alertasHTML(dia)}
      ${ehHoje ? `<div id="proximo">${proximoHTML()}</div>` : ''}
      ${ehHoje ? pendentesHTML() : ''}
      <section class="secao"><h2>📋 Agenda</h2>
        ${dia.agenda.length ? `<ol class="linha-tempo">${dia.agenda.map((it) => itemAgendaHTML(it, dia)).join('')}</ol>` : '<p class="vazio">Nada programado.</p>'}
        ${dia.nota ? `<p class="nota-dia">📝 ${esc(dia.nota)}</p>` : ''}
      </section>
      ${dia.lembretes.length ? `<section class="secao"><h2>🧠 Não esquecer</h2><ul class="lista lista-esq">${dia.lembretes.map((l) => lembreteHTML(l)).join('')}</ul></section>` : ''}
      ${dormirHTML(dia)}
      ${secaoLugaresHTML(dia, 'explorar')}
      ${secaoLugaresHTML(dia, 'restaurantes')}`;
  }

  // ---------------------------------------------------------------- aba Roteiro
  function renderRoteiro() {
    const h = hojeIdx();
    const grupos = [];
    D.dias.forEach((d, i) => {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo.regiao === d.regiao) ultimo.dias.push({ d, i });
      else grupos.push({ regiao: d.regiao, dias: [{ d, i }] });
    });
    const primeiro = D.dias[0];
    const fim = D.dias[D.dias.length - 1];
    return `<h1 class="titulo-aba">Roteiro</h1>
      ${primeiro ? `<p class="sub-aba">${D.dias.length} dias · ${esc(dataCurta(primeiro.data))} a ${esc(dataCurta(fim.data))}</p>` : ''}
      ${grupos.map((g) => {
        const a = g.dias[0].d.data;
        const b = g.dias[g.dias.length - 1].d.data;
        return `<section class="grupo-reg reg" style="${estiloReg(g.regiao)}">
          <h2 class="cab-reg"><span>${esc(regiao(g.regiao).nome)}</span><small>${esc(a === b ? dataCurta(a) : `${dataCurta(a)} – ${dataCurta(b)}`)}</small></h2>
          <ul class="dias-reg">${g.dias.map(({ d, i }) => {
            const p = partesData(d.data);
            const { feitos, total } = progressoDia(d);
            const hosp = objeto(D.hospedagens[d.dormir]);
            const dormir = d.dormir && hosp.nome ? hosp.nome : (d.dormirNota || '—');
            return `<li><button class="linha-dia ${h >= 0 && i < h ? 'passado' : ''} ${i === h ? 'hoje' : ''}" data-acao="abrir-dia" data-i="${i}">
              <span class="ld-data"><span class="ld-sem">${SEMANA_C[p.sem]}</span><span class="ld-num">${p.d}</span><span class="ld-mes">${MESES_C[p.m - 1]}</span></span>
              <span><span class="ld-titulo">${esc(d.titulo || '')}${i === h ? '<span class="ld-hoje">HOJE</span>' : ''}</span><span class="ld-dormir">🛏️ ${esc(dormir)}</span></span>
              <span class="ld-prog ${total && feitos === total ? 'completo' : ''}" data-prog-dia="${i}">${total ? `${feitos}/${total}` : ''}</span>
            </button></li>`;
          }).join('')}</ul></section>`;
      }).join('')}`;
  }

  // ---------------------------------------------------------------- aba Checklist
  function renderChecklist() {
    const todos = D.checklist.flatMap((g) => lista(g.itens).filter((x) => x && x.id));
    const feitos = todos.filter((x) => feito(x.id)).length;
    return `<h1 class="titulo-aba">Checklist</h1>
      <p class="sub-aba" data-prog-checklist>${feitos} de ${todos.length} marcados</p>
      <label class="interruptor"><span>Ocultar itens marcados</span><input type="checkbox" id="ocultar-feitos" ${estado.prefs.ocultarFeitos ? 'checked' : ''}></label>
      <div class="${estado.prefs.ocultarFeitos ? 'ocultar-feitos' : ''}" id="checklist">
      ${D.checklist.map((g, gi) => {
        const itens = lista(g.itens).filter((x) => x && x.id);
        const f = itens.filter((x) => feito(x.id)).length;
        return `<section class="secao ${f === itens.length ? 'grupo-completo' : ''}" data-grupo="${gi}">
          <h2>${esc(g.grupo || 'Itens')} <span class="contador" data-prog-grupo="${gi}">${f}/${itens.length}</span></h2>
          <div class="barra" aria-hidden="true"><span data-barra-grupo="${gi}" style="width:${itens.length ? Math.round((f / itens.length) * 100) : 0}%"></span></div>
          <p class="tudo-feito">✓ Tudo marcado</p>
          <ul class="lista lista-esq">${itens.map((it) => {
            const sug = it.origem === 'claude';
            return `<li class="item ${sug ? 'sugestao' : ''} ${feito(it.id) ? 'feito' : ''}" data-item="${esc(it.id)}">
              ${caixaCheck(it.id, it.texto)}
              <div class="col-corpo"><div class="item-titulo">${esc(it.texto)}</div>
                ${it.nota ? `<div class="nota">${esc(it.nota)}</div>` : ''}
                ${sug ? '<div class="meta"><span class="tag-sugestao">sugestão</span></div>' : ''}</div>
            </li>`;
          }).join('')}</ul></section>`;
      }).join('')}</div>`;
  }

  // ---------------------------------------------------------------- aba Info
  const instalado = () => window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

  function renderInfo() {
    const meta = D.meta;
    const nVoos = D.voos.length;
    const hospedagens = Object.entries(D.hospedagens)
      .map(([id, h]) => ({ id, h: objeto(h) }))
      .sort((a, b) => String(a.h.entrada || '').localeCompare(String(b.h.entrada || '')));
    const nEventos = contarEventosICS();
    const nChecks = Object.keys(estado.checks).length;
    const legenda = objeto(meta.legendaConfianca);
    const fusos = objeto(meta.fusos);
    const ROT_STATUS = { aberta: 'aberta', aguardando: 'aguardando', monitorando: 'monitorando', resolvida: 'resolvida', feita: 'feita', ok: 'ok' };

    return `<h1 class="titulo-aba">Info</h1>
      <div class="card aviso-ios">
        <b>📱 Use sempre pelo ícone na tela de início.</b>
        <p class="nota">No iPhone, o app instalado guarda os checks separado do Safari. ${instalado() ? 'Você está no app instalado. ✓' : 'Para instalar: Safari → Compartilhar → “Adicionar à Tela de Início”.'}</p>
      </div>

      ${nVoos ? `<section class="secao"><h2>✈️ Voos</h2><div class="grade-cards">${D.voos.map((v) => `
        <article class="card">
          <div class="cab-card"><strong>${esc(rotuloVoo(v.id))}${v.data ? ` · ${esc(dataMedia(v.data))}` : ''}</strong>${v.reserva ? `<span>reserva <b>${esc(v.reserva)}</b></span>` : ''}</div>
          ${lista(v.trechos).map((t) => `<div class="trecho">
            <div class="trecho-voo">${esc(t.voo || '')} · ${esc(t.de || '')} → ${esc(t.para || '')}</div>
            <div class="trecho-horas">
              <span>Sai <b>${esc(t.partida || '—')}</b> ${t.tzPartida ? `<span class="fuso ${t.tzPartida !== D.tzPrincipal ? 'diferente' : ''}">${esc(horaDoFuso(t.tzPartida))}</span>` : ''}</span>
              <span>Chega <b>${esc(t.chegada || '—')}</b> ${t.tzChegada ? `<span class="fuso ${t.tzChegada !== D.tzPrincipal ? 'diferente' : ''}">${esc(horaDoFuso(t.tzChegada))}</span>` : ''}</span>
            </div>
            ${t.aviao ? `<div class="nota">${esc(t.aviao)}</div>` : ''}
            ${t.alerta ? `<div class="alerta risco" style="margin-top:8px"><span aria-hidden="true">⛔</span><div>${esc(t.alerta)}</div></div>` : ''}
          </div>`).join('')}
          ${v.notas ? `<p class="nota">${esc(v.notas)}</p>` : ''}
        </article>`).join('')}</div></section>` : ''}

      ${hospedagens.length ? `<section class="secao"><h2>🛏️ Hospedagens</h2><div class="grade-cards">${hospedagens.map(({ id, h }) => {
        const l = lugar(h.lugar) || {};
        const noites = h.entrada && h.saida ? diasEntre(h.entrada, h.saida) : null;
        const linhas = [['Check-in', h.checkin], ['Check-out', h.checkout], ['Quarto', h.quarto], ['Reserva', h.reserva], ['Pagamento', h.pagamento], ['Cancelar', h.cancelamento]].filter(([, x]) => x);
        const tel = h.telefone || l.telefone;
        return `<article class="card">
          <div class="cab-card"><strong>${esc(h.nome || id)}</strong>${h.status ? `<span class="selo ${h.status === 'confirmado' ? 'ok' : 'a-definir'}">${esc(h.status)}</span>` : ''}</div>
          ${h.entrada ? `<div><b>${esc(dataMedia(h.entrada))}</b> → <b>${esc(h.saida ? dataMedia(h.saida) : '?')}</b>${noites ? ` · ${noites} ${noites === 1 ? 'noite' : 'noites'}` : ''}</div>` : ''}
          ${l.endereco ? `<div class="lugar-end">${esc(l.endereco)}</div>` : ''}
          <dl class="dados-lista">${linhas.map(([k, x]) => `<dt>${k}</dt><dd>${esc(x)}</dd>`).join('')}${tel ? `<dt>Telefone</dt><dd>${linkTel(tel)}</dd>` : ''}</dl>
          ${h.notas ? `<p class="nota">${esc(h.notas)}</p>` : ''}
          ${l.nome ? `<div class="acoes">${botaoIr(l)}${linkAlternativo(l)}</div>` : ''}
        </article>`;
      }).join('')}</div></section>` : ''}

      ${D.pendencias.length ? `<section class="secao"><h2>📌 Pendências <span class="contador">${D.pendencias.length}</span></h2><div class="grade-cards">${D.pendencias.map((p) => `
        <article class="card pend">
          <div class="pend-meta">${p.status ? `<span class="selo ${esc(['resolvida', 'feita', 'ok'].includes(p.status) ? 'ok' : p.status)}">${esc(ROT_STATUS[p.status] || p.status)}</span>` : ''}${p.prazo ? `<span class="selo">prazo: ${esc(p.prazo)}</span>` : ''}</div>
          <div class="item-titulo">${esc(p.texto)}</div>
          ${p.acao ? `<div class="pend-acao">→ ${esc(p.acao)}</div>` : ''}
        </article>`).join('')}</div></section>` : ''}

      <section class="secao" id="sec-ics"><h2>🔔 Alarmes no Calendário</h2>
        <div class="card">
          <p>Gera um arquivo com <b>${nEventos} eventos</b>: os compromissos com hora (alarme 30 min antes) e os lembretes com 🔔 (alarme na hora). O Calendário do iPhone toca mesmo sem internet e com o celular bloqueado.</p>
          <div class="botoes"><button class="btn" data-acao="ics">Adicionar alarmes ao Calendário do iPhone</button></div>
          <p class="nota" style="margin-top:10px">Não abriu nada? <button class="link-alt" data-acao="ics-compartilhar" style="border:0;background:none;text-decoration:underline">compartilhar o arquivo</button> ou <a class="link-alt" href="./?ics=1" target="_blank" rel="noopener">abrir no Safari</a> (lá pode pedir a senha).</p>
          <p class="nota">Dica: ao importar, escolha um calendário só da viagem. Se o roteiro mudar, importe de novo.</p>
        </div>
      </section>

      <section class="secao"><h2>💾 Backup dos checks</h2>
        <div class="card">
          <p><b>${nChecks}</b> ${nChecks === 1 ? 'item marcado' : 'itens marcados'} neste aparelho. Os checks ficam só aqui; faça um backup de vez em quando.</p>
          <div class="botoes">
            <button class="btn" data-acao="exportar">Exportar backup</button>
            <label class="btn btn-sec">Importar backup<input type="file" accept=".json,application/json" id="arquivo-backup" hidden></label>
          </div>
        </div>
      </section>

      <section class="secao"><h2>🗺️ Botão “Ir” abre no</h2>
        <div class="opcoes">
          <label class="opcao"><input type="radio" name="mapas" value="google" ${estado.prefs.mapas === 'google' ? 'checked' : ''}> Google Maps (recomendado)</label>
          <label class="opcao"><input type="radio" name="mapas" value="apple" ${estado.prefs.mapas === 'apple' ? 'checked' : ''}> Apple Maps</label>
        </div>
      </section>

      <section class="secao"><h2>🔄 Dados</h2>
        <div class="card">
          <dl class="dados-lista" style="margin-top:0">
            ${meta.atualizadoEm ? `<dt>Roteiro</dt><dd>dados de ${esc(dataCurta(meta.atualizadoEm))}/${esc(String(meta.atualizadoEm).slice(0, 4))}${meta.versaoDados != null ? ` · versão ${esc(meta.versaoDados)}` : ''}</dd>` : ''}
            ${fonte.publicadoEm ? `<dt>Publicado</dt><dd>${esc(new Date(fonte.publicadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}</dd>` : ''}
            <dt>Origem</dt><dd>${fonte.origem === 'cache' ? '📴 cópia salva no aparelho (sem internet)' : '🌐 baixado da internet agora'}</dd>
            <dt>App</dt><dd>versão ${VERSAO_APP}</dd>
          </dl>
          <div class="botoes">
            <button class="btn" data-acao="atualizar">Buscar atualização</button>
            <button class="btn btn-sec" data-acao="trocar-senha">Trocar senha</button>
          </div>
        </div>
      </section>

      ${Object.keys(legenda).length ? `<section class="secao"><h2>🎯 Confiança das informações</h2><div class="card legenda">
        ${Object.entries(legenda).map(([k, v]) => `<div><b>${esc(k === 'media' ? 'média' : k)}</b> ${esc(v)}</div>`).join('')}
        <div class="nota">Lugares com confiança baixa mostram “endereço a confirmar”.</div>
      </div></section>` : ''}

      ${Object.keys(fusos).length ? `<section class="secao"><h2>🕒 Fusos</h2><div class="card legenda">
        ${Object.values(fusos).map((v) => `<div>${esc(v)}</div>`).join('')}
        <div class="nota">As horas aparecem sempre na hora local de cada lugar.</div>
      </div></section>` : ''}`;
  }
  function rotuloVoo(id) {
    const s = String(id || 'Voo').replace(/-/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  // ---------------------------------------------------------------- arquivo .ics (Calendário)
  const escICS = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const utcICS = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  // Linhas de no máximo 75 bytes (regra do formato), sem quebrar caracteres acentuados ou emoji.
  function dobrar(linha) {
    const enc = new TextEncoder();
    const partes = [];
    let atual = '';
    let bytes = 0;
    for (const ch of linha) {
      const n = enc.encode(ch).length;
      const limite = partes.length ? 74 : 75;
      if (bytes + n > limite) { partes.push(atual); atual = ''; bytes = 0; }
      atual += ch;
      bytes += n;
    }
    partes.push(atual);
    return partes.join('\r\n ');
  }
  function eventosICS() {
    const eventos = [];
    for (const d of D.dias) {
      for (const it of d.agenda) {
        if (!it.id || !horaValida(it.hora)) continue;
        const tz = it.tz || d.tz;
        const l = lugar(it.lugar);
        eventos.push({
          uid: it.id,
          inicio: instante(d.data, it.hora, tz),
          minutos: 30,
          titulo: `${it.hora}${tz !== d.tz ? ` (${horaDoFuso(tz)})` : ''} ${it.titulo || ''}`,
          local: l ? [l.nome, l.endereco].filter(Boolean).join(', ') : '',
          coords: l && Array.isArray(l.coords) ? l.coords : null,
          descricao: [it.detalhe, l ? `Rota: ${urlGoogle(l)}` : ''].filter(Boolean).join('\n'),
          alarme: '-PT30M',
        });
      }
      for (const lb of d.lembretes) {
        if (!lb.id || !horaValida(lb.alarme)) continue;
        const l = lugar(lb.lugar);
        eventos.push({
          uid: lb.id,
          inicio: instante(d.data, lb.alarme, d.tz),
          minutos: 15,
          titulo: `🔔 ${lb.texto || ''}`,
          local: l ? [l.nome, l.endereco].filter(Boolean).join(', ') : '',
          coords: l && Array.isArray(l.coords) ? l.coords : null,
          descricao: lb.detalhe || '',
          alarme: 'PT0S',
        });
      }
    }
    return eventos;
  }
  const contarEventosICS = () => eventosICS().length;
  function gerarICS() {
    const agora = utcICS(Date.now());
    const linhas = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//guatemala-app//roteiro//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      `X-WR-CALNAME:${escICS(D.meta.titulo || 'Viagem')}`,
    ];
    for (const e of eventosICS()) {
      linhas.push(
        'BEGIN:VEVENT',
        `UID:${e.uid}@guatemala-app`,
        `DTSTAMP:${agora}`,
        `DTSTART:${utcICS(e.inicio)}`,
        `DTEND:${utcICS(e.inicio + e.minutos * 60000)}`,
        `SUMMARY:${escICS(e.titulo)}`,
      );
      if (e.local) linhas.push(`LOCATION:${escICS(e.local)}`);
      if (e.coords) linhas.push(`GEO:${e.coords[0]};${e.coords[1]}`);
      if (e.descricao) linhas.push(`DESCRIPTION:${escICS(e.descricao)}`);
      linhas.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escICS(e.titulo)}`, `TRIGGER:${e.alarme}`, 'END:VALARM', 'END:VEVENT');
    }
    linhas.push('END:VCALENDAR');
    return `${linhas.map(dobrar).join('\r\n')}\r\n`;
  }

  // ---------------------------------------------------------------- arquivos (baixar / compartilhar)
  function baixarArquivo(nome, tipo, conteudo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function compartilharArquivo(nome, tipo, conteudo) {
    try {
      const arquivo = new File([conteudo], nome, { type: tipo });
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        await navigator.share({ files: [arquivo], title: nome });
        return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return true; // a pessoa fechou a janela de compartilhar
    }
    return false;
  }
  const toqueNoCelular = () => !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);

  function exportarBackup() {
    const hoje = new Date().toISOString().slice(0, 10);
    const conteudo = JSON.stringify({ app: 'guatemala-2026-27', tipo: 'backup-checks', versao: 1, exportadoEm: new Date().toISOString(), ...estado }, null, 2);
    const nome = `guatemala-checks-${hoje}.json`;
    (async () => {
      if (toqueNoCelular() && await compartilharArquivo(nome, 'application/json', conteudo)) return;
      baixarArquivo(nome, 'application/json', conteudo);
      avisar('Backup exportado.');
    })();
  }
  function importarBackup(arquivo) {
    const leitor = new FileReader();
    leitor.onload = () => {
      let b;
      try { b = JSON.parse(String(leitor.result)); } catch { avisar('Esse arquivo não é um backup válido.'); return; }
      if (!b || typeof b !== 'object' || typeof b.checks !== 'object') { avisar('Esse arquivo não é um backup do app.'); return; }
      const n = Object.keys(objeto(b.checks)).length;
      const quando = b.exportadoEm ? ` de ${new Date(b.exportadoEm).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : '';
      if (!window.confirm(`Restaurar o backup${quando} com ${n} ${n === 1 ? 'item marcado' : 'itens marcados'}?\nOs checks atuais deste aparelho serão substituídos.`)) return;
      estado = normalizarEstado(b);
      salvarEstado();
      render();
      avisar('Backup restaurado ✓');
    };
    leitor.readAsText(arquivo);
  }

  // ---------------------------------------------------------------- render e navegação
  function render(direcao) {
    const tela = $('#tela');
    const html = aba === 'roteiro' ? renderRoteiro() : aba === 'checklist' ? renderChecklist() : aba === 'info' ? renderInfo() : renderHoje();
    tela.innerHTML = html;
    tela.classList.remove('entra-dir', 'entra-esq');
    if (direcao) { void tela.offsetWidth; tela.classList.add(direcao > 0 ? 'entra-dir' : 'entra-esq'); }
    for (const b of $$('.aba')) b.setAttribute('aria-current', b.dataset.aba === aba ? 'page' : 'false');
    if (aba === 'hoje') centralizarChip();
    document.title = aba === 'hoje' && D.dias[sel] ? `${tituloData(D.dias[sel].data)} · ${D.meta.titulo || 'Viagem'}` : (D.meta.titulo || 'Viagem');
  }
  function rerenderMantendoRolagem() {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }
  function centralizarChip() {
    const faixa = $('#faixa');
    const chip = faixa && faixa.querySelector(`[data-chip="${sel}"]`);
    if (chip) faixa.scrollLeft = chip.offsetLeft - faixa.clientWidth / 2 + chip.clientWidth / 2;
  }
  function irDia(i, direcao) {
    if (!D.dias[i] || i === sel) return;
    const dir = direcao ?? (i > sel ? 1 : -1);
    sel = i;
    aba = 'hoje';
    atualizarHash();
    render(dir);
    window.scrollTo(0, 0);
  }
  function irAba(nova) {
    aba = nova;
    atualizarHash();
    render();
    window.scrollTo(0, 0);
    if (aba === 'roteiro') {
      const linha = $('.linha-dia.hoje');
      if (linha) linha.scrollIntoView({ block: 'center' });
    }
  }
  function atualizarHash() {
    const url = `${location.pathname}${location.search}${aba === 'hoje' ? '' : `#${aba}`}`;
    try { history.replaceState(null, '', url); } catch { /* nada */ }
  }

  // Depois de marcar algo: atualiza contadores e anéis sem redesenhar a tela.
  function atualizarProgresso() {
    D.dias.forEach((d, i) => {
      const { feitos, total } = progressoDia(d);
      const pct = total ? Math.round((feitos / total) * 100) : 0;
      const chip = $(`[data-chip="${i}"]`);
      if (chip) {
        const c = chip.querySelector('.anel-prog');
        if (c) c.setAttribute('stroke-dasharray', `${pct} 100`);
        chip.classList.toggle('completo', !!total && feitos === total);
      }
      const prog = $(`[data-prog-dia="${i}"]`);
      if (prog) { prog.textContent = total ? `${feitos}/${total}` : ''; prog.classList.toggle('completo', !!total && feitos === total); }
    });
    D.checklist.forEach((g, gi) => {
      const itens = lista(g.itens).filter((x) => x && x.id);
      const f = itens.filter((x) => feito(x.id)).length;
      const cont = $(`[data-prog-grupo="${gi}"]`);
      if (cont) cont.textContent = `${f}/${itens.length}`;
      const barra = $(`[data-barra-grupo="${gi}"]`);
      if (barra) barra.style.width = `${itens.length ? Math.round((f / itens.length) * 100) : 0}%`;
      const sec = $(`[data-grupo="${gi}"]`);
      if (sec) sec.classList.toggle('grupo-completo', f === itens.length);
    });
    const geral = $('[data-prog-checklist]');
    if (geral) {
      const todos = D.checklist.flatMap((g) => lista(g.itens).filter((x) => x && x.id));
      geral.textContent = `${todos.filter((x) => feito(x.id)).length} de ${todos.length} marcados`;
    }
  }

  function marcar(id, valor) {
    if (valor) estado.checks[id] = Date.now();
    else delete estado.checks[id];
    salvarEstado();
    for (const el of $$(`[data-item="${cssId(id)}"]`)) el.classList.toggle('feito', valor);
    for (const el of $$(`input[data-check="${cssId(id)}"]`)) el.checked = valor;
    atualizarProgresso();
    atualizarRelogio();
  }

  function atualizarRelogio() {
    if (aba !== 'hoje' || !D || !D.dias[sel]) return;
    const r = $('#relogio');
    if (r) r.outerHTML = relogioHTML(D.dias[sel]);
    const p = $('#proximo');
    if (p) p.innerHTML = proximoHTML();
  }

  // A cada 20 s: relógio, "Próximo" e virada de dia.
  function tique() {
    if (!D) return;
    const antes = sit;
    sit = situacao();
    if (antes && (antes.i !== sit.i || antes.fase !== sit.fase)) {
      if (sel === antes.i) sel = sit.i;
      rerenderMantendoRolagem();
    } else {
      atualizarRelogio();
    }
  }

  // ---------------------------------------------------------------- eventos
  function ligarEventos() {
    document.addEventListener('click', (e) => {
      const abaBtn = e.target.closest('[data-aba]');
      if (abaBtn) { irAba(abaBtn.dataset.aba); return; }
      const alvo = e.target.closest('[data-acao]');
      if (!alvo || !D) return;
      const acao = alvo.dataset.acao;
      if (acao === 'anterior') irDia(sel - 1);
      else if (acao === 'proximo') irDia(sel + 1);
      else if (acao === 'hoje') irDia(hojeIdx());
      else if (acao === 'ir-dia') irDia(Number(alvo.dataset.i));
      else if (acao === 'abrir-dia') { const i = Number(alvo.dataset.i); sel = i; irAba('hoje'); }
      else if (acao === 'expandir') {
        const caixa = document.getElementById(alvo.getAttribute('aria-controls'));
        const abrir = alvo.getAttribute('aria-expanded') !== 'true';
        alvo.setAttribute('aria-expanded', String(abrir));
        if (caixa) caixa.hidden = !abrir;
      } else if (acao === 'visitado') {
        const id = alvo.dataset.lugar;
        if (visitado(id)) delete estado.visitados[id];
        else estado.visitados[id] = Date.now();
        salvarEstado();
        rerenderMantendoRolagem();
      } else if (acao === 'ics') {
        baixarArquivo('guatemala-alarmes.ics', 'text/calendar;charset=utf-8', gerarICS());
      } else if (acao === 'ics-compartilhar') {
        compartilharArquivo('guatemala-alarmes.ics', 'text/calendar', gerarICS()).then((ok) => {
          if (!ok) baixarArquivo('guatemala-alarmes.ics', 'text/calendar;charset=utf-8', gerarICS());
        });
      } else if (acao === 'exportar') exportarBackup();
      else if (acao === 'atualizar') buscarAtualizacao(true);
      else if (acao === 'trocar-senha') {
        if (window.confirm('Apagar a senha salva neste aparelho e digitar uma nova?\nSeus checks continuam salvos.')) {
          apagarLocal(CHAVE_SENHA);
          mostrarBloqueio('Digite a senha nova do app.');
        }
      }
    });

    document.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches('input[data-check]')) marcar(t.dataset.check, t.checked);
      else if (t.id === 'ocultar-feitos') {
        estado.prefs.ocultarFeitos = t.checked;
        salvarEstado();
        $('#checklist').classList.toggle('ocultar-feitos', t.checked);
      } else if (t.name === 'mapas') {
        estado.prefs.mapas = t.value === 'apple' ? 'apple' : 'google';
        salvarEstado();
        avisar(`O botão “Ir” vai abrir o ${estado.prefs.mapas === 'apple' ? 'Apple Maps' : 'Google Maps'}.`);
      } else if (t.id === 'arquivo-backup' && t.files && t.files[0]) {
        importarBackup(t.files[0]);
        t.value = '';
      }
    });

    // Deslizar o dedo para os lados troca o dia (fora da faixa de dias).
    let toque = null;
    const tela = $('#tela');
    tela.addEventListener('touchstart', (e) => {
      if (aba !== 'hoje' || e.touches.length !== 1 || e.target.closest('.faixa')) { toque = null; return; }
      toque = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }, { passive: true });
    tela.addEventListener('touchend', (e) => {
      if (!toque) return;
      const p = e.changedTouches[0];
      const dx = p.clientX - toque.x;
      const dy = p.clientY - toque.y;
      const rapido = Date.now() - toque.t < 800;
      toque = null;
      if (rapido && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) irDia(sel + (dx < 0 ? 1 : -1));
    }, { passive: true });

    window.addEventListener('hashchange', () => {
      const nova = location.hash.replace('#', '');
      const alvo = ['roteiro', 'checklist', 'info'].includes(nova) ? nova : 'hoje';
      if (D && alvo !== aba) irAba(alvo);
    });

    document.addEventListener('keydown', (e) => {
      if (!D || aba !== 'hoje' || e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowLeft') irDia(sel - 1);
      if (e.key === 'ArrowRight') irDia(sel + 1);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || !D) return;
      tique();
      if (Date.now() - ultimaBusca > 10 * 60000) buscarAtualizacao(false);
    });
    setInterval(tique, 20000);
  }

  // ---------------------------------------------------------------- carregar e abrir os dados
  let envelopeAtual = null;
  let ultimaBusca = 0;

  async function baixarEnvelope() {
    ultimaBusca = Date.now();
    const controle = 'AbortController' in window ? new AbortController() : null;
    const prazo = setTimeout(() => controle && controle.abort(), 8000);
    try {
      const r = await fetch('data.enc.json', { cache: 'no-store', signal: controle ? controle.signal : undefined });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const texto = await r.text();
      const env = JSON.parse(texto);
      const origem = r.headers.get('X-App-Origem') === 'cache' ? 'cache' : 'rede';
      if (origem === 'rede') gravarLocal(CHAVE_ENC, texto);
      return { env, origem };
    } catch (erro) {
      const salvo = lerLocal(CHAVE_ENC);
      if (salvo) return { env: JSON.parse(salvo), origem: 'cache' };
      throw erro;
    } finally {
      clearTimeout(prazo);
    }
  }

  function abrir(bruto, pacote) {
    D = prepararDados(bruto);
    envelopeAtual = pacote.env;
    fonte = { origem: pacote.origem, publicadoEm: pacote.env.publicadoEm || null };
    sit = situacao();
    sel = sit.i;
    const doHash = location.hash.replace('#', '');
    aba = ['roteiro', 'checklist', 'info'].includes(doHash) ? doHash : 'hoje';
    if (parametros.get('ics') === '1') aba = 'info';
    $('#carregando').hidden = true;
    $('#bloqueio').hidden = true;
    $('#app').hidden = false;
    render();
    if (aba === 'roteiro') { const linha = $('.linha-dia.hoje'); if (linha) linha.scrollIntoView({ block: 'center' }); }
    if (parametros.get('ics') === '1') {
      const sec = $('#sec-ics');
      if (sec) { sec.scrollIntoView({ block: 'start' }); avisar('Toque no botão para baixar os alarmes.'); }
    }
  }

  async function buscarAtualizacao(manual) {
    if (manual) avisar('Buscando…');
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {});
    }
    let pacote;
    try { pacote = await baixarEnvelope(); } catch { if (manual) avisar('Sem internet. Continuo com o roteiro salvo.'); return; }
    const mudou = !envelopeAtual || pacote.env.ct !== envelopeAtual.ct;
    if (pacote.origem === 'cache') {
      fonte.origem = 'cache';
      if (manual) { avisar('Sem internet. Continuo com o roteiro salvo.'); rerenderMantendoRolagem(); }
      return;
    }
    if (!mudou) {
      const antes = fonte.origem;
      fonte.origem = 'rede';
      if (manual || antes !== 'rede') rerenderMantendoRolagem();
      if (manual) avisar('Você já tem a versão mais recente ✓');
      return;
    }
    try {
      const bruto = JSON.parse(await descriptografar(pacote.env, lerLocal(CHAVE_SENHA) || ''));
      const diaAntes = D.dias[sel] && D.dias[sel].data;
      D = prepararDados(bruto);
      envelopeAtual = pacote.env;
      fonte = { origem: 'rede', publicadoEm: pacote.env.publicadoEm || null };
      sit = situacao();
      const mesmo = D.dias.findIndex((d) => d.data === diaAntes);
      sel = mesmo >= 0 ? mesmo : sit.i;
      rerenderMantendoRolagem();
      avisar('Roteiro atualizado ✓');
    } catch {
      mostrarBloqueio('O roteiro foi atualizado com outra senha. Digite a senha nova.');
    }
  }

  function mostrarBloqueio(mensagem) {
    $('#carregando').hidden = true;
    $('#app').hidden = true;
    $('#bloqueio').hidden = false;
    if (mensagem) $('#bloqueio-msg').textContent = mensagem;
    const campo = $('#senha');
    campo.value = '';
    $('#senha-erro').hidden = true;
    setTimeout(() => campo.focus(), 50);
  }

  function mostrarErroCarregar() {
    $('#carregando').innerHTML = '<div class="bloqueio-caixa"><p>Não consegui baixar o roteiro.</p><p class="nota">Na primeira vez o app precisa de internet. Depois funciona sem.</p><button class="btn btn-grande" id="tentar-de-novo">Tentar de novo</button></div>';
    $('#tentar-de-novo').addEventListener('click', () => location.reload());
  }

  function ligarBloqueio() {
    const form = $('#form-senha');
    const campo = $('#senha');
    const erro = $('#senha-erro');
    $('#mostrar-senha').addEventListener('click', () => {
      const ver = campo.type === 'password';
      campo.type = ver ? 'text' : 'password';
      $('#mostrar-senha').setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
      campo.focus();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const senha = campo.value;
      if (!senha.trim()) return;
      const botao = form.querySelector('button[type=submit]');
      botao.disabled = true;
      botao.textContent = 'Abrindo…';
      erro.hidden = true;
      try {
        const pacote = envelopeAtual ? { env: envelopeAtual, origem: fonte.origem } : await baixarEnvelope();
        let bruto;
        try {
          bruto = JSON.parse(await descriptografar(pacote.env, senha));
        } catch (falha) {
          if (falha && falha.message === 'sem-webcrypto') throw falha;
          erro.textContent = 'Senha incorreta. Confira e tente de novo.';
          erro.hidden = false;
          campo.select();
          return;
        }
        gravarLocal(CHAVE_SENHA, senha);
        abrir(bruto, pacote);
      } catch (falha) {
        erro.textContent = falha && falha.message === 'sem-webcrypto'
          ? 'Este navegador não consegue abrir os dados. Use o Safari atualizado.'
          : 'Não consegui baixar o roteiro. Confira a internet e tente de novo.';
        erro.hidden = false;
      } finally {
        botao.disabled = false;
        botao.textContent = 'Entrar';
      }
    });
  }

  function registrarServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const tinhaControle = !!navigator.serviceWorker.controller;
    const inicio = Date.now();
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Versão nova do app instalada: recarrega só se acabou de abrir (não atrapalha o uso).
      if (tinhaControle && Date.now() - inicio < 15000) location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  async function iniciar() {
    registrarServiceWorker();
    ligarBloqueio();
    ligarEventos();
    let pacote;
    try {
      pacote = await baixarEnvelope();
    } catch {
      mostrarErroCarregar();
      return;
    }
    envelopeAtual = pacote.env;
    fonte = { origem: pacote.origem, publicadoEm: pacote.env.publicadoEm || null };
    const senha = lerLocal(CHAVE_SENHA);
    if (!senha) { mostrarBloqueio(); return; }
    try {
      abrir(JSON.parse(await descriptografar(pacote.env, senha)), pacote);
    } catch {
      mostrarBloqueio('A senha salva não abre mais o roteiro (talvez tenha sido trocada). Digite a senha atual.');
    }
  }

  // Para os testes automáticos conferirem a conversão de fusos (não expõe dados da viagem).
  window.__app = { instante };

  iniciar();
})();
