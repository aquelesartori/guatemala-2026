# App de bolso — Guatemala 2026–27

Esta pasta (`app/`) é o código do app que fica no iPhone. Ela é a **única** parte da pasta da viagem que vai para o GitHub, e o repositório é **público**. Por isso o roteiro só entra aqui **criptografado** (`data.enc.json`), e só abre com a senha.

---

## Como publicar uma atualização do roteiro

1. **Mude o roteiro.** Peça ao Claude (por exemplo: "muda o transfer do dia 26 para 8h"). Ele edita o arquivo `dados/viagem.json`, que fica **fora** desta pasta e nunca vai para o GitHub. O conteúdo da aba **SOS** (telefones de emergência, perguntas e respostas, códigos de reserva) fica em `dados/sos.json`, também fora daqui, e é publicado junto.
2. **Abra o Terminal** e entre nesta pasta:

   ```bash
   cd ~/Documents/Claude/Viagens/Guatemala/app
   ```

3. **Publique:**

   ```bash
   node scripts/publicar.mjs
   ```

   O script faz tudo sozinho, nesta ordem:
   - confere se o roteiro está certo (datas, dias da semana, ids, endereços citados) e se o SOS está certo (ids, contatos e fontes citados, formato dos telefones);
   - junta o roteiro e o SOS num pacote só e criptografa com a sua senha;
   - confere se nada da viagem vai para o GitHub em texto legível (se achar algo, ele **para** e não envia nada);
   - salva a mudança ("commit") e envia para o GitHub ("push").

   No fim aparece **Publicado ✅** e o endereço do app.
4. **No iPhone:** espere 1 ou 2 minutos e abra o app **com internet**. Ele baixa o roteiro novo sozinho. Depois disso, funciona de novo sem internet.

> Quer dar um nome à atualização? `node scripts/publicar.mjs "Adiciona restaurantes de Flores"`

### Só conferir o roteiro, sem publicar

```bash
node scripts/checar-dados.mjs
```

"Erros" impedem a publicação. "Avisos" são só para você dar uma olhada.

---

## Como trocar a senha

1. No Terminal, dentro desta pasta:

   ```bash
   node scripts/publicar.mjs --trocar-senha
   ```

   Ele pede a senha nova duas vezes, salva em `dados/.senha-app` (fora do GitHub), criptografa de novo e publica.
2. No iPhone, abra o app com internet. Ele avisa que a senha mudou e pede a nova. (Ou vá em **Info → Trocar senha**.)

Dicas:
- Maiúsculas, minúsculas e espaços nas pontas **não importam** na senha.
- Quanto mais longa a senha, mais difícil de descobrir. Você só digita uma vez em cada aparelho.
- Se esquecer a senha, ela está no arquivo `dados/.senha-app` do seu Mac.

---

## O que NUNCA pode ir para o GitHub

- `dados/viagem.json` (o roteiro em texto normal)
- `dados/sos.json` (o conteúdo da aba SOS em texto normal, com códigos de reserva e o número do bilhete do seguro)
- `dados/.senha-app` (a senha)
- qualquer coisa da pasta `documentos/` (vouchers, seguro, passagens, PDFs)
- backups dos checks (`guatemala-checks-*.json`) e o arquivo de alarmes (`.ics`)

Tudo isso fica fora desta pasta, e o arquivo `.gitignore` bloqueia por garantia. Além disso, o `publicar.mjs` confere tudo antes de cada envio e para se achar algo legível. **Não copie arquivos da viagem para dentro de `app/`.**

---

## Se algo der errado

| Mensagem | O que fazer |
|---|---|
| "Corrija os erros acima em dados/viagem.json" | Leia o erro (ele diz o dia e o item) e peça ao Claude para corrigir. |
| "O push falhou" | Confira a internet. Depois rode `gh auth status`; se não estiver logado, rode `gh auth login`. |
| "Achei dados da viagem em texto legível" | Nada foi enviado. Peça ao Claude para ver qual arquivo causou o problema. |
| O iPhone não mostra a mudança | Abra o app com internet e vá em **Info → Buscar atualização**. |

---

## Para simular um dia

Abra o endereço do app com `?hoje=AAAA-MM-DD` no fim, por exemplo `…/guatemala-2026/?hoje=2026-12-28`. O app mostra aquele dia como se fosse hoje (dá para escolher a hora também: `&agora=08:00`). Use o endereço normal, sem isso, para instalar na tela de início.

---

## O que tem nesta pasta

| Arquivo | O que é |
|---|---|
| `index.html`, `app.css`, `app.js` | O app (HTML, CSS e JavaScript puros, sem pacotes). |
| `sw.js` | Faz o app abrir sem internet. A versão dele é atualizada sozinha pelo `publicar.mjs`. |
| `manifest.webmanifest`, `icons/` | Nome e ícone do app na tela de início. |
| `fonts/` | Fonte Atkinson Hyperlegible (licença livre SIL OFL; o texto da licença está em `fonts/OFL.txt`). Fica dentro do app para funcionar sem internet. |
| `data.enc.json` | O roteiro e o conteúdo da aba SOS, criptografados (gerado pelo `publicar.mjs`; não edite à mão). |
| `scripts/checar-dados.mjs` | Confere o roteiro. |
| `scripts/publicar.mjs` | Confere, criptografa e publica. |
| `scripts/cripto.mjs` | A criptografia (a mesma que o app usa no iPhone). |
| `scripts/gerar-icones.mjs` | Gera os ícones PNG (só se mudar o desenho). |
| `scripts/gerar-docs.mjs` | Gera `docs/01-roteiro-dia-a-dia.md` a partir do roteiro (fica fora desta pasta; não vai para o GitHub). |
