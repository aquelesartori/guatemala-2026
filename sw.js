// Service worker: faz o app abrir sem internet.
// - "Casco" (HTML, CSS, JS, ícones): primeiro do cache. Nome do cache versionado.
// - data.enc.json: primeiro da rede (até 3 s); sem rede, usa a cópia salva.
// A linha VERSAO é atualizada sozinha pelo scripts/publicar.mjs quando o código muda.

const VERSAO = '78bc6a27e7';
const CASCO = `gt-casco-${VERSAO}`;
const DADOS = 'gt-dados';
const ARQUIVOS = [
  './', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/favicon-32.png',
  'fonts/AtkinsonHyperlegible-Regular.ttf', 'fonts/AtkinsonHyperlegible-Bold.ttf',
];
const URL_DADOS = new URL('data.enc.json', self.registration.scope).href;

self.addEventListener('install', (evento) => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CASCO);
    await cache.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' })));
    try {
      const r = await fetch(URL_DADOS, { cache: 'no-store' });
      if (r.ok) await (await caches.open(DADOS)).put(URL_DADOS, r);
    } catch { /* sem rede na instalação: o app tenta de novo depois */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      if (nome.startsWith('gt-casco-') && nome !== CASCO) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (evento) => {
  const req = evento.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.href.split('?')[0] === URL_DADOS) {
    const rede = buscarDados();
    evento.waitUntil(rede.catch(() => {})); // deixa terminar de salvar mesmo após o prazo de 3 s
    evento.respondWith(responderDados(rede));
    return;
  }
  evento.respondWith(doCasco(req));
});

function buscarDados() {
  return fetch(URL_DADOS, { cache: 'no-store' }).then(async (r) => {
    if (r.ok) await (await caches.open(DADOS)).put(URL_DADOS, r.clone());
    return r;
  });
}

async function responderDados(rede) {
  const prazo = new Promise((resolver) => setTimeout(() => resolver(null), 3000));
  try {
    const r = await Promise.race([rede, prazo]);
    if (r && r.ok) return r;
  } catch { /* sem rede */ }
  const salvo = await (await caches.open(DADOS)).match(URL_DADOS);
  if (salvo) {
    const cabecalhos = new Headers(salvo.headers);
    cabecalhos.set('X-App-Origem', 'cache');
    return new Response(await salvo.blob(), { status: 200, headers: cabecalhos });
  }
  try {
    return await rede;
  } catch {
    return new Response('{"erro":"sem internet"}', { status: 503, headers: { 'Content-Type': 'application/json' } });
  }
}

async function doCasco(req) {
  const cache = await caches.open(CASCO);
  const navegacao = req.mode === 'navigate';
  const salvo = await cache.match(req, { ignoreSearch: true }) || (navegacao ? await cache.match('index.html') : null);
  if (salvo) return salvo;
  try {
    return await fetch(req);
  } catch {
    return navegacao ? (await cache.match('./')) || Response.error() : Response.error();
  }
}
