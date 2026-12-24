/* =====================================================================
   store.js — camada de dados (local-first + nuvem)
   - No aparelho: localStorage, uma CHAVE por usuário (KEY + "::" + uid);
   - Na nuvem: Supabase, UM registro JSON por usuário (tabela user_data)
     com RLS — cada conta lê e grava apenas os próprios dados.
   Nada mais no app acessa o localStorage diretamente.
   Valores monetários são SEMPRE inteiros em centavos.
   ===================================================================== */
(function () {
  "use strict";

  const KEY = "planilha_gastos_v1";

  /* =====================================================================
     NUVEM (Supabase) — login por usuário + sincronização
     ===================================================================== */
  const SESSION_KEY = "fin_session_v1";
  const CLOUD_URL = "https://cfftreeptmhenbfylafo.supabase.co";
  const CLOUD_KEY = "sb_publishable_8VkpuzRmYk4Z2ifHJN1vvA_xv8VHk3-";
  const PKCE_KEY = "fin_pkce_v1";

  let dataKey = KEY;          /* chave do aparelho de quem está usando */
  let pushTimer = null;
  let syncState = "idle";     /* idle | saving | ok | offline | error | conflict */
  let syncAt = null;
  let expiredHook = null;
  let conflictHook = null;
  /* v1.11.1 — FILA DE SINCRONIZAÇÃO: quantas alterações locais ainda não
     foram confirmadas pela nuvem e quem reenvia sozinho quando a rede volta.
     Guardada no aparelho também: se você fechar o app com pendência e
     reabrir, a fila não pode sumir (senão um push vindo de outro aparelho
     apagaria em silêncio o que ficou local). */
  let pendCount = 0;
  let retryTimer = null;

  function lerPend() {
    try {
      return Math.max(0, Number(localStorage.getItem(dataKey + "::pend")) || 0);
    } catch (e) {
      return 0;
    }
  }
  function guardarPend() {
    try {
      if (pendCount > 0) localStorage.setItem(dataKey + "::pend", String(pendCount));
      else localStorage.removeItem(dataKey + "::pend");
    } catch (e) {}
  }

  function readSession() {
    try {
      return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    } catch (e) {
      return null;
    }
  }
  function saveSession(s) {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    } catch (e) {}
    dataKey = s && s.user_id ? KEY + "::" + s.user_id : KEY;
    pendCount = lerPend();   /* a fila é de cada conta/aparelho */
  }
  function dropSession() {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
    dataKey = KEY;
    pendCount = lerPend();
  }
  function b64u(str) {
    return str.replace(/-/g, "+").replace(/_/g, "/");
  }
  function decodeJwt(tok) {
    try {
      const p = tok.split(".")[1];
      const bin = atob(b64u(p));
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return {};
    }
  }
  function normSession(novo, antigo) {
    const s = Object.assign({}, antigo || {}, novo || {});
    if (novo && novo.user) {
      s.user_id = novo.user.id || s.user_id;
      s.email = novo.user.email || s.email;
    }
    if (!s.expires_at && s.expires_in)
      s.expires_at = Math.floor(Date.now() / 1000) + Number(s.expires_in);
    if (!s.user_id && s.access_token) {
      const j = decodeJwt(s.access_token);
      s.user_id = j.sub || s.user_id;
      s.email = j.email || s.email;
    }
    return s;
  }
  /* sessão inválida (refresh recusado): derruba o login e avisa o app */
  function sessaoInvalida() {
    dropSession();
    if (expiredHook) {
      try {
        expiredHook();
      } catch (e) {}
    }
  }
  async function supa(path, opts) {
    opts = opts || {};
    const headers = Object.assign(
      { apikey: CLOUD_KEY, "Content-Type": "application/json" },
      opts.headers || {}
    );
    const s = readSession();
    if (s && s.access_token && opts.auth !== false)
      headers.Authorization = "Bearer " + s.access_token;
    const res = await fetch(CLOUD_URL + path, {
      method: opts.method || "GET",
      headers: headers,
      body: opts.body
    });
    const txt = await res.text();
    let json = null;
    try {
      json = txt ? JSON.parse(txt) : null;
    } catch (e) {}
    if (!res.ok) {
      const erro = new Error(
        (json &&
          (json.msg || json.message || json.error_description || json.error)) ||
          "Erro " + res.status
      );
      erro.status = res.status;
      throw erro;
    }
    return json;
  }
  /* renova o access_token quando está perto de expirar */
  async function sessaoViva() {
    const s = readSession();
    if (!s) throw new Error("Não conectado");
    if (s.expires_at && Date.now() / 1000 > s.expires_at - 60) {
      if (!s.refresh_token) {
        sessaoInvalida();
        throw new Error("Sessão expirada");
      }
      try {
        const novo = await supa("/auth/v1/token?grant_type=refresh_token", {
          method: "POST",
          auth: false,
          body: JSON.stringify({ refresh_token: s.refresh_token })
        });
        const n = normSession(novo, s);
        saveSession(n);
        return n;
      } catch (e) {
        if (e.status === 400 || e.status === 401) sessaoInvalida();
        throw e;
      }
    }
    return s;
  }
  function rotuloSync() {
    if (syncState === "saving") return "Sincronizando…";
    if (syncState === "conflict")
      return "⚠️ Este aparelho e a nuvem mudaram — escolha o que fica";
    /* v1.11.1: nem tudo que você fez chegou na nuvem ainda (fila) */
    if (pendCount > 0) {
      const qual = pendCount > 1 ? "alterações" : "alteração";
      const est = pendCount > 1 ? "pendentes" : "pendente";
      return (
        (syncState === "error" ? "⚠️ " : "⏳ ") +
        pendCount +
        " " + qual + " " + est + " — envia sozinho"
      );
    }
    if (syncState === "offline") return "Sem internet — salvo neste aparelho";
    if (syncState === "error") return "Falha ao sincronizar — tente de novo";
    if (syncState === "ok" && syncAt)
      return (
        "Sincronizado ✓ " +
        new Date(syncAt).toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit"
        })
      );
    return "Pronto para sincronizar";
  }
  function avisarSync() {
    try {
      const el = document.getElementById("syncTxt");
      if (el) el.textContent = rotuloSync();
    } catch (e) {}
  }
  function guardarLocal() {
    try {
      localStorage.setItem(dataKey, JSON.stringify(db));
    } catch (e) {
      console.error("Falha ao salvar dados", e);
    }
  }
  /* v1.11.1 — a fila: cada alteração local vira "1 pendente" e só some
     quando a nuvem confirmar o envio. Se falhar, reenvia sozinho. */
  function agendarPush() {
    if (!readSession()) return;
    pendCount++;
    guardarPend();
    syncState = "saving";
    avisarSync();
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      Store.auth.push().catch(() => agendarTentativa(45000));
    }, 1200);
  }
  function agendarTentativa(ms) {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      reenviar();
    }, ms);
  }
  /* tenta mandar o que está pendente: quando a conexão volta, quando o app
     volta a ficar visível, ou quando o reloginheiro de espera acaba */
  function reenviar() {
    if (!pendCount || !readSession()) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      /* sem internet: não gasta rede, só espera o próximo relance */
      agendarTentativa(60000);
      return;
    }
    Store.auth.push().catch(() => agendarTentativa(45000));
  }
  if (typeof window !== "undefined" && window.addEventListener) {
    window.addEventListener("online", () => reenviar());
  }
  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) reenviar();
    });
  }
  /* guarda uma cópia do que está aqui antes de trocar pelos dados da nuvem
     (v1.11.1: dá para desfazer um download da nuvem ou um import errado).
     v1.24.1: guarda ATÉ3 cópias DATADAS — uma baixada posterior não
     destrói a cópia boa (com rotação de1, a cópia com os dados perdidos
     era sobrescrita na baixada seguinte). */
  function guardarCopiaLocal() {
    try {
      const nova = { em: new Date().toISOString(), dados: db };
      const lista = [nova].concat(lerCopias()).slice(0, 3);
      localStorage.setItem(dataKey + "::copias", JSON.stringify(lista));
      /* formato antigo (uma só) continua gravado — quem já tem cópia
         antiga não perde ela: ela vira a segunda da lista */
      localStorage.setItem(dataKey + "::copia", JSON.stringify(nova));
      return true;
    } catch (e) {
      return false;
    }
  }
  function lerCopias() {
    try {
      const l = JSON.parse(localStorage.getItem(dataKey + "::copias") || "null");
      if (Array.isArray(l) && l.length) return l;
      /* cópia no formato antigo (uma só) → vira a lista */
      const unica = lerCopiaLocal();
      return unica ? [unica] : [];
    } catch (e) {
      return [];
    }
  }
  function lerCopiaLocal() {
    try {
      return JSON.parse(localStorage.getItem(dataKey + "::copia") || "null");
    } catch (e) {
      return null;
    }
  }

  async function puxar(forcar) {
    const s = readSession();
    if (!s) return "no-session";
    const vivo = await sessaoViva();
    const linhas = await supa(
      "/rest/v1/user_data?user_id=eq." +
        encodeURIComponent(vivo.user_id) +
        "&select=data,updated_at"
    );
    if (!linhas || !linhas.length) return "empty";
    const remoto = linhas[0];
    Store.init();
    const localAt = db && db.updatedAt ? String(db.updatedAt) : "";
    /* guarda o que é mais novo: quem salvou por último vence */
    if (
      remoto.updated_at &&
      localAt &&
      String(remoto.updated_at) <= localAt
    ) {
      syncState = "ok";
      syncAt = Date.now();
      avisarSync();
      return "local-newer";
    }
    if (!remoto.data || !Array.isArray(remoto.data.transactions))
      return "empty";
    /* v1.11.1 — TEM alteração local pendente E a nuvem está mais nova?
       Então outro aparelho enviou depois. Antes isso apagava em silêncio o
       que você fez aqui; agora o app pergunta o que fica.
       v1.24.1 — e se a nuvem tem MENOS lançamentos que este aparelho?
       Pode ser outro aparelho com uma cópia mais velha (foi assim que
       entradas de novembro/dezembro sumiram): pergunta em vez de baixar
       em silêncio. */
    const menosNuvem =
      !forcar &&
      db &&
      Array.isArray(db.transactions) &&
      Array.isArray(remoto.data.transactions) &&
      remoto.data.transactions.length < db.transactions.length;
    if (!forcar && (pendCount > 0 || menosNuvem)) {
      syncState = "conflict";
      avisarSync();
      if (conflictHook) {
        try {
          conflictHook({
            pendentes: pendCount,
            menos: menosNuvem,
            nuvem: remoto.data.transactions.length,
            local: db.transactions.length
          });
        } catch (e) {}
      }
      return "conflict";
    }
    guardarCopiaLocal(); /* cópia do que estava aqui, por garantia */
    db = remoto.data;
    if (!db.categories) db.categories = DEFAULT_CATS.slice();
    migrate();
    db.updatedAt = remoto.updated_at;
    guardarLocal();
    pendCount = 0; /* baixou da nuvem: não tem mais o que enviar */
    guardarPend();
    syncState = "ok";
    syncAt = Date.now();
    avisarSync();
    return "applied";
  }

  const DEFAULT_CATS = [
    { id: "out_moradia", kind: "out", name: "Moradia", icon: "🏠" },
    { id: "out_alimentacao", kind: "out", name: "Alimentação", icon: "🍽️" },
    { id: "out_ifood", kind: "out", name: "iFood", icon: "🛵" },
    { id: "out_transporte", kind: "out", name: "Transporte", icon: "🚗" },
    { id: "out_saude", kind: "out", name: "Saúde", icon: "💊" },
    { id: "out_educacao", kind: "out", name: "Educação", icon: "📚" },
    { id: "out_lazer", kind: "out", name: "Lazer", icon: "🎮" },
    { id: "out_compras", kind: "out", name: "Compras", icon: "🛍️" },
    { id: "out_servicos", kind: "out", name: "Serviços", icon: "🛠️" },
    { id: "out_assinaturas", kind: "out", name: "Assinaturas", icon: "📺" },
    { id: "out_cartao", kind: "out", name: "Conta de cartão", icon: "💳" },
    { id: "out_terceiros", kind: "out", name: "Gasto de terceiro", icon: "👥" },
    { id: "out_outros", kind: "out", name: "Outros", icon: "📦" },
    { id: "in_salario", kind: "in", name: "Salário", icon: "💼" },
    { id: "in_freela", kind: "in", name: "Freelance", icon: "💻" },
    { id: "in_reembolso", kind: "in", name: "Reembolso", icon: "↩️" },
    { id: "in_vendas", kind: "in", name: "Vendas", icon: "🏷️" },
    { id: "in_invest", kind: "in", name: "Rendimentos", icon: "📈" },
    { id: "in_vale", kind: "in", name: "Crédito VR/VA", icon: "🏢" },
    { id: "in_emprestimo", kind: "in", name: "Empréstimo recebido", icon: "🏦" },
    { id: "in_outros", kind: "in", name: "Outras entradas", icon: "➕" },
    { id: "out_emprestimo", kind: "out", name: "Parcela de empréstimo", icon: "🏦" }
  ];

  function seed() {
    return {
      version: 1,
      accounts: [
        { id: "acc_cash", name: "Dinheiro", type: "cash", icon: "💵", opening: 0 },
        { id: "acc_bank", name: "Conta bancária", type: "bank", icon: "🏦", opening: 0 }
      ],
      cards: [],
      categories: DEFAULT_CATS.slice(),
      transactions: [],
      third: [],
      transfers: [],
      budgets: {},
      recurrences: [],
      settings: { initialBalance: 0 },
      createdAt: new Date().toISOString()
    };
  }

  let db = null;

  /* normaliza dados antigos e garante o formato atual.
     - cada conta ganha saldo inicial (opening) e ícone;
     - existe o array de transferências (dinheiro que só muda de lugar);
     - o "saldo inicial" único das versões antigas vira saldo de uma conta,
       para que o total do caixa NÃO mude. */
  function migrate() {
    if (!db || typeof db !== "object" || Array.isArray(db)) db = seed();
    if (!Array.isArray(db.accounts) || !db.accounts.length) db.accounts = seed().accounts;
    db.accounts.forEach((a) => {
      if (typeof a.opening !== "number") a.opening = 0;
      if (!a.icon) a.icon = a.type === "cash" ? "💵" : "🏦";
      if (!a.name) a.name = "Conta";
    });
    if (!Array.isArray(db.transfers)) db.transfers = [];
    if (!Array.isArray(db.transactions)) db.transactions = [];
    if (!Array.isArray(db.third)) db.third = [];
    /* saneamento: valor é sempre número inteiro de centavos. Evita "R$ NaN"
       na tela vindo de backup antigo/corrompido (aceita também o campo
       legado "value", usado por versões muito antigas). */
    db.transactions.forEach((t) => {
      if (!t || typeof t !== "object") return;
      const bruto = t.amount == null || isNaN(Number(t.amount)) ? t.value : t.amount;
      const n = Number(bruto);
      t.amount = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
      if ("value" in t) delete t.value;
      /* conciliação com o extrato (v1.13.0): dia em que o lançamento foi
         conferido contra o extrato do banco. Backup antigo não traz o
         campo — vira null, que é o mesmo que "ainda não conferido". */
      if (typeof t.reconciledAt !== "string" || !t.reconciledAt) t.reconciledAt = null;
      /* data da compra (v1.14.0): o dia em que a compra foi FEITA, antes de
         a parcela ser datada no vencimento da fatura. Backup antigo não traz
         o campo (não dá para inventar a data depois) — fica null e a tela
         mostra só o vencimento, como antes. */
      if (typeof t.boughtAt !== "string" || !t.boughtAt) t.boughtAt = null;
    });
    /* terceiros: mesmo saneamento, mais os campos do esquema antigo
       (who → person · desc → note · value → amount · paid → status).
       Evita "R$ NaN" e nome vazio nas listas de terceiros. */
    db.third.forEach((t) => {
      if (!t || typeof t !== "object") return;
      if (t.person == null && t.who != null) t.person = t.who;
      if ("who" in t) delete t.who;
      if ((t.note == null || t.note === "") && t.desc != null) t.note = t.desc;
      if ("desc" in t) delete t.desc;
      const bruto = t.amount == null || isNaN(Number(t.amount)) ? t.value : t.amount;
      const n = Number(bruto);
      t.amount = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
      if ("value" in t) delete t.value;
      if (t.status !== "paid") t.status = "open";
      if (t.paid === true) t.status = "paid";
      if ("paid" in t) delete t.paid;
      if (t.status === "paid" && !t.paidAt) t.paidAt = t.date || null;
      if (!t.person) t.person = "Sem nome";
      if (!t.note) t.note = "";
      if (t.cardId === undefined) t.cardId = null;
      /* data da compra (v1.14.0) — mesma regra dos lançamentos */
      if (typeof t.boughtAt !== "string" || !t.boughtAt) t.boughtAt = null;
      if (!t.createdAt) t.createdAt = t.date ? t.date + "T12:00:00.000Z" : new Date().toISOString();
      /* v1.29.0 — pagamento parcial: quanto já pagou + histórico de
         pagamentos (centavos). Registro antigo nasce 0 / []. */
      if (typeof t.recebido !== "number" || !(t.recebido >= 0)) t.recebido = 0;
      if (t.recebido > Number(t.amount) || 0) t.recebido = Number(t.amount) || 0;
      if (!Array.isArray(t.pagamentos)) t.pagamentos = [];
      /* v1.32.0 — ✔ de conferência da fatura (MESMO campo dos
         lançamentos: o mesmo item vale nos dois lugares) */
      if (typeof t.reconciledAt !== "string" || !t.reconciledAt)
        t.reconciledAt = null;
    });
    /* v1.10: categorias criadas depois não aparecem em base antiga — anexa
       só as que faltam (a ordem do DEFAULT_CATS é preservada) */
    if (Array.isArray(db.categories)) {
      DEFAULT_CATS.forEach((c) => {
        if (!db.categories.some((x) => x && x.id === c.id)) db.categories.push(c);
      });
    }
    /* v1.10: tipo do cartão — crédito (padrão) | vale (VR/VA) | empréstimo */
    if (Array.isArray(db.cards))
      db.cards.forEach((c) => {
        if (c && typeof c === "object" && !c.kind) c.kind = "credito";
      });
    if (!db.settings || typeof db.settings !== "object") db.settings = { initialBalance: 0 };
    /* v1.28.0 — faturas marcadas como pagas + desde quando a regra vale
       (data LOCAL: `t.date` das compras vem do formulário, local — com
       UTC a comparação quebrava à noite) */
    if (!Array.isArray(db.faturasPagas)) db.faturasPagas = [];
    if (!db.faturasPagasDesde) {
      const dd = new Date();
      db.faturasPagasDesde =
        dd.getFullYear() +
        "-" +
        String(dd.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(dd.getDate()).padStart(2, "0");
    }
    /* v1.32.0 — total digitado da fatura REAL, por cartão+mes (chave
       "cardId|mk" → centavos) — local, vai no backup e sincroniza */
    if (!db.faturasCheck || typeof db.faturasCheck !== "object")
      db.faturasCheck = {};
    /* v1.28.1: uma única vez, grava como PAGAS as faturas anteriores à
       ativação (elas já liberavam o limite sozinhas — é só histórico) */
    if (!db.faturasAntigas) {
      marcaFaturasAntigas();
      db.faturasAntigas = true;
    }
    if (typeof db.settings.initialBalance !== "number") db.settings.initialBalance = 0;
    if (db.settings.initialBalance) {
      const alvo = db.accounts.find((a) => a.type === "bank") || db.accounts[0];
      alvo.opening += db.settings.initialBalance;
      db.settings.initialBalance = 0;
    }
  }

  /* grava localmente (sempre) e agenda o envio para a nuvem */
  function persist() {
    if (db && typeof db === "object") db.updatedAt = new Date().toISOString();
    guardarLocal();
    agendarPush();
  }

  /* =====================================================================
     CICLO DA FATURA (v1.9.2)
     Dia `n` do mês em ISO (m 1..12, aceita m fora do intervalo = vira ano),
     encurtado em meses de menos dias. Calculado em UTC para o dia não
     escorregar pelo fuso de quem está usando o app.
     ===================================================================== */
  function isoDia(y, m, n) {
    const off = Math.floor((m - 1) / 12);
    y += off;
    m = (((m - 1) % 12) + 12) % 12 + 1;
    const ultimo = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dia = Math.min(Math.max(1, Number(n) || 1), ultimo);
    return new Date(Date.UTC(y, m - 1, dia)).toISOString().slice(0, 10);
  }

  /* data de HOJE em fuso local (o toISOString() é UTC e virava o dia
     à noite — mesma armadilha de sempre) */
  function dataLocal() {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  /* v1.28.1 — as faturas vencidas ANTES de ativar a regra "✅ Pago a
     fatura" já eram liberadas sozinhas (regra antiga da v1.22.3). Para o
     histórico não ficar com um botão que não faz efeito, grava essas
     faturas como PAGAS — com a data do VENCIMENTO, porque o app sempre
     assumiu pagamento em dia (a mesma regra do Caixa). Faturas da
     ATIVAÇÃO em diante ficam de fora: essas precisam do toque de
     verdade. Roda uma única vez (flag `faturasAntigas`). */
  function marcaFaturasAntigas() {
    const desde = String(db && db.faturasPagasDesde ? db.faturasPagasDesde : "");
    if (!desde) return 0;
    if (!Array.isArray(db.faturasPagas)) db.faturasPagas = [];
    let n = 0;
    (db.cards || []).forEach(function (c) {
      if (!c || Store.cardKind(c) !== "credito") return;
      const diaDue = Math.min(Number(c.due) || 10, 28);
      /* 24 meses para trás: história de sobra e o array fica pequeno */
      for (let i = 1; i <= 24; i++) {
        const mk = Store.addMesesISO(desde.slice(0, 7) + "-01", -i).slice(0, 7);
        const p = mk.split("-");
        const vence = isoDia(Number(p[0]), Number(p[1]), diaDue);
        if (!(vence < desde)) continue; /* da ativação em diante: precisa do ✅ */
        if (Store.faturaPaga(c.id, mk)) continue;
        if (!Store.cardInvoice(c.id, mk).total) continue; /* sem fatura no mês */
        db.faturasPagas.push({ cardId: c.id, mk: mk, pago_em: vence });
        n++;
      }
    });
    return n;
  }

  const Store = {
    DEFAULT_CATS,

    init() {
      if (db) return db;
      /* quem está usando? (chave própria por usuário) */
      const sessaoAtual = readSession();
      dataKey =
        sessaoAtual && sessaoAtual.user_id
          ? KEY + "::" + sessaoAtual.user_id
          : KEY;
      pendCount = lerPend();   /* v1.11.1: a fila sobrevive ao fechar o app */
      try {
        const raw = localStorage.getItem(dataKey);
        db = raw ? JSON.parse(raw) : seed();
      } catch (e) {
        db = seed();
      }
      if (!db.categories) db.categories = DEFAULT_CATS.slice();
      if (!db.budgets || typeof db.budgets !== "object") db.budgets = {};
      if (!Array.isArray(db.recurrences)) db.recurrences = [];
      migrate();
      return db;
    },

    get data() {
      return Store.init();
    },

    uid() {
      return (
        Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
      );
    },

    save: persist,

    /* ---------- categorias ---------- */
    categories(kind) {
      const list = Store.data.categories;
      return kind ? list.filter((c) => c.kind === kind) : list;
    },
    cat(id) {
      return Store.data.categories.find((c) => c.id === id) || null;
    },
    addCategory(c) {
      const item = Object.assign({ id: "cat_" + Store.uid() }, c);
      Store.data.categories.push(item);
      persist();
      return item;
    },
    removeCategory(id) {
      const used = Store.data.transactions.some((t) => t.catId === id);
      if (used) return false;
      Store.data.categories = Store.data.categories.filter((c) => c.id !== id);
      persist();
      return true;
    },

    /* ---------- contas ---------- */
    accounts() {
      return Store.data.accounts;
    },
    account(id) {
      return Store.data.accounts.find((a) => a.id === id) || null;
    },
    addAccount(a) {
      const item = Object.assign(
        { id: "acc_" + Store.uid(), type: "bank", icon: "🏦", opening: 0 },
        a
      );
      Store.data.accounts.push(item);
      persist();
      return item;
    },
    updateAccount(id, patch) {
      const a = Store.account(id);
      if (!a) return null;
      delete patch.id;
      Object.assign(a, patch);
      persist();
      return a;
    },
    /* conta padrão (para lançamentos sem destino definido) */
    defaultAccId() {
      const list = Store.accounts();
      if (!list.length) return null;
      const banco = list.find((a) => a.type === "bank");
      return (banco || list[0]).id;
    },
    /* conta dona de um lançamento:
       1) o "Pago com" (accId)  2) a conta que paga o cartão  3) conta padrão */
    txAccId(t) {
      if (t.accId && Store.account(t.accId)) return t.accId;
      if (t.cardId) {
        const c = Store.card(t.cardId);
        if (c && c.accId && Store.account(c.accId)) return c.accId;
      }
      return Store.defaultAccId();
    },
    /* a conta tem movimentação (não pode ser apagada)? */
    accUsed(id) {
      return (
        Store.data.transactions.some((t) => Store.txAccId(t) === id) ||
        Store.data.transfers.some((tr) => tr.from === id || tr.to === id) ||
        Store.data.cards.some((c) => c.accId === id)
      );
    },
    removeAccount(id) {
      if (Store.accounts().length <= 1) return false;
      if (Store.accUsed(id)) return false;
      Store.data.accounts = Store.data.accounts.filter((a) => a.id !== id);
      persist();
      return true;
    },
    /* saldo inicial somado — é o "caixa de partida" do Painel */
    openingTotal() {
      return Store.accounts().reduce((s, a) => s + (a.opening || 0), 0);
    },
    /* saldo de uma conta ao fim do mês (mk): soma com o caixa total */
    accBalanceAt(accId, mk) {
      const a = Store.account(accId);
      if (!a) return 0;
      let s = a.opening || 0;
      Store.data.transactions.forEach((t) => {
        if (t.date.slice(0, 7) > mk) return;
        if (Store.txAccId(t) !== accId) return;
        if (t.type === "in") s += t.amount;
        else if (t.type === "out") s -= t.amount;
      });
      Store.data.transfers.forEach((tr) => {
        if (String(tr.date || "").slice(0, 7) > mk) return;
        if (tr.to === accId) s += tr.amount;
        if (tr.from === accId) s -= tr.amount;
      });
      return s;
    },
    accBalances(mk) {
      return Store.accounts().map((a) => ({ a: a, v: Store.accBalanceAt(a.id, mk) }));
    },
    /* transferência: NÃO é entrada nem saída — só muda de lugar */
    addTransfer(tr) {
      const item = Object.assign(
        { id: "tr_" + Store.uid(), date: new Date().toISOString().slice(0, 10), note: "" },
        tr
      );
      Store.data.transfers.push(item);
      persist();
      return item;
    },
    removeTransfer(id) {
      Store.data.transfers = Store.data.transfers.filter((t) => t.id !== id);
      persist();
    },
    lastTransfer() {
      const list = Store.data.transfers.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
      return list[0] || null;
    },

    /* ---------- cartões ---------- */
    cards() {
      return Store.data.cards;
    },
    card(id) {
      return Store.data.cards.find((c) => c.id === id) || null;
    },
    /* tipo do cartão — dados antigos não têm `kind`, então valem crédito */
    cardKind(c) {
      const k = c && c.kind;
      return k === "vale" || k === "emprestimo" ? k : "credito";
    },
    addCard(c) {
      const item = Object.assign(
        {
          id: "card_" + Store.uid(),
          kind: "credito", /* credito | vale (VR/VA) | emprestimo */
          name: "Cartão",
          final: "",
          limit: 0,
          closing: 1,
          due: 10,
          credito: 0,      /* crédito mensal do vale (VR/VA) */
          parcelas: 0,     /* empréstimo: total de parcelas */
          valorParcela: 0, /* empréstimo: valor de cada parcela */
          taxa: 0          /* empréstimo: % ao mês, só de registro */
        },
        c
      );
      Store.data.cards.push(item);
      persist();
      return item;
    },
    updateCard(id, patch) {
      const c = Store.card(id);
      if (!c) return null;
      Object.assign(c, patch);
      persist();
      return c;
    },
    removeCard(id) {
      const c = Store.card(id);
      /* para onde os lançamentos antigos passam a contar: a conta que
         pagava este cartão (senão o saldo delas mudaria sem motivo) */
      const alvo = c && c.accId && Store.account(c.accId) ? c.accId : Store.defaultAccId();
      Store.data.cards = Store.data.cards.filter((x) => x.id !== id);
      Store.data.transactions.forEach((t) => {
        if (t.cardId === id) {
          t.cardId = null;
          t.accId = alvo;
        }
      });
      persist();
    },

    /* ---------- transações ---------- */
    transactions() {
      return Store.data.transactions;
    },
    tx(id) {
      return Store.data.transactions.find((t) => t.id === id) || null;
    },
    addTx(t) {
      const item = Object.assign(
        {
          id: "tx_" + Store.uid(),
          type: "out",
          amount: 0,
          date: new Date().toISOString().slice(0, 10),
          catId: "out_outros",
          accId: null,
          cardId: null,
          note: "",
          group: null,
          /* conciliação com o extrato (v1.13.0): nasce sempre null, que
             é o mesmo que "ainda não conferido". Precisa vir aqui — sem
             isto o campo ficava undefined e o export não o trazia. */
          reconciledAt: null,
          /* data da compra (v1.14.0): preenchida só quando o lançamento cai
             na fatura de um cartão de crédito — `date` passa a ser o dia do
             vencimento e aqui fica guardado o dia em que a compra aconteceu. */
          boughtAt: null,
          createdAt: Date.now()
        },
        t
      );
      Store.data.transactions.push(item);
      persist();
      return item;
    },
    /* cria N parcelas vinculadas (mês a mês).
       start = número da primeira parcela a criar; total = total do contrato.
       Ex.: 12x com 3 já pagas → addInstallments(base, 9, 4, 12)
       cria da 4/12 até a 12/12, sem tocar nos meses já quitados.
       `valores` (opcional) = valor de cada parcela do contrato, da 1ª à
       última — usado quando o usuário digitou o VALOR TOTAL da compra. */
    addInstallments(base, n, start, total, valores) {
      const gid = "g_" + Store.uid();
      const ini = Math.max(1, Number(start) || 1);
      const fim = ini + Math.max(1, n) - 1;
      const tot = Number(total) >= fim ? Number(total) : fim;
      /* valor total do contrato (todas as parcelas) — serve para mostrar
         "total da compra" ao lado do valor da parcela */
      const valTotal = valores
        ? valores.reduce((s, v) => s + v, 0)
        : base.amount * tot;
      const [y, m] = base.date.slice(0, 7).split("-").map(Number);
      const created = [];
      for (let i = 0; i < n; i++) {
        const dt = new Date(y, m - 1 + i, Number(base.date.slice(8, 10)) || 1);
        const iso = dt.toISOString().slice(0, 10);
        const num = ini + i;
        const valor =
          valores && typeof valores[num - 1] === "number"
            ? valores[num - 1]
            : base.amount;
        created.push(
          Store.addTx(
            Object.assign({}, base, {
              amount: valor,
              date: iso,
              group: { gid, n: num, total: tot, val: valTotal }
            })
          )
        );
      }
      return created;
    },
    /* mesma regra dos lançamentos, para gasto de terceiro no cartão:
       cria uma registro por mês, vinculados pelo mesmo grupo */
    addThirdInstallments(base, n, start, total, valores) {
      const gid = "g_" + Store.uid();
      const ini = Math.max(1, Number(start) || 1);
      const fim = ini + Math.max(1, n) - 1;
      const tot = Number(total) >= fim ? Number(total) : fim;
      const valTotal = valores
        ? valores.reduce((s, v) => s + v, 0)
        : base.amount * tot;
      const [y, m] = base.date.slice(0, 7).split("-").map(Number);
      const created = [];
      for (let i = 0; i < n; i++) {
        const dt = new Date(y, m - 1 + i, Number(base.date.slice(8, 10)) || 1);
        const iso = dt.toISOString().slice(0, 10);
        const num = ini + i;
        const valor =
          valores && typeof valores[num - 1] === "number"
            ? valores[num - 1]
            : base.amount;
        created.push(
          Store.addThird(
            Object.assign({}, base, {
              amount: valor,
              date: iso,
              group: { gid, n: num, total: tot, val: valTotal }
            })
          )
        );
      }
      return created;
    },
    /* valor total do contrato: soma de todas as parcelas (não só as criadas).
       Grupos antigos, sem "val", usam parcela × número de parcelas. */
    groupTotal(t) {
      if (!t) return 0;
      if (!t.group) return t.amount || 0;
      if (typeof t.group.val === "number") return t.group.val;
      return (t.group.total || 1) * (t.amount || 0);
    },
    updateTx(id, patch) {
      const t = Store.tx(id);
      if (!t) return null;
      delete patch.id;
      Object.assign(t, patch);
      persist();
      return t;
    },
    removeTx(id) {
      Store.data.transactions = Store.data.transactions.filter(
        (t) => t.id !== id
      );
      persist();
    },
    removeTxGroup(gid) {
      Store.data.transactions = Store.data.transactions.filter(
        (t) => !(t.group && t.group.gid === gid)
      );
      persist();
    },
    /* desfazer: recoloca o registro exatamente como estava */
    restoreTx(t) {
      if (!t || Store.tx(t.id)) return;
      Store.data.transactions.push(t);
      persist();
    },
    /* todas as parcelas de uma compra (apagar a compra inteira) */
    txGroup(gid) {
      return Store.data.transactions.filter((t) => t.group && t.group.gid === gid);
    },

    /* ---------- conciliação com o extrato (v1.13.0) ----------
       O usuário abre o extrato do banco ao lado e vai marcando, um por
       um, o que já bateu. O marcado guarda o DIA da conferência
       (reconciledAt) — assim dá para saber o que foi conferido e quando,
       e lançamento novo entra automaticamente como "não conferido".
       Não muda valor, categoria nem conta de ninguém: é só um ✔. */
    toggleReconcile(id, conferido) {
      /* v1.32.0: serve para LANÇAMENTO e para GASTO DE TERCEIRO — o ✔ da
         fatura do cartão é o mesmo do "Conferir com o extrato" */
      const t = Store.tx(id) || Store.thirdItem(id);
      if (!t) return null;
      const marcar = conferido === undefined ? !t.reconciledAt : !!conferido;
      t.reconciledAt = marcar ? new Date().toISOString().slice(0, 10) : null;
      persist();
      return t;
    },
    /* marca (ou desmarca) todos os lançamentos de um mês de uma vez */
    reconcileAll(mk, conferido) {
      const dia = new Date().toISOString().slice(0, 10);
      const marcar = conferido !== false;
      let n = 0;
      Store.txOfMonth(mk).forEach((t) => {
        const novo = marcar ? dia : null;
        if (t.reconciledAt !== novo) { t.reconciledAt = novo; n++; }
      });
      if (n) persist();
      return n;
    },
    /* "12 de 18 conferidos" — o contador que aparece no topo */
    reconcileStats(mk) {
      const lista = Store.txOfMonth(mk);
      const ok = lista.filter((t) => t.reconciledAt).length;
      return { total: lista.length, ok: ok, falta: lista.length - ok };
    },

    /* ---------- v1.32.0 — conferência da FATURA de UM cartão ----------
       Junta os MEUS lançamentos do cartão com os GASTOS DE TERCEIROS
       (que NÃO viram lançamento), sem contar nada em dobro: terceiro com
       `splitOf` tem lançamento gêmeo (conta dividida) e terceiro com
       `gastoId` cujo lançamento tenha o MESMO gastoId também já está
       na lista (adoção/espelho). */
    gastosDoCartao(cardId, mk) {
      const txs = Store.txOfMonth(mk).filter((t) => t && t.cardId === cardId);
      /* elos: TODO lançamento (qualquer mês) apontando para um gasto —
         o par pode ter caído em outra fatura e ainda assim duplicar */
      const gastosTx = {};
      Store.data.transactions.forEach((t) => {
        if (t && t.gastoId) gastosTx[t.gastoId] = 1;
      });
      const terceiros = Store.data.third.filter(function (t) {
        if (!t || t.cardId !== cardId) return false;
        if (String(t.date || "").slice(0, 7) !== mk) return false;
        if (t.splitOf) return false;
        if (t.gastoId && gastosTx[t.gastoId]) return false;
        return true;
      });
      return { txs: txs, terceiros: terceiros };
    },
    /* "8 de 12 conferidos" de UM cartão */
    reconcileStatsCard(cardId, mk) {
      const g = Store.gastosDoCartao(cardId, mk);
      const ok =
        g.txs.filter((t) => t.reconciledAt).length +
        g.terceiros.filter((t) => t.reconciledAt).length;
      const total = g.txs.length + g.terceiros.length;
      return { total: total, ok: ok, falta: total - ok };
    },
    /* marca/desmarca TODOS os itens de UM cartão (só ele) */
    reconcileCard(cardId, mk, conferido) {
      const dia = new Date().toISOString().slice(0, 10);
      const marcar = conferido !== false;
      const g = Store.gastosDoCartao(cardId, mk);
      let n = 0;
      g.txs.concat(g.terceiros).forEach((t) => {
        const novo = marcar ? dia : null;
        if (t.reconciledAt !== novo) {
          t.reconciledAt = novo;
          n++;
        }
      });
      if (n) persist();
      return n;
    },
    /* total digitado da fatura REAL (centavos) — 0 = ainda não digitou */
    faturaCheck(cardId, mk) {
      const d = Store.init();
      return Number((d.faturasCheck || {})[cardId + "|" + mk]) || 0;
    },
    setFaturaCheck(cardId, mk, cents) {
      const d = Store.init();
      if (!d.faturasCheck || typeof d.faturasCheck !== "object")
        d.faturasCheck = {};
      const k = cardId + "|" + mk;
      const v = Math.round(cents || 0);
      if (v > 0) d.faturasCheck[k] = v;
      else delete d.faturasCheck[k];
      persist();
      return v;
    },

    /* ---------- terceiros (gasto no MEU cartão) ---------- */
    third() {
      return Store.data.third;
    },
    thirdItem(id) {
      return Store.data.third.find((t) => t.id === id) || null;
    },
    addThird(t) {
      const item = Object.assign(
        {
          id: "td_" + Store.uid(),
          person: "",
          amount: 0,
          date: new Date().toISOString().slice(0, 10),
          cardId: null,
          note: "",
          status: "open",
          paidAt: null,
          /* v1.29.0 — pagamento parcial */
          recebido: 0,
          pagamentos: [],
          /* data da compra (v1.14.0) — mesma regra dos lançamentos */
          boughtAt: null,
          createdAt: Date.now()
        },
        t
      );
      Store.data.third.push(item);
      persist();
      return item;
    },
    updateThird(id, patch) {
      const t = Store.thirdItem(id);
      if (!t) return null;
      Object.assign(t, patch);
      persist();
      return t;
    },
    /* ---------- v1.29.0 — PAGAMENTO PARCIAL --------------------------
       A dívida continua ABERTA até o total entrar. `recebido` é o que já
       pagou (centavos) e `pagamentos` é o histórico. Quem marcou ✓ na
       mão continua "pago" mesmo sem registro — o STATUS manda; e o
       `recebido` só fecha a conta sozinho quando bate com o valor. */
    thirdFalta(t) {
      if (!t) return 0;
      if (t.status === "paid") return 0;
      const valor = Math.round(Number(t.amount) || 0);
      const rec = Math.round(Number(t.recebido) || 0);
      return Math.max(0, valor - rec);
    },
    thirdPago(t) {
      if (!t) return 0;
      const valor = Math.round(Number(t.amount) || 0);
      if (t.status === "paid") return valor;
      return Math.min(Math.max(0, Math.round(Number(t.recebido) || 0)), valor);
    },
    /* registra um pagamento parcial (centavos) — fecha sozinho no total */
    registrarPagamento(id, valor, data) {
      const t = Store.thirdItem(id);
      if (!t) return null;
      const v = Math.round(Number(valor) || 0);
      if (v <= 0) return null;
      const total = Math.round(Number(t.amount) || 0);
      const antes = Math.round(Number(t.recebido) || 0);
      const rec = Math.min(antes + v, total); /* não passa do devido */
      const pag = Array.isArray(t.pagamentos) ? t.pagamentos.slice() : [];
      pag.push({ data: data || dataLocal(), valor: rec - antes });
      const patch = { recebido: rec, pagamentos: pag };
      if (total > 0 && rec >= total) {
        patch.status = "paid";
        patch.paidAt = data || dataLocal();
      }
      Store.updateThird(id, patch);
      return Store.thirdItem(id);
    },
    /* desfazer um pagamento do histórico (volta para "aberto" se faltar) */
    removerPagamento(id, idx) {
      const t = Store.thirdItem(id);
      if (!t || !Array.isArray(t.pagamentos) || !t.pagamentos[idx]) return null;
      const pag = t.pagamentos.slice();
      const rem = pag.splice(idx, 1)[0];
      const antes = Math.round(Number(t.recebido) || 0);
      const rec = Math.max(0, antes - (Math.round(Number(rem.valor) || 0)));
      const patch = { recebido: rec, pagamentos: pag };
      if (rec < Math.round(Number(t.amount) || 0) && t.status === "paid") {
        patch.status = "open";
        patch.paidAt = null;
      }
      Store.updateThird(id, patch);
      return rem;
    },
    removeThird(id) {
      Store.data.third = Store.data.third.filter((t) => t.id !== id);
      persist();
    },
    /* desfazer: recoloca o registro de terceiro como estava */
    restoreThird(t) {
      if (!t || Store.thirdItem(t.id)) return;
      Store.data.third.push(t);
      persist();
    },
    /* todas as parcelas de uma compra de terceiro */
    thirdGroup(gid) {
      return Store.data.third.filter((t) => t.group && t.group.gid === gid);
    },
    removeThirdGroup(gid) {
      Store.data.third = Store.data.third.filter(
        (t) => !(t.group && t.group.gid === gid)
      );
      persist();
    },

    /* ---------- consultas / cálculos ---------- */
    txOfMonth(mk) {
      return Store.data.transactions.filter((t) => t.date.slice(0, 7) === mk);
    },
    sumIn(list) {
      return list
        .filter((t) => t.type === "in")
        .reduce((s, t) => s + t.amount, 0);
    },
    sumOut(list) {
      return list
        .filter((t) => t.type === "out")
        .reduce((s, t) => s + t.amount, 0);
    },
    /* ---- data da compra (v1.14.0) -------------------------------------
       Compra no cartão de crédito gera parcelas datadas no VENCIMENTO da
       fatura — aí `date` deixa de ser o dia da compra. `boughtAt` guarda
       esse dia; quando não existe (registro antigo) a data da compra é a
       própria `date`, que era tudo o que o app sabia antes da v1.14.0. */
    dataCompra(item) {
      if (!item) return null;
      return typeof item.boughtAt === "string" && item.boughtAt
        ? item.boughtAt
        : item.date || null;
    },
    /* true quando a data da compra difere do vencimento da parcela — é o
       sinal de que vale a pena mostrar as duas na tela */
    compraDifere(item) {
      const c = Store.dataCompra(item);
      return !!(c && item && item.date && c !== item.date);
    },
    /* ---- ciclo da fatura (v1.9.2) -------------------------------------
       A compra entra na fatura que fecha no primeiro dia de fechamento
       IGUAL OU POSTERIOR a ela; o vencimento é o primeiro dia de
       vencimento DEPOIS desse fechamento. A 1ª parcela nasce no
       vencimento — é quando o dinheiro realmente sai da conta.
       Ex.: fecha 22, vence 12 · compra em 04/10 → fecha 22/10 · vence 12/11 */
    cicloFatura(cardId, iso) {
      const c = Store.card(cardId);
      if (!c) return null;
      /* vale não tem fatura e empréstimo não tem "compra" — sem ciclo */
      if (Store.cardKind(c) !== "credito") return null;
      const p = String(iso || "").split("-");
      if (p.length < 3) return null;
      const y = Number(p[0]), m = Number(p[1]), d = Number(p[2]);
      if (!y || !m || !d) return null;
      const compra = isoDia(y, m, d);
      let fecha = isoDia(y, m, c.closing || 1);
      if (fecha < compra) fecha = isoDia(y, m + 1, c.closing || 1);
      const fy = Number(fecha.slice(0, 4));
      const fm = Number(fecha.slice(5, 7));
      let vence = isoDia(fy, fm, c.due || 10);
      if (vence <= fecha) vence = isoDia(fy, fm + 1, c.due || 10);
      return { fecha: fecha, vence: vence };
    },
    /* soma N meses a uma data ISO, encurtando meses curtos */
    addMesesISO(iso, n) {
      const p = String(iso || "").split("-");
      if (p.length < 3) return iso;
      return isoDia(Number(p[0]), Number(p[1]) + (Number(n) || 0), Number(p[2]));
    },
    /* fatura do cartão no mês = minhas compras + compras de terceiros
       (o banco cobra tudo, independentemente de quem gastou) */
    cardInvoice(cardId, mk) {
      const mine = Store.txOfMonth(mk)
        .filter((t) => t.cardId === cardId && t.type === "out")
        .reduce((s, t) => s + t.amount, 0);
      const others = Store.data.third
        .filter((t) => t.cardId === cardId && t.date.slice(0, 7) === mk)
        .reduce((s, t) => s + t.amount, 0);
      return { total: mine + others, mine, others };
    },
    /* parcelas que ainda vão cair (a partir do mês atual) — minhas e as de
       terceiros, porque o banco cobra tudo */
    cardFuture(cardId, fromMk) {
      const mine = Store.data.transactions
        .filter(
          (t) =>
            t.cardId === cardId &&
            t.type === "out" &&
            t.date.slice(0, 7) >= fromMk
        )
        .reduce((s, t) => s + t.amount, 0);
      const others = Store.data.third
        .filter((t) => t.cardId === cardId && t.date.slice(0, 7) >= fromMk)
        .reduce((s, t) => s + t.amount, 0);
      return mine + others;
    },
    /* QUANTO DO LIMITE ESTÁ USADO (v1.28.0 — "Pago a fatura"):
       · fatura que VENCEU ANTES de ativar a regra → fora (continua
         liberando sozinho — nada trava, nada despenca);
       · da ativação em diante → conta ATÉ ser marcada como paga (botão
         ✅ na folha do cartão);
       · marcada como paga → sai do cálculo e o limite volta.
       A chave é o mês de VENCIMENTO (o mesmo rótulo "Fatura de {mês}"
       da folha — v1.14.0), porque `t.date` das compras de cartão é o
       próprio vencimento (regra da fatura). */
    cardUsed(cardId) {
      const desde = String(db.faturasPagasDesde || "").slice(0, 10);
      const pagas = {};
      (db.faturasPagas || []).forEach(function (f) {
        if (f && f.cardId === cardId) pagas[f.mk] = true;
      });
      const conta = function (t) {
        const data = String(t.date || "");
        if (desde && data < desde) return false; /* fatura antiga: liberada */
        return !pagas[data.slice(0, 7)];
      };
      const mine = Store.data.transactions
        .filter((t) => t.cardId === cardId && t.type === "out" && conta(t))
        .reduce((s, t) => s + t.amount, 0);
      const others = Store.data.third
        .filter((t) => t.cardId === cardId && conta(t))
        .reduce((s, t) => s + t.amount, 0);
      return mine + others;
    },
    /* v1.28.0 — a fatura deste mês está marcada como paga? */
    faturaPaga(cardId, mk) {
      return (db.faturasPagas || []).some(
        (f) => f && f.cardId === cardId && f.mk === mk
      );
    },
    /* v1.28.0 — marca/desmarca a fatura de um mês (e o limite acompanha) */
    marcarFatura(cardId, mk, pago) {
      if (!cardId || !mk) return false;
      const l = (db.faturasPagas || []).filter(
        (f) => !(f && f.cardId === cardId && f.mk === mk)
      );
      if (pago)
        l.push({
          cardId: cardId,
          mk: mk,
          pago_em: new Date().toISOString().slice(0, 10)
        });
      db.faturasPagas = l;
      persist(); /* grava + agenda o envio (a nuvem leva junto) */
      return true;
    },
    /* v1.28.1 — varredura das faturas anteriores à ativação (roda sozinha
       na migração; exposta para reprocessar) */
    faturasAntigas() {
      const n = marcaFaturasAntigas();
      db.faturasAntigas = true;
      persist();
      return n;
    },
    /* ---------- VALE (VR/VA) --------------------------------------------
       crédito que a empresa deposita no mês, o que já foi usado (minhas
       compras + de terceiros) e o que já foi lançado como ↑ Entrada pelo
       botão "📥 Lançar crédito do mês". */
    valeSaldo(cardId, mk) {
      const c = Store.card(cardId);
      if (!c) return null;
      const credito = Math.max(0, Number(c.credito) || 0);
      const usado = Store.cardInvoice(cardId, mk).total;
      const lancado = Store.data.transactions
        .filter(
          (t) => t.cardId === cardId && t.type === "in" && t.date.slice(0, 7) === mk
        )
        .reduce((s, t) => s + t.amount, 0);
      return {
        credito,
        usado,
        lancado,
        saldo: credito - usado,
        pct: credito > 0 ? Math.min(100, Math.round((usado / credito) * 100)) : 0
      };
    },
    /* ---------- EMPRÉSTIMO / FINANCIAMENTO ------------------------------
       total a pagar = parcelas × valor; falta = parcelas com data de hoje
       em diante (as que ainda vão vencer); pago = o resto — assim um
       financiamento antigo já dá progresso sozinho, sem campo "paguei". */
    emprestimoInfo(cardId) {
      const c = Store.card(cardId);
      if (!c) return null;
      const n = Math.max(1, Number(c.parcelas) || 1);
      const valor = Math.max(0, Number(c.valorParcela) || 0);
      const total = valor * n;
      const hoje = new Date().toISOString().slice(0, 10);
      const restantes = Store.data.transactions
        .filter((t) => t.cardId === cardId && t.type === "out" && t.date >= hoje)
        .sort((a, b) => a.date.localeCompare(b.date));
      const falta = restantes.reduce((s, t) => s + t.amount, 0);
      const criadas = Store.data.transactions.filter(
        (t) => t.cardId === cardId && t.type === "out"
      ).length;
      return {
        parcelas: n,
        valorParcela: valor,
        taxa: Math.max(0, Number(c.taxa) || 0),
        total,
        falta,
        pago: Math.max(0, total - falta),
        restam: restantes.length,
        criadas,
        pct: total > 0 ? Math.min(100, Math.round(((total - falta) / total) * 100)) : 0,
        proxima: restantes[0] || null
      };
    },
    /* o que os outros me devem (v1.16.0: registos "💸 devo" — o que EU devo
       a alguém — ficam DE FORA, senão a dívida alheia virava dinheiro meu).
       v1.29.0: soma o que FALTA (valor − já pagou) */
    thirdOpenSum() {
      return Store.data.third
        .filter((t) => t && t.status === "open" && t.dir !== "devo")
        .reduce((s, t) => s + Store.thirdFalta(t), 0);
    },
    /* o que EU devo (contas divididas recebidas) — aberto, todos os meses */
    devoOpenSum() {
      return Store.data.third
        .filter((t) => t && t.status === "open" && t.dir === "devo")
        .reduce((s, t) => s + Store.thirdFalta(t), 0);
    },
    /* v1.29.0 — quanto JÁ entrou (pago cheio + parciais), por direção:
       `devo` = o que eu paguei · sem = o que devolveram para mim */
    thirdPagoSum(devo) {
      return Store.data.third
        .filter((t) => t && (t.dir === "devo" ? !!devo : !devo))
        .reduce((s, t) => s + Store.thirdPago(t), 0);
    },

    /* ---------- CAIXA: saldo acumulado mês a mês ---------- */
    settings() {
      const d = Store.init();
      if (!d.settings) d.settings = { initialBalance: 0 };
      return d.settings;
    },
    setSetting(key, value) {
      Store.settings()[key] = value;
      persist();
    },
    /* saldo que o mês fechou (entradas - saídas do próprio mês) */
    balanceOf(mk) {
      const l = Store.txOfMonth(mk);
      return Store.sumIn(l) - Store.sumOut(l);
    },
    /* o que "veio" do mês anterior: saldo inicial (somado das contas) + histórico */
    balanceBefore(mk) {
      const inicial = Store.openingTotal();
      const historico = Store.data.transactions
        .filter((t) => t.date.slice(0, 7) < mk)
        .reduce((s, t) => s + (t.type === "in" ? t.amount : -t.amount), 0);
      return inicial + historico;
    },
    /* caixa em mãos ao fim do mês (saldo anterior + mês) */
    cashAt(mk) {
      return Store.balanceBefore(mk) + Store.balanceOf(mk);
    },
    /* ---------- v1.24.0: DISPONÍVEL × RESERVA -------------------------
       O cofrinho/poupança marcado como 🛡️ Reserva é dinheiro de
       EMERGÊNCIA: fica fora do "Disponível" (o que dá para gastar).
       Soma POR CONTA (assim transferência conta certo: saiu do banco,
       entrou no cofrinho). As duas somam o Caixa de sempre. */
    caixaReserva(mk) {
      return Store.accounts()
        .filter((a) => a && a.reserva)
        .reduce((s, a) => s + Store.accBalanceAt(a.id, mk), 0);
    },
    caixaDisponivel(mk) {
      return Store.accounts()
        .filter((a) => a && !a.reserva)
        .reduce((s, a) => s + Store.accBalanceAt(a.id, mk), 0);
    },
    /* gasto do mês já descontando o que é de terceiro
       (lançamentos feitos por terceiros entram em out_terceiros) */
    monthOutReal(mk) {
      return Store.sumOut(Store.txOfMonth(mk));
    },
    /* v1.30.0 — média MENSAL de entradas, saídas e sobra nos últimos3
       meses (inclui o mês atual). É a base da 📊 Compatibilidade e do
       🧭 simulador de compra — fonte única para as duas telas. */
    medias3(mk) {
      let inc = 0,
        out = 0;
      for (let i = 0; i < 3; i++) {
        const k = Store.addMesesISO(mk + "-01", -i).slice(0, 7);
        const l = Store.txOfMonth(k);
        inc += Store.sumIn(l);
        out += Store.sumOut(l);
      }
      return {
        inc: Math.round(inc / 3),
        out: Math.round(out / 3),
        sobra: Math.round((inc - out) / 3)
      };
    },
    /* v1.31.0 — MÉTRICA DE GASTO FUTURO ------------------------------
       "Livre": média das saídas dos últimos3 meses que NÃO são parcela
       (t.group) nem conta fixa (t.rec) — o que a pessoa gasta por livre
       vontade. O que já está combinado entra APARTE, com valor EXATO. */
    mediaVariavel3(mk) {
      let soma = 0;
      for (let i = 0; i < 3; i++) {
        const k = Store.addMesesISO(mk + "-01", -i).slice(0, 7);
        soma += Store.txOfMonth(k)
          .filter((t) => t && t.type === "out" && !t.group && !t.rec)
          .reduce((s, t) => s + t.amount, 0);
      }
      return Math.round(soma / 3);
    },
    /* o que JÁ SABE que vai sair no mês M:
       · 🔁 contas fixas ativas desse mês — lançadas ou não (as lançadas
         já estão nos lançamentos e por isso ficam de fora do "livre");
       · parcelas/faturas lançadas com data DEPOIS de hoje que não sejam
         conta fixa (assim nada conta em dobro) */
    compromissosDoMes(mk) {
      const hoje = dataLocal();
      let soma = 0;
      Store.recurrences().forEach(function (rec) {
        if (!rec || rec.active === false || !(rec.amount > 0)) return;
        if ((rec.type || "out") !== "out") return;
        if (String(rec.start || "0000-00") > mk) return; /* ainda não começa */
        soma += rec.amount;
      });
      soma += Store.txOfMonth(mk)
        .filter((t) => t && t.type === "out" && !t.rec && String(t.date || "") > hoje)
        .reduce((s, t) => s + t.amount, 0);
      return soma;
    },
    /* gasto previsto do mês M = o combinado (exato) + o livre estimado */
    gastoPrevisto(mk, livre) {
      return Store.compromissosDoMes(mk) + Math.max(0, Math.round(livre || 0));
    },

    /* ---------- ORÇAMENTO (limite por categoria no mês) ---------- */
    budgets() {
      const d = Store.init();
      if (!d.budgets || typeof d.budgets !== "object") d.budgets = {};
      return d.budgets;
    },
    setBudgets(map) {
      Store.budgets();
      Store.data.budgets = map || {};
      persist();
    },
    /* quanto já foi gasto no mês (saídas) */
    spentInMonth(mk, catId) {
      return Store.txOfMonth(mk)
        .filter((t) => t.type === "out" && (!catId || t.catId === catId))
        .reduce((s, t) => s + t.amount, 0);
    },
    /* situação dos limites num mês: [{catId, limite, gasto, pct, estourou}] */
    budgetStatus(mk) {
      const b = Store.budgets();
      return Object.keys(b)
        .filter((id) => b[id] > 0)
        .map((id) => {
          const limite = b[id];
          const gasto = Store.spentInMonth(mk, id);
          return {
            catId: id,
            limite,
            gasto,
            pct: Math.max(0, Math.min(100, Math.round((gasto / limite) * 100))),
            faltou: limite - gasto,
            estourou: gasto > limite
          };
        })
        .sort((a, c) => c.gasto / c.limite - a.gasto / a.limite);
    },

    /* ---------- CONTAS FIXAS (recorrências) ---------- */
    recurrences() {
      const d = Store.init();
      if (!Array.isArray(d.recurrences)) d.recurrences = [];
      return d.recurrences;
    },
    rec(id) {
      return Store.recurrences().find((r) => r.id === id) || null;
    },
    addRec(o) {
      const item = Object.assign(
        {
          id: "rec_" + Store.uid(),
          type: "out",
          amount: 0,
          day: 1,
          catId: "out_outros",
          note: "",
          cardId: null,
          accId: null,
          start: new Date().toISOString().slice(0, 7),
          active: true
        },
        o
      );
      Store.recurrences().push(item);
      persist();
      return item;
    },
    removeRec(id) {
      const l = Store.recurrences();
      const i = l.findIndex((r) => r.id === id);
      if (i > -1) l.splice(i, 1);
      persist();
    },
    /* cria sozinho os lançamentos das contas fixas até a data informada.
       Só gera o mês atual quando o dia já chegou — nada de data futura. */
    syncRecs(iso) {
      const hoje = iso || new Date().toISOString().slice(0, 10);
      const mkAtual = hoje.slice(0, 7);
      const criados = [];
      Store.recurrences().forEach((rec) => {
        if (rec.active === false || !(rec.amount > 0)) return;
        const inicio = rec.start || mkAtual;
        if (inicio > mkAtual) return;
        let mk = inicio;
        let guarda = 0;
        while (mk <= mkAtual && guarda++ < 120) {
          const p = mk.split("-").map(Number);
          const diasNoMes = new Date(p[0], p[1], 0).getDate();
          const dia = Math.min(Number(rec.day) || 1, diasNoMes);
          const data = mk + "-" + String(dia).padStart(2, "0");
          const devido = mk < mkAtual || data <= hoje;
          const jaTem = Store.data.transactions.some(
            (t) => t.rec === rec.id && t.date.slice(0, 7) === mk
          );
          if (devido && !jaTem) {
            criados.push(
              Store.addTx({
                type: rec.type || "out",
                amount: rec.amount,
                date: data,
                catId: rec.catId,
                note: rec.note,
                cardId: rec.cardId || null,
                accId: rec.accId || null,
                rec: rec.id
              })
            );
          }
          const nm = p[1] === 12 ? 1 : p[1] + 1;
          const ny = p[1] === 12 ? p[0] + 1 : p[0];
          mk = ny + "-" + String(nm).padStart(2, "0");
        }
      });
      return criados;
    },

    /* ---------- BLOQUEIO (PIN) ---------- */
    pinAtivo() {
      return !!Store.settings().pin;
    },
    async hashPin(pin) {
      const txt = "fin-pin:" + String(pin);
      if (self.crypto && crypto.subtle && crypto.subtle.digest) {
        try {
          const h = await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(txt)
          );
          return Array.from(new Uint8Array(h))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
        } catch (e) {
          /* cai no fallback */
        }
      }
      /* fallback simples onde não existe crypto.subtle */
      let h = 5381;
      for (let i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) >>> 0;
      return "fb" + h.toString(16);
    },
    async setPin(pin) {
      const s = Store.settings();
      s.pin = await Store.hashPin(pin);
      s.pinLen = String(pin).length;
      persist();
    },
    async checkPin(pin) {
      const s = Store.settings();
      if (!s.pin) return true;
      return (await Store.hashPin(pin)) === s.pin;
    },
    clearPin() {
      const s = Store.settings();
      delete s.pin;
      delete s.pinLen;
      delete s.cred;
      persist();
    },

    /* ---------- backup ---------- */
    /* resumo do que existe hoje (para mostrar antes de exportar/importar) */
    stats() {
      const d = Store.init();
      return {
        tx: (d.transactions || []).length,
        cards: (d.cards || []).length,
        third: (d.third || []).length,
        recs: (d.recurrences || []).length,
        accs: (d.accounts || []).length,
        trf: (d.transfers || []).length
      };
    },
    markBackup() {
      Store.settings().lastBackup = new Date().toISOString();
      persist();
    },
    exportJSON() {
      return JSON.stringify(db, null, 2);
    },
    importJSON(text) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        throw new Error("Arquivo inválido — não é um backup .json");
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("Arquivo inválido");
      if (!Array.isArray(parsed.transactions))
        throw new Error("Não parece um backup deste app");
      if (!Array.isArray(parsed.cards)) parsed.cards = [];
      if (!Array.isArray(parsed.third)) parsed.third = [];
      if (!Array.isArray(parsed.categories)) parsed.categories = DEFAULT_CATS.slice();
      if (!parsed.settings || typeof parsed.settings !== "object") parsed.settings = { initialBalance: 0 };
      if (typeof parsed.settings.initialBalance !== "number") parsed.settings.initialBalance = 0;
      if (!parsed.budgets || typeof parsed.budgets !== "object" || Array.isArray(parsed.budgets))
        parsed.budgets = {};
      if (!Array.isArray(parsed.recurrences)) parsed.recurrences = [];
      db = parsed;
      migrate();
      persist();
      return {
        tx: db.transactions.length,
        cards: db.cards.length,
        third: db.third.length,
        accs: db.accounts.length
      };
    },
    reset() {
      db = seed();
      persist();
    }
  };

  /* =====================================================================
     v1.17.0 — VÍNCULO / CARTÃO COMPARTILHADO (duas contas, um convite)
     Os vínculos ficam numa CHAVE PRÓPRIA por usuário (fora do backup —
     é dado de OUTRA pessoa) e a fonte da verdade é a tabela `pares` no
     Supabase: o que está aqui é só cópia para mostrar sem internet.
     ===================================================================== */
  function paresKey() {
    const s = readSession();
    return "fin_pares_v1::" + (s && s.user_id ? s.user_id : "anon");
  }
  function lerPares() {
    try {
      const l = JSON.parse(localStorage.getItem(paresKey()) || "[]");
      return Array.isArray(l) ? l : [];
    } catch (e) {
      return [];
    }
  }
  function gravarPares(lista) {
    try {
      localStorage.setItem(paresKey(), JSON.stringify(lista || []));
    } catch (e) {}
  }
  /* código de 6 letras/números SEM 0/O e 1/I — dá pra digitar lendo WhatsApp */
  function codigoConvite() {
    const alf = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let c = "";
    for (let i = 0; i < 6; i++) c += alf.charAt(Math.floor(Math.random() * alf.length));
    return c;
  }
  function guardarPar(row) {
    if (!row || !row.id) return;
    const l = lerPares();
    const i = l.findIndex((p) => p && p.id === row.id);
    if (i >= 0) l[i] = row;
    else l.push(row);
    gravarPares(l);
  }
  /* v1.19: espelho local das linhas de `gastos_par` — o servidor manda,
     este cache é só pra renderizar rápido (e funcionar offline na leitura) */
  function gastosKey() {
    const s = readSession();
    return "fin_gastos_v1::" + (s && s.user_id ? s.user_id : "anon");
  }
  function lerGastos() {
    try {
      const l = JSON.parse(localStorage.getItem(gastosKey()) || "[]");
      return Array.isArray(l) ? l : [];
    } catch (e) {
      return [];
    }
  }
  function gravarGastos(lista) {
    try {
      localStorage.setItem(gastosKey(), JSON.stringify(lista || []));
    } catch (e) {}
  }
  /* ===================== v1.23.0: pedidos da aba 🛵 ====================
     O pedido é um LANÇAMENTO normal (categoria iFood) no aparelho de quem
     criou; estas linhas são o que viaja para o outro celular ver/editar/
     excluir — mesmo desenho de gastos_par (cache local + empurrão + espelho). */
  function pedidosKey() {
    const s = readSession();
    return "fin_pedidos_v1::" + (s && s.user_id ? s.user_id : "anon");
  }
  function lerPedidos() {
    try {
      const l = JSON.parse(localStorage.getItem(pedidosKey()) || "[]");
      return Array.isArray(l) ? l : [];
    } catch (e) {
      return [];
    }
  }
  function gravarPedidos(lista) {
    try {
      localStorage.setItem(pedidosKey(), JSON.stringify(lista || []));
    } catch (e) {}
  }
  function uuidPedido() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  /* o lançamento é um pedido da aba 🛵 iFood? */
  function ehPedido(t) {
    return !!(t && t.type === "out" && t.catId === "out_ifood");
  }
  /* id gerado AQUI de propósito: o mesmo id em reenvio não duplica a linha */
  function uuidGasto() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  /* v1.18: a projeção do cartão mudou? Compara CAMPO A CAMPO — o JSON do
     banco pode vir com outra ordem de chaves e o `atualizado_em` muda a
     cada gravação (senão empurraria em toda abertura, à toa). */
  function mesmoCartao(a, b) {
    a = a || null;
    b = b || null;
    if (!a && !b) return true;
    if (!a || !b) return false;
    const campos = [
      "id", "nome", "final", "cor",
      "limite", "usado", "disponivel", "pct", "fecha", "vence"
    ];
    return campos.every((k) => a[k] === b[k]);
  }
  /* v1.19: agora são VÁRIOS cartões — lista inteira campo a campo */
  function mesmaLista(a, b) {
    a = Array.isArray(a) ? a : [];
    b = Array.isArray(b) ? b : [];
    if (a.length !== b.length) return false;
    return a.every((x, i) => mesmoCartao(x, b[i]));
  }
  /* diferença em dias entre duas datas "aaaa-mm-dd" (adoção de gastos) */
  function diasEntre(a, b) {
    if (!a || !b) return 9999;
    return Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86400000));
  }
  function semAcento(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }
  /* o SQL da v1.19 ainda não rodou? (PostgREST: PGRST204 / 400 dizendo
     que a coluna cartao_id não existe) */
  function semColunaCartao(e) {
    return (
      !!e &&
      (e.status === 400 || /PGRST204/.test(String(e.code || ""))) &&
      /cartao_id/.test(String(e.message || ""))
    );
  }
  /* PATCH de um gasto; se o SQL da v1.19 não rodou (coluna cartao_id
     ausente), repete SEM ela em vez de falhar. */
  async function patchGasto(id, patch) {
    const url = "/rest/v1/gastos_par?id=eq." + encodeURIComponent(id);
    try {
      return await supa(url, { method: "PATCH", body: JSON.stringify(patch) });
    } catch (e) {
      if (patch.cartao_id === undefined || !semColunaCartao(e)) throw e;
      const sem = Object.assign({}, patch);
      delete sem.cartao_id;
      return await supa(url, { method: "PATCH", body: JSON.stringify(sem) });
    }
  }
  /* trava da varredura automática (v1.20): dois puxares seguidos não
     podem criar o mesmo gasto em paralelo */
  let varreduraGastos = false;

  /* ===================== v1.22: auxiliares ========================== */
  /* como EU chamo a outra pessoa neste vínculo */
  function nomeParLocal(p) {
    if (!p) return "";
    const s = readSession();
    const souD = !!(s && p.dono === s.user_id);
    return String((souD ? p.nome_parceiro : p.nome_dono) || "").trim();
  }
  /* o nome bate com a pessoa do vínculo? ("Ana" e "Ana Souza" valem) */
  function batePessoa(a, b) {
    const x = semAcento(a);
    const y = semAcento(b);
    if (!x || !y) return false;
    return x.indexOf(y) >= 0 || y.indexOf(x) >= 0;
  }
  function uidAtual() {
    const s = readSession();
    return s ? s.user_id : null;
  }
  /* o cartão com este id é o cartão 🤝 neste aparelho? (dono: id direto;
     parceira: o cartão local marcado com `par` apontando pra projeção) */
  function cardEhPar(p, id) {
    if (!p || !id) return false;
    if (Store.par.souDono(p))
      return Store.par.cartoes(p).some((c) => c && c.id === id);
    const c = Store.card(id);
    return !!(c && c.par);
  }

  /* ---------- v1.29.0 — pagamento parcial na sincronia ----------------
     A nuvem manda, EXCETO para baixar um pagamento que eu registrei e
     ainda não consegui enviar: o histórico local (`pagamentos`) protege
     o total até o PATCH sair. */
  function aplicaRecebido(t, r) {
    const patch = {};
    const remoto = Math.max(0, Math.round(Number(r && r.recebido) || 0));
    const local = Math.round(Number(t.recebido) || 0);
    if (remoto === local) return patch;
    const meuHist = (Array.isArray(t.pagamentos) ? t.pagamentos : []).reduce(
      (s, x) => s + Math.round(Number(x && x.valor) || 0),
      0
    );
    if (remoto < local && meuHist > 0) return patch; /* protege o meu */
    patch.recebido = remoto;
    return patch;
  }
  /* fecha a conta? (status do servidor OU total batendo, com o patch
     aplicado por cima do registro local) */
  function pagoPeloRemoto(t, r, patch) {
    if (r && r.status === "paid") return true;
    const p = patch || {};
    const valor = Math.round(
      Number(p.amount !== undefined ? p.amount : t.amount) || 0
    );
    const rec = Math.round(
      Number(p.recebido !== undefined ? p.recebido : t.recebido) || 0
    );
    return valor > 0 && rec >= valor;
  }

  Store.par = {
    /* resumo do último espelho ("2 novo(s) · 1 adotado(s)") — só leitura */
    resumoEspelho: "",
    lista() {
      return lerPares();
    },
    /* vínculo já aceito (a UI trabalha com UM por vez) */
    ativo() {
      return lerPares().find((p) => p && p.parceiro) || null;
    },
    /* convite que EU criei e ainda ninguém aceitou */
    pendente() {
      return lerPares().find((p) => p && !p.parceiro) || null;
    },

    /* puxa os vínculos desta conta (roda ao abrir e ao voltar pro app) */
    async puxar() {
      const s = readSession();
      if (!s) return "no-session";
      const vivo = await sessaoViva();
      const linhas = await supa(
        "/rest/v1/pares?or=(dono.eq." +
          encodeURIComponent(vivo.user_id) +
          ",parceiro.eq." +
          encodeURIComponent(vivo.user_id) +
          ")&select=*&order=criado_em"
      );
      gravarPares(Array.isArray(linhas) ? linhas : []);
      /* v1.20: o cartão 🤝 passa a existir nos cartões DELA (local, sem
         rede) — antes da varredura de lançamentos logo abaixo. */
      try {
        Store.par.espelharCartoes();
      } catch (e) {}
      /* v1.19: baixa os gastos compartilhados e espelha no Terceiros ANTES
         de reenviar a projeção — assim o "usado" do cartão já sai com estes
         gastos. Falha aqui NÃO derruba a sincronização. */
      try {
        await Store.par.puxarGastos();
        const resumo = Store.par.espelharLocal();
        if (resumo) {
          const partes = [];
          if (resumo.criados) partes.push(resumo.criados + " novo(s)");
          if (resumo.adotados) partes.push(resumo.adotados + " adotado(s)");
          if (resumo.pagos) partes.push(resumo.pagos + " pago(s)");
          if (resumo.apagados) partes.push(resumo.apagados + " excluído(s)");
          Store.par.resumoEspelho = partes.join(" · ");
        } else {
          Store.par.resumoEspelho = "";
        }
        await Store.par.enviarGastos();
      } catch (e) {}
      /* v1.20: meus lançamentos no cartão 🤝 viram gasto SOZINHOS (varre a
         fila inteira em lote; no aparelho do dono é no-op). */
      try {
        await Store.par.enviarMeusGastos();
      } catch (e) {}
      /* v1.22: cada um na sua aba — gasto vira LANÇAMENTO na parceira e
         terceiro do dono (feito no cartão 🤝) vira gasto; roda antes do
         reenvio da projeção para o "usado" já sair certo. */
      const partes2 = [];
      try {
        const rl = Store.par.espelharLancamentos();
        if (rl) {
          if (rl.criados) partes2.push(rl.criados + " lançamento(s)");
          if (rl.ligados) partes2.push(rl.ligados + " ligado(s)");
          if (rl.atualizados) partes2.push(rl.atualizados + " atualizado(s)");
          if (rl.apagados) partes2.push(rl.apagados + " excluído(s)");
        }
      } catch (e) {}
      try {
        await Store.par.enviarMeusTerceiros();
      } catch (e) {}
      /* v1.22: conta dividida com a pessoa do vínculo chega sozinha */
      try {
        const divs = await Store.par.puxarDivisoes();
        const rd = Store.par.espelharDivisoes(divs);
        if (rd) {
          if (rd.criados) partes2.push(rd.criados + " dividida(s)");
          if (rd.ligados) partes2.push(rd.ligados + " vinculada(s)");
          if (rd.atualizados) partes2.push(rd.atualizados + " atualizada(s)");
          if (rd.apagados) partes2.push(rd.apagados + " removida(s)");
        }
      } catch (e) {}
      if (partes2.length)
        Store.par.resumoEspelho =
          (Store.par.resumoEspelho ? Store.par.resumoEspelho + " · " : "") +
          partes2.filter(Boolean).join(" · ");
      /* v1.23.0: pedidos da aba 🛵 iFood — empurra os meus e espelha os
         dela (mesmo ritmo do resto da sincronização) */
      try {
        await Store.pedidos.sincronizar();
      } catch (e) {}
      /* v1.18: se eu sou o dono e o cartão mudou desde a última vez,
         reempurra a projeção. Falha aqui NÃO derruba a sincronização. */
      try {
        await Store.par.reenviarCartao();
      } catch (e) {}
      return "ok";
    },

    /* cria o convite (eu sou o dono do cartão) */
    async criar(nomeParceiro) {
      const vivo = await sessaoViva();
      for (let tent = 1; tent <= 3; tent++) {
        try {
          const linhas = await supa("/rest/v1/pares", {
            method: "POST",
            headers: { Prefer: "return=representation" },
            body: JSON.stringify({
              dono: vivo.user_id,
              nome_parceiro: String(nomeParceiro || "").trim().slice(0, 40) || null,
              convite: codigoConvite()
            })
          });
          const row = linhas && linhas[0];
          if (!row) throw new Error("Não deu para criar o convite");
          guardarPar(row);
          return row;
        } catch (e) {
          /* 409 = esse código já existe em outra conta — sorteia outro */
          if (e.status !== 409 || tent === 3) throw e;
        }
      }
      throw new Error("Não deu para criar o convite");
    },

    /* quem RECEBEU o código entra no vínculo (o banco valida sozinho) */
    async aceitar(codigo, nomeDono) {
      const j = await supa("/rest/v1/rpc/aceitar_convite", {
        method: "POST",
        body: JSON.stringify({
          p_codigo: String(codigo || ""),
          p_nome_dono: String(nomeDono || "")
        })
      });
      if (!j || !j.id) throw new Error("Código inválido ou já usado");
      guardarPar(j);
      return j;
    },

    /* sai do vínculo (ou cancela o convite ainda não aceito) */
    async remover(id) {
      await supa("/rest/v1/pares?id=eq." + encodeURIComponent(id), { method: "DELETE" });
      gravarPares(lerPares().filter((p) => p && p.id !== id));
      return true;
    },

    /* ---------------- v1.18/1.19: os cartões que ela enxerga -------------- */
    /* sou o DONO deste vínculo (é o MEU cartão) */
    souDono(p) {
      const s = readSession();
      return !!(p && s && p.dono === s.user_id);
    },

    /* Projeção mínima do cartão — só o necessário pra ela decidir antes de
       gastar. Sai do aparelho do dono e vai pro registro `pares.cartao`.
       Nada de lançamento, nome de categoria ou saldo de conta aqui. */
    cartaoDe(c) {
      if (!c || Store.cardKind(c) !== "credito") return null;
      const limite = Math.max(0, Number(c.limit) || 0);
      const usado = Store.cardUsed(c.id);
      return {
        id: c.id,
        nome: String(c.name || "Cartão").slice(0, 40),
        final: String(c.final || "").replace(/\D/g, "").slice(0, 4),
        cor: /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : "",
        limite: limite,
        usado: usado,
        disponivel: Math.max(0, limite - usado),
        pct: limite > 0 ? Math.min(100, Math.round((usado / limite) * 100)) : 0,
        fecha: Math.min(Number(c.closing) || 1, 28),
        vence: Math.min(Number(c.due) || 10, 28)
      };
    },

    /* v1.19: podem ser VÁRIOS cartões. O `pares.cartao` guarda uma LISTA
       de projeções; o registro antigo (v1.18) era um objeto só — normaliza
       para lista aqui, então todo o resto do app enxerga lista. */
    cartoes(p) {
      const c = p && p.cartao;
      if (Array.isArray(c)) return c;
      return c && c.id ? [c] : [];
    },

    /* ================ v1.20: o cartão 🤝 nos cartões DELA ================
       O cartão compartilhado passa a existir no aparelho da PARCEIRA,
       com o selo — assim ela escolhe ele no "Pago com" do lançamento
       normal e o gasto sincroniza sozinho (sem a engrenagem ⚙️).
       - se ela JÁ tem o cartão (mesmos 4 últimos dígitos, crédito) →
         marca o DELA com `par` (id do cartão do dono): nada duplicado;
       - senão cria a cópia a partir da projeção, com `parCriado` —
         cartão novo aqui é só leitura (os dados vêm do dono).
       `par` é a ponte: o gasto leva o id do cartão DO DONO, então o
       Disponível dele desconta direito. Se o dono tirar o cartão da
       lista, o marcador some (o cartão dela fica). Só roda no aparelho
       da parceira — no do dono é no-op. */
    espelharCartoes() {
      const p = Store.par.ativo();
      const souDona = !!(p && Store.par.souDono(p));
      const projs = p && !souDona ? Store.par.cartoes(p) : [];
      const porId = {};
      projs.forEach((c) => {
        if (c && c.id) porId[c.id] = c;
      });
      const marcados = {};
      let mudou = false;
      Store.data.cards.forEach(function (c) {
        if (!c) return;
        if (c.par) {
          const pr = porId[c.par];
          if (!pr) {
            /* saiu da lista do dono → tira o selo (o cartão continua) */
            delete c.par;
            delete c.parCriado;
            mudou = true;
            return;
          }
          marcados[c.par] = true;
          /* cópia nossa: acompanha a projeção (nome, limite, fechamento) */
          if (c.parCriado) {
            const novo = {
              name: pr.nome,
              final: pr.final,
              limit: pr.limite,
              closing: pr.fecha,
              due: pr.vence,
              color: pr.cor
            };
            Object.keys(novo).forEach(function (k) {
              if (novo[k] !== undefined && novo[k] !== null && c[k] !== novo[k]) {
                c[k] = novo[k];
                mudou = true;
              }
            });
          }
          return;
        }
        if (!projs.length || Store.cardKind(c) !== "credito") return;
        /* é o MESMO cartão dela? (mesmos 4 últimos dígitos) */
        const fin = String(c.final || "").replace(/\D/g, "");
        const alvo = fin
          ? projs.find(
              (pr) => !marcados[pr.id] && pr.final && String(pr.final) === fin
            )
          : null;
        if (alvo) {
          c.par = alvo.id;
          marcados[alvo.id] = true;
          mudou = true;
        }
      });
      /* o que sobrou sem cartão local vira cópia nova, já com o selo */
      projs.forEach(function (pr) {
        if (marcados[pr.id]) return;
        Store.data.cards.push({
          id: "card_" + Store.uid(),
          kind: "credito",
          name: pr.nome || "Cartão compartilhado",
          final: pr.final || "",
          limit: Number(pr.limite) || 0,
          closing: Math.min(Number(pr.fecha) || 1, 28),
          due: Math.min(Number(pr.vence) || 10, 28),
          color: pr.cor || "",
          par: pr.id,
          parCriado: true
        });
        marcados[pr.id] = true;
        mudou = true;
      });
      if (mudou) persist();
    },

    /* o dono MARCA (ou desmarca) os cartões que ela passa a ver */
    async definirCartoes(parId, ids) {
      const p = lerPares().find((x) => x && x.id === parId);
      if (!p) throw new Error("Vínculo não encontrado");
      const lista = [];
      (Array.isArray(ids) ? ids : []).forEach(function (id) {
        const proj = Store.par.cartaoDe(Store.card(id));
        if (proj && !lista.some((x) => x.id === proj.id)) lista.push(proj);
      });
      const linhas = await supa("/rest/v1/pares?id=eq." + encodeURIComponent(parId), {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ cartao: lista })
      });
      const row = linhas && linhas[0] ? linhas[0] : Object.assign({}, p, { cartao: lista });
      guardarPar(row);
      return row;
    },

    /* O dono reempurra as projeções quando o cartão muda (limite editado,
       compra nova, cartão excluído). Roda DENTRO do puxar — abrir/voltar
       pro app — então não precisa de WebSocket. Só o dono empurra; se não
       mudou nada, não gasta requisição. */
    async reenviarCartao() {
      const p = Store.par.ativo();
      if (!p || !Store.par.souDono(p)) return "skip";
      const atuais = Store.par.cartoes(p);
      const desejo = atuais
        .map((c) => Store.par.cartaoDe(Store.card(c.id)))
        .filter(Boolean);
      if (mesmaLista(desejo, atuais)) return "igual";
      const linhas = await supa("/rest/v1/pares?id=eq." + encodeURIComponent(p.id), {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ cartao: desejo })
      });
      if (linhas && linhas[0]) guardarPar(linhas[0]);
      return "ok";
    },

    /* ================ v1.19: gastos no cartão compartilhado ============== */
    /* As linhas vivem em `gastos_par` (banco, RLS dos 2 lados) e este é só
       o espelho local. O DONO vê cada gasto como registro em 👥 Terceiros
       (com pill 📱); a PARCEIRA vê a lista aqui na tela 🤝. */

    gastos() {
      return lerGastos().filter((g) => g && !g.removido_em && g.par_id);
    },
    gasto(id) {
      return lerGastos().find((g) => g && g.id === id) || null;
    },

    /* baixa tudo que esta conta tem direito de ver (RLS filtra) */
    async puxarGastos() {
      const s = readSession();
      if (!s) return "no-session";
      const linhas = await supa("/rest/v1/gastos_par?select=*&order=criado_em");
      if (Array.isArray(linhas)) gravarGastos(linhas);
      return "ok";
    },

    /* cria um gasto (lado da parceira: o "+ Lançar gasto" da tela 🤝) */
    async criarGasto(dados) {
      const vivo = await sessaoViva();
      const valor = Math.round(Number(dados.valor) || 0);
      if (valor <= 0) throw new Error("Informe o valor do gasto");
      const row = {
        id: uuidGasto(),
        par_id: dados.parId,
        autor: vivo.user_id,
        valor: valor,
        data: dados.data || new Date().toISOString().slice(0, 10),
        nota: String(dados.nota || "").slice(0, 80) || null,
        cartao_id: dados.cartaoId || null
      };
      let resp;
      try {
        resp = await supa("/rest/v1/gastos_par", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(row)
        });
      } catch (e) {
        /* SQL da v1.19 ainda não rodou (coluna cartao_id inexistente):
           cria SEM o cartão — o gasto conta, só não desconta do limite */
        if (!semColunaCartao(e)) throw e;
        delete row.cartao_id;
        resp = await supa("/rest/v1/gastos_par", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(row)
        });
      }
      const salvo = resp && resp[0] ? resp[0] : row;
      const l = lerGastos();
      if (!l.some((g) => g.id === salvo.id)) l.push(salvo);
      gravarGastos(l);
      /* v1.22: o espelho para 👥 Terceiros roda NA HORA (antes só rodava
         dentro do puxar — o gasto ficava "presa" na engrenagem ⚙️) */
      try {
        Store.par.espelharLocal();
      } catch (e) {}
      return salvo;
    },

    /* importa lançamentos JÁ feitos pela parceira (não digita nada de novo).
       O `id` vem daqui de dentro: reimportar a mesma tx não duplica linha,
       e a tx ganha `gastoId` pra não aparecer de novo na lista. */
    async importarGastos(parId, txIds, cartaoId) {
      const vivo = await sessaoViva();
      const alvos = (Array.isArray(txIds) ? txIds : [])
        .map((id) => Store.transactions().find((t) => t && t.id === id))
        .filter((t) => t && !t.gastoId);
      if (!alvos.length) return [];
      /* v1.20: já existe gasto da ENGENAGEM com este valor+data e sem
         dono? Liga nele em vez de criar em duplicidade. (O `cartao_id`
         que faltar é preenchido sozinho na próxima varredura.) */
      const usados = {};
      Store.transactions().forEach((t) => {
        if (t && t.gastoId) usados[t.gastoId] = true;
      });
      const gs = lerGastos();
      const criar = [];
      alvos.forEach(function (t) {
        /* v1.22.1: a data do gasto é a da PARCELA (vencimento), não a da
           compra — assim cada parcela cai no mês dela, igual aos meus
           próprios lançamentos e igual à fatura do cartão */
        const data = t.date;
        const irmao = gs.find(
          (x) =>
            x &&
            x.par_id === parId &&
            !x.removido_em &&
            !usados[x.id] &&
            Number(x.valor) === Number(t.amount) &&
            diasEntre(x.data, data) <= 3
        );
        if (irmao) {
          usados[irmao.id] = true;
          Store.updateTx(t.id, { gastoId: irmao.id });
          return;
        }
        criar.push(t);
      });
      if (!criar.length) return [];
      const linhas = criar.map((t) => ({
        id: uuidGasto(),
        par_id: parId,
        autor: vivo.user_id,
        valor: Math.round(Number(t.amount) || 0),
        data: t.date,
        nota: String(t.note || "").slice(0, 80) || "importado do app",
        cartao_id: cartaoId || null
      }));
      let resp;
      try {
        resp = await supa("/rest/v1/gastos_par", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(linhas)
        });
      } catch (e) {
        /* SQL da v1.19 ainda não rodou → importa sem o cartão */
        if (!semColunaCartao(e)) throw e;
        linhas.forEach((r) => delete r.cartao_id);
        resp = await supa("/rest/v1/gastos_par", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(linhas)
        });
      }
      const novos = Array.isArray(resp) ? resp : [];
      const l = lerGastos();
      novos.forEach(function (g) {
        if (!l.some((x) => x.id === g.id)) l.push(g);
      });
      gravarGastos(l);
      criar.forEach((t, i) => {
        if (novos[i]) Store.updateTx(t.id, { gastoId: novos[i].id });
      });
      /* v1.22: espelho para 👥 Terceiros na hora */
      try {
        Store.par.espelharLocal();
      } catch (e) {}
      return novos;
    },

    /* deletão propagada: apaga PROS DOIS (soft delete — a linha fica com
       `removido_em` e some das duas telas) e some com a third espelhada.
       A third fica GUARDADA na linha (campo local `_third`) para o
       "Desfazer" trazê-la de volta com o mesmo id. */
    async removerGasto(id) {
      const iso = new Date().toISOString();
      const l = lerGastos();
      const g = l.find((x) => x && x.id === id);
      if (g) {
        g.removido_em = iso;
        const t = Store.data.third.find((x) => x && x.gastoId === id);
        if (t) g._third = t;
        gravarGastos(l);
      }
      const t2 = Store.data.third.find((x) => x && x.gastoId === id);
      if (t2) Store.removeThird(t2.id);
      await supa("/rest/v1/gastos_par?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify({ removido_em: iso })
      });
      return true;
    },
    /* desfaz a exclusão (o "Desfazer" do toast) — e ressuscita a third */
    async restaurarGasto(id) {
      const l = lerGastos();
      const g = l.find((x) => x && x.id === id);
      if (g) {
        g.removido_em = null;
        if (g._third) {
          const salva = g._third;
          delete g._third;
          if (!Store.data.third.find((x) => x && x.id === salva.id))
            Store.addThird(salva);
        }
        gravarGastos(l);
      }
      await supa("/rest/v1/gastos_par?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify({ removido_em: null })
      });
      /* v1.22: se a third não estava guardada na linha, o espelho recria
         o registro na hora (sem esperar a próxima sincronização) */
      try {
        Store.par.espelharLocal();
      } catch (e) {}
      return true;
    },

    /* pago/não pago — monótono nos DOIS lados: open → paid, sem voltar */
    async pagarGasto(id, pago) {
      const l = lerGastos();
      const g = l.find((x) => x && x.id === id);
      const patch = pago
        ? { status: "paid", pago_em: (g && g.data) || new Date().toISOString().slice(0, 10) }
        : { status: "open", pago_em: null };
      if (g) {
        g.status = patch.status;
        g.pago_em = patch.pago_em;
        gravarGastos(l);
      }
      await supa("/rest/v1/gastos_par?id=eq." + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify(patch)
      });
      return true;
    },

    /* O DONO: cada gasto vira (ou ADOPTA) um registro em 👥 Terceiros.
       Adoção = mesmo VALOR e data ±3 dias com o nome dela compatível —
       os gastos que ele já digitou à mão viram o MESMO registro (nada de
       digitar de novo, nada de duplicar). Roda DENTRO do puxar. */
    espelharLocal() {
      const p = Store.par.ativo();
      if (!p || !Store.par.souDono(p)) return null;
      const nomeEla = semAcento(p.nome_parceiro);
      const gs = lerGastos().filter((g) => g && g.par_id === p.id);
      let criados = 0,
        adotados = 0,
        pagos = 0,
        apagados = 0;

      gs.forEach(function (g) {
        /* gasto cancelado (qualquer lado) → some da third espelhada */
        if (g.removido_em) {
          const t0 = Store.data.third.find((x) => x && x.gastoId === g.id);
          if (t0) {
            Store.removeThird(t0.id);
            apagados++;
          }
          return;
        }
        let t = Store.data.third.find((x) => x && x.gastoId === g.id);
        if (!t) {
          /* procura um registro que EU já digitei com o mesmo valor/data */
          const alvo = Store.data.third.find(function (x) {
            if (!x || x.gastoId || x.dir === "devo") return false;
            if (Number(x.amount) !== Number(g.valor)) return false;
            if (diasEntre(x.date, g.data) > 3) return false;
            /* nome precisa combinar (ou não tem nome marcado) */
            const nome = semAcento(x.person);
            if (nomeEla && nome && nome.indexOf(nomeEla) < 0 && nomeEla.indexOf(nome) < 0)
              return false;
            return true;
          });
          if (alvo) {
            const patch = { gastoId: g.id };
            if (g.cartao_id && !alvo.cardId) patch.cardId = g.cartao_id;
            Store.updateThird(alvo.id, patch);
            t = Store.thirdItem(alvo.id);
            adotados++;
          } else {
            t = Store.addThird({
              person: p.nome_parceiro || "Compartilhado",
              amount: Math.round(Number(g.valor) || 0),
              date: g.data,
              boughtAt: g.data,
              cardId: g.cartao_id || null,
              note: g.nota || "",
              status: g.status === "paid" ? "paid" : "open",
              paidAt: g.status === "paid" ? g.data : null,
              gastoId: g.id,
              /* v1.22: registro CRIADO pelo espelho — o gasto é a fonte
                 (o que eu digito à mão não é sobrescrito) */
              parEspelho: true
            });
            criados++;
          }
        } else if (t.parEspelho) {
          /* v1.22: o gasto mudou do outro lado → o registro espelhado
             acompanha valor, data, nota e cartão */
          const patch = {};
          if (Number(t.amount) !== Number(g.valor))
            patch.amount = Math.round(Number(g.valor) || 0);
          if (t.date !== g.data) patch.date = g.data;
          if ((t.boughtAt || t.date) !== g.data) patch.boughtAt = g.data;
          if (String(t.note || "") !== String(g.nota || "")) patch.note = g.nota || "";
          if ((t.cardId || null) !== (g.cartao_id || null)) patch.cardId = g.cartao_id || null;
          if (Object.keys(patch).length) Store.updateThird(t.id, patch);
        }
        /* pago do lado dela → espelha aqui */
        if (g.status === "paid" && t && t.status !== "paid") {
          Store.updateThird(t.id, { status: "paid", paidAt: t.paidAt || g.data });
          pagos++;
        }
      });
      if (criados || adotados || pagos || apagados)
        return { criados: criados, adotados: adotados, pagos: pagos, apagados: apagados };
      return null;
    },

    /* O DONO: eu marquei como pago no Terceiros → manda pro gasto. (O
       caminho servidor → local é o `espelharLocal` acima.) */
    async enviarGastos() {
      const p = Store.par.ativo();
      if (!p) return 0;
      const gs = lerGastos();
      let n = 0;
      const pend = Store.data.third.filter((t) => t && t.gastoId && t.status === "paid");
      for (let i = 0; i < pend.length; i++) {
        const g = gs.find((x) => x && x.id === pend[i].gastoId);
        if (!g || g.removido_em || g.status === "paid") continue;
        g.status = "paid";
        g.pago_em = g.data || new Date().toISOString().slice(0, 10);
        await supa("/rest/v1/gastos_par?id=eq." + encodeURIComponent(g.id), {
          method: "PATCH",
          body: JSON.stringify({ status: "paid", pago_em: g.pago_em })
        });
        n++;
      }
      /* v1.22.1: a data certa do gasto é a da PARCELA (vencimento) — as
         linhas antigas nasceram com a data da COMPRA e por isso todas
         caíam no mesmo mês. O lançamento de origem (que criou o gasto)
         corrige a linha; depois de igualar, some. Podem ser dezenas de
         linha velha de uma vez, então manda em LOTES (6 por vez) para não
         travar a sincronização. */
      const corrigir = [];
      const minhas = Store.data.transactions.filter((t) => t && t.gastoId);
      for (let i = 0; i < minhas.length; i++) {
        const t = minhas[i];
        const g = gs.find((x) => x && x.id === t.gastoId);
        if (!g || g.removido_em || g.par_id !== p.id) continue;
        if (g.data === t.date) continue;
        g.data = t.date;
        corrigir.push({ id: g.id, data: t.date });
      }
      for (let i = 0; i < corrigir.length; i += 6) {
        const lote = corrigir.slice(i, i + 6);
        await Promise.all(
          lote.map((c) =>
            supa("/rest/v1/gastos_par?id=eq." + encodeURIComponent(c.id), {
              method: "PATCH",
              body: JSON.stringify({ data: c.data })
            }).catch(function () {})
          )
        );
        n += lote.length;
      }
      if (n) gravarGastos(gs);
      /* o espelho roda de novo: se a DATA mudou, o registro em Terceiros
         acompanha na hora (sem esperar a próxima sincronização) */
      if (n) {
        try {
          Store.par.espelharLocal();
        } catch (e) {}
      }
      return n;
    },

    /* ================ v1.20: lançamento automático (parceira) ============
       TODOS os meus lançamentos no cartão compartilhado viram gasto
       SOZINHOS: ela lança pelo ＋ normal, escolhe o cartão 🤝 e esquece —
       sem a engrenagem ⚙️. Pega também os que já estavam no app (entram
       todos na primeira sincronização).
       Idempotente: lançamento com `gastoId` não recria; reaproveita gasto
       órfão da engrenagem (mesmo valor + data ±3 dias); atualiza o que
       mudou no lançamento; se o cartão virou pessoal, o gasto sai do
       compartilhamento. POST em lote — a fila inteira em 1 requisição.
       Só no aparelho da parceira (no do dono é no-op). Roda dentro do
       puxar() e depois de salvar um lançamento. */
    async enviarMeusGastos() {
      if (varreduraGastos) return 0;
      const p = Store.par.ativo();
      if (!p || Store.par.souDono(p)) return 0;
      const projs = Store.par.cartoes(p);
      if (!projs.length) return 0;
      varreduraGastos = true;
      try {
        const porId = {};
        projs.forEach((c) => {
          if (c && c.id) porId[c.id] = c;
        });
        const txs = Store.data.transactions;
        /* gastos que JÁ têm dono (lançamento marcado) — não reusa */
        const usados = {};
        txs.forEach((t) => {
          if (t && t.gastoId) usados[t.gastoId] = true;
        });
        const gs = lerGastos();
        const criar = [];   /* linhas novas → 1 POST em lote */
        const tags = [];    /* {tx, gasto} → marcar depois do POST */
        const patches = []; /* {id, patch, g} → lançamento mudou */
        const fora = [];    /* {id, tx} → cartão virou pessoal */

        for (let i = 0; i < txs.length; i++) {
          const t = txs[i];
          if (!t || t.type !== "out") continue;
          const c = Store.card(t.cardId);
          const projId = c && c.par ? c.par : porId[t.cardId] ? t.cardId : null;
          /* v1.22.1: data da PARCELA (vencimento) — cada parcela no mês
             dela; como `g.data` é comparado aqui, as linhas antigas criadas
             com a data da compra são CORRIGIDAS sozinhas neste PATCH */
          const data = t.date;
          if (t.gastoId) {
            const g = gs.find((x) => x && x.id === t.gastoId);
            if (!g) continue;
            if (!projId) {
              /* apontou p/ cartão PESSOAL → o gasto sai do
                 compartilhamento; desmarca o lançamento para ele voltar a
                 sincronizar se o cartão 🤝 voltar. (Sem cartão nenhum —
                 ela apagou o registro — mantém o gasto como está.) */
              if (c && !g.removido_em) fora.push({ id: g.id, tx: t.id });
              continue;
            }
            const patch = {};
            if (Number(g.valor) !== Number(t.amount)) patch.valor = t.amount;
            if (g.data !== data) patch.data = data;
            if (String(g.nota || "") !== String(t.note || "")) patch.nota = t.note || null;
            if ((g.cartao_id || null) !== projId) patch.cartao_id = projId;
            if (Object.keys(patch).length) patches.push({ id: g.id, patch: patch, g: g });
            continue;
          }
          if (!projId) continue;
          /* já existe gasto da ENGENAGEM com este valor+data e sem dono?
             Liga nele em vez de criar em duplicidade */
          const irmao = gs.find(
            (x) =>
              x &&
              x.par_id === p.id &&
              !x.removido_em &&
              !usados[x.id] &&
              Number(x.valor) === Number(t.amount) &&
              diasEntre(x.data, data) <= 3
          );
          if (irmao) {
            usados[irmao.id] = true;
            tags.push({ tx: t.id, gasto: irmao.id });
            continue;
          }
          criar.push({
            id: uuidGasto(),
            par_id: p.id,
            valor: Math.round(Number(t.amount) || 0),
            data: data,
            nota: String(t.note || "").slice(0, 80) || null,
            cartao_id: projId,
            _tx: t.id
          });
        }

        /* o que mudou no lançamento → PATCH (um por um; falha de rede
           não derruba: o próximo puxar tenta de novo) */
        for (let i = 0; i < patches.length; i++) {
          const it = patches[i];
          Object.assign(it.g, it.patch);
          try {
            await patchGasto(it.id, it.patch);
          } catch (e) {}
        }
        if (patches.length) gravarGastos(gs);

        /* POST em lote: a fila inteira em 1 requisição */
        if (criar.length) {
          const vivo = await sessaoViva();
          const linhas = criar.map((r) => ({
            id: r.id,
            par_id: r.par_id,
            autor: vivo.user_id,
            valor: r.valor,
            data: r.data,
            nota: r.nota,
            cartao_id: r.cartao_id
          }));
          let resp;
          try {
            resp = await supa("/rest/v1/gastos_par", {
              method: "POST",
              headers: { Prefer: "return=representation" },
              body: JSON.stringify(linhas)
            });
          } catch (e) {
            /* SQL da v1.19 ainda não rodou → cria sem o cartão */
            if (!semColunaCartao(e)) throw e;
            linhas.forEach((r) => delete r.cartao_id);
            resp = await supa("/rest/v1/gastos_par", {
              method: "POST",
              headers: { Prefer: "return=representation" },
              body: JSON.stringify(linhas)
            });
          }
          const salvos = Array.isArray(resp) ? resp : [];
          const l = lerGastos();
          criar.forEach(function (r, i) {
            const salvo = salvos[i] || r;
            if (!l.some((x) => x.id === salvo.id)) l.push(salvo);
            tags.push({ tx: r._tx, gasto: salvo.id });
          });
          gravarGastos(l);
        }

        tags.forEach((tg) => Store.updateTx(tg.tx, { gastoId: tg.gasto }));

        /* saiu do cartão compartilhado → apaga o gasto dos dois lados */
        for (let i = 0; i < fora.length; i++) {
          try {
            await Store.par.removerGasto(fora[i].id);
            Store.updateTx(fora[i].tx, { gastoId: null });
          } catch (e) {}
        }
        return tags.length + fora.length;
      } finally {
        varreduraGastos = false;
      }
    },

    /* ================ v1.22: cada gasto na sua aba ==================== */

    /* SÓ OS MEUS gastos viram LANÇAMENTO aqui (v1.22.2). Os gastos do
       outro lado ficam nos 👥 Terceiros DELE — cada um tem os seus
       lançamentos e eles NÃO se misturam (o usuário pediu: "apareceu
       lançamentos meus no lançamento dela"). Um espelho antigo que
       apontasse para gasto do outro é APAGADO nesta varredura.
       Idempotente (gasto já ligado não recria); gasto que mudou
       acompanha; gasto excluído some com o lançamento. */
    espelharLancamentos() {
      const p = Store.par.ativo();
      if (!p || Store.par.souDono(p)) return null;
      const meu = uidAtual();
      if (!meu) return null;
      const gs = lerGastos().filter(
        (g) => g && !g.removido_em && g.par_id === p.id && g.autor === meu
      );
      const vivos = {};
      gs.forEach((g) => (vivos[g.id] = true));
      let criados = 0,
        atualizados = 0,
        apagados = 0,
        ligados = 0;
      /* gasto excluído / não é meu → o lançamento espelho some */
      Store.data.transactions.slice().forEach(function (t) {
        if (!t || !t.parEspelho || !t.gastoId || vivos[t.gastoId]) return;
        Store.removeTx(t.id);
        apagados++;
      });
      gs.forEach(function (g) {
        let t = Store.data.transactions.find((x) => x && x.gastoId === g.id);
        if (!t) {
          const mesmoValor = function (x) {
            if (!x || x.gastoId || x.type !== "out") return false;
            if (Number(x.amount) !== Number(g.valor)) return false;
            return diasEntre(x.date, g.data) <= 3;
          };
          /* já lancei à mão (cartão 🤝 ou dinheiro)? Liga nele */
          const irmao = Store.data.transactions.find(function (x) {
            if (!mesmoValor(x)) return false;
            if (!x.cardId) return true;
            const c = Store.card(x.cardId);
            return !!(c && c.par);
          });
          if (irmao) {
            Store.updateTx(irmao.id, { gastoId: g.id });
            ligados++;
            return;
          }
          /* em cartão PESSOAL eu já tinha lançado → não duplica */
          if (
            Store.data.transactions.find(function (x) {
              if (!mesmoValor(x) || !x.cardId) return false;
              const c = Store.card(x.cardId);
              return !!(c && !c.par);
            })
          )
            return;
          const copia = Store.data.cards.find((c) => c && c.par === g.cartao_id) || null;
          Store.addTx({
            type: "out",
            amount: Math.round(Number(g.valor) || 0),
            date: g.data,
            note: g.nota || "",
            catId: null,
            cardId: copia ? copia.id : null,
            accId: copia ? null : Store.defaultAccId(),
            gastoId: g.id,
            parEspelho: true
          });
          criados++;
          return;
        }
        if (!t.parEspelho) return; /* é lançamento meu: quem manda é ele */
        const patch = {};
        if (Number(t.amount) !== Number(g.valor))
          patch.amount = Math.round(Number(g.valor) || 0);
        if (t.date !== g.data) patch.date = g.data;
        if (String(t.note || "") !== String(g.nota || "")) patch.note = g.nota || "";
        const copia = g.cartao_id
          ? Store.data.cards.find((c) => c && c.par === g.cartao_id) || null
          : null;
        const cardId = copia ? copia.id : null;
        if ((t.cardId || null) !== cardId) patch.cardId = cardId;
        if (Object.keys(patch).length) {
          Store.updateTx(t.id, patch);
          atualizados++;
        }
      });
      if (criados || atualizados || apagados || ligados)
        return {
          criados: criados,
          atualizados: atualizados,
          apagados: apagados,
          ligados: ligados
        };
      return null;
    },

    /* DONO: registro em 👥 Terceiros feito com o cartão 🤝 vira GASTO
       sozinho — é como ele registra "ela gastou X" e o gasto chega no
       aparelho DELA (onde vira lançamento). Cria, atualiza o que mudou. */
    async enviarMeuTerceiro(t) {
      const p = Store.par.ativo();
      if (!p || !Store.par.souDono(p) || !t || t.dir === "devo") return null;
      if (!cardEhPar(p, t.cardId)) return null;
      const valor = Math.round(Number(t.amount) || 0);
      if (valor <= 0) return null;
      /* v1.22.1: data da PARCELA (vencimento), como nos lançamentos */
      const data = t.date;
      const gs = lerGastos();
      if (t.gastoId) {
        if (!t.gastoMeu) return null; /* espelho/adotado: o gasto manda */
        const g = gs.find((x) => x && x.id === t.gastoId);
        if (!g || g.removido_em) return null;
        const patch = {};
        if (Number(g.valor) !== valor) patch.valor = valor;
        if (g.data !== data) patch.data = data;
        if (String(g.nota || "") !== String(t.note || "")) patch.nota = t.note || null;
        if ((g.cartao_id || null) !== t.cardId) patch.cartao_id = t.cardId;
        if (Object.keys(patch).length) {
          await patchGasto(g.id, patch);
          Object.assign(g, patch);
          gravarGastos(gs);
        }
        return g.id;
      }
      const vivo = await sessaoViva();
      const row = {
        id: uuidGasto(),
        par_id: p.id,
        autor: vivo.user_id,
        valor: valor,
        data: data,
        nota: String(t.note || "").slice(0, 80) || null,
        cartao_id: t.cardId
      };
      let resp;
      try {
        resp = await supa("/rest/v1/gastos_par", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(row)
        });
      } catch (e) {
        if (!semColunaCartao(e)) throw e;
        delete row.cartao_id;
        resp = await supa("/rest/v1/gastos_par", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(row)
        });
      }
      const salvo = resp && resp[0] ? resp[0] : row;
      if (!gs.some((x) => x.id === salvo.id)) gs.push(salvo);
      gravarGastos(gs);
      Store.updateThird(t.id, { gastoId: salvo.id, gastoMeu: true });
      return salvo.id;
    },

    /* varredura (dentro do puxar): o que ficou pendente por falta de rede */
    async enviarMeusTerceiros() {
      if (varreduraGastos) return 0;
      const p = Store.par.ativo();
      if (!p || !Store.par.souDono(p)) return 0;
      varreduraGastos = true;
      try {
        const lista = Store.data.third.filter(
          (t) => t && t.cardId && t.dir !== "devo" && cardEhPar(p, t.cardId)
        );
        let n = 0;
        for (let i = 0; i < lista.length; i++) {
          try {
            if (await Store.par.enviarMeuTerceiro(lista[i])) n++;
          } catch (e) {}
        }
        return n;
      } finally {
        varreduraGastos = false;
      }
    },

    /* ============ v1.22: CONTA DIVIDIDA AUTOMÁTICA ====================
       Dividi a conta com a PESSOA DO VÍNCULO (nome bate)? A metade dela
       viaja sozinha pro outro aparelho — sem link, sem QR. A linha vive
       em `divisoes_par` (banco, RLS dos 2 lados). */

    /* meu terceiro de divisão → linha no servidor (cria ou atualiza) */
    async enviarDivisao(t) {
      const p = Store.par.ativo();
      if (!p || !t || !t.split) return null;
      if (t.divManual) return null; /* veio do link/QR: fica local */
      const nome = nomeParLocal(p);
      /* linha já existe (divId)? Manda mesmo se o nome foi renomeado */
      if (!t.divId && (!nome || !batePessoa(t.person, nome))) return null;
      const valor = Math.round(Number(t.amount) || 0);
      if (valor <= 0) return null;
      const body = {
        par_id: p.id,
        valor: valor,
        data: t.date,
        nota: String(t.note || "").slice(0, 120) || null,
        destinatario: String(t.person || "").slice(0, 60),
        status: t.status === "paid" ? "paid" : "open",
        pago_em: t.status === "paid" ? t.paidAt || t.date : null,
        /* v1.29.0 — pagamento parcial (centavos) */
        recebido: Math.round(Number(t.recebido) || 0)
      };
      if (t.divId) {
        await supa("/rest/v1/divisoes_par?id=eq." + encodeURIComponent(t.divId), {
          method: "PATCH",
          body: JSON.stringify(body)
        });
        return t.divId;
      }
      const resp = await supa("/rest/v1/divisoes_par", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(body)
      });
      const row = resp && resp[0] ? resp[0] : null;
      if (row) Store.updateThird(t.id, { divId: row.id });
      return row ? row.id : null;
    },

    /* desvinculei / apaguei a divisão → some no outro aparelho */
    async removerDivisao(divId) {
      if (!divId) return false;
      await supa("/rest/v1/divisoes_par?id=eq." + encodeURIComponent(divId), {
        method: "PATCH",
        body: JSON.stringify({ removido_em: new Date().toISOString() })
      });
      return true;
    },
    /* "Desfazer" da exclusão → a divisão volta no outro aparelho */
    async reabrirDivisao(divId) {
      if (!divId) return false;
      await supa("/rest/v1/divisoes_par?id=eq." + encodeURIComponent(divId), {
        method: "PATCH",
        body: JSON.stringify({ removido_em: null })
      });
      return true;
    },

    async puxarDivisoes() {
      const s = readSession();
      if (!s) return [];
      const linhas = await supa("/rest/v1/divisoes_par?select=*&order=criado_em");
      return Array.isArray(linhas) ? linhas : [];
    },

    /* OUTRO LADO: a divisão vira lançamento + cobrança, iguaiszinhos aos
       do link/QR (v1.16) — só que sozinhos, com o selo 🤝. */
    espelharDivisoes(rows) {
      const p = Store.par.ativo();
      const meu = uidAtual();
      if (!p || !meu) return null;
      const nomeAutor = p.dono === meu ? p.nome_parceiro : p.nome_dono;
      let criados = 0,
        atualizados = 0,
        apagados = 0,
        ligados = 0;
      (Array.isArray(rows) ? rows : []).forEach(function (r) {
        if (!r || !r.par_id || r.par_id !== p.id) return;
        const t = Store.data.third.find((x) => x && x.divId === r.id);
        if (r.removido_em) {
          if (t) {
            const tx = t.splitOf ? Store.tx(t.splitOf) : null;
            Store.removeThird(t.id);
            if (tx && tx.parDiv) Store.removeTx(tx.id);
            apagados++;
          }
          return;
        }
        if (r.autor === meu) {
          /* minha criação: o outro lado pode ter pago — total ou parcial */
          if (t) {
            const patch = aplicaRecebido(t, r);
            const pago = pagoPeloRemoto(t, r, patch);
            const st = pago ? "paid" : "open";
            if (t.status !== st) {
              patch.status = st;
              patch.paidAt = pago ? r.pago_em || r.data || dataLocal() : null;
            }
            if (Object.keys(patch).length) {
              Store.updateThird(t.id, patch);
              atualizados++;
            }
          }
          return;
        }
        if (t) {
          const patch = aplicaRecebido(t, r);
          if (Number(t.amount) !== Number(r.valor))
            patch.amount = Math.round(Number(r.valor) || 0);
          if (t.date !== r.data) patch.date = r.data;
          if (String(t.note || "") !== String(r.nota || "")) patch.note = r.nota || "";
          const pago = pagoPeloRemoto(t, r, patch);
          const st = pago ? "paid" : "open";
          if (t.status !== st) {
            patch.status = st;
            patch.paidAt = pago ? r.pago_em || r.data || dataLocal() : null;
          }
          if (Object.keys(patch).length) {
            Store.updateThird(t.id, patch);
            if (t.splitOf && Store.tx(t.splitOf)) {
              if (patch.amount) Store.updateTx(t.splitOf, { amount: patch.amount });
              if (patch.date) Store.updateTx(t.splitOf, { date: patch.date });
            }
            atualizados++;
          }
          return;
        }
        /* já recebi esta divisão na mão (link/QR)? Liga em vez de duplicar */
        const irmao = Store.data.third.find(function (x) {
          if (!x || x.divId || x.dir !== "devo" || !x.splitOf) return false;
          if (Number(x.amount) !== Number(r.valor)) return false;
          if (diasEntre(x.date, r.data) > 3) return false;
          return batePessoa(x.person, nomeAutor);
        });
        if (irmao) {
          Store.updateThird(irmao.id, { divId: r.id });
          Store.updateTx(irmao.splitOf, { divId: r.id, parDiv: true });
          ligados++;
          return;
        }
        const tx = Store.addTx({
          type: "out",
          amount: Math.round(Number(r.valor) || 0),
          date: r.data,
          note: r.nota || "Conta dividida",
          cardId: null,
          accId: Store.defaultAccId(),
          splitDir: "devo",
          parDiv: true,
          divId: r.id
        });
        /* v1.29.0 — o que já foi pago até aqui vem junto (sem histórico:
           `pagamentos` é só o que foi registrado NESTE aparelho) */
        const valorDiv = Math.round(Number(r.valor) || 0);
        const recDiv = Math.min(
          Math.max(0, Math.round(Number(r.recebido) || 0)),
          valorDiv
        );
        const pagoDiv = r.status === "paid" || (valorDiv > 0 && recDiv >= valorDiv);
        Store.addThird({
          person: String(nomeAutor || "Compartilhado"),
          amount: valorDiv,
          date: r.data,
          note: r.nota || "",
          dir: "devo",
          splitOf: tx.id,
          split: true,
          recebido: recDiv,
          pagamentos: [],
          status: pagoDiv ? "paid" : "open",
          paidAt: pagoDiv ? r.pago_em || r.data : null,
          divId: r.id
        });
        criados++;
      });
      if (criados || atualizados || apagados || ligados)
        return {
          criados: criados,
          atualizados: atualizados,
          apagados: apagados,
          ligados: ligados
        };
      return null;
    }
  };

  /* ===================== v1.23.0: pedidos da aba 🛵 ====================
     Sincroniza os PEDIDOS (lançamentos com a categoria iFood) entre os
     dois aparelhos do vínculo — mesmo desenho de gastos_par:
       · `enviar()`  — o lançamento vira linha no servidor (POST/PATCH),
                       idempotente por `pedidoId` e só manda o que mudou
                       (compara com `pedidoHash`, a última versão que eu
                       conheço do servidor);
       · `sincronizar()` — baixa as linhas → empurra as minhas → espelha
                       nas linhas locais (cria, atualiza, apaga com
                       `removido_em`). Se o empurra falhar (sem rede), NÃO
                       espelha nesta rodada — senão a edição local seria
                       apagada; o próximo puxar tenta de novo.
     Sem vínculo ativo tudo fica local (a aba funciona); ao vincular, a
     varredura empurra o que ficou pendente. */
  Store.pedidos = {
    /* v1.26.0 — as linhas da nuvem (a aba 🛵 lê daqui para os totais
       baterem nos dois aparelhos mesmo com o lançamento do outro lado
       sendo só a metade) */
    linhas() {
      return lerPedidos();
    },
    /* lançamento local → linha no servidor.
       v1.26.0 — quem CRIOU manda valor cheio + cartão + divisão; quem só
       RECEBEU manda só o que é do lado dele (data/obs) — valor e cartão
       são de quem criou (senão a METADE viraria o valor da linha e o
       cartão local estragaria o do outro aparelho). */
    async enviar(tx) {
      const p = Store.par.ativo();
      if (!p || !ehPedido(tx)) return null;
      const valor = Math.round(Number(tx.amount) || 0);
      if (valor <= 0) return null;
      const souAutor = tx.pedidoQuem !== "ela";
      const body = {
        par_id: p.id,
        data: tx.date,
        nota: String(tx.note || "").slice(0, 120) || null
      };
      if (souAutor) {
        body.valor = valor;
        body.card_id = tx.cardId || null;
        body.dividido = !!tx.pedidoDividido;
        body.dividido_com = tx.pedidoDivididoCom || null;
      }
      /* o hash acompanha o que ESTE lado pode mudar (senão ele nunca
         bateria e empurraria à toa em toda sincronização) */
      const meuHash = JSON.stringify(
        souAutor
          ? [body.valor, body.data, body.nota, body.card_id, body.dividido, body.dividido_com]
          : [body.data, body.nota]
      );
      if (tx.pedidoId) {
        /* já tem linha: só manda se mudou DESDE a última vez que eu
           sincronizei (senão eu sobrescreveria a edição do outro lado) */
        if (tx.pedidoHash === meuHash) return tx.pedidoId;
        await supa("/rest/v1/pedidos_par?id=eq." + encodeURIComponent(tx.pedidoId), {
          method: "PATCH",
          body: JSON.stringify(body)
        });
        const l = lerPedidos().map(function (r) {
          if (!r || r.id !== tx.pedidoId) return r;
          return Object.assign({}, r, body, {
            atualizado_em: new Date().toISOString()
          });
        });
        gravarPedidos(l);
        Store.updateTx(tx.id, { pedidoHash: meuHash });
        return tx.pedidoId;
      }
      const vivo = await sessaoViva();
      const row = Object.assign({ id: uuidPedido(), autor: vivo.user_id }, body);
      const resp = await supa("/rest/v1/pedidos_par", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row)
      });
      const salvo = resp && resp[0] ? resp[0] : row;
      const l = lerPedidos();
      if (!l.some((r) => r && r.id === salvo.id)) l.push(salvo);
      gravarPedidos(l);
      Store.updateTx(tx.id, {
        pedidoId: salvo.id,
        pedidoQuem: "eu",
        pedidoHash: meuHash
      });
      return salvo.id;
    },

    /* exclusão propagada (o "Desfazer" da UI chama restaurar) */
    async remover(tx) {
      if (!tx || !tx.pedidoId) return false;
      const quando = new Date().toISOString();
      await supa("/rest/v1/pedidos_par?id=eq." + encodeURIComponent(tx.pedidoId), {
        method: "PATCH",
        body: JSON.stringify({ removido_em: quando })
      });
      /* v1.26.0 — atualiza o CACHE LOCAL também: a aba 🛵 lê da nuvem
         (guardada aqui) e senão continuaria contando o pedido até a
         próxima sincronização */
      gravarPedidos(
        lerPedidos().map((r) =>
          r && r.id === tx.pedidoId
            ? Object.assign({}, r, { removido_em: quando })
            : r
        )
      );
      return true;
    },
    async restaurar(tx) {
      if (!tx || !tx.pedidoId) return false;
      await supa("/rest/v1/pedidos_par?id=eq." + encodeURIComponent(tx.pedidoId), {
        method: "PATCH",
        body: JSON.stringify({ removido_em: null })
      });
      gravarPedidos(
        lerPedidos().map((r) =>
          r && r.id === tx.pedidoId
            ? Object.assign({}, r, { removido_em: null })
            : r
        )
      );
      return true;
    },

    /* a sincronização inteira: baixa → empurra → espelha */
    async sincronizar() {
      const p = Store.par.ativo();
      if (!p) return null;
      /* 1) baixa as linhas (sem rede, usa o cache — leitura offline) */
      let baixou = false;
      try {
        const resp = await supa("/rest/v1/pedidos_par?select=*&order=criado_em");
        if (Array.isArray(resp)) {
          gravarPedidos(resp);
          baixou = true;
        }
      } catch (e) {}
      const linhas = lerPedidos();

      /* 2) empurra o que mudou localmente — ANTES do espelho, para que a
          minha edição chegue ao servidor primeiro e o cache já saia
          atualizado (aí o espelho não tem o que apagar) */
      const meus = Store.data.transactions.filter(ehPedido);
      let falhou = false;
      for (let i = 0; i < meus.length; i++) {
        try {
          await Store.pedidos.enviar(meus[i]);
        } catch (e) {
          falhou = true;
        }
      }
      if (falhou) return null; /* sem rede: não espelha nesta rodada */

      /* 3) espelha as linhas nos lançamentos locais */
      const meu = uidAtual();
      const vivos = {};
      linhas.forEach((r) => {
        if (r && !r.removido_em && r.par_id === p.id) vivos[r.id] = true;
      });
      let criados = 0,
        atualizados = 0,
        apagados = 0;
      if (baixou) {
        /* linha excluída / sumiu do servidor → o lançamento some */
        Store.data.transactions.slice().forEach(function (t) {
          if (!t || !t.pedidoId || vivos[t.pedidoId]) return;
          Store.removeTx(t.id);
          apagados++;
        });
      }
      linhas.forEach(function (r) {
        if (!r || r.removido_em || r.par_id !== p.id) return;
        /* quem pediu, do MEU ponto de vista: "eu" se fui eu que criei */
        const souAutor = !!(meu && r.autor === meu);
        const quem = souAutor ? "eu" : "ela";
        const cheio = Math.round(Number(r.valor) || 0);
        const copia = r.card_id
          ? Store.data.cards.find((c) => c && c.par === r.card_id) || null
          : null;
        /* v1.26.0 — o hash acompanha o que ESTE lado pode mudar (o autor:
           valor/cartão/divisão; o outro: data/obs) */
        const hash = JSON.stringify(
          souAutor
            ? [cheio, r.data, String(r.nota || "").slice(0, 120) || null,
               r.card_id || null, !!r.dividido, r.dividido_com || null]
            : [r.data, String(r.nota || "").slice(0, 120) || null]
        );
        let t = Store.data.transactions.find((x) => x && x.pedidoId === r.id);
        if (!t) {
          /* v1.26.0 — dividido? o OUTRO lado recebe a METADE; quem criou
             fica com o valor cheio (foi ele que pagou) */
          Store.addTx({
            type: "out",
            amount: souAutor || !r.dividido ? cheio : Math.round(cheio / 2),
            date: r.data,
            note: r.nota || "",
            catId: "out_ifood",
            cardId: copia ? copia.id : null,
            accId: copia ? null : Store.defaultAccId(),
            pedidoId: r.id,
            pedidoQuem: quem,
            pedidoDividido: !!r.dividido,
            pedidoDivididoCom: r.dividido_com || null,
            pedidoHash: hash
          });
          criados++;
          return;
        }
        if (souAutor) {
          /* meu lançamento já está com o valor certo — só completa os
             campos novos da divisão (os pedidos antigos não tinham) */
          const patchA = {};
          if (t.pedidoDividido !== !!r.dividido)
            patchA.pedidoDividido = !!r.dividido;
          if ((t.pedidoDivididoCom || null) !== (r.dividido_com || null))
            patchA.pedidoDivididoCom = r.dividido_com || null;
          if (t.pedidoQuem !== quem) patchA.pedidoQuem = quem;
          if (t.pedidoHash !== hash) patchA.pedidoHash = hash;
          if (Object.keys(patchA).length) {
            Store.updateTx(t.id, patchA);
            atualizados++;
          }
          return;
        }
        const alvo = r.dividido ? Math.round(cheio / 2) : cheio;
        const patch = {};
        if (Number(t.amount) !== alvo) patch.amount = alvo;
        if (t.date !== r.data) patch.date = r.data;
        if (String(t.note || "") !== String(r.nota || "")) patch.note = r.nota || "";
        const cardId = copia ? copia.id : null;
        if ((t.cardId || null) !== cardId) patch.cardId = cardId;
        if (t.pedidoDividido !== !!r.dividido)
          patch.pedidoDividido = !!r.dividido;
        if ((t.pedidoDivididoCom || null) !== (r.dividido_com || null))
          patch.pedidoDivididoCom = r.dividido_com || null;
        if (t.pedidoHash !== hash) patch.pedidoHash = hash;
        if (t.pedidoQuem !== quem) patch.pedidoQuem = quem;
        if (Object.keys(patch).length) {
          Store.updateTx(t.id, patch);
          atualizados++;
        }
      });
      if (criados || atualizados || apagados)
        return { criados: criados, atualizados: atualizados, apagados: apagados };
      return null;
    }
  };

  /* =====================================================================
     LOGIN + SINCRONIZAÇÃO (o app só conversa por aqui)
     ===================================================================== */
  Store.auth = {
    /* sessão guardada no aparelho (síncrona, usada na abertura do app) */
    session() {
      return readSession();
    },
    onExpired(fn) {
      expiredHook = fn;
    },

    async signIn(email, pass) {
      const j = await supa("/auth/v1/token?grant_type=password", {
        method: "POST",
        auth: false,
        body: JSON.stringify({ email: email, password: pass })
      });
      saveSession(normSession(j));
      db = null;
      Store.init();
      return true;
    },

    async signUp(email, pass) {
      const j = await supa("/auth/v1/signup", {
        method: "POST",
        auth: false,
        body: JSON.stringify({
          email: email,
          password: pass,
          /* link de confirmação do cadastro também volta para este app */
          email_redirect_to: location.origin + location.pathname
        })
      });
      if (!j || !j.access_token)
        throw new Error("Confirme o link enviado ao seu e-mail");
      saveSession(normSession(j));
      db = null;
      Store.init();
      return true;
    },

    /* "Esqueci minha senha": manda um link de redefinição pro e-mail.
       O Supabase responde 200 mesmo quando o e-mail não existe (não vaza
       quem tem conta) — por isso o retorno é sempre o mesmo texto. */
    async recover(email) {
      /* Destino do link do e-mail. Atenção: o GoTrue lê o redirect_to na
         QUERY STRING — no corpo do POST ele é ignorado e o link volta pro
         Referer (a raiz do github.io, onde não existe site → 404 do GitHub).
         Mandamos nos dois lugares por segurança. */
      const destino = location.origin + location.pathname;
      await supa(
        "/auth/v1/recover?redirect_to=" + encodeURIComponent(destino),
        {
          method: "POST",
          auth: false,
          body: JSON.stringify({ email: email, redirect_to: destino })
        }
      );
      return true;
    },

    /* troca a senha depois que o link de recuperação foi aceito */
    async setPassword(nova) {
      await sessaoViva();
      await supa("/auth/v1/user", {
        method: "PUT",
        body: JSON.stringify({ password: nova })
      });
      return true;
    },

    /* entra pelo Google (redireciona e volta para cá com os tokens) */
    async signInGoogle() {
      let challenge = "";
      try {
        const bytes = new Uint8Array(32);
        crypto.getRandomValues(bytes);
        const verifier = btoa(String.fromCharCode.apply(null, Array.from(bytes)))
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");
        const dig = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(verifier)
        );
        challenge = btoa(
          String.fromCharCode.apply(null, Array.from(new Uint8Array(dig)))
        )
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");
        try {
          localStorage.setItem(PKCE_KEY, verifier);
        } catch (e) {}
      } catch (e) {
        challenge = "";
      }
      const volta = location.origin + location.pathname + location.search;
      let url =
        CLOUD_URL +
        "/auth/v1/authorize?provider=google&redirect_to=" +
        encodeURIComponent(volta);
      if (challenge)
        url +=
          "&code_challenge=" +
          encodeURIComponent(challenge) +
          "&code_challenge_method=s256";
      location.href = url;
    },

    /* a página voltou do Google com os tokens na URL? */
    async consumeRedirect() {
      const hash = location.hash ? location.hash.slice(1) : "";
      const busca = location.search ? location.search.slice(1) : "";
      const hp = new URLSearchParams(hash);
      const qp = new URLSearchParams(busca);
      const code = qp.get("code");
      let sessao = null;
      /* link expirado/inválido: o Supabase devolve #error=… e nada de token.
         Antes o app só mostrava a tela de login sem explicar nada. */
      if (!hp.get("access_token") && !code && hp.get("error")) {
        const cod = String(hp.get("error_code") || hp.get("error") || "");
        try {
          history.replaceState(null, "", location.pathname);
        } catch (e) {}
        return /expired|otp|invalid/i.test(cod) ? "expirado" : "erro";
      }
      if (hp.get("access_token")) {
        sessao = normSession({
          access_token: hp.get("access_token"),
          refresh_token: hp.get("refresh_token"),
          expires_in: hp.get("expires_in"),
          token_type: hp.get("token_type")
        });
      } else if (code) {
        let verifier = null;
        try {
          verifier = localStorage.getItem(PKCE_KEY);
        } catch (e) {}
        if (!verifier) return false;
        const j = await supa("/auth/v1/token?grant_type=pkce", {
          method: "POST",
          auth: false,
          body: JSON.stringify({ auth_code: code, code_verifier: verifier })
        });
        sessao = normSession(j);
      } else {
        return false;
      }
      try {
        localStorage.removeItem(PKCE_KEY);
      } catch (e) {}
      if (!sessao || !sessao.user_id) throw new Error("Falha ao entrar");
      const recuperando = hp.get("type") === "recovery";
      saveSession(sessao);
      db = null;
      Store.init();
      history.replaceState(null, "", location.pathname + "#home");
      /* "recovery": veio do link de recuperação → falta escolher a senha nova */
      return recuperando ? "recovery" : true;
    },

    async signOut() {
      if (pushTimer) {
        clearTimeout(pushTimer);
        pushTimer = null;
      }
      try {
        if (readSession()) await supa("/auth/v1/logout", { method: "POST" });
      } catch (e) {}
      dropSession();
      db = null;
      syncState = "idle";
      syncAt = null;
    },

    /* puxa o que está na nuvem; devolve o que aconteceu */
    pull() {
      return puxar();
    },
    /* ---- v1.11.1: fila de sincronização e conflito entre aparelhos ---- */
    pendentes() {
      return pendCount;
    },
    onConflict(fn) {
      conflictHook = fn;
    },
    /* manda o que está pendente (chamado ao abrir o app) */
    reenviar() {
      reenviar();
    },
    /* troca o que está aqui pelos dados da nuvem (mantém cópia local) */
    aplicarNuvem() {
      return puxar(true);
    },
    /* cópia guardada antes de baixar da nuvem / importar */
    guardarCopia() {
      return guardarCopiaLocal();
    },
    copia() {
      return lerCopiaLocal();
    },
    /* v1.24.1 — as cópias com resumo de cada uma (data + contagem) */
    copias() {
      return lerCopias().map(function (c) {
        const d = (c && c.dados) || {};
        const tx = Array.isArray(d.transactions) ? d.transactions : [];
        return {
          em: c.em,
          tx: tx.length,
          entradas: tx.filter((t) => t && t.type === "in").length,
          cards: Array.isArray(d.cards) ? d.cards.length : 0,
          third: Array.isArray(d.third) ? d.third.length : 0
        };
      });
    },
    /* v1.24.1 — COMPARA a cópia com o que está no aparelho AGORA e devolve
       o que a cópia tem e os dados atuais NÃO têm (comparação por id) */
    conferirCopia(em) {
      const lista = lerCopias();
      const c = (em && lista.find((x) => x && x.em === em)) || lista[0];
      if (!c || !c.dados) return null;
      const d = c.dados;
      const tem = function (arr, id) {
        return (arr || []).some((x) => x && x.id === id);
      };
      const falta = { tx: [], third: [], cards: [] };
      (Array.isArray(d.transactions) ? d.transactions : []).forEach(function (t) {
        if (t && t.id && !tem(db.transactions, t.id)) falta.tx.push(t);
      });
      (Array.isArray(d.third) ? d.third : []).forEach(function (t) {
        if (t && t.id && !tem(db.third, t.id)) falta.third.push(t);
      });
      (Array.isArray(d.cards) ? d.cards : []).forEach(function (c2) {
        if (c2 && c2.id && !tem(db.cards, c2.id)) falta.cards.push(c2);
      });
      return { em: c.em, falta: falta };
    },
    /* v1.24.1 — traz de volta SÓ o que falta (nunca apaga o que já está
       aqui): adiciona por id os ausentes, persiste e reenvia p/ a nuvem */
    recuperarFaltantes(em) {
      const r = Store.auth.conferirCopia(em);
      if (!r) return null;
      let n = 0;
      (r.falta.tx || []).forEach((t) => {
        db.transactions.push(t);
        n++;
      });
      (r.falta.third || []).forEach((t) => {
        db.third.push(t);
        n++;
      });
      (r.falta.cards || []).forEach((c) => {
        db.cards.push(c);
        n++;
      });
      if (n) persist();
      return { em: r.em, recuperados: n, falta: r.falta };
    },
    /* volta para a cópia guardada e a reenvia para a nuvem */
    restaurarCopia(em) {
      const lista = lerCopias();
      const c = (em && lista.find((x) => x && x.em === em)) || lista[0];
      if (!c || !c.dados) return false;
      db = c.dados;
      migrate(); /* v1.28.0: cópia antiga não tem os campos novos */
      syncState = "idle";
      persist(); /* salva aqui e agenda o envio */
      return true;
    },

    /* envia o que está neste aparelho */
    async push() {
      const s = readSession();
      if (!s) return "no-session";
      Store.init();
      try {
        const vivo = await sessaoViva();
        syncState = "saving";
        avisarSync();
        const quando = new Date().toISOString();
        /* o que está saindo AGORA: se entrar uma alteração durante o envio,
           ela continua na fila em vez de sumir da contagem (v1.11.1) */
        const marcador = pendCount;
        await supa("/rest/v1/user_data", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            user_id: vivo.user_id,
            data: db,
            updated_at: quando
          })
        });
        db.updatedAt = quando;
        guardarLocal();
        pendCount = Math.max(0, pendCount - marcador);
        guardarPend();
        syncState = "ok";
        syncAt = Date.now();
        avisarSync();
        return "ok";
      } catch (e) {
        syncState =
          typeof navigator !== "undefined" && navigator.onLine === false
            ? "offline"
            : "error";
        /* v1.11.1: nada de ficar esperando você mexer de novo — reenvia */
        agendarTentativa(45000);
        if (e.status === 401) sessaoInvalida();
        avisarSync();
        throw e;
      }
    },

    /* botão "Sincronizar agora": puxa e, se precisar, envia */
    async syncNow() {
      const r = await puxar();
      if (r === "local-newer" || r === "empty") await Store.auth.push();
      return r;
    },

    /* dados que já existiam neste aparelho antes do login */
    legacyInfo() {
      try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        const d = JSON.parse(raw);
        if (!d || !Array.isArray(d.transactions)) return null;
        return {
          tx: d.transactions.length,
          cards: (d.cards || []).length,
          third: (d.third || []).length
        };
      } catch (e) {
        return null;
      }
    },
    useLegacy() {
      try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return false;
        const d = JSON.parse(raw);
        if (!d || !Array.isArray(d.transactions)) return false;
        db = d;
        if (!db.categories) db.categories = DEFAULT_CATS.slice();
        migrate();
        Store.save();
        return true;
      } catch (e) {
        return false;
      }
    },
    startFresh() {
      db = seed();
      migrate(); /* v1.28.0: o seed não tem os campos novos da migração */
      Store.save();
      return true;
    },

    status() {
      const s = readSession();
      return {
        logged: !!s,
        email: (s && s.email) || "",
        sync: syncState,
        label: rotuloSync()
      };
    }
  };

  window.Store = Store;
})();
