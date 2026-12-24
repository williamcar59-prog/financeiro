# 💸 Minha Vida Financeira

Aplicativo (PWA) para controlar sua vida financeira no celular:
entradas, saídas, **cartões de crédito** e **gastos de terceiros no seu cartão**.

---

## Estrutura (tudo na raiz — facilita o upload)

```
PLANILHA_DE_GASTOS/
├── index.html            # estrutura das telas
├── styles.css            # visual (mobile-first)
├── store.js              # camada de DADOS + login/sincronização (nuvem)
├── app.js                # telas, formulários e cálculos
├── terceiro.html         # página pública: gera o QR do gasto de terceiro
├── qrcode.js             # biblioteca de QR (MIT) — usada só na página acima
├── manifest.webmanifest  # torna instalável (PWA)
├── sw.js                 # cache offline
├── icon.svg              # ícone do app
├── privacidade.html      # política de privacidade (link na tela de login)
└── README.md             # este arquivo
```

> A pasta `js/` é antiga e **não deve ser subida** para o GitHub.

---

## 🚀 Publicar no GitHub Pages (passo a passo completo)

Você vai precisar criar uma conta gratuita no GitHub (se ainda não tem).

### 1. Criar a conta e o repositório

1. Acesse <https://github.com> → **Sign up** (pode usar seu e-mail).
2. Depois de logado, clique no **＋** no canto superior direito → **New repository**.
3. **Repository name:** `financas-app` (pode ser esse nome).
4. Marque **Public** (obrigatório para o Pages gratuito).
5. Clique em **Create repository**.

### 2. Enviar os arquivos

1. Na página do repositório, clique em **adding an existing file**
   (ou *Add file* → *Upload files*).
2. **Arraste todos os 8 arquivos** da pasta `PLANILHA_DE_GASTOS`
   (os da raiz, **não** a pasta `js/`).
3. Clique em **Commit changes** → de novo em **Commit changes**.

### 3. Ligar o GitHub Pages

1. Na página do repositório, clique na aba **Settings** (engrenagem).
2. No menu da esquerda, clique em **Pages**.
3. Em **Build and deployment → Source**, escolha **Deploy from a branch**.
4. Em **Branch**, escolha `main` / `master` e a pasta `/ (root)` → **Save**.
5. Aguarde ~1 minuto e recarregue a página.

### 4. Descobrir o endereço do app

O endereço será:

```
https://SEU-USUARIO.github.io/financas-app/
```

(Seu nome de usuário aparece no canto superior direito do GitHub.)
Abra esse endereço no **PC primeiro** para conferir que carregou.

### 5. Instalar no celular

1. Abra o endereço no **Chrome (Android)** ou **Safari (iPhone)** do celular.
2. **Android:** menu ⋮ → *Instalar app* / *Adicionar à tela inicial*.
   **iPhone:** botão compartilhar → *Adicionar à Tela de Início*.
3. Pronto: ícone na tela, tela cheia e **funciona offline**.

> **Não existe APK nem Play Store.** É um app web instalado pelo navegador
> (PWA) — o ícone é só um atalho para o site. Por isso **atualizar é automático**:
> você nunca mais precisa instalar nada de novo.

> Dica: dentro do app, vá em **⚙️ Ajustes → 📲 Instalar no celular**
> para ver esse passo a passo de novo.

### Atualizar o app depois

1. Antes de publicar, **suba a versão** nos dois arquivos (mesmo número):
   - `app.js` → `APP_VERSION = "1.5.1"` e `BUILD_DATE = "06/10/2026"`
   - `sw.js` → `const VERSION = "1.5.1"`
2. Repita o passo 2 (arrastar os arquivos novos → Commit changes).
   Em ~1 minuto o site atualiza.
3. No celular, feche e abra o app (ou toque em **🔄 Verificar atualização**
   nos Ajustes) para pegar a versão nova.

O número da versão aparece no topo do Painel (`.v1.5.1`) e no fim dos
**Ajustes**. Quando sair versão nova, uma faixa "⬆️ Nova versão disponível"
aparece sozinha no rodapé do app.

---

## 🖥️ Alternativa: testar sem publicar (servidor local)

```bash
# opção 1 — Node.js
npx serve .

# opção 2 — Python
python -m http.server 8080
```

Abra `http://localhost:8080` no PC. Pelo celular (mesma rede Wi-Fi):
`http://SEU_IP:8080` (descubra o IP com `ipconfig` no Windows).

---

## O que já está pronto (Fase 1 — MVP)

| Recurso | Descrição |
|---|---|
| 🏠 Painel | **Caixa acumulado** (saldo que veio do mês anterior + mês atual), entradas × saídas, faturas, a receber, **comparativo com o mês anterior (gastei X% a mais/a menos)** |
| 💰 Contas | **Saldo separado por conta** (Conta, Cofrinho, Dinheiro...) + 💸 transferência e 📈 **rendimento pelo total** (**v1.34.0**: digita o total do banco e o app calcula a diferença — direto no lançamento ou no 💸 movimentar) — a soma das contas é o Caixa do Painel |
| 🧾 Lançamentos | Entrada/saída, categorias, contas, filtro por mês e por tipo, **🔎 filtro por cartão (v1.21)**, **🔍 busca em todos os meses**, **agrupar por dia 📅 ou por categoria 🏷️ (com total)** |
| 💳 Cartões | Fatura do mês, limite usado/disponível, fechamento, vencimento, próximas faturas — e o botão **✅ Marcar fatura como paga** (**v1.28.0**): marca, o limite volta na hora; sem marcar, a fatura segue travando (com aviso ⚠️ na Home). **‹ ›** para ver os meses anteriores, onde as faturas antigas aparecem **✓ pagas** (**v1.28.1**). **Toque no cartão** → **📋 a fatura do mês** com **meus lançamentos + gastos de terceiros**, ✔ por linha (o mesmo do "Conferir com o extrato") e o campo **Fatura real** para bater a diferença (**v1.32.0**) — com **detector de duplicados** (aviso + 🗑 com desfazer, **v1.33.0**) |
| 🔢 Parcelamento | Compra parcelada vira um lançamento por mês (1/3, 2/3...) — o seletor **Valor total / Valor da parcela** divide o preço para você, e o campo **"Já paguei"** cria só as parcelas restantes, rotuladas **4/12 … 12/12** |
| 📈 Onde entrou o dinheiro | Ranking das **entradas** por categoria com % do total — é ali que aparece quanto rendeu o cofrinho |
| 👥 Terceiros | **Menu de visão 📅 mês · 📊 resumo geral · 👤 por pessoa**, **filtro por pessoa no mês**, **🔎 filtro por cartão (v1.21)**, **✅ marcar todos como devolvidos de uma vez (com ↩ desfazer)**, filtro por mês (‹ ›), quem comprou **com o seu cartão**, **parcelado (n/total + já paguei)**, quanto, e se já devolveu, **🍽️ contas divididas (iFood etc.)** com resumo do mês — e **💰 pagamento parcial (v1.29.0)**: registre **quanto entrou**, a linha passa a mostrar **o que falta** e a dívida só fecha quando o total bate |
| 🤝 Contas divididas | Dentro do lançamento: marca **"essa conta foi dividida"**, o app lança o valor **inteiro** e cobra **a metade da outra pessoa** em Terceiros — no fim do mês é um toque em **"Marcar todos como devolvidos"**. **Ao receber o link da divisão**: sua metade vira lançamento e a outra metade aparece em **💸 Devo** (v1.16.0) |
| 🤝 Cartão compartilhado | **Vincule duas contas do app** com um código de convite (ou QR): os gastos que a outra pessoa fizer **no seu cartão** entram nos seus **Terceiros** sozinhos e ela vê o **limite disponível** antes de gastar. Cada um com a sua conta, dado protegido por RLS — **v1.17.0 faz o vínculo, v1.18.0 mostra o limite do cartão, v1.19.0 espelha os gastos sozinho** (vários cartões, importação e adoção dos que já existiam) **e v1.20.0 é o LANÇAMENTO AUTOMÁTICO** (o lançamento normal dela com o cartão 🤝 vira gasto do vínculo sozinho, sem engrenagem). **v1.22.0 põe cada gasto na sua aba** (engrenagem ⚙️ só status) **e a CONTA DIVIDIDA com a pessoa vinculada sincroniza sozinha**; **v1.22.2 garante que os lançamentos NÃO se misturam** (os seus só nos seus, os dela só nos dela) |
| 🛵 iFood | **A sexta aba da barra**: os pedidos de comida de vocês dois num lugar só. **Total do mês, metade de cada e o saldo**. **＋ Novo pedido** com valor, data, **cartão** e **"Dividido com"** (já vem com o nome do vínculo) → vira lançamento com a categoria **🛵 iFood** — **quem criou leva o valor cheio, o outro aparelho recebe a metade** (**v1.26.0**), e com cartão **cai no vencimento** igual aos lançamentos. A aba **lê da nuvem** (totais batem nos dois aparelhos) e mostra o **resumo 🛵 iFood** (sua metade) no **seu 👥 Terceiros** e nos **🧾 Lançamentos dela** |
| 🛡️ Reserva + 📊 Compatibilidade | **Marque 🛡️ as contas de emergência** (cofrinho, poupança) em Ajustes → 💰 Contas: elas ficam **fora do Disponível** da Home (que mostra *"🛡️ Reserva R$ X · total R$ Y"*), e transferir para elas **tira do disponível**. Embaixo do Caixa, o cartão **📊 Compatibilidade** diz se **dá para viver com o que entra**: ✅ sobrou / ⚠️ gastou a mais, com o mês e a **média de 3 meses** — **v1.24.0** |
| 🧭 Simulador de compra | **Antes de comprar**, veja se cabe: botão na Home (embaixo da Compatibilidade) → valor, parcelas, **pagar com** (à vista ou cartão) e **sua renda fixa**. Base de gasto **de FUTURO** (**v1.31.0**): o que você **já combinou** (parcelas lançadas + 🔁 contas fixas) com **valor exato mês a mês** + só o **livre** estimado pela média de 3 meses. Resposta **ao vivo**: ✅ dá / ⚠️ apertado / ❌ não fecha, com a **1ª parcela no vencimento da fatura**, o **pior mês**, o **caixa** (à vista) e o **limite** (cartão). **Nada é gravado** — **v1.30.0 → v1.31.0** |
| 🔍 Cópias de segurança | **Comparar e recuperar**: ⚙️ Ajustes lista as **cópias automáticas** (até 3, datadas) e o **🔍 Conferir** mostra **o que só a cópia tem** — o **➕ Recuperar só o que falta** devolve os itens ausentes **sem apagar nada** do que já está lá. Aviso de conflito agora detecta quando **a nuvem tem menos lançamentos** que o aparelho — **v1.24.1** |
| 📊 Relatórios | Gráfico de 6 meses, ranking de categorias, médias, **filtro por categoria (com detalhe mês a mês)** e **⚖️ comparação de dois meses lado a lado** |
| 🎯 Orçamento | **Limite por categoria no mês** (ex.: R$ 800 no mercado) com barra de progresso e **aviso quando chega perto ou estoura** |
| 🔁 Contas fixas | Aluguel, luz, internet, assinaturas **e também entradas** (salário, rendimento): cadastro uma vez e o app **lança sozinho todo mês**, no dia marcado + lembrete de vencimento de fatura |
| 🔒 Bloqueio | **PIN de 4 a 6 dígitos** para abrir o app (+ digital/rosto quando o aparelho tem), código de recuperação e "Bloquear agora" |
| 🔐 Exclusão segura | **↩ Desfazer** em toda exclusão + escolha entre **só esta parcela** ou **a compra inteira** |
| 🔔 Avisos | Notificação no celular quando a **fatura está para vencer (3 dias)** + aviso de teste (⚙️ Ajustes) |
| ⚙️ Ajustes | **Contas (nome, saldo inicial, nova conta)**, categorias próprias, **📐 tamanho da tela (barra deslizante 80–150%)**, **📱 compartilhar (QR Code + link)**, **🔔 avisos de vencimento**, **backup exportar/importar (.json)**, bloqueio, verificar atualização |
| 📲 Instalação | Botão de instalar + funciona offline |

### A regra de ouro dos "terceiros"

Quando alguém compra **usando o seu cartão**, registre em **Terceiros**:

- o valor **entra na fatura** do cartão (o banco cobra de qualquer forma);
- o valor **não conta no seu gasto pessoal** (seu saldo fica limpo);
- fica registrado **quanto falta receber** e de quem.

**Parcelado (v1.6.4)**: em Terceiros dá para escolher **Cartão usado**,
**Parcelas** e **Já paguei** — a mesma regra dos lançamentos. Cada parcela vira
um registro no mês dela, e a lista mostra **n/total** e o **total da compra**
ao lado do valor da parcela.

### Onde ficam os dados

Em **dois lugares ao mesmo tempo**: uma cópia no `localStorage` do aparelho
(para funcionar sem internet) e a mesma cópia na **nuvem**, ligada ao seu login.
Cada conta vê **apenas os próprios dados** — quem entra com outra conta não vê
nada seu.

O backup por arquivo continua valendo (⚙️ Ajustes → Exportar backup): é a sua
cópia independente, para guardar onde quiser.

### 💾 Backup: exportar e importar

**Exportar (fazer o backup)** — ⚙️ Ajustes → 📤 **Exportar**:

- no celular abre a folha do Android: mande o arquivo para **Google Drive,
  WhatsApp, E-mail ou Arquivos do aparelho**;
- no PC ele é baixado como `backup-financas-AAAA-MM-DD.json`;
- guarde em **dois lugares** (nuvem + PC, por exemplo).

**Importar (restaurar)** — ⚙️ Ajustes → 📥 **Importar** e escolha o arquivo.
É o que você faz ao **trocar de celular** ou depois de apagar os dados.

Como o app se protege:

- o cartão de backup mostra **quantos lançamentos, cartões e pessoas** existem e
  **quando foi o último export** (fica laranja se passar de 7 dias);
- se fizer 7 dias sem exportar, aparece **um aviso por dia** — só avisar;
- importar **substitui** os dados do aparelho: a confirmação mostra os números
  antes, e o conselho é exportar primeiro (assim nada se perde);
- arquivos que não sejam backup deste app são **recusados** — não dá para
  importar um arquivo errado sem querer.

---

## ☁️ Novidades da v1.6.0 — conta na nuvem

### Login obrigatório

Ao abrir o app pela primeira vez aparece a **tela de entrada**:

- **Entrar com Google** (o caminho mais rápido);
- ou **e-mail + senha** (dá para criar a conta na hora, com 6+ caracteres).

Sem entrar não abre — é isso que garante que **cada pessoa enxerga apenas os
próprios dados**. O e-mail fica guardado no aparelho; a senha nunca é guardada.

### 🔄 Sincronização automática

Tudo o que você lança é salvo **no aparelho e na nuvem** ao mesmo tempo:

- **sem internet** o app continua normalmente e avisa *"Sem internet — salvo
  neste aparelho"*;
- quando a conexão volta, ele sincroniza sozinho;
- em **⚙️ Ajustes → 👤 Conta na nuvem** ficam o seu e-mail, o status
  (*Sincronizado ✓*), o botão **🔄 Sincronizar** e o **Sair da conta**.

### Primeira entrada com dados antigos

Se o aparelho já tinha dados (versões anteriores), na primeira abertura da sua
conta aparece:

> **Importar o que já estava aqui?**
> Encontramos neste aparelho X lançamento(s), Y cartão(ões) e Z registro(s) de
> terceiros. Quer começar a usar com eles?

**Importar** traz tudo e já sincroniza; **Cancelar** começa do zero.

### Perguntas frequentes

- **Esqueci a senha / perdi o celular?** Entre com o Google ou crie um novo
  acesso com o mesmo e-mail — os dados estão na nuvem e voltam sozinhos.
- **Dá para usar no celular e no PC?** Sim: entre com a mesma conta nos dois.
- **Quer apagar tudo?** ⚙️ Ajustes → Apagar todos os dados (some do aparelho e
  da nuvem na próxima sincronização).
- **Privacidade:** o texto que aparece na tela de consentimento do Google está
  em `privacidade.html`.

---

## 🏦🐷 Novidades da v1.5.0 — saldo por conta

### Cada conta tem o seu saldo

**⚙️ Ajustes → 💰 Contas**: renomeie, edite o **saldo inicial** de cada uma e crie
quantas quiser (ex.: 🐷 Cofrinho, 🏦 Conta, 💵 Dinheiro, 📈 Poupança). No **Painel**,
logo abaixo do Caixa, aparece o saldo de cada conta e o **Total** — a soma delas é
sempre igual ao Caixa do mês.

> **Regra de ouro:** transferir dinheiro **não é gasto** (só muda de lugar);
> rendimento **é entrada** (dinheiro novo).

### 💸 Transferir e 📈 Registrar rendimento

Painel → **💰 Contas → 💸 transferir** abre a folha com dois modos:

- **💸 Transferir** — sai de uma conta e entra em outra; o Caixa total **não muda**
  (aparece a última movimentação embaixo das contas);
- **📈 Rendimento** — cria uma **entrada** na categoria 📈 Rendimentos: o saldo da
  conta **e** o Caixa sobem juntos. É como registrar quanto o cofrinho rendeu.
  **Desde a v1.34.0 ele calcula sozinho:** o modal mostra o **"Saldo no app
  agora"** e você digita o **"Total no banco"** → a diferença vira o valor da
  entrada (você não faz conta). Se o total vier **menor** que o saldo, ele avisa
  (é saída/transferência, não rendimento).

### 📈 Rendimento pelo total direto no lançamento (v1.34.0)

No **novo lançamento**, escolhendo **↑ Entrada** e destino = **uma conta**
(ex.: Cofrinho), abre o bloco **"📈 Rendimento pelo total"**:

- mostra o **Saldo no app agora** (o "último total informado" — é o próprio
  saldo, não há o que guardar);
- você digita o **Total no banco** → o app calcula e **preenche o valor** com a
  diferença (**📈 Rendimento: R$ 12,15**) e sugere a categoria **Rendimentos**;
- se o total for **menor** que o saldo → avisa *"está MENOR que o saldo — se
  você sacou, use 💸 Transferir ou ↑ Saída"* e não preenche nada.

> 💡 **Por que é o mais preciso:** o total do banco é a verdade (absorve taxa,
> IR e arredondamento). Digitar o rendimento "chutado" (como era antes) é conta
> manual, e conta fixa de rendimento é estimativa — o rendimento varia mês a mês.

### 💳 Cartão: de qual conta sai o dinheiro

No cadastro do cartão existe o campo **Conta que paga**: as compras daquele cartão
descontam do saldo dessa conta no mês de cada parcela — assim o saldo da sua
bancária nunca mente.

### Migração automática (ao atualizar)

O "Saldo inicial" único das versões antigas virou saldo de uma conta: **o total do
caixa não muda**. Backups antigos importam normalmente (o app separa sozinho).

---

## 📈 Novidades da v1.4.0

### Compra parcelada antiga — campo **"Já paguei"**

Quando o destino é **cartão** e você escolhe mais de 1 parcela, aparece o campo
**Já paguei**. Ele serve para compra antiga: 12x com 3 pagas → o app **cria só
da 4/12 até a 12/12** (os meses quitados não viram lançamento e nada fica
vermelho no histórico).

### 💲 Valor total ou valor da parcela (v1.6.1)

Escolhendo **mais de 1x** no cartão aparece um seletor logo abaixo do campo de
parcelas, com dois modos:

- **Valor total** *(padrão)*: digite o preço da compra inteira. A prévia mostra
  **12x de R$ 100,00 = R$ 1.200,00** enquanto você digita, e o app divide sozinho
  — até quando não divide certo: R$ 350,00 em 12x vira **8x de R$ 29,17 e 4x de
  R$ 29,16** (o total bate certinho);
- **Valor da parcela**: digite o valor de cada mês, como antes — a prévia mostra
  **Total da compra: R$ 600,00** para 6x de R$ 100.

O rótulo do campo muda junto (**"Valor total da compra"** / **"Valor da
parcela"**), então dá para conferir antes de tocar em Adicionar.

### 👥 Terceiros parcelado e total + parcela nas duas listas (v1.6.4)

- **Terceiros** ganhou o mesmo bloco dos lançamentos: **Parcelas** (só aparece
  ao escolher o cartão), seletor **Valor total / Valor da parcela** com prévia e
  **Já paguei**. O registro avulso continua sendo o jeito de comprar à vista.
- Quem comprou em 10x com 5 pagas gera **5 registros** (6/10 até 10/10) — e o
  campo **TOTAL A RECEBER DE TERCEIROS** soma o que ainda está em aberto.
- **Nas duas listas** (Lançamentos e Terceiros) a linha agora traz os dois
  valores: o **valor da parcela** em destaque + a pílula **n/total** + a pílula
  **total R$ …** com o preço da compra inteira (ex.: `183,33 · 6/12 ·
  total R$ 2.200,00`).
- Ao **editar** uma parcela aparece `Valor da parcela R$ 80,00 · total da
  compra R$ 800,00` — dá para conferir os dois valores sem voltar à lista.
- **Próximas faturas** do cartão agora incluem as parcelas de terceiros também
  (o banco cobra tudo, independentemente de quem gastou).

### 📅 Terceiros separado por mês (v1.6.5)

A tela de **Terceiros** ganhou a mesma navegação de mês dos **Lançamentos**
(`‹ Outubro 2026 ›`) no cabeçalho:

- a lista mostra **só as compras daquele mês** — no parcelado, cada mês traz a
  parcela da vez (em janeiro aparece a `9/10`, em fevereiro a `10/10`);
- o cartão de topo passa a mostrar **"A receber em outubro 2026"** com o valor
  do mês, os lançamentos em aberto e o que já foi devolvido **naquele mês**;
- logo abaixo, a linha **"Total em aberto (todos os meses)"** mantém o valor
  global de quem ainda te deve (aparece só quando difere do mês);
- os filtros **Em aberto / Devolvidos / Todos** também valem para o mês
  selecionado, e o mês vazio avisa `Nenhuma dívida em aberto em março 2027`;
- o **＋** virou o mesmo botão flutuante dos Lançamentos (canto inferior
  direito), deixando o cabeçalho idêntico ao da outra tela.

### 🍔 Menu de visão nos Terceiros + tamanho da tela ajustável (v1.6.6)

Logo abaixo do cabeçalho de **Terceiros** agora há um menu **"Ver"** com três
jeitos de olhar os mesmos dados:

- **📅 Compras do mês** — o comportamento da v1.6.5 (padrão);
- **📊 Resumo geral · todos os valores** — junta **tudo** em um cartão só
  (Total geral · A receber · Devolvido · `N compra(s) · M pessoa(s)`) e lista
  **uma linha por pessoa** com a soma das compras dela e o que ela ainda te
  deve; tocar na pessoa abre a visão dela;
- **👤 Nome da pessoa** — todas as compras daquela pessoa **de todos os
  meses**, com o **valor total** no cartão (A receber / Devolvido / `N
  compra(s)`) e os mesmos filtros Em aberto / Devolvidos / Todos.

A navegação de mês some nessas duas últimas visões (valem todos os meses).

**⚙️ Ajustes → 📐 Tamanho da tela**: barra deslizante de **80% a 150%** que
deixa o aplicativo inteiro maior ou menor **naquele aparelho** (ajuste por
celular, guardado no próprio telefone) + botão **Voltar ao padrão (100%)**.
Serve para adaptar o app a celulares de tamanhos diferentes e ao gosto de cada
um.

Também nessa versão: **migração dos registros antigos de terceiros**
(campos `who/desc/value` viram `person/note/amount`), eliminando um
`R$ NaN` que aparecia em listas criadas em versões muito antigas.

### 🔐 Segurança + 🔍 busca + 🔔 avisos (v1.7.0)

- **Esqueci minha senha** — link novo na tela de login (abaixo de "Criar
  conta"). Digite o e-mail, toque no link e o Supabase manda um e-mail com o
  link para criar outra senha. Quem não lembra do acesso por e-mail não fica
  preso só ao Google.
- **↩ Desfazer em toda exclusão** — ao excluir um lançamento ou um registro de
  terceiro aparece um aviso com o botão **Desfazer** (6 segundos) que recoloca
  o registro exatamente como estava.
- **Só esta parcela ou a compra inteira** — ao excluir uma parcela o app pergunta:
  **Só esta** (as demais continuam) ou **Compra inteira** (todas as parcelas,
  total incluído) — sem apagar sem querer 10 lançamentos de uma vez.
- **🔍 Busca nos lançamentos** — campo de busca no topo da lista que procura
  em **todos os meses** por descrição, categoria, conta/cartão e valor; mostra
  a data cheia em cada resultado e tem o **×** para limpar.
- **Pessoa na visão por mês de Terceiros** — se houver mais de uma pessoa,
  aparece o seletor **Pessoa (👥 Todas / 👤 Fulano)** logo abaixo do menu de
  visão: filtra a lista **e o cartão "A receber"** do mês escolhido.
- **🔔 Avisos de vencimento (novo em Ajustes)** — botão **"Ativar avisos"**
  pede a permissão do navegador; a partir daí, quando uma fatura estiver para
  vencer (3 dias), o celular recebe uma **notificação na barra** (mesmo com o
  app minimizado) além do aviso interno. Tem **aviso de teste** para conferir.
  Limite honesto: sem servidor de push, o aviso depende do app estar aberto
  ou instalado — não é igual a notificação de banco.

### ⚡ Comparativos, agrupamento e QR Code (v1.8.0 · v1.8.1)

- **Comparativo no Painel** — o cartão do Caixa agora mostra a linha
  **"👇 Gastos 12% a menos que em setembro · R$ 304,25 vs R$ 346,00"**
  (verde quando gastou menos, vermelho quando gastou mais). Comparação
  automática com o mês anterior.
- **⚖️ Comparar dois meses lado a lado (Relatórios)** — escolha na lista
  "Comparar outubro com…" um dos últimos 12 meses e veja as duas colunas
  (entradas · saídas · saldo) com a diferença logo abaixo.
- **Filtro por categoria nos Relatórios** — seletor **Categoria** acima de
  "Onde foi o dinheiro": o ranking mostra só aquela categoria e abre um
  **detalhe** com gasto do mês, média de 6 meses, maior mês, gráfico
  mês a mês e a lista dos gastos dela no mês.
- **🏷️ Agrupar lançamentos por categoria** — botões **📅 Por dia / 🏷️ Por
  categoria** abaixo dos filtros: em vez de dias, vira um grupo por categoria
  já com o total (Maior valor primeiro). Volta para "por dia" quando quiser.
- **✅ Marcar todos como devolvidos (Terceiros)** — botão novo embaixo dos
  chips: marca **todos os registros em aberto do mês** (ou de uma pessoa)
  como "Já devolvido" de uma vez, com confirmação e **↩ Desfazer**.
- **📱 Compartilhar o app (novo em ⚙️ Ajustes)** — mostra o **QR Code** do
  aplicativo + o link, com botões **📤 Compartilhar** (abre o WhatsApp etc.
  no celular) e **📋 Copiar link**. É o jeito mais rápido de instalar em
  outro aparelho: aponta a câmera e pronto.
- **Correções (v1.8.1)** — categoria com **R$ 0,00** no período agora aceita
  ser escolhida no filtro dos Relatórios (antes voltava para "Todas"), e a
  cópia do link tem um método de reserva quando a área de transferência
  moderna é bloqueada pelo navegador.

### 📥 Gasto de terceiro por QR Code (v1.9.0)

O terceiro comprou no **seu** cartão e você quer isso na aba **Terceiros**
sem digitar. Agora ele mesmo lança, e o dado chega pronto:

- **Página pública `terceiro.html`** — ele abre o link que você mandou
  (**sem instalar nada e sem login**), preenche **Valor · Parcelas · Data ·
  Descrição** e toca em **🔲 Gerar QR Code**. Sai a prévia
  *"3x de R$ 80,00 = R$ 240,00"*, a imagem do QR e o link, com botões
  **📤 Compartilhar**, **🟢 Enviar no WhatsApp**, **📋 Copiar link**,
  **⬇️ Salvar imagem do QR** e o campo **Link gerado**.
- **📥 Receber gasto (novo botão no topo de 👥 Terceiros)** — abre as três
  formas de receber: **📷 Ler QR com a câmera** (quem tem Chrome no
  celular — some sozinho se o navegador não tiver o leitor),
  **📋 Colar link recebido** e o link da página para você mandar para
  quem vai comprar. Também basta **tocar no link/QR que chegou no
  WhatsApp**: a câmera nativa do Android abre o app direto na tela certa.
- **Tela de confirmação (`#/receber?...`)** — mostra valor, data, parcelas
  e descrição e **nada é gravado até você tocar em ✅ Adicionar em
  Terceiros**. Dá para corrigir o nome (você informa quem comprou), a data,
  a observação e escolher o cartão. **Descartar** volta sem gravar nada.
- **Regras de segurança** — os dados viajam **dentro do próprio link**
  (sem servidor novo, sem mexer no Supabase); todo parâmetro é validado
  (valor de 0,01 a R$ 999.999,99, data no formato ISO, descrição limpa de
  `<`/`>`), o QR exige confirmação humana e **sem cartão escolhido não
  nascem parcelas** (com aviso na tela: *"As parcelas só valem para cartão
  de crédito"*).
- **Valor do QR é sempre o total da compra** — o seletor "Valor da
  parcela" fica escondido nessa tela, então ninguém muda o sentido do
  número sem querer.
- **Correção de CSS (v1.9.0)** — `[hidden] { display: none !important }`:
  o atributo `hidden` era vencido por classes com `display` (o seletor
  *Valor total / Valor da parcela* aparecia mesmo oculto; o app só tinha
  corrigido caso a caso no botão `#fab`).
- O gerador de QR usa a biblioteca `qrcode.js` (MIT, ~20 KB) **só na página
  pública** — o aplicativo em si não ganhou peso.

### 📤 Compartilhar o lançamento com um terceiro (v1.9.1)

Caminho contrário ao da página pública: **quem lança primeiro e depois manda
o QR/link** para a outra pessoa — que recebe na aba **👥 Terceiros** dela.

- **Botão 📤 Compartilhar com terceiro** — aparece em **Novo lançamento** e
  também em **Editar lançamento** (ou seja, dá para compartilhar um gasto já
  salvo: toque no lançamento → Compartilhar). Ele lê o que está no
  formulário e desenha o QR **dentro do próprio formulário**, que continua
  aberto — dá para compartilhar e ainda salvar logo em seguida (ou o
  contrário).
- **O link leva valor, data, parcelas e descrição** — mesmo formato
  `#/receber?v=..&dt=..&p=..&d=..` do QR da página pública. Se o valor foi
  digitado **por parcela**, o link leva o **total**; sem cartão escolhido vai
  **p=1**, porque parcela só existe em cartão (regra única do app).
- **Caixa do QR com** 🟢 WhatsApp (abre em nova aba, sem sair do
  formulário), 📋 Copiar link, ⬇️ Imagem do QR (PNG) e Fechar.
- **O cartão nunca vai no link.** Quem recebe escolhe entre **os cartões
  cadastrados dele** na tela de confirmação — e o campo é **obrigatório
  quando há parcelas**. Como os dois lados podem ter cadastros diferentes,
  tudo continua editável antes de confirmar: valor, data, parcelas, quem
  comprou, observação e cartão. A própria tela avisa:
  *"São os seus cartões — o link não traz cartão nenhum."*
- `qrcode.js` passou a ser carregado também no `index.html` (já estava no
  cache do service worker, então **não aumenta o download** online) e só é
  usado quando você toca em Compartilhar.

**Como ficar com o caixa certo** — regra única do app:

> Caixa = Saldo inicial + (todas as entradas − todas as saídas), de qualquer data.

- **Caminho simples (recomendado):** ⚙️ Ajustes → Saldo inicial = o dinheiro que
  você tem **hoje**; lance a compra com **data de hoje** e as parcelas
  **restantes**. O passado fica vazio e o caixa bate com a realidade.
- **Caminho histórico:** só se você refizer também os 3 meses anteriores
  (entradas e saídas). Se lançar as parcelas de trás **sem** refazer os meses,
  o caixa é descontado duas vezes e fica baixo demais.

### 🗓️ A compra cai na fatura certa (v1.9.2)

Antes a 1ª parcela nascia **no mesmo dia da compra** — mas o cartão fecha num
dia e vence em outro. Agora o app usa o **Dia do fechamento** e o **Dia do
vencimento** que você já cadastrou em ⚙️ Cartões (era só exibição):

- **Em qual fatura cai** — a compra entra na fatura que fecha no primeiro
  fechamento **igual ou posterior** à data da compra. *Fecha dia 22, comprou
  em 04/10 → fatura que fecha **22/10**.*
- **Quando o dinheiro sai** — o vencimento é o primeiro dia de vencimento
  **depois** desse fechamento. *Vence dia 12 → **12/11/2026**.*
- **A 1ª parcela nasce no vencimento** e as demais seguem mês a mês
  (12/11, 12/12, 12/01/2027…). Com o campo **Já paguei** as próximas avançam
  os meses delas: 3x com 2 pagas → começa em 12/01/2027. O cartão muda no
  meio do lançamento? Cada compra é calculada pelo cartão escolhido.

**Nada acontece em silêncio** — enquanto você preenche, uma faixa azul avisa
dentro do formulário:

> 🗓️ Fatura: a compra de **04/10/2026** entra na fatura que **fecha
> 22/10/2026** e **vence 12/11/2026**. → as parcelas nascem em **12/11/2026**
> e seguem mês a mês.

O resumo também entra no *toast* de confirmação (`3x parcela criada · 1ª em
12/11/2026`). Vale em **Novo lançamento**, **Gasto de terceiro** e na tela de
**Receber gasto** (QR/link). Ao **editar** um registro já salvo o aviso some
e nada é redesenhado — só o registro tocado muda. Sem cartão (Conta/Dinheiro)
a data continua exatamente a que você digitou.

**Consequência boa:** a *Fatura do mês* passa a somar o que você **paga**
naquele mês, batendo com o rótulo `vence 12/…` do cartão — antes ela somava o
que foi **comprado** no mês, e as duas coisas não eram o mesmo número.

**Correção do mesmo caminho (v1.9.2)** — ao **editar** um lançamento de
cartão, o campo *Pago com* voltava para a primeira **conta** e o *Salvar*
trocava o cartão da parcela por conta, sem avisar. O destino agora volta
marcado como estava.

> ⚠️ O cálculo só fica certo se o cartão tiver o **Dia do fechamento** e o
> **Dia do vencimento** corretos — confira em ⚙️ Cartões → ✏️ editar
> (`Fechamento 22` · `Vencimento 12`).

### 🍽️🏢 VR/VA e 🏦 Empréstimo/Financiamento (v1.10.0)

Até agora só existia **cartão de crédito** — e todo mundo pergunta a mesma
coisa: *"e o VR?"*, *"e a parcela do empréstimo?"*. Agora são três tipos de
registro, cada um com a sua própria regra (⚙️ Cartões → **+ Novo cartão** →
campo **Tipo**):

#### 🍽️ Vale (VR/VA) — crédito mensal com saldo

- Você informa **quanto foi depositado** (`Crédito do mês`) e o app cuida do
  resto: no cartão aparece `Usado R$ 50 · Saldo R$ 1.050` com uma **barra** de
  quanto falta.
- Todo mês, toque em **📥 Lançar crédito do mês** — ele cria uma **↑ Entrada**
  na categoria **Crédito VR/VA** e libera o saldo. O botão fica
  `✅ Crédito ... já lançado` para não lançar duas vezes.
- Compra paga com vale = **1 lançamento**, sem parcelas (não existe parcela em
  VR), **sem fechamento/vencimento** e ele **não aparece** como destino de
  pagamento de empréstimo.

#### 🏦 Empréstimo / Financiamento — parcelado de verdade

- No cadastro você marca **"O valor já entrou como ↑ Entrada?"** — se marcar
  **Sim**, o app cria a entrada **Empréstimo recebido** (ex.: R$ 18.000 na
  conta). Marque **Não** se esse dinheiro já está no **Saldo inicial**.
- **Nº de parcelas + valor da parcela** (a taxa é só informativa): 60 ×
  R$ 450 → `Total R$ 27.000`.
- Na tela 🏠 Home o rosto mostra:
  `Falta pagar R$ 18.000 · Pago R$ 9.000 de R$ 27.000 · 33% · Restam 40 de 60
  · Próxima 10/10/2026`, com **barra de progresso**.
- O **progresso é calculado pela data**: você diz quantas parcelas já pagas e
  o app cria só as que **faltam**, a partir do 1º vencimento futuro. O caixa
  não fica negativo no histórico.
- O empréstimo **não pode ser destino de pagamento** de um gasto (as parcelas
  nascem sozinhas) e o aviso de vencimento muda para `🏦 Parcela de ...`.
- Parcelas saem como **↓ Saída · Parcela de empréstimo**, dia a dia, no mês
  certo.

#### O que continua igual

- **💳 Cartão de crédito**: fechamento + vencimento, parcelas nas datas da
  fatura, *Fatura do mês* — tudo como na v1.9.2.
- A **Home → 💳 Faturas do mês** agora lista **só cartão de crédito**; vales e
  empréstimos têm o seu próprio rosto na página **⚙️ Cartões**, que passou a
  ser dividida em três seções: 💳 **Crédito** · 🍽️ **Vales** · 🏦
  **Empréstimos**.
- **QR/link do terceiro**: continua sem cartão dentro — só valor, parcelas e
  data.

### 🔑 Recuperar a senha (v1.10.1)

O "Esqueci minha senha" mandava o e-mail, mas **o link do e-mail dava 404**
(página do GitHub Pages): sem destino informado, o Supabase usava a Site URL
do painel, que aponta para a raiz do `github.io` — onde não existe site.
Corrigido em três camadas:

- **O e-mail agora volta para o app**: `recover()` manda
  `redirect_to = endereço atual` **na query string**
  (`/auth/v1/recover?redirect_to=…`) — descoberta importante: mandado só no
  corpo do POST, o Supabase ignora e o link volta para o **endereço de quem
  enviou** (a raiz do `github.io`, sem site). E a confirmação de cadastro
  ganhou `email_redirect_to` (tinha o mesmo defeito).
- **Nova janela "🔒 Defina sua nova senha"**: o link agora abre o app e
  mostra os campos *Nova senha* + *Repita* (mín. 6 caracteres) — **antes não
  existia tela para trocar a senha**, então o link entrava na conta e nada
  mudava. Acertou, entra no app com a senha nova.
- **Link vencido fala o que houve**: `⏰ O link de recuperação expirou —
  peça outro` em vez de deixar você na tela de login sem explicação.
- **`404.html`**: endereço errado sob o projeto devolve para o app em vez da
  página padrão do GitHub.

> 🔎 Para conferir: ⚙️ Ajustes → Sair → *Esqueci minha senha* → abra o e-mail
> e toque no link. Ele tem que abrir o app (não a página 404).

### 📄 Relatório do mês em PDF (v1.11.0)

Em **Relatórios** agora tem o botão **"📄 Baixar o relatório de outubro 2026
em PDF"**: sai uma página só, com a mesma cara do app — entradas, saídas,
saldo, caixa ao fim do mês, as barras dos últimos 6 meses, a média e o maior
gasto. Dá para guardar, imprimir ou mandar pra alguém.

- **Aviso quando o mês fecha**: na primeira abertura depois da virada, o app
  pergunta *"📅 Fechou setembro 2026 — quer o PDF?"* (um toque e baixa). Ele
  pergunta uma vez por mês; se você escolher "Agora não", o botão continua
  esperando em Relatórios.
- **Qualquer mês**: use as setinhas ‹ › para escolher o mês e baixar o PDF
  dele também.
- **Tudo aqui dentro**: o PDF é desenhado no próprio aparelho (jsPDF, guardado
  junto com o app), funciona offline e os dados não passam por lugar nenhum.
- O arquivo sai como `relatorio-2026-10.pdf` (ano-mês).

> 🔎 Para conferir: abra **Relatórios** → toque no botão do PDF → o arquivo
> baixa e aparece o aviso "📄 Relatório de outubro 2026 salvo".

### 🛡️ Seus dados blindados (v1.11.1)

Nesta versão o app aprendeu a **não deixar nada sumir** quando a internet cai
ou quando você usa dois aparelhos.

**🔄 Fila de sincronização (nada fica esperando você mexer de novo)**
- Se você lançar sem internet, o app guarda tudo aqui e mostra
  **"⏳ 3 alterações pendentes — envia sozinho"**.
- Quando a conexão volta (ou o app volta a ficar visível), ele **reenvia
  sozinho** — não precisa apertar botão nem lembrar.
- A fila **sobrevive a fechar e abrir o app**: mesmo que você desligue o
  celular no meio, o que ficou pendente continua pendente e é enviado na
  próxima abertura.

**🤔 Duas versões dos dados (quando dois aparelhos brigam)**
- Antes, se o celular e o computador mudassem os dados, o que chegasse
  **por último apagava em silêncio** o que o outro tinha feito.
- Agora o app **pergunta**: aparece a tela *"🔄 Duas versões dos dados"* com
  duas opções — **"Manter o que está aqui e enviar"** ou **"Baixar da nuvem"**.
- Se escolher baixar, **o que estava no aparelho fica guardado** e um botão
  **"↩ Desfazer"** aparece por alguns segundos, caso tenha sido engano.

**🔒 Sessão expirada sem susto**
- Quando a sessão do Supabase cai, o app agora avisa direito:
  *"Sua sessão expirou — entre de novo para enviar 2 alterações que estão
  guardadas neste aparelho"*. Nada se perde: fica tudo salvo até você entrar.

**📥 Backup do mês com um toque**
- O aviso *"📅 Fechou setembro 2026"* ganhou um segundo botão:
  **"📥 Backup .json"**. Baixa o mesmo arquivo de *⚙️ Ajustes → Exportar*,
  mas já com o nome do mês (`backup-financas-2026-09.json`) — fácil de achar
  depois.

**🛡️ Proteções extras**
- **Importar backup** e **🗑️ Apagar todos os dados** agora guardam uma cópia
  antes — e o aviso vem com **"↩ Desfazer"**, para um clique errado não
  custar dias de lançamento.
- O app pede ao navegador **armazenamento permanente**, para que o sistema
  não possa "liberar espaço" e apagar seus dados sem você pedir.

> 🔎 Para conferir: desligue o Wi-Fi, lance um gasto e olhe a faixa de
> sincronização — deve mostrar "⏳ 1 alteração pendente". Ligue o Wi-Fi de
> novo e espere alguns segundos: vira "Sincronizado ✓" sozinho.

### 📄📄 O PDF virou o relatório completo (v1.12.0)

O PDF do mês deixou de ser só a capa. Agora ele é o **relatório inteiro**,
com o que dá pra conferir no papel:

**1. Capa** (como sempre foi): entradas, saídas, saldo, caixa ao fim do mês,
as barras dos últimos 6 meses, a média e o maior gasto.

**2. Tabela linha a linha** — todos os lançamentos do mês, um por linha:
`data · descrição · categoria · parcela · valor`.
- Entradas em verde, saídas em vermelho — igual ao app;
- compras parceladas mostram em que parcela estão: **`3/10`**, **`5/12`**;
- quando a tabela não cabe numa página, ela **continua na próxima** com o
  cabeçalho repetido (fica fácil de ler no papel);
- no fim, a régua de fechamento: *"No período: entradas R$ … · saídas R$ …"*.

**3. 💳 Faturas dos cartões** — quanto cada cartão de crédito fez no mês,
com o total. Se alguém gastou com o **seu** cartão, aparece escrito:
*"Nubank •1234 — de terceiros R$ 575,00"*.
- Logo abaixo: **"Compras parceladas no mês: R$ 470,00 (2 compras)"**.

**4. 👥 Gastos de terceiros** — quanto cada pessoa gastou no mês e, quando
foi no seu cartão, está marcado: *"João — no seu cartão R$ 450,00"*.
- Fecha com o total e com o **"A receber: R$ 607,00"**.

- **Número de página** em todo rodapé: *"página 2 de 2"*.
- O nome do cartão é cortado com **"…"** se for comprido demais — nada de
  texto saindo pra fora da página.

**🚀 O app ficou mais leve**
- O jsPDF (356 KB — o maior arquivo do app) **não é mais lido na abertura**.
  Agora ele só é baixado **no momento em que você pede o PDF** (um toque,
  leva menos de meio segundo).
- Ele continua guardado no cache do service worker, então **o PDF funciona
  offline** do mesmo jeito.

> 🔎 Para conferir: abra **Relatórios** com pelo menos um cartão de crédito
> e uma compra parcelada → toque no botão do PDF → abra o arquivo. Devem
> aparecer a tabela com as parcelas (ex.: `3/10`) e a seção das faturas.

### 🛒 Compra guardada com as DUAS datas (v1.14.0)

**O bug mais chato do app:** você registrava uma compra no cartão e ela
aparecia no mês errado — ou nem aparecia. Com um cartão que **fecha dia 22 e
vence dia 5**, uma compra feita dia 25 virava registro de **novembro** e sumia
de vista.

**Por que acontecia:** no cartão de crédito a parcela nasce no **vencimento
da fatura** (é quando o dinheiro sai da conta) — e o app estava **apagando a
data da compra** no processo. Só ficava o vencimento.

**Agora as duas ficam guardadas:**

- `boughtAt` = o dia em que a compra foi feita (o que você digitou)
- `date` = o vencimento da parcela (o dia que o caixa desconta)

Aparecem juntas na lista — um pill verde **`comp. 25/09`** ao lado do valor
— e no formulário de edição, num recado que explica as duas datas.

**O cartão também parou de mentir.** A ficha mostrava *"Fechamento 22/10 ·
Vencimento 05/10"* — vencimento **antes** de a fatura fechar. Agora diz
*"Fechamento 22/10 · Vencimento **05/11**"*, que é a conta certa.

> 📌 **Registros antigos não ganham a data da compra** — ela não existe mais,
> e inventar seria pior. O `migrate()` grava `null` e a tela continua
> mostrando só o vencimento, como antes. Tudo o que for lançado daqui pra
> frente já nasce com as duas.

### 🔗 Cartão dentro do link de terceiro (v1.14.0)

Antes o link de terceiro trazia **valor, parcelas, data e descrição** — mas
**não o cartão**. Quem recebia abria o app com *"— sem cartão —"* e tinha que
escolher toda vez (e, se esquecesse, as parcelas viravam **um registro só**).

- **`terceiro.html`** ganhou o campo **"Cartão usado — 4 últimos números"**
  (opcional). São os dígitos que estão impressos no plástico, então o
  terceiro enxerga sem precisar perguntar.
- O link passou a levar `cf=9999`. Quem recebe **já abre com o cartão certo
  selecionado** — se nenhum bater, continua em *"— sem cartão —"* como
  antes, e dá para trocar.
- O resumo do link agora mostra o cartão: *"R$ 900,00 em 2x · 05/10/2026 ·
  cartão •9999"*.

**Só os 4 últimos dígitos, nunca o número completo.** É o mesmo princípio de
sempre: o link não leva dado que comprometa o cartão.

### 📥 Na tela de receber ficou sem confusão

A folha de receber o QR agora diz **"Data da compra"** (não mais *"Data"*),
mostra **"Total · parcelas R$ 900,00 em 2x"** e um recado explícito:
*"Cada parcela: R$ 450,00 · total da compra R$ 900,00"*.

Assim não dá para confundir o valor da parcela com o valor da compra — o
total está escrito em dois lugares.

> 🔎 Para conferir: crie um cartão com **fechamento 22 / vencimento 5**, lance
> uma compra datada dia 25 → ela aparece na lista com o pill `comp. 25/09` e
> no mês do vencimento. Depois toque em **📤 Compartilhar com terceiro** e veja
> o `cf=` no link.

### 🤝 Cartão compartilhado — duas contas, um convite (v1.17.0 → v1.22.0)

**As 3 fases do recurso que elimina o compartilhamento manual de
link/QR:** vincular **duas contas do app** para que os gastos que a outra
pessoa fizer **no seu cartão** apareçam sozinhos nos seus **👥 Terceiros**.

> ✅ **v1.17.0 faz o VÍNCULO, v1.18.0 mostra o LIMITE do cartão, a
> v1.19.0 ESPELHA OS GASTOS sozinho** — com **vários cartões** marcados,
> **importação** dos lançamentos que ela já tinha e **adoção** dos que
> você já digitou à mão (sem duplicar nada) — **e a v1.20.0 é o
> LANÇAMENTO AUTOMÁTICO**: o lançamento normal dela com o cartão 🤝 já
> vira gasto do vínculo, sem passar pela engrenagem ⚙️. **A v1.22.0
> fecha o ciclo: cada gasto aparece na ABA CERTA** (a engrenagem ⚙️ virou
> só status + aviso) **e a conta dividida com a pessoa do vínculo
> sincroniza sozinha** nos dois aparelhos.

**Como funciona (dois lados, cada um com a SUA conta):**

1. Quem tem o cartão abre **⚙️ Ajustes → 🤝 Cartão compartilhado →
   ＋ Criar convite**, digita **como chama a outra pessoa** (ex.: "Ana").
2. O app mostra o **código de 6 letras** (ex.: `A7K2Q9`), um **QR Code**
   e os botões **📤 Compartilhar** / **📋 Copiar código** — manda por
   WhatsApp, SMS, o que for.
3. No celular dela, **⚙️ Ajustes → 🤝 Cartão compartilhado**, digita o
   código (e o nome de quem convidou) → **✅ Entrar no vínculo**.
4. Os dois lados passam a mostrar ***"✅ Vinculado com Ana"*** — com
   botão **🔄 Atualizar** e **✂️ Desvincular**.
5. **(v1.18/v1.19)** Quem é o **dono MARCA** os cartões que ela enxerga
   (pode ser **mais de um**) na lista **"Quais cartões ela vê"** — os dois
   veem o **rosto de cada cartão** com **Disponível**, barra de uso,
   fechamento e vencimento. Ela **só enxerga**: a lista de marcação não
   aparece no celular dela. Os números se atualizam sozinhos quando você
   mexe nos cartões (limite, exclusão) — comparação campo a campo, sem
   requisição à toa.
6. **(v1.19 → v1.22)** Cada gasto aparece na **ABA CERTA** — a
   engrenagem ⚙️ virou **só status + aviso** (sem lista e sem botões):
   - **Você** vê os gastos dela espelhados nos seus **👥 Terceiros** com
     a pill **📱 compartilhado**, ligados por **valor + data ±3 dias**
     aos que você já tinha digitado (**adoção automática** — nada de
     duplicar, nada de lançar de novo). **(v1.22)** É **lá** que você
     marca como pago ou exclui (🗑 propaga na hora e o **↩ Desfazer**
     traz os dois lados de volta);
   - **Ela** vê os mesmos gastos virarem **LANÇAMENTO** na aba **🧾
     Lançamentos** com a pill **🤝 compartilhado** — **(v1.22)** o gasto
     nasce **na hora** em que você cria ou importa (antes só na
     sincronização);
   - **status nos dois sentidos**: quem marca como pago atualiza o outro
     lado na próxima sincronização;
   - o gasto espelhado **desconta do Disponível** do cartão certo
     (`cartao_id` em `gastos_par`).
7. **(v1.20 — lançamento automático)** Ela **não precisa mais da
   engrenagem ⚙️**: basta **＋ Novo lançamento normal** escolhendo o
   cartão 🤝 que o gasto vai pro vínculo **sozinho** (na hora de salvar
   e em toda sincronização). O que já estava lançado **entra todo na
   primeira sincronização**. Na lista de Cartões o cartão compartilhado
   aparece com a pill **🤝 compartilhado**:
   - **se ela já tem o mesmo cartão** (mesmos 4 últimos dígitos) o app
     **marca o dela** — nada é duplicado, e o cartão continua editável
     (só ganha o aviso "lançar normalmente já manda o gasto pro vínculo");
   - **se ela não tem**, nasce uma **cópia com selo 🤝** — folha de
     **só leitura** (nome, limite e fechamento vêm do dono a cada
     sincronização) com o recado *"É só lançar normalmente que o gasto
     aparece no app dele sozinho"*;
   - **editar** o lançamento atualiza o gasto (**PATCH**); **trocar o
     cartão 🤝 por um pessoal** tira o gasto do compartilhamento e
     desmarca o lançamento; **parcelas** viram um gasto por parcela;
   - **sem duplicar**: um lançamento com o mesmo valor/data de um gasto
     já existente **adoção** nele em vez de criar outro (1 requisição em
     lote para a fila inteira, com trava contra puxar duplo).
8. **(v1.22 — cada gasto na sua aba + conta dividida automática)** A
   engrenagem ⚙️ **perdeu a lista "🛒 Gastos no cartão" e todos os
   botões** (＋ Lançar gasto / 📥 Importar / 🗑): ela mostra **só o
   status do vínculo e um aviso dizendo aonde o gasto mora** (dono →
   **👥 Terceiros**). Os gastos passam a nascer sozinhos pelos caminhos
   de sempre:
   - **ela lança normalmente com o cartão 🤝** → o gasto **nasce na hora**
     e cai nos **seus 👥 Terceiros**; **os lançamentos não se misturam
     (v1.22.2)** — os dela ficam no aparelho dela, os seus em 🧾
     Lançamentos;
   - **você registra um terceiro no 👥 Terceiros com o cartão 🤝** → ele
     vira **gasto do vínculo na hora** (era a forma mais rápida de dizer
     "ela gastou X") — e fica nos **seus 👥 Terceiros**;
   - **excluir continua propagando** para os dois lados, agora pelos
     botões da própria aba (e o **↩ Desfazer** reabre os dois);
   - **CONTA DIVIDIDA AUTOMÁTICA**: dividindo uma conta com **a pessoa do
     vínculo** (o nome dela está na lista "Dividida com"), a **metade
     dela viaja sozinha** para o outro aparelho — lá nasce um
     **lançamento com a sua metade** + a **dívida 💸** em Terceiros, com
     selo 🤝. Pago, editado ou excluído de um lado, acompanha do outro.
     Divisão com **outra pessoa** (ou a do link/QR) continua exatamente
     como estava — só local.

**Abre direto pelo QR:** o link do convite é
`…/#/par?c=XXXXXX` — quem escaneia cai numa tela já com o **código
preenchido**, só digita o nome e confirma.

**Privacidade (a regra que não se negocia):**

- Cada conta lê **apenas os 2 registros do próprio vínculo** — protegido
  por **RLS no banco**, não só pelo app. Não dá para "chutar" o código e
  ler o dado de ninguém.
- **Nenhum outro dado sai da sua linha**: lançamentos, cartões e
  Terceiros continuam só na sua conta.
- O convite pode ser **cancelado** antes de ser aceito, e o vínculo pode
  ser **desfeito** quando quiser (o que já foi lançado não some).

**Após instalar a v1.17.0 é preciso rodar o SQL uma vez** (Supabase →
SQL Editor → colar `SQL_COMPARTILHADO.sql` → Run). Sem ele o app avisa
*"Serviço de vínculo não configurado no banco ainda"* e o resto funciona
normal. **A v1.19.0 acrescenta um bloco no fim do mesmo arquivo**
(`alter table … add column if not exists cartao_id text`) — rode-o também
uma vez; é seguro rodar de novo. **A v1.20.0 e a v1.21.0 NÃO precisam de
SQL novo**. **A v1.22.0 acrescenta o último bloco do arquivo** (a tabela
`divisoes_par` da conta dividida automática, com as 4 policies de RLS) —
rode-o uma vez; é idempotente (pode rodar de novo sem quebrar nada).
**[já rodado em 09/12/2026]**

> 🔎 Para conferir: Ajustes → 🤝 → **＋ Criar convite** (nome "Ana") →
> copie o código. Abra o app **de outra conta** (ou o modo privado do
> navegador), Ajustes → 🤝 → cole o código → **✅ Entrar**. Os dois
> mostram **✅ Vinculado com**. Toque em **✂️ Desvincular** e confirme.

### 🔎 Filtro por cartão — separar os gastos por cartão (v1.21.0)

Nas telas de **🧾 Lançamentos** e de **👥 Terceiros** aparece um seletor
**Cartão** logo abaixo dos filtros de sempre. Ele serve para ver **só o
que passou por um cartão** — o "quanto gastei no Nubank este mês" sem
olhar linha por linha.

- **As opções são só os cartões que aparecem na lista**, cada um com a
  **contagem** ao lado (`💳 Nubank •4321 (12)`), mais **💳 Todos os
  cartões (n)** e **💰 Sem cartão (n)** — o que foi pago em dinheiro ou
  por transferência. Se não houver cartão em jogo, o seletor **some**
  (não enche a tela à toa).
- **Os totais acompanham**: em Lançamentos, *Entradas / Saídas* no topo
  passam a ser **do cartão escolhido**; em Terceiros, o card ***"A
  receber"*** e a contagem das chips (**Em aberto / Devolvidos**) saem do
  cartão escolhido, e o texto *"(todos os meses)"* também.
- **A busca continua valendo**: digitou algo na lupa, o filtro de cartão
  vale para os resultados de **todos os meses**.
- **Recado de vazio também ajuda**: se não houver nada naquele cartão, o
  app diz *"Nenhum lançamento em dezembro **no cartão 💳 Nubank •4321**"*.
- O cartão escolhido **continua escolhido** ao trocar de mês (mesmo sem
  lançamento nele, ele fica na lista — é só trocar de volta).

**Como usar:** 🧾 Lançamentos (ou 👥 Terceiros) → seletor **Cartão** →
escolha o cartão (ou **💰 Sem cartão**) → toque em **💳 Todos os
cartões** para voltar ao normal. Não muda nada nos seus dados — é só
uma lente para olhar.

### 💠 Disponível do cartão — e o ✅ "Pago a fatura" (v1.22.3 → v1.28.0)

Na folha do cartão (e no rosto do cartão 🤝 que ela enxerga) aparece
**"Limite usado X% · disponível Y"**. Esse número conta **só o que
ainda está devido**:

- compras e parcelas **que vencem deste mês em diante** descontam (suas e
  as de terceiros — o banco cobra tudo);
- a **Fatura do mês** e as **Próx. faturas** continuam como sempre.

**✅ Pago a fatura (v1.28.0):** no rosto do cartão (**💳 Cartões**) tem
um botão para a fatura do mês visível (‹ › troca o mês):

```
Fatura de dezembro        R$ 250,00
Fechamento 20/12 · Vence 01/12
[✅ Marcar como paga]     ← botão
  ✓ Paga em 12/12/2026 · esse valor já liberou o limite
  (depois vira: [↩ Desmarcar como paga])
```

- **Marcada** → sai do cálculo e o **limite volta na hora**;
- **Não marcada** → continua **travando o limite** (igual ao banco);
- **Venceu e não marcou** → a **Home avisa**: *"⚠️ Fatura vencida sem
  marcar como paga — Itaú · dezembro R$ 250,00"*, com botão para ir
  direto às Cartões;
- a marcação é **dado do app** (vai no backup e sincroniza nos dois
  aparelhos) — **nenhum SQL**.

**Regra escolhida na v1.28.0 — "a partir de agora":** faturas que
venceram **antes de atualizar** continuam liberando o limite
**sozinhas** (nada trava, nada despenca); **a partir da atualização** o
limite só libera quando você tocar no ✅.

**Faturas antigas ficam como pagas (v1.28.1):** na primeira aberta após
atualizar, o app **grava como pagas as faturas anteriores à ativação** —
com a **data do vencimento** (é o pagamento em dia que o app sempre
assumiu, a mesma regra do Caixa). Assim o histórico mostra
*"✓ Paga em 05/11/2026 · fatura anterior à ativação (regra antiga)"*
**sem botão nenhum** (tocar nele não mudaria nada). E a aba **💳 Cartões
ganhou ‹ ›** para você olhar os meses anteriores.

> O **Caixa** da Home continua descontando a compra no vencimento (regra
> antiga do app: assume pagamento em dia) — o **Disponível do cartão** é
> que passa a ser mais preciso. São perguntas diferentes: *"o que o
> banco libera"* × *"quanto você tem em conta"*.

### 📋 Fatura do cartão — conferir com a real (v1.32.0)

Difícil comparar o que o app diz que você deve com a **fatura real** do
banco? Agora é só **tocar no cartão** (🧭 na 💳 Cartões) e bater item a
item:

```
📋 Fatura de dezembro · Nubank •5566
[████████░░] 8 de 12 conferidos · 67%
Total no app   R$ 1.234,56
Fatura real    [R$ 1.240,00]   → ⚠️ a fatura real tem R$ 5,44 a mais…
```

- **Junta as duas fontes:** os **meus lançamentos** do cartão **+** os
  **gastos de terceiros** (que não viram lançamento) — com pill **👥** no
  que é de terceiro. Lançamento de **outro cartão** fica fora, e um
  terceiro que já tem **lançamento gêmeo** (conta dividida) é **pulado**
  — **nada conta em dobro**;
- **✔ por linha** (☐/☑) com barra de progresso — é o **MESMO ✔** do
  "✔ Conferir com o extrato" dos Lançamentos: marca uma vez e vale nos
  dois lugares (inclusive para gasto de terceiro);
- **Campo "Fatura real":** digita o total da fatura e o app mostra na
  hora se **bate** ✅, se **falta lançar** (fatura maior) ou se **sobra
  lançamento aqui** (app maior). O valor fica **salvo** (local, vai no
  backup) para você conferir depois;
- **Marcar todos / Limpar** valem **só para aquele cartão**; **‹ ›** troca
  o mês dentro da folha;
- **⚠️ Detector de duplicados (v1.33.0):** quando **dois itens têm o
  mesmo valor no mesmo dia** (com texto igual, ou par **lançamento ×
  terceiro**), a lista acende um aviso *"N itens parecidos — confira"* e
  as linhas ganham pill **⚠️ parecido** + botão **🗑 apagar** (com
  **↩ Desfazer**). O app **não apaga sozinho** — é um "confira", você
  decide. Assim dá para achar a duplicidade e ver de onde ela vem;
- **Só conferência** — não altera valor, categoria nem conta (mesma
  regra da v1.13).

> 🔎 Para conferir: 💳 Cartões → toque no cartão → digite o total da
> fatura real → veja a diferença → toque em cada linha que você achar
> na fatura.

### 🛵 iFood — pedidos de comida dos dois lados (v1.23.0 → v1.25.0)

A **sexta aba da barra** (**🛵 iFood**) reúne os pedidos de comida de
vocês dois — iFood, Rappi, restaurante, o que for.

- **No topo:** total do mês · **metade de cada** · **quem pagou** e o
  **saldo** (*"falta R$ 66,45 para a Bete"*) · número de pedidos;
- **＋ Novo pedido** (botão verde): valor, data, **cartão** e obs. — vira
  um **lançamento normal com a categoria 🛵 iFood**, então já conta em
  Relatórios, caixa e fatura **sem contar em dobro**;
- **Regra da fatura (v1.25.0):** com **cartão**, o pedido cai no
  **vencimento** igual aos lançamentos — vence dia 5 e comprei dia 6/11 →
  **05/12** (mês seguinte); a **data da compra** fica guardada e a lista
  mostra o pill ***comp. 06/11***. **Sem cartão** → usa a data digitada;
- **Filtros:** mês (‹ ›) · **Todos / Eu / ela** (com o nome da pessoa) ·
  **cartão** (reusa o seletor da v1.21);
- **Sincroniza nos dois lados:** o pedido criado num celular aparece no
  outro como lançamento (com o nome de quem pediu) e **excluir propaga**
  para os dois — com **↩ Desfazer**;
- **Sem vínculo?** A aba funciona **só local** e passa a sincronizar
  quando vocês vincularem (o que ficou pendente vai junto na primeira
  sincronização).

**Resumo nas outras abas (v1.25.0 → v1.27.0)** — um item só, calculado
na hora (não é lançamento: não grava, não sincroniza, some sozinho se
apagar um pedido):

| Onde | O que aparece |
|---|---|
| **Seu celular → 🧾 Lançamentos** | `🛵 iFood · dezembro  R$ 30,00` · *sua metade* |
| **Seu celular → 👥 Terceiros** | o mesmo item, com a contagem de pedidos |
| **Celular dela → 🧾 Lançamentos** | `🛵 iFood · dezembro  R$ 30,00` · *sua metade* |
| **Sem vínculo** | o **total** nos 🧾 Lançamentos |

**Os lançamentos individuais de iFood estão FORA da lista** (v1.27.0) —
o detalhe fica na aba **🛵** (é lá que você consulta ✓). Eles **continuam
nos dados**: Relatórios, caixa, fatura e 📊 Compatibilidade seguem
contando certo, e **na busca (lupa) eles voltam** — se você procurar
"pizza", acha.

> ⚠️ Como o item mostra a **metade** e os "Saídas do mês" somam o valor
> **inteiro** (você escolheu assim), o número do topo pode ser maior que
> o item visível — é esperado.

Toque no resumo → abre a aba **🛵 iFood** com o detalhe. Ele é do **mês
visível** (‹ › troca junto).

**Conta dividida automática (v1.26.0):**

- Ao criar o pedido, o campo **"Dividido com"** já vem **pré-marcado
  com o nome da pessoa do vínculo** (sem vínculo: só "Não dividido");
- **Quem criou** fica com o **valor cheio** (foi ele que pagou); **o
  outro aparelho recebe a metade**, já rotulada com **🤝 dividido**;
- **A aba 🛵 lê da nuvem** (linhas de `pedidos_par`) → os **totais batem
  nos dois aparelhos** mesmo com o lançamento do outro lado sendo só a
  metade; sem linha (offline/sem vínculo), cai para o lançamento local;
- **Os pedidos antigos nascem divididos** (a coluna nasce `true`) → o
  aparelho do outro lado ajusta para metade **sozinho** na primeira
  sincronização.

**SQL:** a tabela `pedidos_par` (RLS só para vocês dois) está no bloco
final do `SQL_COMPARTILHADO.sql`. **[rodado em 09/12/2026]**

> 🔎 Para conferir: toque em **🛵 iFood** → **＋** → valor + cartão →
> **Adicionar pedido**. Veja o total e a metade de cada. No outro celular
> (ou em outra conta), abra o app: o pedido aparece em **🛵 iFood** e
> também em **🧾 Lançamentos** com a categoria iFood.

### 🛡️ Reserva (cofrinho/poupança) + 📊 Compatibilidade (v1.24.0)

Duas mudanças na **Home** para você saber **quanto dá para gastar** e se
**o que entra cobre o que sai**:

**1) Contas de reserva — o cofrinho fica fora do Disponível**

Em **⚙️ Ajustes → 💰 Contas**, cada conta ganhou um quadradinho **🛡️**.
Marque o **Cofrinho** e a **Poupança** (dinheiro de emergência) e:

```
Home → Disponível em dezembro
       R$ 2.400,00              ← só banco + dinheiro
       🛡️ Reserva R$ 800,00 · total R$ 3.200,00
```

- O número principal passa a ser o que **dá para gastar**;
- **Transferir para o cofrinho tira do Disponível** (correto: é reserva);
- **Nada some**: a reserva aparece na linha de baixo, com 🛡️ em cada
  conta, e o total continua sendo o de sempre;
- **Quem não marcar nenhuma conta não vê mudança nenhuma.**

**2) 📊 Compatibilidade — dá para viver com o que entra?**

Logo abaixo do Caixa aparece o veredicto:

> **📊 Compatibilidade**
> **✅ Sobrou R$ 320,00 este mês** *(ou* **⚠️ Gastou R$ 480,00 a mais
> do que entrou***)*
> Entrou R$ 5.000,00 · Saiu R$ 4.680,00 · média de 3 meses: +R$ 160,00/mês

- Verde quando **entrou mais do que saiu**, vermelho quando não;
- Mostra o **mês atual** e a **média dos últimos 3 meses**;
- Só aparece se houver lançamento no mês (sem dado, sem veredicto).

### 🧭 Simular uma compra (v1.30.0)

Antes de comprar a impressora 3D (ou qualquer coisa), veja se **cabe no
seu orçamento** — sem tocar nos seus dados:

- **Onde:** botão **"🧭 Simular uma compra"** na Home, logo embaixo do
  cartão 📊 Compatibilidade (e também no estado vazio, para quem ainda
  não registrou nada);
- **Você digita:** valor total · número de parcelas · **pagar com**
  (💰 à vista do caixa ou um cartão de crédito) · **quanto entra por
  mês** (sua renda fixa, vem preenchido com a média das suas entradas);
- **Base de gasto — métrica de FUTURO (v1.31.0):**

  ```
  gastoPrevisto(mês) = compromissos já combinados (valor EXATO)
                     + gasto LIVRE estimado (média dos últimos3 meses)
  ```

  - **compromissos** = **parcelas/faturas já lançadas** com data futura
    + **🔁 contas fixas** ativas naquele mês (aluguel, luz, internet…) —
    o que você **já sabe** que vai sair, contado **mês a mês**;
  - **livre** = média dos últimos 3 meses **menos** parcelas (`t.group`)
    e **menos** contas fixas (`t.rec`) — assim **nada conta em dobro**;
  - a linha do resultado mostra a conta do 1º mês projetado:
    *"janeiro 2027: compromissos R$ 1.400,00 + livre R$ 2.000,00 → sobra R$ 600,00"*;
- **O resultado é ao vivo** (recalcula a cada tecla):

| Cenário | O que ele analisa |
|---|---|
| **À vista do caixa** | `caixa atual − valor` → ✅ sobra / ❌ *"falta R$ X · com a sobra de R$ Y/mês você junta em N meses"* |
| **No cartão** | parcela mês a mês (a **1ª cai no vencimento da fatura**) → ✅ cabe / ⚠️ **apertado** (no pior mês sobra menos que uma parcela) / ❌ **não fecha** (falta no fim) — e o **limite**: valor × disponível |
| **Sem histórico** | avisa para conferir se a sobra faz sentido |

> **Nada é gravado** — não cria lançamento, não entra em Relatórios e não
> aparece em mais lugar nenhum. É só uma análise; quando decidir, você
> lança normalmente.

> 🔎 Para conferir: Home → **🧭 Simular uma compra** → valor R$ 2.500 ·
> 10× · cartão · renda R$ 4.000 → veja a parcela, o mês da 1ª e o
> veredicto mudarem sozinhos enquanto você digita.

### 🔍 Cópias de segurança: comparar e recuperar (v1.24.1)

O app guarda uma cópia dos seus dados **antes de baixar da nuvem** — e
agora dá para **conferir** e **recuperar o que falta**:

- **⚙️ Ajustes → 🕐 Cópias de segurança**: lista as cópias (até **3**,
  datadas) com o nº de **lançamentos** e **entradas** de cada uma;
- **🔍 Conferir**: compara a cópia com o que está no aparelho **agora**
  e lista **o que só a cópia tem** (data, valor, descrição);
- **➕ Recuperar só o que falta**: traz de volta apenas os itens
  ausentes — **nunca apaga** o que já está lá — e já envia para a nuvem;
- **Rotação de cópias**: uma baixada posterior **não destrói** a cópia
  anterior (antes ela era sobrescrita a cada download);
- **Aviso de conflito melhorado**: se a nuvem tiver **menos lançamentos**
  que o aparelho (cópia mais antiga de outro aparelho), o app **pergunta
  em vez de baixar em silêncio** — e diz onde recuperar depois.

> 🔎 Para conferir: ⚙️ Ajustes → role até **🕐 Cópias de segurança** →
> **🔍 Conferir** numa cópia antiga. Se faltar algo, toque em
> **➕ Recuperar só o que falta** — ele devolve sem mexer no resto.

### 🛒 Cada gasto na sua aba + conta dividida automática (v1.22.0 → v1.22.1)

Duas correções/pedidos do dia 09/12/2026, resolvidos na mesma versão.

**1) Os gastos do cartão compartilhado aparecem onde deveria.**

A engrenagem **⚙️ Ajustes → 🤝 Cartão compartilhado** perdeu a lista
**🛒 Gastos no cartão** e **todos os botões** (＋ Lançar gasto, 📥
Importar, 🗑). Ela passa a mostrar **só o status do vínculo** e um aviso
dizendo aonde cada gasto mora:

| Lado | Onde o gasto aparece |
|---|---|
| **Quem tem o cartão (dono)** | **👥 Terceiros** — pill **📱 compartilhado**, é lá que marca pago e exclui |
| **A outra pessoa (parceira)** | só nos **lançamentos dela** — os gastos do dono **não** entram lá |

- O gasto **dela** nasce **na hora** (não espera a sincronização): no
  celular dela é lançamento normal com o cartão 🤝 → gasto do vínculo →
  e ele aparece nos **seus 👥 Terceiros**.
- **Lançamentos não se misturam (v1.22.2)**: os seus ficam em 🧾
  Lançamentos, os dela no aparelho dela — **cada um tem os seus dados**.
  O espelho que colocava os gastos do dono nos lançamentos dela foi
  **retirado**, e os que já tinham sido criados são **limpos sozinhos**
  na primeira sincronização.
- **Você registra um terceiro no 👥 Terceiros usando o cartão 🤝** → ele
  vira **gasto do vínculo na hora** e fica nos **seus 👥 Terceiros**.
- **Excluir continua propagando** para os dois lados — agora pelos
  botões da própria aba Terceiros, com **↩ Desfazer**.
- A engrenagem mostra ainda o **🔄 Espelho: …** com o resumo do que foi
  criado/ligado/atualizado na última sincronização.

**2) Conta dividida com a pessoa do vínculo sincroniza sozinha.**

Ao marcar **"🤝 Essa conta foi dividida"** num lançamento (ou ao criar
um gasto de terceiro), o campo **"Dividida com"** traz **a pessoa do
vínculo** na lista. Escolhendo o nome dela, a **metade vai para o outro
aparelho sozinha** — sem link, sem QR:

- **Do lado de quem dividiu**: fica a **cobrança** em 👥 Terceiros (como
  sempre), agora ligada a uma linha em `divisoes_par`.
- **Do lado do outro**: nasce um **lançamento com a metade** + a
  **dívida 💸 "eu devo"** em 👥 Terceiros, com selo **🤝 compartilhado**.
- **Pago, editado ou excluído de um lado acompanha do outro** — e o
  **↩ Desfazer** da exclusão reabre a divisão nos dois celulares.
- Dividir com **outra pessoa**, ou a divisão vinda do **link/QR**,
  continua exatamente como estava (só local — quem enviou já tem os
  dados dele).

**SQL:** o bloco final do `SQL_COMPARTILHADO.sql` cria a tabela
`divisoes_par` com RLS nos dois lados do vínculo. **[rodado em
09/12/2026]**

**3) Compra parcelada: cada parcela no seu mês (v1.22.1).**

O gasto do vínculo agora guarda a **data da parcela (vencimento)** —
igual aos seus próprios lançamentos e igual à fatura do banco. Antes,
todas as parcelas nasciam com a **data da compra** e caíam juntas no
mesmo mês: isso escondia o registro do mês certo em 👥 Terceiros **e**
errava a fatura do cartão (R$ 69,42 inteiros em novembro em vez de
R$ 11,57 por mês).

- Compra de **6x** feita dia **16/11** → **1º gasto em dezembro**, os
  próximos em janeiro, fevereiro… (um por mês, como o banco cobra);
- **As linhas antigas se corrigem sozinhas**: na primeira sincronização
  depois de atualizar, o lançamento de origem ajusta a data no servidor
  e o registro em Terceiros migra para o mês certo (manda em lotes de 6
  para não travar a sincronização);
- **Sem SQL novo** — é só código.

> 🔎 Para conferir: em **⚙️ 🤝** confira que **não há lista nem botão de
> gasto** e que o aviso aponta a aba certa. Depois, no 👥 Terceiros,
> cadastre um gasto **no cartão 🤝** e veja o **📱 compartilhado**; e num
> lançamento, marque a conta dividida com **a pessoa do vínculo** — no
> outro celular (ou outra conta) ela aparece em **Lançamentos + Terceiros
> 💸 Devo** com o selo **🤝**.

### 💸 Devo — receber a sua parte da divisão (v1.16.0)

A v1.15.0 cuidou de **quem paga**. Esta versão cuida de **quem recebe**:
a outra pessoa pagou o iFood inteiro, manda o link e você acerta a sua
parte sem digitação dupla.

**Como funciona:**

1. Ela toca em **📤 Compartilhar** no lançamento dividido — o link já nasce
   como **divisão** (`sp=1`), com o valor **total** da conta.
2. Você toca no link (ou cola em **📥 Receber gasto**) e abre a tela
   **🍽️ Conta dividida**: mostra o total, a **sua metade** pré-preenchida,
   a data e a descrição. Você só confirma — e digita **de quem recebeu**.
3. Ao tocar em **✅ Adicionar divisão** entram **dois registros de uma vez**:
   - um **lançamento de saída** com a **sua metade** nos seus **Lançamentos**,
     já identificado com o pill **`💸 Bete R$ 30,00`** (título "Você deve");
   - a **outra metade** em **👥 Terceiros**, com **`dir: devo`** — ou seja,
     **o que você deve para ela**, ligada ao lançamento pelo mesmo `splitOf`.
4. **No Terceiros** aparece um card vermelho no topo
   ***"💸 Devo neste mês — R$ 30,00 · 1 conta(s) dividida(s) com Bete"***
   e uma opção nova no menu **Ver**: **💸 Devo · o que eu devo**.
5. Na tela **💸 Devo** você vê só as suas dívidas, com **✓ em cada linha** e
   o botão **✅ Paguei todos (n)** — no fim do mês, um toque acerta tudo
   (com ↩ desfazer).

**O que NÃO mudou (de propósito):**

- O **"A receber"** do Painel e de todo o Terceiros **não soma** os registros
  `devo` — senão a sua dívida apareceria como dinheiro a seu favor.
- **Marcar como pago não cria lançamento**: a sua saída já entrou no
  recebimento, então o Caixa não conta o gasto **duas vezes**.
- A cobrança recebida **não tem cartão** → a fatura continua certa.
- O **PDF do relatório** também ignora `devo` na seção "Gastos de terceiros"
  e no "A receber".

> 🔎 Para conferir: em um lançamento dividido toque em **📤 Compartilhar**,
> copie o link e abra ele no **seu** app (ou mande para a pessoa e abra do
> seu lado). Confira a tela 🍽️ → **✅ Adicionar divisão** → o lançamento com
> o pill `💸` nos Lançamentos e o card vermelho **💸 Devo** no Terceiros.
> Toque em **✓** e veja a dívida sumir (dá para desfazer).

### 🍽️ Contas divididas — iFood com outra pessoa (v1.15.0)

Você pede iFood (ou mercado, café...) **dividido com alguém** e não quer
digitação dupla nem planilha no fim do mês. Agora é uma caixinha dentro do
próprio lançamento:

- Em **Novo lançamento** aparece **"🤝 Essa conta foi dividida (metade pra
  cada)"** → marque, digite **quem** e o valor: a prévia já avisa
  ***"Bete deve R$ 30,00 · você fica com R$ 30,00"***.
- Ao salvar o app cria **duas coisas de uma vez**:
  1. o lançamento com o valor **inteiro** (é o que saiu da sua carteira —
     o caixa precisa baixar tudo);
  2. um registro em **👥 Terceiros** só com a **metade dela**, ligado ao
     lançamento.
- Na linha do lançamento aparece a pill **`🤝 Bete R$ 30,00`**; em
  **Terceiros**, a pill **`🍽️ conta dividida`** e um card no topo:
  ***"🍽️ Contas divididas em outubro — R$ 120,00 · 3 pedido(s) · 2 ainda
  sem acerto"***.
- **No fim do mês:** 👥 Terceiros → **"✅ Marcar todos como devolvidos"** —
  um toque e tudo acertado (com ↩ desfazer).

**Regras de segurança da divisão:**

- Só aparece em **↓ Saída** e compra **à vista** (entrada não se divide;
  parcelado já nasce dividido em meses).
- Se você marcou e não informou quem, o app **não salva** e avisa
  *"Informe com quem a conta foi dividida"*.
- A cobrança **não tem cartão** — por isso a **fatura não conta duas vezes**
  a mesma compra (o banco cobra o total no lançamento, e só ele).
- Editar o valor **atualiza a cobrança junto**; apagar o lançamento apaga a
  cobrança também, e o **desfazer traz os dois de volta**.

> 🔎 Para conferir: novo lançamento → saída R$ 60,00 → marque a divisão com
> "Bete" → Adicionar. Veja a pill `🤝 Bete R$ 30,00` na linha e o card
> 🍽️ em Terceiros, com "A receber" subindo R$ 30,00.

### 💰 Pagamento parcial em 👥 Terceiros (v1.29.0)

Quem te deve **não pagou o valor todo**? Em vez de apagar o registro,
marcar como pago ou deixar o valor errado, agora dá para registrar
**quanto entrou**:

- Na **linha**, o valor da direita vira **o que falta** e aparece a pill
  ***"pago R$ 60,00 de R$ 100,00"*** — o ✓ só acerta quando o total
  entra;
- Na **folha do item** (toque na linha) abre o bloco **💰 Pagamento
  parcial**: *Já pago / Falta receber*, o **histórico** com a data de
  cada pagamento (🗑 para desfazer, com ↩) e o botão
  **"＋ Registrar pagamento"** (o valor vem completando o que falta);
- **Os totais passam a contar o que é verdade:** a Home 👥, o hero de
  Terceiros, a pessoa e a visão **💸 Devo** somam o **que falta** em
  "A receber/Devo" e o **que já entrou** em "Devolvido/Já paguei";
- Quando o somatório bate com o valor, a dívida **vira "pago" sozinha**
  (com a data do último pagamento) — e o ✓ continua valendo para quem
  prefere marcar de uma vez;
- **Conta dividida com a pessoa do vínculo:** o total recebido viaja para
  o outro aparelho (SQL `divisoes_par.recebido`) — os dois veem o mesmo
  *"falta R$ 40,00"*. O **histórico** fica no aparelho que registrou, e a
  nuvem **não apaga** um pagamento local que ainda não foi enviado;
- **Nada muda em Caixa nem Relatórios** — o gasto já está lançado; só a
  cobrança fica precisa.

> 🔎 Para conferir: 👥 Terceiros → toque numa dívida → **＋ Registrar
> pagamento** → R$ 60,00. A linha passa a mostrar *falta R$ 40,00*;
> registre os outros R$ 40,00 e ela vira **✓ devolvido** sozinha.

### ✔ Conferir com o extrato (v1.13.0)

Fim de mês e o extrato do banco está na sua mão, mas o app não mostra se
o que está aqui bate com o que está lá? Agora dá para conferir, linha por
linha.

Em **Lançamentos** aparece o botão **"✔ Conferir com o extrato"**. Ele
abre a lista do mês com uma **caixinha em cada lançamento** — você abre o
extrato do banco do lado e vai tocando em cada linha que encontra lá.

- **Barra de progresso** no topo: *"12 de 18 conferidos · 67%"* — e o
  botão da aba acompanha: *"✔ Conferir com o extrato · faltam 6"*.
- Quando o mês fica **100% conferido**, o botão vira um recado verde:
  *"✔ 18 de 18 conferidos"*.
- As setinhas **‹ ›** trocam de mês **dentro da folha**, sem tirar você
  da aba de Lançamentos.
- **Marcar todos** e **Limpar marcações** resolvem o mês de uma vez.
- Cada marcação guarda o **dia da conferência** (ex.: *"conferido
  10/10/2026"*), então dá para saber o que já foi conferido e quando.

**Marcar não altera nada.** Não muda valor, categoria, conta nem data — é
só um ✔. Serve para achar **lançamento esquecido** (sobra linha sem ✔)
e **lançamento duplicado** (o mesmo valor aparece duas vezes no extrato).

- O ✔ viaja junto no **backup** e na **nuvem** — se você marcou no
  celular, o computador vê a mesma coisa.
- Lançamento **novo nasce sem ✔**, e um antigo importado de backup também
  (mesmo o de versões antigas do app).

> 🔎 Para conferir: abra **Lançamentos** → toque em **"✔ Conferir com o
> extrato"** → marque duas linhas e veja a barra ir para "2 de 18". Feche
> e abra de novo: as marcações continuam.

### 🧪 Banco de teste para você experimentar sem medo

Cansado de testar com os seus dados de verdade? O projeto ganhou a pasta
**`testes/`**, com o script **`banco-teste.js`**: ele monta uma carteira
completa de demonstração — 3 contas, 3 cartões (crédito, VR/VA e
empréstimo), 101 lançamentos de 5 meses, compras parceladas, terceiros e
transferências — tudo numa **conta separada da sua**.

**Como usar (3 passos):**
1. Abra o app e entre com **conta de teste** (não a sua).
2. Abra o console do navegador (**F12 → aba Console**), cole o conteúdo de
   `testes/banco-teste.js` inteiro e aperte **Enter**.
3. Recarregue a página: a carteira de demonstração aparece pronta.

> ⚠️ O script **apaga o que estiver na conta logada** e monta a carteira do
> zero — por isso só se usa em conta de teste. As categorias não são tocadas.
> Ele é a forma mais rápida de testar qualquer função sem medo de apagar
> lançamento de verdade.

A pasta tem também o **teste de importação de backups antigos**
(`testes/_teste_importacao.html`): ele importa, de verdade, arquivos
exportados nas **v1.4.0, v1.6.0 e v1.10.0** e confere 26 coisas — `value`
virando `amount`, `who` virando `person`, `paid` virando `status`, cartão
ganhando o `kind` certo, categorias que faltam sendo anexadas — e ainda
verifica que **arquivos ruins são recusados** (JSON inválido, objeto sem
lançamentos, arquivo vazio). Um backup que você exportou ano passado
continua importando hoje.

### 📖 Manual do usuário em PDF (com prints)

A pasta **`MANUAL/`** traz o **`manual-do-app.pdf`**: 11 páginas com os
prints reais das telas (início, lançamentos, cartões, terceiros,
relatórios, formulário e ajustes) e o passo a passo de cada uma — do
primeiro lançamento ao relatório em PDF. Dá para imprimir ou mandar pra
alguém que está começando.

Para regerar depois de mudar o app, existe o gerador
(`_gera_manual.html`): tire os prints novos, salve em `MANUAL/prints/` e
clique em gerar.

### 📈 Onde entrou o dinheiro (Relatórios)

Novo bloco em **Relatórios** com as entradas do mês por categoria e o %
do total: `📈 Rendimentos · R$ 87,30 · 4%` — é o jeito de ver quanto o
cofrinho rendeu sem somar na mão.

### 🔁 Contas fixas também para entrada

**Lançamentos → 🔁 Contas fixas** agora tem o seletor **↓ Saída / ↑ Entrada**:
salário e rendimento fixo podem ser criados sozinhos todo mês, no dia escolhido.

### Cofrinho (Itaú Cofrinho / Nubank Caixinha) — o que lançar

- ❌ **Não lance** aplicação nem resgate: mover dinheiro para o cofrinho não é
  gasto, o dinheiro continua seu (o app tem um caixa só);
- ✅ **Lance só o rendimento como entrada**, categoria **📈 Rendimentos**, no mês
  em que o banco creditar — ele aparece em Entradas e no ranking acima.

---

## 🎯🔁🔒 Os três recursos da v1.3.0

### 🎯 Orçamento por categoria

**Relatórios → 🎯 limites**: defina um valor máximo por categoria
(ex.: R$ 800 no mercado). Durante o mês aparece uma barra de progresso:

- 🟢 **até 79%** — tranquilo;
- 🟡 **80% ou mais** — o app avisa quando você lançar algo: *"Alimentação já
  usou 95% do limite"*;
- 🔴 **estourou** — aviso na hora do lançamento e no relatório
  *"Estourou Alimentação: R$ 1.050 de R$ 1.000"*.

Categorias sem limite não são controladas (basta deixar em branco).

### 🔁 Contas fixas (aluguel, luz, internet, assinaturas)

Em **Lançamentos → 🔁 Contas fixas**, cadastre uma vez: valor, dia do mês,
categoria e com o que você paga. A partir daí o app **cria o lançamento
sozinho** no dia marcado — inclusive para os meses que já passaram desde o
cadastro. Na primeira abertura do mês aparece um aviso dizendo o que foi
lançado.

Também aparece **um lembrete de vencimento de fatura** — uma vez por mês, no
dia em que faltam 3 dias ou menos para o vencimento de algum cartão.

### 🔒 Bloqueio com PIN

**⚙️ Ajustes → 🔒 Bloqueio do app**: crie um PIN de 4 a 6 números. O app passa
a pedir esse PIN toda vez que abrir.

- ao ativar, aparece um **código de recuperação** (ex.: `K7M2Q9`) — anote em
  lugar seguro, é ele que te faz entrar se esquecer o PIN;
- se o aparelho tiver digital/rosto (como o Galaxy S20 FE), o botão
  **🔓 Abrir com digital/rosto** aparece sozinho nos Ajustes;
- **Bloquear agora** trava na hora; o app também trava sozinho se ficar mais
  de 1 minuto em segundo plano;
- o PIN é guardado só como código ilegível (hash) — nem ele mesmo consegue ser
  recuperado, por isso o código de recuperação.

---


- ~~**Fase 3 — Ajustes finos:** metas por categoria, lembrete de vencimento,
  recorrências fixas (aluguel/assinaturas).~~ ✅ **Feito na v1.3.0**
  (orçamento por categoria, contas fixas, lembrete de fatura e bloqueio por PIN).
- ~~**Fase 2 — Nuvem com login:** Supabase (autenticação + banco) para sincronizar
  entre dispositivos. A camada `store.js` já está isolada: só `persist()` e
  `Store.init()` mudam — o resto do app não mexe.~~ ✅ **Feito na v1.6.0**
- ~~**Fase 4 (início):** saldo por conta (Pix/poupança/cofrinho).~~ ✅ **Feito na
  v1.5.0** (contas com saldo próprio, transferência e rendimento).
- ~~**Fase 4 — Polimento:** ícone PNG 512×512, busca de lançamentos,
  gasto de terceiro por QR Code.~~ ✅ **Feito** (busca na v1.7.0, QR na v1.9.0).
- **Fase 4 — Polimento:** importar extrato do banco (.OFX).
