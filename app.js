/* =====================================================================
   app.js — telas, modais e interações do MVP
   ===================================================================== */
(function () {
  "use strict";

  Store.init();

  /* ---------------- versão do app ----------------
     >>> ao publicar uma atualização: mude AQUI e no sw.js (mesmo número) */
  const APP_VERSION = "1.34.0";
  const BUILD_DATE = "24/12/2026"; /* data da publicação */

  /* ---------------- helpers ---------------- */
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );

  const MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  const DIAS = ["dom","seg","ter","qua","qui","sex","sáb"];

  function fmt(cents) {
    return (cents / 100).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL"
    });
  }
  function fmtShort(cents) {
    const v = cents / 100;
    if (Math.abs(v) >= 1000)
      return "R$ " + (v / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "k";
    return v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  }
  function parseMoney(s) {
    s = String(s == null ? "" : s).trim().replace(/R\$\s?/g, "");
    if (!s) return 0;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    s = s.replace(/[^\d.\-]/g, "");
    const n = parseFloat(s);
    return isNaN(n) ? 0 : Math.round(n * 100);
  }
  function today() {
    return new Date().toISOString().slice(0, 10);
  }
  function monthKey(iso) {
    return iso.slice(0, 7);
  }
  function monthLabel(mk) {
    const [y, m] = mk.split("-");
    return MESES[Number(m) - 1] + " " + y;
  }
  function addMonths(mk, n) {
    const [y, m] = mk.split("-").map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
  }
  function dateLabel(iso) {
    const t = today();
    if (iso === t) return "hoje";
    const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    if (iso === y) return "ontem";
    const [yy, mm, dd] = iso.split("-");
    const d = new Date(Number(yy), Number(mm) - 1, Number(dd));
    return DIAS[d.getDay()] + ", " + dd + "/" + mm;
  }
  function fullDate(iso) {
    const [y, m, d] = iso.split("-");
    return d + "/" + m + "/" + y;
  }
  /* data curta DD/MM — os pills da v1.14.0 mostram a compra e o vencimento
     lado a lado, e o ano só polui ali */
  function ddmmaa(iso) {
    return typeof iso === "string" && iso.length >= 10
      ? iso.slice(8, 10) + "/" + iso.slice(5, 7)
      : "";
  }
  /* v1.14.0 — aviso ao editar uma parcela de cartão: a compra foi feita em
     um dia e a parcela vence em outro. Mostra os dois sem obrigar ninguém a
     adivinhar por que a data não é a que foi digitada. */
  function infoCompra(t) {
    if (!t || !Store.compraDifere(t)) return "";
    return (
      '<div class="ciclo">🛒 Comprado em <b>' + esc(fullDate(Store.dataCompra(t))) +
      "</b> · esta parcela <b>vence em " + esc(fullDate(t.date)) +
      "</b>. O caixa desconta no vencimento da fatura — a data da compra fica " +
      "guardada junto (é ela que viaja no link de terceiro).</div>"
    );
  }
  function catIcon(id) {
    const c = Store.cat(id);
    return c ? c.icon : "📦";
  }
  function catName(id) {
    const c = Store.cat(id);
    return c ? c.name : "Sem categoria";
  }
  function destLabel(t) {
    if (t.cardId) {
      const c = Store.card(t.cardId);
      return c
        ? c.name + (c.final ? " •" + c.final : "") + (c.par ? " 🤝" : "")
        : "Cartão";
    }
    if (t.accId) {
      const a = Store.account(t.accId);
      return a ? a.name : "Conta";
    }
    return "";
  }
  const CARD_COLORS = ["#0f172a", "#2563eb", "#7c3aed", "#db2777", "#059669", "#d97706"];

  /* ---------------- estado de navegação ---------------- */
  const state = {
    route: "home",
    month: monthKey(today()),
    txFilter: "all",
    thirdFilter: "open",
    /* visão do menu de terceiros: "mes" (padrão) · "geral" · "p:NOME" */
    thirdView: "mes",
    /* pessoa escolhida no filtro da visão por mês ("" = todas) */
    thirdPerson: "",
    /* v1.21.0 — cartão escolhido nos filtros de Lançamentos/Terceiros:
       "" = todos · "none" = o que NÃO foi pago com cartão */
    txCard: "",
    thirdCard: "",
    /* v1.23.0 — aba 🛵 iFood: filtro por quem ("", "eu", "ela") e cartão */
    ifoodQuem: "",
    ifoodCard: "",
    /* busca de lançamentos (lupa) */
    busca: "",
    /* agrupamento da lista: "dia" (padrão) · "cat" (por categoria) */
    txAgrup: "dia",
    /* mês mostrado DENTRO da folha de conciliação (v1.13.0) — guardado à
       parte para as setinhas dela não mudarem a aba de Lançamentos */
    concMes: "",
    /* relatórios: categoria em destaque ("" = todas) e mês de comparação */
    repCat: "",
    repCmp: "",
    /* gasto de terceiro recebido por QR/link (v1.9.0): dados validados e a
       consulta original, para o hash da barra de endereço não se perder */
    qr: null,
    qrRaw: "",
    /* convite do cartão compartilhado aberto por link/QR (v1.17.0) */
    parQ: null,
    parRaw: ""
  };

  /* =====================================================================
     ESCALA DA INTERFACE (Ajustes → barra deslizante)
     Guardada por aparelho — cada celular fica do jeito do seu dono.
     ===================================================================== */
  const ESCALA_MIN = 80;
  const ESCALA_MAX = 150;
  function escalaLida() {
    let v = 0;
    try { v = Number(localStorage.getItem("fin_escala")); } catch (e) { v = 0; }
    if (!(v >= ESCALA_MIN && v <= ESCALA_MAX)) v = 100;
    return v;
  }
  function aplicarEscala(v) {
    v = Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, Number(v) || 100));
    /* zoom (e não transform): o conteúdo reflui como se a tela fosse
       maior/menor, em vez de só crescer e vazar para os lados */
    document.documentElement.style.zoom = v / 100;
    const rot = document.getElementById("escalaVal");
    if (rot) rot.textContent = v + "%";
    return v;
  }
  function salvarEscala(v) {
    v = aplicarEscala(v);
    try { localStorage.setItem("fin_escala", String(v)); } catch (e) { /* sem espaço */ }
    return v;
  }
  aplicarEscala(escalaLida()); /* aplica já na abertura, antes do 1º render */
  let pendingConfirm = null;
  let pendingCancel = null;

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  let pendingUndo = null;
  function toast(msg, undo) {
    const el = $("#toast");
    clearTimeout(toastTimer);
    pendingUndo = typeof undo === "function" ? undo : null;
    el.innerHTML = esc(msg) +
      (pendingUndo ? ' <button class="toast-undo" data-act="toast-undo">↩ Desfazer</button>' : "");
    el.classList.add("show");
    /* com desfazer o aviso fica mais tempo na tela */
    toastTimer = setTimeout(() => {
      el.classList.remove("show");
      pendingUndo = null;
    }, pendingUndo ? 6000 : 2200);
  }
  function esconderToast() {
    $("#toast").classList.remove("show");
    clearTimeout(toastTimer);
    const fn = pendingUndo;
    pendingUndo = null;
    return fn;
  }

  /* ---------------- notificação fora do app (Android/iOS instalado) --------------
     O aviso só sai quando o app está aberto ou em segundo plano curto —
     PWA não tem servidor de push. Mesmo assim ajuda: o celular mostra a
     notificação na barra mesmo com o app minimizado. */
  function temNotif() {
    try {
      return (
        "Notification" in window &&
        (Notification.permission === "granted" ||
          localStorage.getItem("fin_notif") === "on")
      );
    } catch (e) { return false; }
  }
  function notificar(titulo, corpo) {
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      const op = { body: corpo || "", icon: "icon-192.png", badge: "icon-192.png", tag: "fin" };
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        navigator.serviceWorker.getRegistration().then((reg) => {
          if (reg) reg.showNotification(titulo, op);
          else new Notification(titulo, op);
        }).catch(() => { try { new Notification(titulo, op); } catch (e) {} });
      } else {
        new Notification(titulo, op);
      }
    } catch (e) { /* navegador não permite */ }
  }
  function pedirNotificacao() {
    if (!("Notification" in window)) return Promise.resolve("unsupported");
    if (Notification.permission === "granted") return Promise.resolve("granted");
    if (Notification.permission === "denied") return Promise.resolve("denied");
    return Notification.requestPermission().then((p) => {
      try { localStorage.setItem("fin_notif", p === "granted" ? "on" : "off"); } catch (e) {}
      return p;
    });
  }

  /* ---------------- sheet (modal) ---------------- */
  function openSheet(html) {
    $("#modal-root").innerHTML =
      '<div class="sheet-back" data-act="close-modal"></div><div class="sheet">' +
      '<div class="grab"></div>' + html + "</div>";
    /* estado inicial do parcelamento (só aparece ao escolher o cartão) */
    syncParcelas($("#modal-root form"));
    syncFatura($("#modal-root form"));
    /* foca só nos campos onde digitar é o primeiro passo — evita que o
       teclado abra sozinho ao mexer nos Ajustes */
    const f = $(
      "#modal-root [data-form='tx'] input[name='amount'], " +
        "#modal-root [data-form='third'] input[name='amount'], " +
        "#modal-root [data-form='pagamento'] input[name='valor'], " +
        "#modal-root [data-form='card'] input[name='name']"
    );
    if (f) setTimeout(() => f.focus(), 60);
  }
  function closeSheet() {
    const cancelou = pendingCancel;
    qrPararCam(); /* leitor de QR aberto: desliga a câmera ao fechar */
    $("#modal-root").innerHTML = "";
    pendingConfirm = null;
    pendingConfirm2 = null;
    pendingCancel = null;
    if (cancelou) cancelou();
  }
  function askConfirm(title, text, fn, okLabel, onCancel) {
    pendingConfirm = fn;
    pendingCancel = typeof onCancel === "function" ? onCancel : null;
    openSheet(
      '<h2>' + esc(title) + "</h2>" +
      '<p style="color:var(--ink-2);font-size:14.5px;line-height:1.5;margin:0 0 18px">' + esc(text) + "</p>" +
      '<div class="form-actions"><button class="btn ghost" data-act="close-modal">Cancelar</button>' +
      '<button class="btn danger" data-act="confirm-yes">' + esc(okLabel || "Excluir") + "</button></div>"
    );
  }
  /* confirmação com DOIS caminhos (ex.: "só esta parcela" ou "a compra toda") */
  let pendingConfirm2 = null;
  function askConfirmDuas(title, text, op1, op2) {
    pendingConfirm2 = { op1: op1, op2: op2 };
    openSheet(
      '<h2>' + esc(title) + "</h2>" +
      '<p style="color:var(--ink-2);font-size:14.5px;line-height:1.5;margin:0 0 18px">' + esc(text) + "</p>" +
      '<div class="form-actions dupla">' +
      '<button class="btn ghost" data-act="close-modal">Cancelar</button>' +
      '<button class="btn danger" data-act="confirm-a">' + esc(op1.rot) + "</button>" +
      '<button class="btn danger" data-act="confirm-b">' + esc(op2.rot) + "</button>" +
      "</div>"
    );
  }

  /* =====================================================================
     EXCLUSÃO COM "DESFAZER" (guarda uma cópia antes de apagar)
     ===================================================================== */
  function excluirTxCopia(copia, gid, tudo) {
    /* v1.20 - o lançamento era num cartão 🤝 (tinha gasto no vínculo)?
       Excluir AQUI apaga o gasto dos DOIS lados; o "Desfazer" traz os
       dois de volta. Mesma regra do botão 🗑 dos Terceiros.
       v1.22 - era uma divisão automática? Ela some (e volta) junto.
       v1.23 - era um pedido da aba 🛵? Ele some (e volta) junto. */
    const espelhar = function (x) {
      if (x && x.gastoId) Store.par.removerGasto(x.gastoId).catch(function () {});
      if (x && x.divId) Store.par.removerDivisao(x.divId).catch(function () {});
      if (x && x.pedidoId && Store.pedidos)
        Store.pedidos.remover(x).catch(function () {});
    };
    const desfazerGasto = function (x) {
      if (x && x.gastoId) Store.par.restaurarGasto(x.gastoId).catch(function () {});
      if (x && x.divId) Store.par.reabrirDivisao(x.divId).catch(function () {});
      if (x && x.pedidoId && Store.pedidos)
        Store.pedidos.restaurar(x).catch(function () {});
    };
    if (tudo) {
      const itens = Store.txGroup(gid).map((x) => Object.assign({}, x));
      Store.removeTxGroup(gid);
      itens.forEach(espelhar);
      render();
      toast(itens.length + " parcela(s) excluída(s)", () => {
        itens.forEach(Store.restoreTx);
        itens.forEach(desfazerGasto);
        render();
        toast("Exclusão desfeita ✓");
      });
      return;
    }
    /* v1.15.0 - se o lançamento tinha cobrança vinculada, ela some junto
       e volta no desfazer (os dois são restaurados) */
    const vinc = splitDoTx(copia.id);
    if (vinc) Store.removeThird(vinc.id);
    Store.removeTx(copia.id);
    espelhar(copia);
    render();
    toast(vinc ? "Lançamento e cobrança excluídos" : "Lançamento excluído", () => {
      Store.restoreTx(copia);
      if (vinc) Store.restoreThird(vinc);
      desfazerGasto(copia);
      render();
      toast("Exclusão desfeita ✓");
    });
  }
  function excluirThirdCopia(copia, gid, tudo) {
    /* v1.19 — registro espelhado do cartão compartilhado: excluir AQUI
       exclui o gasto dos DOIS lados (e o "Desfazer" traz de volta) */
    const espelhar = function (x) {
      if (x && x.gastoId) Store.par.removerGasto(x.gastoId).catch(function () {});
      /* v1.22: divisão automática com a pessoa do vínculo some junto */
      if (x && x.divId) Store.par.removerDivisao(x.divId).catch(function () {});
    };
    const desfazer = function (x) {
      if (x && x.gastoId) Store.par.restaurarGasto(x.gastoId).catch(function () {});
      if (x && x.divId) Store.par.reabrirDivisao(x.divId).catch(function () {});
    };
    if (tudo) {
      const itens = Store.thirdGroup(gid).map((x) => Object.assign({}, x));
      Store.removeThirdGroup(gid);
      itens.forEach(espelhar);
      render();
      toast(itens.length + " parcela(s) excluída(s)", () => {
        itens.forEach(Store.restoreThird);
        itens.forEach(desfazer);
        render();
        toast("Exclusão desfeita ✓");
      });
      return;
    }
    Store.removeThird(copia.id);
    espelhar(copia);
    render();
    toast("Registro excluído", () => {
      Store.restoreThird(copia);
      desfazer(copia);
      render();
      toast("Exclusão desfeita ✓");
    });
  }

  /* =====================================================================
     TELA: PAINEL
     ===================================================================== */
  /* comparativo simples: saídas deste mês vs saídas do mês anterior */
  function cmpMesHtml(out) {
    const prev = addMonths(state.month, -1);
    const prevOut = Store.sumOut(Store.txOfMonth(prev));
    if (!prevOut && !out) return "";            /* nada a comparar */
    if (!prevOut)
      return '<div class="cmp">📈 Primeiro mês com gastos registrados — sem comparação ainda</div>';
    const rot = monthLabel(prev);
    const d = out - prevOut;
    const pct = Math.round((Math.abs(d) / prevOut) * 100);
    if (pct < 1)
      return '<div class="cmp">↔️ Gastos praticamente iguais aos de ' + esc(rot) +
        " · " + fmt(out) + "</div>";
    const menos = d < 0;
    return (
      '<div class="cmp ' + (menos ? "ok" : "bad") + '">' +
      (menos ? "👇" : "👆") + " Gastos <b>" + pct + "% " + (menos ? "a menos" : "a mais") +
      "</b> que em " + esc(rot) + " · " + fmt(out) + " vs " + fmt(prevOut) + "</div>"
    );
  }

  /* v1.28.0 — aviso na Home: fatura que já venceu e ainda não foi marcada
     como paga (o limite continua travado nela até o✅) */
  function faturasPendentesHtml() {
    const hoje = today();
    const mkAgora = hoje.slice(0, 7);
    const desde = String(Store.data.faturasPagasDesde || "0000-00-00");
    const itens = [];
    Store.cards().forEach(function (c) {
      if (Store.cardKind(c) !== "credito") return;
      [mkAgora, addMonths(mkAgora, -1)].forEach(function (k) {
        const diaDue = Math.min(Number(c.due) || 10, 28);
        const p = k.split("-").map(Number);
        const d = new Date(p[0], p[1] - 1, diaDue);
        const iso =
          d.getFullYear() +
          "-" +
          String(d.getMonth() + 1).padStart(2, "0") +
          "-" +
          String(d.getDate()).padStart(2, "0");
        if (iso > hoje || iso < desde) return; /* futura ou regra antiga */
        if (Store.faturaPaga(c.id, k)) return; /* marcada ✓ */
        const inv = Store.cardInvoice(c.id, k);
        if (!inv.total) return; /* sem fatura neste mês */
        itens.push({ c: c, mk: k, total: inv.total, iso: iso });
      });
    });
    if (!itens.length) return "";
    return (
      '<div class="card fat-alert">' +
      '<div class="fat-t">⚠️ Fatura vencida sem marcar como paga</div>' +
      itens
        .map(function (x) {
          return (
            '<div class="fat-l"><span>' +
            esc(x.c.name) +
            " · " +
            esc(monthLabel(x.mk)) +
            "</span><b>" +
            fmt(x.total) +
            "</b></div>" +
            '<div class="fat-d">venceu em ' +
            x.iso.slice(8, 10) +
            "/" +
            x.iso.slice(5, 7) +
            " — o limite segue travado até você marcar ✅</div>"
          );
        })
        .join("") +
      '<div style="height:8px"></div>' +
      '<button class="btn ghost small" data-act="goto" data-route="cards">Marcar nas 💳 Cartões</button>' +
      "</div>"
    );
  }

  function viewHome() {
    const mk = state.month;
    const list = Store.txOfMonth(mk);
    const inc = Store.sumIn(list);
    const out = Store.sumOut(list);
    const saldo = inc - out;
    const tdOpen = Store.thirdOpenSum();
    const before = Store.balanceBefore(mk);
    const cash = before + saldo;
    const prevLabel = monthLabel(addMonths(mk, -1));
    /* v1.24.0: o que DÁ PARA GASTAR × o que é RESERVA de emergência */
    const disp = Store.caixaDisponivel(mk);
    const resv = Store.caixaReserva(mk);
    const antesDisp = Store.caixaDisponivel(addMonths(mk, -1));
    const temReserva = resv !== 0 || Store.accounts().some((a) => a && a.reserva);
    const cards = Store.cards();
    /* "Faturas do mês" = só cartão de crédito: vale não tem fatura e
       empréstimo tem parcela própria (mostrada no rosto dele) */
    const faturas = cards.filter((c) => Store.cardKind(c) === "credito");
    const invTotal = faturas.reduce((s, c) => s + Store.cardInvoice(c.id, mk).total, 0);
    const somaContas = Store.accBalances(mk).reduce((s, x) => s + x.v, 0);

    if (!list.length && !cards.length && !Store.data.third.length && Store.openingTotal() === 0) {
      return (
        headerHome() +
        '<div class="empty"><div class="big">💸</div><h3>Vamos começar</h3>' +
        "<p>Registre seu primeiro lançamento, cadastre seus cartões de crédito e controle quem gasta com o seu cartão.</p>" +
        '<div class="form-actions">' +
        '<button class="btn" data-act="new-tx">Novo lançamento</button>' +
        "</div>" +
        '<div style="height:10px"></div>' +
        '<button class="btn ghost" data-act="settings">💰 Definir meu dinheiro (contas)</button>' +
        '<div style="height:10px"></div>' +
        '<button class="btn ghost" data-act="new-card">Cadastrar cartão</button>' +
        /* v1.30.0 — o simulador também aparece para quem ainda não
           registrou nada (a análise usa o que você digitar) */
        '<div style="height:10px"></div>' +
        '<button class="sim-open" type="button" data-act="simular">' +
        '<span class="sim-ico" aria-hidden="true">🧭</span>' +
        "<span><b>Simular uma compra</b>" +
        "<small>valor, parcelas e se cabe no seu orçamento</small></span>" +
        "</button>" +
        "</div>"
      );
    }

    const recent = Store.data.transactions
      .filter((t) => t.date <= today())
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
      .slice(0, 6);

    return (
      headerHome() +
      /* caixa acumulado — v1.24.0: sem reserva é o Caixa de sempre;
         com reserva, o número principal vira o DISPONÍVEL e a reserva
         aparece na linha embaixo (nada some) */
      '<div class="card hero">' +
      '<div class="label">' +
      (temReserva ? "Disponível em " : "Caixa em ") +
      esc(monthLabel(mk)) +
      "</div>" +
      '<div class="value' + (disp < 0 ? " neg" : "") + '">' + fmt(disp) + "</div>" +
      (temReserva
        ? '<div class="carry">🛡️ Reserva ' +
          fmt(resv) +
          " · total " +
          fmt(cash) +
          "</div>"
        : "") +
      '<div class="carry">' +
      (before === 0
        ? "→ Saldo anterior: nenhum (primeiro mês)"
        : "↳ veio de " + esc(prevLabel) + ": " + fmt(antesDisp)) +
      "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot g"></i>Entradas</div><div class="v">' + fmt(inc) + "</div></div>" +
      '<div><div class="k"><i class="dot r"></i>Saídas</div><div class="v">' + fmt(out) + "</div></div>" +
      '<div><div class="k"><i class="dot b"></i>Saldo do mês</div><div class="v' + (saldo < 0 ? " neg" : "") + '">' + fmt(saldo) + "</div></div>" +
      "</div>" +
      cmpMesHtml(out) +
      "</div>" +

      /* v1.24.0: o veredicto — dá para viver com o que entra? */
      compatHtml(mk) +

      /* v1.30.0 — 🧭 simulador: dá para comprar ANTES de comprar? */
      '<button class="sim-open" type="button" data-act="simular">' +
      '<span class="sim-ico" aria-hidden="true">🧭</span>' +
      "<span><b>Simular uma compra</b>" +
      "<small>valor, parcelas e se cabe no seu orçamento</small></span>" +
      "</button>" +

      /* v1.28.0: fatura vencida que ainda não foi marcada como paga */
      faturasPendentesHtml() +

      /* contas: saldo separado de cada uma (soma = caixa acima) */
      '<div class="sec-title">💰 Contas <button data-act="move">💸 transferir</button></div>' +
      '<div class="card pad0">' +
      Store.accBalances(mk).map(accRow).join("") +
      '<div class="acc-row total"><span>💰 Total</span><b>' + fmt(somaContas) + "</b></div>" +
      ultimaMovHtml() +
      "</div>" +

      /* indicadores */
      '<div class="grid3">' +
      mini("💳", "Faturas do mês", faturas.length ? fmt(invTotal) : "—") +
      mini("👥", "A receber", fmt(tdOpen), "warn") +
      mini("🧾", "Lançamentos", String(list.length)) +
      "</div>" +

      /* cartões */
      (cards.length
        ? '<div class="sec-title">Cartões <button data-act="goto" data-route="cards">ver todos</button></div>' +
          '<div class="card pad0">' +
          cards.slice(0, 3).map((c) => cardRow(c, mk)).join("") +
          "</div>"
        : '<div class="sec-title">Cartões</div>' +
          '<div class="card"><button class="btn ghost" data-act="new-card">+ Cadastrar cartão, vale ou empréstimo</button></div>') +

      /* recentes */
      '<div class="sec-title">Últimos lançamentos <button data-act="goto" data-route="tx">ver todos</button></div>' +
      (recent.length
        ? '<div class="rows">' + recent.map(rowTx).join("") + "</div>"
        : '<div class="card" style="text-align:center;color:var(--ink-2);font-size:14px">Nenhum lançamento em ' + esc(monthLabel(mk)) + "</div>")
    );
  }

  /* linha de conta com saldo (usada no Painel) */
  function accRow(x) {
    return (
      '<div class="acc-row"><span class="ai">' + (x.a.icon || "🏦") + " " + esc(x.a.name) +
      (x.a.reserva ? ' <span class="pill par-pill">🛡️</span>' : "") + "</span>" +
      '<b class="' + (x.v < 0 ? "neg" : "") + '">' + fmt(x.v) + "</b></div>"
    );
  }

  /* v1.24.0 — o veredicto: dá para viver com o que entra?
     Mostra o mês atual + a média dos últimos 3 meses (inclui o atual). */
  function compatHtml(mk) {
    const l = Store.txOfMonth(mk);
    const inc = Store.sumIn(l);
    const out = Store.sumOut(l);
    if (!inc && !out) return "";
    const dif = inc - out;
    /* v1.30.0 — média de3 meses virou fonte única no store (a mesma
       que o 🧭 simulador usa) */
    const mDif = Store.medias3(mk).sobra;
    const ok = dif >= 0;
    return (
      '<div class="card compat ' + (ok ? "ok" : "warn") + '">' +
      '<div class="compat-t">📊 Compatibilidade</div>' +
      '<div class="compat-v">' +
      (ok
        ? "✅ Sobrou " + fmt(dif) + " este mês"
        : "⚠️ Gastou " + fmt(-dif) + " a mais do que entrou") +
      "</div>" +
      '<div class="compat-s">Entrou ' +
      fmt(inc) +
      " · Saiu " +
      fmt(out) +
      " · média de 3 meses: " +
      (mDif >= 0 ? "+" : "−") +
      fmt(Math.abs(mDif)) +
      "/mês</div>" +
      "</div>"
    );
  }

  /* =====================================================================
     v1.30.0 — 🧭 SIMULADOR DE COMPRA (só análise · NADA é gravado)
     "Dá para comprar?" antes de efetuar: a parcela mês a mês com a
     sobra que o USUÁRIO digita (renda fixa) menos o gasto MÉDIO real
     dele (últimos3 meses), o CAIXA para o à vista e o LIMITE para o
     cartão. Nada disso escreve em transactions/third/cards.
     ===================================================================== */
  function simularCompra(v) {
    const hoje = today();
    const mkAgora = hoje.slice(0, 7);
    const med = Store.medias3(mkAgora);
    /* v1.31.0 — GASTO FUTURO: o "livre" é média; o que já está combinado
       (parcelas lançadas + 🔁 contas fixas) entra com valor EXATO, mês a
       mês — ver Store.gastoPrevisto() */
    const livre = Store.mediaVariavel3(mkAgora);
    const renda = Math.max(0, Math.round(v.renda || 0));
    const valor = Math.max(0, Math.round(v.valor || 0));
    const gastoAtual = Store.gastoPrevisto(mkAgora, livre);
    const sobra = renda - gastoAtual;
    const cartao = v.cartaoId ? Store.card(v.cartaoId) : null;
    /* TRUE = tem cartão de crédito (aí sim existe parcelamento) */
    const temCartao = !!cartao && Store.cardKind(cartao) === "credito";

    /* parcelas só existem no cartão de crédito — sem cartão é à vista */
    const n = temCartao ? Math.max(1, Math.min(60, Math.round(v.parc || 1))) : 1;
    const valores = parcelaValores(valor, n, "total");
    const lista = Array.isArray(valores) ? valores : [valor];

    /* mês da1ª parcela: no cartão cai no VENCIMENTO da fatura (v1.25) */
    let mk0 = mkAgora;
    if (temCartao) {
      const ciclo = Store.cicloFatura(cartao.id, hoje);
      if (ciclo && ciclo.vence) mk0 = ciclo.vence.slice(0, 7);
    }

    /* FLUXO: mês a mês — cada mês tem o SEU gasto previsto (compromisso
       exato + livre estimado), acumula e tira cada parcela */
    const linha = [];
    let acum = 0,
      aperto = null,
      pior = null;
    for (let i = 0; i < n; i++) {
      const k = addMonths(mk0, i);
      const gasto = Store.gastoPrevisto(k, livre);
      acum += renda - gasto - lista[i];
      linha.push({
        mk: k, gasto: gasto, compromissos: gasto - livre, livre: livre, acum: acum
      });
      if (!pior || acum < pior.acum) pior = { mk: k, acum: acum };
      if (acum < 0 && !aperto) aperto = { mk: k, falta: -acum };
    }

    /* CAIXA (à vista) e LIMITE (cartão) */
    const caixa = Store.caixaDisponivel(mkAgora);
    const caixaSobra = caixa - valor;
    let limite = null;
    if (temCartao && cartao.limit > 0) {
      const usado = Store.cardUsed(cartao.id);
      const disp = Math.max(0, cartao.limit - usado);
      limite = { total: cartao.limit, usado: usado, disp: disp, cabe: valor <= disp };
    }
    /* quanto tempo levaria juntar o que falta (à vista) */
    const juntar = caixaSobra < 0 && sobra > 0 ? Math.ceil(-caixaSobra / sobra) : null;

    return {
      hoje: hoje, mkAgora: mkAgora, med: med, livre: livre,
      gastoAtual: gastoAtual, renda: renda,
      valor: valor, sobra: sobra, temCartao: temCartao, cartao: cartao,
      n: n, lista: lista, parcela: lista[0], mk0: mk0, linha: linha,
      acum: acum, aperto: aperto, pior: pior, caixa: caixa,
      caixaSobra: caixaSobra, juntar: juntar, limite: limite,
      temHistorico: med.inc > 0 || med.out > 0
    };
  }

  /* o veredicto, em uma frase (o resto é detalhe na lista) */
  function simuladorVeredito(r) {
    /* SEM cartão: o que manda é o caixa (o dinheiro sai agora) */
    if (!r.temCartao) {
      if (r.caixaSobra >= 0)
        return { tipo: "ok", titulo: "✅ DÁ PARA PAGAR À VISTA" };
      if (r.sobra > 0)
        return {
          tipo: "ruim",
          titulo: "❌ FALTA DINHEIRO AGORA",
          nota: "falta " + fmt(-r.caixaSobra) + " · com a sobra de " +
            fmt(r.sobra) + "/mês você junta em " + r.juntar + " mês(es)"
        };
      return {
        tipo: "ruim",
        titulo: "❌ FALTA DINHEIRO AGORA",
        nota: "falta " + fmt(-r.caixaSobra) + " e sua sobra média está zerada"
      };
    }
    /* NO cartão: limite + se as parcelas cabem na sobra */
    if (r.limite && !r.limite.cabe)
      return {
        tipo: "ruim",
        titulo: "❌ NÃO CABE NO LIMITE",
        nota: "valor " + fmt(r.valor) + " × disponível " + fmt(r.limite.disp)
      };
    if (r.aperto && r.acum < 0)
      return {
        tipo: "ruim",
        titulo: "❌ NÃO FECHA",
        nota: "mesmo no fim das " + r.n + " parcelas faltam " + fmt(-r.acum)
      };
    if (r.aperto)
      return {
        tipo: "aviso",
        titulo: "⚠️ APERTADO EM " + monthLabel(r.aperto.mk).toUpperCase(),
        nota: "naquele mês faltam " + fmt(r.aperto.falta) +
          " — mas recupera no fim (sobra acumulada " + fmt(r.acum) + ")"
      };
    /* nunca fica negativo, mas a sobra é fina: sobra − parcela < parcela
       quer dizer que no pior mês sobra MENOS que uma parcela — sem
       margem para imprevisto (com sobra constante este é o caso
       "apertado" possível) */
    if (r.pior.acum < r.parcela)
      return {
        tipo: "aviso",
        titulo: "⚠️ APERTADO",
        nota: "dá, mas no pior mês sobram só " + fmt(r.pior.acum) +
          " — menos que uma parcela (" + fmt(r.parcela) + ")"
      };
    return { tipo: "ok", titulo: "✅ DÁ PARA PAGAR" };
  }

  /* o HTML do resultado (vivo: recalcula a cada tecla) */
  function simuladorHtml(r) {
    if (!r || !r.valor)
      return '<div class="sim-dica">Digite o valor para ver se dá para pagar.</div>';
    const v = simuladorVeredito(r);
    const linhas = [];
    linhas.push(
      (r.temCartao
        ? "Parcela <b>" + fmt(r.parcela) + "</b> × " + r.n +
          " · primeira em <b>" + esc(monthLabel(r.mk0)) + "</b>"
        : "Parcela <b>" + fmt(r.parcela) + "</b> · pagamento único") +
      (r.n > 1 ? " · última " + fmt(r.lista[r.lista.length - 1]) : "")
    );
    linhas.push(
      "Renda digitada " + fmt(r.renda) + "/mês · gasto médio do que é livre " +
      fmt(r.livre) + "/mês"
    );
    /* v1.31.0 — o1º mês projetado com a conta exata: compromisso (valor
       já combinado) + livre (estimado do histórico) = sobra daquele mês */
    const p0 = r.linha && r.linha[0];
    if (p0)
      linhas.push(
        esc(monthLabel(p0.mk)) + ": compromissos <b>" + fmt(p0.compromissos) +
        "</b> + livre " + fmt(p0.livre) + " → sobra <b>" +
        fmt(r.renda - p0.gasto) + "</b>"
      );
    if (!r.temHistorico)
      linhas.push("⚠️ sem histórico de gastos — confira se a sobra faz sentido");
    if (!r.temCartao) {
      linhas.push(
        "Caixa agora " + fmt(r.caixa) + " → " +
        (r.caixaSobra >= 0
          ? "<b>sobra " + fmt(r.caixaSobra) + "</b>"
          : "<b>falta " + fmt(-r.caixaSobra) + "</b>")
      );
      if (r.sobra > 0 && r.acum >= 0)
        linhas.push("Sobra acumulada no fim: " + fmt(r.acum));
    } else {
      linhas.push(
        "Pior mês: <b>" + esc(monthLabel(r.pior.mk)) + "</b> com " +
        fmt(r.pior.acum) + " acumulado"
      );
      if (r.limite)
        linhas.push(
          "Limite " + fmt(r.limite.total) + " · usado " + fmt(r.limite.usado) +
          " · <b>disponível " + fmt(r.limite.disp) + "</b>"
        );
    }
    return (
      '<div class="sim-res">' +
      '<div class="sim-ver ' + v.tipo + '">' + esc(v.titulo) + "</div>" +
      (v.nota ? '<div class="sim-nota">' + esc(v.nota) + "</div>" : "") +
      '<ul class="sim-list">' +
      linhas.map((x) => "<li>" + x + "</li>").join("") +
      "</ul>" +
      "</div>"
    );
  }

  /* a folha — os campos vivem num form e o resultado recalcula sozinho */
  function simuladorSheet() {
    const mk = today().slice(0, 7);
    const med = Store.medias3(mk);
    const cards = Store.cards().filter((c) => Store.cardKind(c) === "credito");
    const opts =
      '<option value="">💰 À vista do caixa</option>' +
      cards
        .map((c) => '<option value="' + c.id + '">' + esc(cardLabel(c)) + "</option>")
        .join("");
    openSheet(
      "<h2>🧭 Simular uma compra</h2>" +
      '<p class="sheet-intro">Veja se cabe no seu orçamento <b>antes</b> de comprar. ' +
      "<b>Nada é gravado</b> — é só uma análise.</p>" +
      '<form data-form="simulador">' +
      '<div class="row2">' +
      '<div class="field"><label>Valor total</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="valor" inputmode="decimal" placeholder="0,00"></div></div>' +
      '<div class="field" id="simParcField" hidden><label>Parcelas</label>' +
      '<input name="parc" type="number" min="1" max="60" value="1"></div>' +
      "</div>" +
      '<div class="field"><label>Pagar com</label><select name="cartao">' + opts + "</select>" +
      '<div class="hint">Sem cartão = à vista do caixa (sem parcelamento).</div></div>' +
      '<div class="field"><label>Quanto entra por mês</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="renda" inputmode="decimal" placeholder="0,00" value="' +
      (med.inc ? (med.inc / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") +
      '"></div><div class="hint">Sua renda fixa. Os gastos vêm do seu histórico (média dos últimos 3 meses).</div></div>' +
      '<div id="simRes"></div>' +
      '<div class="form-actions"><button class="btn ghost" type="button" data-act="close-modal">Fechar</button></div>' +
      "</form>"
    );
    const f = $('#modal-root form[data-form="simulador"]');
    if (f) {
      f.addEventListener("input", function () { syncSimulador(f); });
      f.addEventListener("change", function () { syncSimulador(f); });
      syncSimulador(f);
    }
  }

  function syncSimulador(form) {
    if (!form) return;
    const campo = (nome) => form.querySelector('[name="' + nome + '"]');
    const valor = parseMoney(campo("valor") ? campo("valor").value : "");
    const parc = Number(campo("parc") ? campo("parc").value : 1) || 1;
    const cartaoId = campo("cartao") ? campo("cartao").value : "";
    const renda = parseMoney(campo("renda") ? campo("renda").value : "");
    const c = cartaoId ? Store.card(cartaoId) : null;
    const noCredito = !!c && Store.cardKind(c) === "credito";
    /* parcelas só no crédito — some o campo quando é à vista */
    const pf = $("#simParcField", form);
    if (pf) pf.hidden = !noCredito;
    const res = $("#simRes", form);
    if (!res) return;
    res.innerHTML = simuladorHtml(
      simularCompra({ valor: valor, parc: parc, cartaoId: noCredito ? cartaoId : "", renda: renda })
    );
  }

  /* rodapé da caixa de contas: última transferência registrada */
  function ultimaMovHtml() {
    const t = Store.lastTransfer();
    if (!t) return "";
    const de = Store.account(t.from), para = Store.account(t.to);
    return (
      '<div class="acc-mov">↔️ ' + fmt(t.amount) + " · " +
      esc(de ? de.name : "?") + " → " + esc(para ? para.name : "?") +
      " · " + esc(String(t.date).split("-").reverse().slice(0, 2).join("/")) + "</div>"
    );
  }

  function headerHome() {
    return (
      '<div class="top"><div><h1>Olá! 👋<span class="ver">v' + APP_VERSION + "</span></h1>" +
      '<div class="sub">Visão geral de ' + esc(monthLabel(state.month)) + "</div></div>" +
      '<div style="display:flex;gap:8px;align-items:center">' +
      monthNav() +
      '<button class="icon-btn" data-act="settings" aria-label="Ajustes">⚙️</button>' +
      "</div></div>"
    );
  }

  function mini(ico, k, v, cls) {
    return (
      '<div class="mini ' + (cls || "") + '"><div class="k">' + ico + " " + esc(k) +
      '</div><div class="v">' + esc(v) + "</div></div>"
    );
  }

  /* nav de mês. Sem parâmetro usa o mês da aba (state.month) — é o caso
     das telas. A folha de conciliação passa o seu próprio mês e a sua
     própria ação, para as setinhas não brigarem com a aba de baixo. */
  function monthNav(mk, act) {
    const mes = mk || state.month;
    const acao = act || "month";
    const atual = monthLabel(mes); /* "Outubro 2026" */
    const p = atual.split(" ");
    /* versão curta ("Out 2026") usada em telas estreitas — ver @media 400px */
    const curto = p[0].slice(0, 3) + " " + (p[1] || "");
    return (
      '<div class="month-nav">' +
      '<button data-act="' + acao + '" data-d="-1" aria-label="Mês anterior">‹</button>' +
      '<span class="mlabel"><span class="lb-full">' + esc(atual) + "</span>" +
      '<span class="lb-short">' + esc(curto) + "</span></span>" +
      '<button data-act="' + acao + '" data-d="1" aria-label="Próximo mês">›</button>' +
      "</div>"
    );
  }

  function cardRow(c, mk) {
    const k = Store.cardKind(c);
    const tipo = cardTipo(c);
    const [y, m] = mk.split("-").map(Number);
    const due = new Date(y, m - 1, Math.min(Number(c.due) || 1, 28));
    const dueStr = String(due.getDate()).padStart(2, "0") + "/" + String(due.getMonth() + 1).padStart(2, "0");
    let pill, val, extra = "";
    if (k === "vale") {
      /* vale: mostra o saldo que sobrou do crédito do mês */
      const v = Store.valeSaldo(c.id, mk);
      pill = '<span class="pill">saldo ' + fmt(v.saldo) + "</span>";
      val = fmt(v.usado);
      if (v.lancado) extra = '<span class="pill parcela">crédito lançado</span>';
    } else if (k === "emprestimo") {
      /* empréstimo: quanto falta pagar e a próxima parcela */
      const e = Store.emprestimoInfo(c.id);
      pill = '<span class="pill">' +
        (e.proxima ? "próx. " + e.proxima.date.slice(8, 10) + "/" + e.proxima.date.slice(5, 7) : "quitado") + "</span>";
      extra = '<span class="pill parcela">restam ' + e.restam + "</span>";
      val = fmt(e.falta);
    } else {
      const inv = Store.cardInvoice(c.id, mk);
      pill = '<span class="pill">vence ' + dueStr + "</span>";
      if (inv.others) extra = '<span class="pill parcela">terceiros ' + fmt(inv.others) + "</span>";
      val = fmt(inv.total);
    }
    /* v1.20: o cartão compartilhado (marcado ou materializado aqui) avisa
       na lista — é ele que leva os lançamentos dela pro vínculo sozinho */
    if (c.par) extra = '<span class="pill par-pill">🤝 compartilhado</span>' + extra;
    return (
      '<div class="row-item" data-act="edit-card" data-id="' + c.id + '">' +
      '<div class="row-ico">' + tipo.ico + "</div>" +
      '<div class="row-mid"><div class="t">' + esc(c.name) + (c.final ? " •" + esc(c.final) : "") + "</div>" +
      '<div class="s">' + pill + extra +
      "</div></div>" +
      '<div class="row-val out">' + val + "</div></div>"
    );
  }

  /* =====================================================================
     TELA: LANÇAMENTOS
     ===================================================================== */
  function viewTx() {
    const q = state.busca.trim().toLowerCase();
    const mes = Store.txOfMonth(state.month);
    /* v1.21.0 — filtro por cartão: os totais do topo já saem separados */
    const porCartao = state.txCard
      ? mes.filter((t) => cardOk(t.cardId, state.txCard))
      : mes;
    const inc = Store.sumIn(porCartao);
    const out = Store.sumOut(porCartao);
    /* o que o seletor de cartão CONTA: o mês com o filtro de entradas/
       saídas, ainda SEM o filtro de cartão (a busca olha todos os meses) */
    let base =
      state.txFilter === "all"
        ? mes
        : mes.filter((t) => t.type === state.txFilter);
    /* busca: procura em TODOS os meses (nome, categoria, conta/cartão) */
    if (q)
      base = Store.data.transactions.filter(
        (t) =>
          (state.txFilter === "all" || t.type === state.txFilter) &&
          (String(t.note || "").toLowerCase().indexOf(q) > -1 ||
            catName(t.catId).toLowerCase().indexOf(q) > -1 ||
            destLabel(t).toLowerCase().indexOf(q) > -1 ||
            (t.amount / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }).indexOf(q) > -1)
      );
    /* v1.27.0 — os pedidos iFood são consultados na aba 🛵: aqui a
       lista mostra UM item só (o resumo abaixo). Na busca eles voltam
       — se você procurou, é porque quer achar. */
    if (!q)
      base = base.filter(
        (t) => !(t.type === "out" && t.catId === "out_ifood")
      );
    /* v1.21.0 — e a lista responde ao cartão escolhido */
    let list = state.txCard
      ? base.filter((t) => cardOk(t.cardId, state.txCard))
      : base;
    list = list.sort((a, b) =>
      (b.date + String(b.createdAt)).localeCompare(a.date + String(a.createdAt))
    );

    const groups = {};
    list.forEach((t) => (groups[t.date] = groups[t.date] || []).push(t));
    /* agrupamento escolhido: por dia (padrão) ou por categoria */
    const porCat = state.txAgrup === "cat";

    let body = "";
    /* v1.21.0 — o recado diz também o cartão que ficou sem nada */
    const recadoCard = state.txCard ? " " + esc(cardFiltroNome(state.txCard)) : "";
    if (!list.length) {
      body = q
        ? '<div class="empty"><div class="big">🔍</div><h3>Nada encontrado</h3>' +
          "<p>Nenhum lançamento com <b>“" + esc(state.busca.trim()) +
          "”</b>" + recadoCard + " — a busca olha todos os meses.</p>" +
          '<button class="btn ghost" data-act="busca-clear">Limpar busca</button></div>'
        : '<div class="empty"><div class="big">🗒️</div><h3>Nada por aqui</h3>' +
          "<p>Nenhum lançamento em " + esc(monthLabel(state.month)) + recadoCard +
          '. Toque no botão <b>+</b> para registrar uma entrada ou saída.</p></div>';
    } else if (porCat) {
      /* por categoria: junta pelo ícone, maior valor primeiro */
      const byCat = {};
      list.forEach((t) => (byCat[t.catId] = byCat[t.catId] || []).push(t));
      body = Object.keys(byCat)
        .sort(
          (a, b) =>
            byCat[b].reduce((s, t) => s + t.amount, 0) -
            byCat[a].reduce((s, t) => s + t.amount, 0)
        )
        .map((id) => {
          const itens = byCat[id];
          const soma = itens.reduce((s, t) => s + t.amount, 0);
          const soUmTipo = itens.every((t) => t.type === itens[0].type);
          const val = soUmTipo
            ? (itens[0].type === "in" ? "+" : "−") + fmt(soma)
            : itens.length + " lançamentos";
          return (
            '<div class="day-group"><div class="day-label gl-cat">' +
            "<span>" + catIcon(id) + " " + esc(catName(id)) + "</span>" +
            '<span class="gl-val">' + esc(val) + "</span></div>" +
            '<div class="rows">' +
            itens.map(rowTx).join("") +
            "</div></div>"
          );
        })
        .join("");
    } else {
      body = Object.keys(groups)
        .sort()
        .reverse()
        .map(
          (d) =>
            '<div class="day-group"><div class="day-label">' +
            (q ? esc(fullDate(d)) : esc(dateLabel(d))) +
            '</div><div class="rows">' +
            groups[d].map(rowTx).join("") +
            "</div></div>"
        )
        .join("");
    }

    return (
      '<div class="top"><div><h1>Lançamentos</h1>' +
      '<div class="sub">' +
      (q
        ? list.length + " resultado(s) para “" + esc(state.busca.trim()) + "”"
        : "Entradas " + fmt(inc) + " · Saídas " + fmt(out)) +
      "</div></div>" +
      monthNav() +
      "</div>" +
      '<div class="busca-row">' +
      '<span class="busca-ico">🔍</span>' +
      '<input name="busca" type="search" placeholder="Buscar em todos os meses…" value="' +
      esc(state.busca) + '" aria-label="Buscar lançamento">' +
      (q ? '<button class="busca-x" data-act="busca-clear" aria-label="Limpar busca">×</button>' : "") +
      "</div>" +
      '<div class="chips">' +
      chip("all", "Todos", state.txFilter, "tx") +
      chip("in", "Entradas", state.txFilter, "tx") +
      chip("out", "Saídas", state.txFilter, "tx") +
      "</div>" +
      /* v1.21.0 — separar os lançamentos por cartão */
      cardFilter(base, state.txCard, "txcard") +
      /* conciliação com o extrato (v1.13.0) — só aparece se houver
         lançamento no mês, e mostra o quanto já foi conferido */
      (Store.txOfMonth(state.month).length
        ? concilBtn(state.month)
        : "") +
      (list.length
        ? '<div class="agrup-row">' +
          '<button class="agrup-btn' + (porCat ? "" : " active") +
          '" data-act="tx-agrup" data-v="dia">📅 Por dia</button>' +
          '<button class="agrup-btn' + (porCat ? " active" : "") +
          '" data-act="tx-agrup" data-v="cat">🏷️ Por categoria</button>' +
          "</div>"
        : "") +
      /* v1.27.0 — resumo 🛵 iFood nos Lançamentos DOS DOIS lados (o
         detalhe fica na aba 🛵); some com busca ativa, quando os
         individuais voltam à lista */
      (function () {
        if (q) return "";
        const r = resumoIFood(state.month);
        return r ? cardResumoIFood(r, state.month) : "";
      })() +
      body +
      recsSection()
    );
  }

  function chip(val, label, current, kind) {
    return (
      '<button class="chip ' + (current === val ? "active" : "") +
      '" data-act="filter" data-kind="' + kind + '" data-f="' + val + '">' +
      esc(label) + "</button>"
    );
  }

  /* =====================================================================
     FILTRO POR CARTÃO (v1.21.0)
     As telas de Lançamentos e de Terceiros ganham um seletor "Cartão"
     para separar os gastos por cartão. "" = todos · "none" = o que NÃO
     foi pago com cartão. As opções são só os cartões que aparecem na
     lista (com a contagem ao lado) — menu curto, sem cartão morto.
     ===================================================================== */
  function cardOk(cardId, sel) {
    if (!sel) return true;
    if (sel === "none") return !cardId;
    return !!cardId && cardId === sel;
  }
  /* nome do cartão escolhido, curto (para rótulos e textos) */
  function cardFiltroCurto(sel) {
    if (!sel) return "";
    if (sel === "none") return "Sem cartão";
    const c = Store.card(sel);
    return c ? cardLabel(c) : "Cartão";
  }
  /* o mesmo nome encaixado numa frase: "no cartão Nubank •4321" */
  function cardFiltroNome(sel) {
    if (!sel) return "";
    return sel === "none" ? "sem cartão" : "no cartão " + cardFiltroCurto(sel);
  }
  /* o seletor em si — some sozinho quando não há cartão nenhum na lista */
  function cardFilter(items, sel, name) {
    const cont = {};
    const usados = [];
    let sem = 0;
    items.forEach((t) => {
      if (t.cardId) {
        if (!cont[t.cardId]) {
          cont[t.cardId] = 0;
          usados.push(t.cardId);
        }
        cont[t.cardId]++;
      } else sem++;
    });
    /* o cartão escolhido segue nas opções mesmo sem lançamento no mês */
    if (sel && sel !== "none" && !cont[sel]) {
      cont[sel] = 0;
      usados.push(sel);
    }
    /* sem cartão nenhum em jogo não há o que separar */
    if (!usados.length && !sel) return "";
    const nome = (id) => {
      const c = Store.card(id);
      return c ? cardLabel(c) : "Cartão removido";
    };
    return (
      '<div class="field card-filter">' +
      '<label for="' + name + '">Cartão</label>' +
      '<select id="' + name + '" name="' + name + '" aria-label="Filtrar por cartão">' +
      '<option value=""' + (sel ? "" : " selected") + ">💳 Todos os cartões (" +
      items.length + ")</option>" +
      usados
        .map(
          (id) =>
            '<option value="' + esc(id) + '"' + (sel === id ? " selected" : "") +
            ">" + esc(nome(id)) + " (" + cont[id] + ")</option>"
        )
        .join("") +
      (sem || sel === "none"
        ? '<option value="none"' + (sel === "none" ? " selected" : "") +
          ">💰 Sem cartão (" + sem + ")</option>"
        : "") +
      "</select></div>"
    );
  }

  /* =====================================================================
     CONCILIAÇÃO COM O EXTRATO (v1.13.0)
     O usuário abre o extrato do banco do lado e vai marcando, um por um,
     o que já bateu. Marcar não muda nada do lançamento — é só um ✔ com
     a data da conferência. Serve para achar lançamento esquecido e
     lançamento duplicado.
     ===================================================================== */

  /* botão "✔ Conferir com o extrato" que aparece na aba Lançamentos */
  function concilBtn(mk) {
    const st = Store.reconcileStats(mk);
    if (!st.total) return "";
    const tudo = st.ok === st.total;
    /* quando o mês está 100% conferido, o botão vira um "recado verde" */
    const rotulo = tudo
      ? "✔ " + st.total + " de " + st.total + " conferidos"
      : st.ok
        ? "✔ Conferir com o extrato · faltam " + st.falta
        : "✔ Conferir com o extrato";
    const estilo = tudo
      ? 'style="border-color:var(--in);color:var(--in);background:rgba(5,150,105,.08)"'
      : st.ok
        ? 'style="border-color:var(--brand);color:var(--brand)"'
        : "";
    return (
      '<button class="btn ghost" data-act="conferir" data-mes="' + mk + '" ' +
      estilo + ' style="width:100%;margin-top:8px;' + (tudo ? "" : "") + '">' +
      esc(rotulo) + "</button>"
    );
  }

  /* barra de progresso "12 de 18" + trilho pintado */
  function concilBarra(st) {
    const pct = st.total ? Math.round((st.ok / st.total) * 100) : 0;
    const cor = pct === 100 ? "var(--in)" : pct ? "var(--brand)" : "var(--ink-3)";
    return (
      '<div class="conc-barra-wrap">' +
      '<div class="conc-barra-linha"><span>' + st.ok + " de " + st.total +
      " conferidos</span><span>" + pct + "%</span></div>" +
      '<div class="conc-barra"><i style="width:' + pct + "%;background:" + cor + '"></i></div>' +
      "</div>"
    );
  }

  /* uma linha da lista de conferência: ☐ / ☑ à esquerda, dados à direita */
  function rowConciliar(t) {
    const feito = !!t.reconciledAt;
    const parcela = t.group
      ? '<span class="pill parcela">' + t.group.n + "/" + t.group.total + "</span>"
      : "";
    const dest = destLabel(t);
    const sub = [esc(catName(t.catId))];
    if (dest) sub.push('<span class="pill">' + esc(dest) + "</span>");
    if (parcela) sub.push(parcela);
    return (
      '<button class="conc-row' + (feito ? " feito" : "") +
      '" data-act="conc-toggle" data-id="' + t.id + '" ' +
      'aria-pressed="' + (feito ? "true" : "false") + '">' +
      '<span class="conc-caixa" aria-hidden="true">' + (feito ? "✔" : "") + "</span>" +
      '<span class="conc-txt">' +
      '<span class="conc-desc">' + esc(t.note || catName(t.catId)) + "</span>" +
      '<span class="conc-sub">' + sub.join(" · ") +
      (feito ? ' · <b class="conc-ok">conferido ' + esc(fullDate(t.reconciledAt)) + "</b>" : "") +
      "</span></span>" +
      '<span class="conc-val ' + (t.type === "in" ? "g" : "r") + '">' +
      (t.type === "in" ? "+" : "−") + fmt(t.amount) + "</span>" +
      "</button>"
    );
  }

  /* a folha inteira de conferência */
  function conciliarSheet(mk) {
    const list = Store.txOfMonth(mk).slice().sort((a, b) =>
      (a.date + String(a.createdAt)).localeCompare(b.date + String(b.createdAt))
    );
    const st = Store.reconcileStats(mk);
    const groups = {};
    list.forEach((t) => (groups[t.date] = groups[t.date] || []).push(t));

    const corpo = list.length
      ? Object.keys(groups)
          .sort()
          .map(
            (d) =>
              '<div class="day-group"><div class="day-label">' +
              esc(dateLabel(d)) +
              ' <span class="gl-val">' + groups[d].length + "</span></div>" +
              '<div class="rows conc-rows">' +
              groups[d].map(rowConciliar).join("") +
              "</div></div>"
          )
          .join("")
      : '<div class="empty"><div class="big">🗒️</div><h3>Sem lançamentos</h3>' +
        "<p>Não há nada para conferir em " + esc(monthLabel(mk)) + ".</p></div>";

    openSheet(
      '<div class="sheet-head"><h2>✔ Conferir com o extrato</h2>' +
      '<button class="sheet-x" data-act="close-modal" aria-label="Fechar">×</button></div>' +
      '<div class="sheet-sub">Abra o extrato do banco do lado e toque em cada linha ' +
      "que você encontrar lá. Marcar não altera nada — é só um ✔ de conferido.</div>" +
      '<div class="conc-nav">' + monthNav(mk, "conc-month") + "</div>" +
      concilBarra(st) +
      (st.total
        ? '<div class="conc-acoes">' +
          '<button class="btn ghost" data-act="conc-todos" data-mes="' + mk + '">' +
          "Marcar todos</button>" +
          '<button class="btn ghost" data-act="conc-nenhum" data-mes="' + mk + '">' +
          "Limpar marcações</button></div>"
        : "") +
      corpo +
      '<div class="conc-dica"><b>O que procurar:</b> se sobrar lançamento na lista sem ' +
      "✔, é gasto que não foi lançado; se o extrato mostrar duas vezes o mesmo valor, " +
      "pode haver lançamento duplicado aqui. Toque na linha para marcar ou desmarcar.</div>"
    );
  }

  /* =====================================================================
     v1.32.0 — 📋 FATURA DO CARTÃO (conferência com a fatura real)
     Clicar no corpo do cartão abre a lista do mês: MEUS lançamentos +
     GASTOS DE TERCEIROS daquele cartão, com ✔ por linha (o MESMO ✔ do
     "✔ Conferir com o extrato") e o total da fatura REAL digitado para
     bater a diferença. Só conferência: não altera valor, categoria
     nem conta.
     ===================================================================== */
  /* o que o app diz que foi cobrado no cartão no mês (crédito reduz) */
  function faturaTotalApp(g) {
    return (
      g.txs.reduce((s, t) => s + (t.type === "in" ? -t.amount : t.amount), 0) +
      g.terceiros.reduce((s, t) => s + t.amount, 0)
    );
  }

  /* v1.33.0 — possíveis DUPLICADOS: mesmo valor no mesmo dia com texto
     igual, ou par lançamento × terceiro (a mesma compra pode ter sido
     lançada E registrada como gasto de terceiro). É um "confira", não
     uma sentença — quem apaga é você (com desfazer). */
  function faturaDuplicados(lista) {
    const ids = {};
    const norm = (s) => String(s || "").trim().toLowerCase();
    for (let i = 0; i < lista.length; i++) {
      for (let j = i + 1; j < lista.length; j++) {
        const a = lista[i].t;
        const b = lista[j].t;
        if (Number(a.amount) !== Number(b.amount)) continue;
        if (String(a.date) !== String(b.date)) continue;
        const na = norm(a.note);
        const nb = norm(b.note);
        const mesmoTexto = !!na && na === nb;
        const parTxTerceiro = !!a.type !== !!b.type; /* lançamento × terceiro */
        const mesmaPessoa =
          !!a.person && !!b.person && norm(a.person) === norm(b.person);
        if (mesmoTexto || parTxTerceiro || mesmaPessoa) {
          ids[a.id] = 1;
          ids[b.id] = 1;
        }
      }
    }
    return ids;
  }

  /* uma linha da lista: lançamento OU gasto de terceiro (pill 👥) */
  function rowFatura(item, dup) {
    const ehTx = !!item.type;
    const feito = !!item.reconciledAt;
    const sub = [];
    /* terceiro sem obs.: o nome vira o título (evita repetir embaixo) */
    if (!ehTx && item.note) sub.push("👥 " + esc(item.person || "Sem nome"));
    if (ehTx || item.catId) sub.push(esc(catName(item.catId)));
    if (ehTx) {
      const dest = destLabel(item);
      if (dest) sub.push('<span class="pill">' + esc(dest) + "</span>");
    }
    if (item.group)
      sub.push('<span class="pill parcela">' + item.group.n + "/" + item.group.total + "</span>");
    if (dup) sub.push('<span class="pill dup-pill">⚠️ parecido</span>');
    if (feito)
      sub.push('<b class="conc-ok">conferido ' + esc(fullDate(item.reconciledAt)) + "</b>");
    const credito = ehTx && item.type === "in";
    const titulo =
      item.note || (ehTx ? catName(item.catId) : item.person || "Gasto de terceiro");
    return (
      '<div class="conc-row' + (feito ? " feito" : "") + (dup ? " dup" : "") + '">' +
      '<button class="conc-check" data-act="fatura-toggle" data-id="' + item.id +
      '" aria-pressed="' + (feito ? "true" : "false") + '">' +
      '<span class="conc-caixa" aria-hidden="true">' + (feito ? "✔" : "") + "</span>" +
      '<span class="conc-txt">' +
      '<span class="conc-desc">' + esc(titulo) + "</span>" +
      '<span class="conc-sub">' + sub.join(" · ") + "</span></span>" +
      '<span class="conc-val ' + (credito ? "g" : "r") + '">' +
      (credito ? "+" : "−") + fmt(item.amount) + "</span>" +
      "</button>" +
      (dup
        ? '<button class="conc-x" data-act="fatura-del" data-id="' + item.id +
          '" data-tipo="' + (ehTx ? "tx" : "terceiro") +
          '" aria-label="Apagar este item" title="Apagar">🗑</button>'
        : "") +
      "</div>"
    );
  }

  /* o recado de diferença (o wrapper #faturaDif fica, só o miolo muda) */
  function difFaturaInner(real, app) {
    if (!real)
      return '<div class="fatura-dif">Digite o total da fatura real para ver se bate.</div>';
    const dif = real - app;
    if (dif === 0)
      return '<div class="fatura-dif ok">✅ Bateu — app e fatura real com o mesmo valor</div>';
    if (dif > 0)
      return (
        '<div class="fatura-dif ruim">⚠️ A fatura real tem <b>' + fmt(dif) +
        "</b> a mais que o app — falta lançar (ou não é seu)</div>"
      );
    return (
      '<div class="fatura-dif ruim">⚠️ O app tem <b>' + fmt(-dif) +
      "</b> a mais que a fatura — sobra lançamento que não está lá</div>"
    );
  }

  function faturaSheet(cardId, mkEntrada) {
    const c = Store.card(cardId);
    if (!c) return;
    const mk = mkEntrada || state.faturaMes || state.month;
    state.faturaCard = cardId;
    state.faturaMes = mk;
    const g = Store.gastosDoCartao(cardId, mk);
    const st = Store.reconcileStatsCard(cardId, mk);
    const totalApp = faturaTotalApp(g);
    const real = Store.faturaCheck(cardId, mk);
    const ehCredito = Store.cardKind(c) === "credito";

    const lista = g.txs
      .map((t) => ({ t: t }))
      .concat(g.terceiros.map((t) => ({ t: t })))
      .sort((a, b) =>
        (a.t.date + String(a.t.createdAt || "")).localeCompare(
          b.t.date + String(b.t.createdAt || "")
        )
      );
    const dups = faturaDuplicados(lista); /* v1.33.0 */
    const nDup = Object.keys(dups).length;
    const grupos = {};
    lista.forEach((x) => (grupos[x.t.date] = grupos[x.t.date] || []).push(x));

    const corpo = lista.length
      ? Object.keys(grupos)
          .sort()
          .map(
            (d) =>
              '<div class="day-group"><div class="day-label">' +
              esc(dateLabel(d)) +
              ' <span class="gl-val">' + grupos[d].length + "</span></div>" +
              '<div class="rows conc-rows">' +
              grupos[d].map((x) => rowFatura(x.t, !!dups[x.t.id])).join("") +
              "</div></div>"
          )
          .join("")
      : '<div class="empty"><div class="big">📋</div><h3>Sem lançamentos</h3>' +
        "<p>Nada de " + esc(c.name) + " em " + esc(monthLabel(mk)) + ".</p></div>";

    openSheet(
      '<div class="sheet-head"><h2>📋 ' +
      (ehCredito ? "Fatura de " : "Movimentos de ") +
      esc(monthLabel(mk)) + "</h2>" +
      '<button class="sheet-x" data-act="close-modal" aria-label="Fechar">×</button></div>' +
      '<div class="sheet-sub">' + esc(c.name) +
      (c.final ? " • " + esc(c.final) : "") +
      " · toque em cada linha que você encontrar na fatura real.</div>" +
      '<div class="conc-nav">' + monthNav(mk, "fatura-month") + "</div>" +
      concilBarra(st) +
      (st.total
        ? '<div class="conc-acoes">' +
          '<button class="btn ghost" data-act="fatura-todos">Marcar todos</button>' +
          '<button class="btn ghost" data-act="fatura-limpar">Limpar</button></div>'
        : "") +
      '<div class="fatura-totais">' +
      '<div class="fatura-l"><span>Total no app</span><b>' + fmt(totalApp) + "</b></div>" +
      '<div class="fatura-l"><label for="faturaReal">Fatura real</label>' +
      '<input id="faturaReal" name="real" inputmode="decimal" placeholder="0,00" value="' +
      (real ? (real / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") +
      '"></div>' +
      "</div>" +
      '<div id="faturaDif">' + difFaturaInner(real, totalApp) + "</div>" +
      /* v1.33.0 — aviso de possível duplicidade (o detector acha, você decide) */
      (nDup
        ? '<div class="dup-card"><div class="dup-t">⚠️ ' + nDup +
          " item(ns) parecido(s) — confira se é duplicado</div>" +
          '<div class="dup-d">Mesmo valor no mesmo dia. Se for a mesma compra ' +
          "nos dois lugares, apague um deles com 🗑 (dá para desfazer).</div></div>"
        : "") +
      corpo +
      '<div class="conc-dica"><b>Para que serve:</b> bate item a item com a fatura ' +
      "real daqui. O ✔ é o mesmo do «Conferir com o extrato» — marca uma vez e vale " +
      "nos dois lugares. Marcar não altera nada nos seus dados.</div>"
    );

    /* fatura real: recalcula a diferença enquanto digita, salva ao sair */
    const inp = $('#modal-root [name="real"]');
    if (inp) {
      inp.addEventListener("input", function () {
        const box = $("#faturaDif");
        if (box) box.innerHTML = difFaturaInner(parseMoney(inp.value), totalApp);
      });
      inp.addEventListener("change", function () {
        Store.setFaturaCheck(cardId, mk, parseMoney(inp.value));
        faturaSheet(cardId, mk);
      });
    }
  }

  function rowTx(t) {
    const isCard = !!t.cardId;
    const parcela = t.group
      ? '<span class="pill parcela">' + t.group.n + "/" + t.group.total + "</span>"
      : "";
    const dest = destLabel(t);
    const sub = [];
    if (t.note) sub.push(esc(catName(t.catId)));
    if (dest) sub.push('<span class="pill ' + (isCard ? "card-pill" : "") + '">' + esc(dest) + "</span>");
    if (parcela) sub.push(parcela);
    /* parcelada: mostra também o valor TOTAL da compra ao lado da parcela */
    if (t.group)
      sub.push('<span class="pill total-pill">total ' + fmt(Store.groupTotal(t)) + "</span>");
    /* v1.14.0: compra feita em outro dia do vencimento — mostra os dois */
    if (Store.compraDifere(t))
      sub.push('<span class="pill bought-pill" title="Dia da compra">comp. ' +
        ddmmaa(Store.dataCompra(t)) + "</span>");
    /* v1.15.0 — conta dividida: quanto a outra pessoa deve.
       v1.16.0: se o lançamento veio de uma divisão RECEBIDA, é o que VOCÊ
       deve — o pill muda de cor e de seta para não confundir. */
    const divTx = splitDoTx(t.id);
    if (divTx) {
      const souDevedor = divTx.dir === "devo";
      sub.push(
        '<span class="pill split-pill' + (souDevedor ? " sou-devo" : "") +
          '" title="' + (souDevedor ? "Você deve" : "Conta dividida") + '">' +
          (souDevedor ? "💸 " : "🤝 ") + esc(divTx.person) + " " + fmt(divTx.amount) +
          "</span>"
      );
    }
    /* v1.22 — destaque do que veio do CARTÃO COMPARTILHADO:
       · parEspelho: gasto do vínculo que virou lançamento (lado dela);
       · parDiv: conta dividida que chegou sozinha do outro aparelho. */
    if (t.parEspelho || t.parDiv)
      sub.push('<span class="pill mirror-pill">🤝 compartilhado</span>');

    return (
      '<button class="row-item" data-act="edit-tx" data-id="' + t.id + '">' +
      '<div class="row-ico">' + catIcon(t.catId) + "</div>" +
      '<div class="row-mid"><div class="t">' +
      esc(t.note || catName(t.catId)) +
      '</div><div class="s">' + sub.join("") + "</div></div>" +
      '<div class="row-val ' + (t.type === "in" ? "in" : "out") + '">' +
      (t.type === "in" ? "+" : "−") + fmt(t.amount) +
      "</div></button>"
    );
  }

  /* linha de um limite no relatório */
  function orcRow(o) {
    const cor = o.estourou ? "var(--out)" : o.pct >= 80 ? "var(--warn)" : "var(--brand)";
    const cls = o.estourou ? "estourou" : o.pct >= 80 ? "quase" : "";
    const texto = o.estourou
      ? "⚠️ Estourou " + fmt(o.gasto - o.limite)
      : "Faltam " + fmt(o.faltou);
    return (
      '<div class="cat-row orc"><div class="top-l">' +
      '<b><span class="bar-ico">' + catIcon(o.catId) + "</span>" + esc(catName(o.catId)) + "</b>" +
      '<span class="orc-valor ' + cls + '">' + fmt(o.gasto) + " / " + fmt(o.limite) + "</span></div>" +
      '<div class="track"><i style="width:' + o.pct + "%;background:" + cor + '"></i></div>' +
      '<div class="orc-dica ' + cls + '">' + texto + " · " + o.pct + "% do limite</div>" +
      "</div>"
    );
  }

  /* ---------------- contas fixas ---------------- */
  function recsSection() {
    const recs = Store.recurrences();
    return (
      '<div class="sec-title">🔁 Contas fixas ' +
      '<button data-act="new-rec">' + (recs.length ? "＋ adicionar" : "cadastrar") + "</button></div>" +
      (recs.length
        ? '<div class="card pad0">' + recs.map(recRow).join("") + "</div>" +
          '<div class="orc-dica" style="margin-top:-4px">Criadas sozinhas todo mês, no dia marcado.</div>'
        : '<div class="card"><p style="margin:0 0 12px;font-size:14px;color:var(--ink-2);line-height:1.5">' +
          "Aluguel, luz, internet, assinaturas — e também o que <b>entra</b> todo mês " +
          "(salário, rendimento do cofrinho): cadastre uma vez e o app lança sozinho, sem você esquecer.</p>" +
          '<button class="btn ghost" data-act="new-rec">＋ Adicionar conta fixa</button></div>')
    );
  }

  function recRow(r) {
    const c = r.cardId ? Store.card(r.cardId) : null;
    return (
      '<div class="rec-item">' +
      '<div class="row-ico">' + catIcon(r.catId) + "</div>" +
      '<div class="row-mid"><div class="t">' + esc(r.note || catName(r.catId)) + "</div>" +
      '<div class="s">todo dia ' + r.day +
      (c ? '<span class="pill card-pill">' + esc(c.name) + "</span>" : "") +
      "</div></div>" +
      '<div class="row-val ' + (r.type === "in" ? "in" : "out") + '">' +
      (r.type === "in" ? "+" : "−") + fmt(r.amount) + "</div>" +
      '<button class="rec-del" data-act="del-rec" data-id="' + r.id + '" aria-label="Remover conta fixa">×</button>' +
      "</div>"
    );
  }

  function recSheet() {
    const cats = Store.categories().filter(
      (c) => !(c.id.indexOf("in_") === 0 || c.kind === "in")
    );
    const cards = pagaveis();
    const destOpts =
      '<optgroup label="Contas">' +
      Store.accounts()
        .map((a) => '<option value="acc:' + a.id + '">' + esc(a.name) + "</option>")
        .join("") +
      "</optgroup>" +
      (cards.length
        ? '<optgroup label="Cartões e vales">' +
          cards
            .map(
              (c) =>
                '<option value="card:' + c.id + '">' + esc(cardLabel(c)) + "</option>"
            )
            .join("") +
          "</optgroup>"
        : "");

    openSheet(
      "<h2>🔁 Nova conta fixa</h2>" +
      '<p class="sheet-intro">Todo mês, no dia escolhido, o app cria o lançamento sozinho ' +
      "— pode ser saída (aluguel, assinaturas) ou entrada (salário, rendimento).</p>" +
      '<form data-form="rec">' +
      '<div class="seg">' +
      '<label class="s-out"><input type="radio" name="type" value="out" checked><span>↓ Saída</span></label>' +
      '<label class="s-in"><input type="radio" name="type" value="in"><span>↑ Entrada</span></label>' +
      "</div>" +
      '<div class="field"><label>Valor</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="amount" inputmode="decimal" placeholder="0,00" required></div></div>' +
      '<div class="field"><label>Nome / descrição</label>' +
      '<input name="note" placeholder="Ex.: Aluguel, Salário, Netflix..."></div>' +
      '<div class="row2">' +
      '<div class="field"><label>Dia do mês</label>' +
      '<input name="day" type="number" min="1" max="31" value="5" required></div>' +
      '<div class="field"><label>Categoria</label><select name="catId">' +
      catOptions("out", "out_moradia") + "</select></div>" +
      "</div>" +
      '<div class="field"><label>Conta ou cartão</label><select name="dest">' + destOpts + "</select></div>" +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="close-modal">Cancelar</button>' +
      '<button class="btn" type="submit">Criar conta fixa</button></div></form>'
    );
  }

  /* =====================================================================
     TELA: CARTÕES
     ===================================================================== */
  /* =====================================================================
     CARTÕES — tipos (v1.10.0): crédito · vale (VR/VA) · empréstimo
     ===================================================================== */
  /* quais cartões podem SER forma de pagar: crédito e vale.
     Empréstimo é o contrário — ele é que é pago, não paga nada. */
  function pagaveis() {
    return Store.cards().filter((c) => Store.cardKind(c) !== "emprestimo");
  }
  /* nome do cartão com o ícone do tipo (listas de destino) — o 🤝 marca
     o cartão compartilhado (v1.20) nas listas de escolha */
  function cardLabel(c) {
    return (
      cardTipo(c).ico + " " + c.name + (c.final ? " •" + c.final : "") +
      (c.par ? " 🤝" : "")
    );
  }
  /* ícone + nome do tipo, para o rosto do cartão, as seções e as listas */
  function cardTipo(c) {
    const k = Store.cardKind(c);
    if (k === "vale")
      return c.sub === "va"
        ? { ico: "🛒", nome: "Vale alimentação · VA" }
        : { ico: "🍽️", nome: "Vale refeição · VR" };
    if (k === "emprestimo")
      return c.sub === "fin"
        ? { ico: "🏠", nome: "Financiamento" }
        : { ico: "🏦", nome: "Empréstimo bancário" };
    return { ico: "💳", nome: "Cartão de crédito" };
  }

  function viewCards() {
    const cards = Store.cards();
    const mk = state.month;
    const cur = monthKey(today());
    const grupos = [
      { k: "credito", ico: "💳", t: "Cartões de crédito" },
      { k: "vale", ico: "🍽️", t: "Vales (VR/VA)" },
      { k: "emprestimo", ico: "🏦", t: "Empréstimos e financiamentos" }
    ];

    let body;
    if (!cards.length) {
      body =
        '<div class="empty"><div class="big">💳</div><h3>Nada cadastrado ainda</h3>' +
        "<p>Além dos cartões de crédito, dá para cadastrar o seu <b>VR/VA</b> (vale refeição/alimentação com saldo mensal) e um <b>empréstimo ou financiamento</b> para acompanhar quanto já falta pagar.</p>" +
        '<button class="btn" data-act="new-card">Cadastrar cartão</button></div>';
    } else {
      body = grupos
        .map((g) => {
          const lista = cards.filter((c) => Store.cardKind(c) === g.k);
          if (!lista.length) return "";
          return (
            '<div class="sec-title">' + g.ico + " " + g.t +
            ' <span style="font-weight:400;color:var(--ink-3)">' + lista.length + "</span></div>" +
            lista.map((c) => ccCard(c, mk, cur)).join("")
          );
        })
        .join("");
    }

    const resumo = grupos
      .map((g) => {
        const n = cards.filter((c) => Store.cardKind(c) === g.k).length;
        return n ? g.ico + " " + n : null;
      })
      .filter(Boolean)
      .join(" · ");

    return (
      '<div class="top"><div><h1>Cartões</h1>' +
      '<div class="sub">' + (cards.length ? resumo : "Fatura, vale e dívida num lugar só") + "</div></div>" +
      '<button class="icon-btn" data-act="new-card" aria-label="Novo cartão">＋</button></div>' +
      /* v1.28.1 — ‹ › para ver as faturas dos meses anteriores (histórico) */
      monthNav() +
      body
    );
  }

  /* v1.28.0 — botão "✅ Pago a fatura": o limite só libera quando o
     usuário confirma. Fatura que venceu ANTES de ativar a regra fica de
     fora (continua liberando sozinho — nada trava de uma vez). */
  function btnFaturaPaga(c, mk) {
    const diaDue = Math.min(Number(c.due) || 10, 28);
    const p = mk.split("-").map(Number);
    const d = new Date(p[0], p[1] - 1, diaDue);
    const iso =
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0");
    const hoje = today();
    const desde = String(Store.data.faturasPagasDesde || "0000-00-00");
    const ativa = iso >= desde;
    const pago = Store.faturaPaga(c.id, mk);
    /* v1.28.1 — fatura anterior à ativação: a migração já a gravou como
       paga (histórico). Sem botão aqui, porque tocar não mudaria nada. */
    if (iso < desde) {
      const f = (Store.data.faturasPagas || []).filter(
        (x) => x && x.cardId === c.id && x.mk === mk
      )[0];
      return (
        '<div class="bar-lbl">' +
        (f && f.pago_em
          ? "✓ Paga em " + esc(fullDate(f.pago_em)) + " · fatura anterior à ativação (regra antiga)"
          : "✓ Liberada sozinha antes da ativação (regra antiga)") +
        "</div>"
      );
    }
    let h =
      '<button class="cc-btn" data-act="fatura-paga" data-id="' + c.id +
      '" data-mk="' + mk + '">' +
      (pago ? "↩ Desmarcar como paga" : "✅ Marcar como paga") +
      "</button>";
    if (pago) {
      const f = (Store.data.faturasPagas || []).filter(
        (x) => x && x.cardId === c.id && x.mk === mk
      )[0];
      h +=
        '<div class="bar-lbl">✓ Paga em ' +
        esc(f ? fullDate(f.pago_em) : "—") +
        " · esse valor já liberou o limite</div>";
    } else if (iso <= hoje && ativa) {
      h +=
        '<div class="bar-lbl" style="color:var(--warn)">⚠️ Venceu em ' +
        iso.slice(8, 10) +
        "/" +
        iso.slice(5, 7) +
        " e ainda não foi marcada — o limite segue travado nela</div>";
    }
    return h;
  }

  function ccCard(c, mk, cur) {
    /* cor do cartão: usa a salva ou a padrão (protege dados antigos/importados) */
    const cor = /^#[0-9a-f]{6}$/i.test(c.color || "") ? c.color : CARD_COLORS[0];
    const k = Store.cardKind(c);
    const tipo = cardTipo(c);
    const acoes =
      '<div class="cc-actions">' +
      '<button data-act="edit-card" data-id="' + c.id + '" aria-label="Editar">✏️</button>' +
      '<button data-act="del-card" data-id="' + c.id + '" aria-label="Excluir">🗑️</button>' +
      "</div>";
    const abrir =
      '<div class="cc" data-act="fatura-cartao" data-id="' + c.id +
      '" style="background:linear-gradient(135deg,' + cor + "," + shade(cor) + ')">' +
      acoes +
      '<div class="cc-badge">' + tipo.ico + " " + esc(tipo.nome) + "</div>";

    /* ---------- VALE (VR/VA): saldo do crédito depositado no mês ---------- */
    if (k === "vale") {
      const v = Store.valeSaldo(c.id, mk);
      return (
        abrir +
        '<div class="nm">' + esc(c.name) + (c.final ? " •" + esc(c.final) : "") + "</div>" +
        '<div class="inv"><small>Saldo de ' + esc(monthLabel(mk)) + "</small>" + fmt(v.saldo) + "</div>" +
        '<div class="bar"><i style="width:' + v.pct + '%"></i></div>' +
        '<div class="bar-lbl">' +
        (v.credito
          ? "Usou " + fmt(v.usado) + " de " + fmt(v.credito) + " de crédito · " + v.pct + "%"
          : "Usou " + fmt(v.usado) + " neste mês") +
        "</div>" +
        '<div class="meta">' +
        "<div>Crédito<b>" + fmt(v.credito) + "</b></div>" +
        "<div>Gasto no mês<b>" + fmt(v.usado) + "</b></div>" +
        "<div>Entrada<b>" + (v.lancado ? fmt(v.lancado) : "—") + "</b></div>" +
        "</div>" +
        (v.credito > 0
          ? v.lancado > 0
            ? '<div class="bar-lbl">✅ Crédito de ' + esc(monthLabel(mk)) +
              " já lançado como ↑ Entrada</div>"
            : '<button class="cc-btn" data-act="vale-credito" data-id="' + c.id + '">📥 Lançar crédito do mês (' +
              fmt(v.credito) + ")</button>"
          : '<div class="bar-lbl">Sem crédito mensal cadastrado — edite para informar</div>') +
        /* v1.32.0 — o corpo do cartão abre a conferência do mês */
        '<div class="cc-hint">📋 toque para conferir os lançamentos</div>' +
        "</div>"
      );
    }

    /* ---------- EMPRÉSTIMO / FINANCIAMENTO: quanto falta da dívida ---------- */
    if (k === "emprestimo") {
      const e = Store.emprestimoInfo(c.id);
      return (
        abrir +
        '<div class="nm">' + esc(c.name) + "</div>" +
        '<div class="num" style="letter-spacing:0">' +
        e.parcelas + "x de " + fmt(e.valorParcela) + "</div>" +
        '<div class="inv"><small>Falta pagar</small>' + fmt(e.falta) + "</div>" +
        '<div class="bar"><i style="width:' + e.pct + '%"></i></div>' +
        '<div class="bar-lbl">Pago ' + fmt(e.pago) + " de " + fmt(e.total) + " · " + e.pct + "%</div>" +
        '<div class="meta">' +
        "<div>Restam<b>" + e.restam + " de " + e.parcelas + "</b></div>" +
        "<div>Vence dia<b>" + String(Number(c.due) || 10).padStart(2, "0") + "</b></div>" +
        (e.taxa
          ? "<div>Taxa<b>" + e.taxa + "% a.m.</b></div>"
          : "<div>Liberado<b>" + fmt(Number(c.liberado) || 0) + "</b></div>") +
        "</div>" +
        (e.proxima
          ? '<div class="bar-lbl">Próxima parcela: ' + fmt(e.proxima.amount) +
            " em " + esc(fullDate(e.proxima.date)) + "</div>"
          : '<div class="bar-lbl">✅ Todas as parcelas já venceram</div>') +
        /* v1.32.0 — o corpo do cartão abre a conferência do mês */
        '<div class="cc-hint">📋 toque para conferir os lançamentos</div>' +
        "</div>"
      );
    }

    /* ---------- CRÉDITO (padrão) ---------- */
    const inv = Store.cardInvoice(c.id, mk);
    const used = Store.cardUsed(c.id);
    const pct = c.limit > 0 ? Math.min(100, Math.round((used / c.limit) * 100)) : 0;
    const available = c.limit > 0 ? c.limit - used : null;
    const [y, m] = mk.split("-").map(Number);
    /* v1.14.0: a fatura rotulada pelo mês é a que VENCE nele. Quando o
       vencimento cai antes do fechamento (fecha 22, vence 5) o fechamento é
       no mês ANTERIOR. Antes os dois eram calculados no mesmo mês e o cartão
       mostrava "Fechamento 22/10 · Vencimento 05/10" — vencimento antes de a
       fatura fechar. */
    const diaClose = Math.min(Number(c.closing) || 1, 28);
    const diaDue = Math.min(Number(c.due) || 10, 28);
    const dClose = new Date(y, (diaDue > diaClose ? m : m - 1) - 1, diaClose);
    const dDue = new Date(y, m - 1, diaDue);

    return (
      abrir +
      '<div class="nm">' + esc(c.name) + "</div>" +
      '<div class="num">' + (c.final ? "•••• " + esc(c.final) : "••••") + "</div>" +
      '<div class="inv"><small>Fatura de ' + esc(monthLabel(mk)) + "</small>" + fmt(inv.total) + "</div>" +
      (inv.others
        ? '<div class="bar-lbl">🧩 inclui ' + fmt(inv.others) + " gastos de terceiros</div>"
        : "") +
      '<div class="meta">' +
      "<div>Fechamento<b>" + String(dClose.getDate()).padStart(2, "0") + "/" + String(dClose.getMonth() + 1).padStart(2, "0") + "</b></div>" +
      "<div>Vencimento<b>" + String(dDue.getDate()).padStart(2, "0") + "/" + String(dDue.getMonth() + 1).padStart(2, "0") + "</b></div>" +
      "<div>Próx. faturas<b>" + fmt(Store.cardFuture(c.id, addMonths(cur, 1))) + "</b></div>" +
      "</div>" +
      (c.limit > 0
        ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="bar-lbl">Limite usado ' + pct + "% · disponível " + fmt(available) + "</div>"
        : '<div class="bar-lbl">Sem limite cadastrado</div>') +
      btnFaturaPaga(c, mk) +
      /* v1.32.0 — o corpo do cartão agora abre a conferência da fatura */
      '<div class="cc-hint">📋 toque para conferir a fatura</div>' +
      "</div>"
    );
  }

  function shade(hex) {
    /* escurece uma cor hex em ~22% para o gradiente (com fallback seguro) */
    let h = String(hex || "").replace("#", "");
    if (h.length === 3)
      h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) h = "0f172a";
    const n = parseInt(h, 16);
    const r = Math.max(0, ((n >> 16) & 255) - 56);
    const g = Math.max(0, ((n >> 8) & 255) - 56);
    const b = Math.max(0, (n & 255) - 56);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* =====================================================================
     TELA: TERCEIROS (gastos no MEU cartão)
     ===================================================================== */
  /* nomes distintos em ordem alfabética (alimenta o menu por pessoa) */
  function terceirosPessoas(todos) {
    const nomes = [];
    todos.forEach((t) => {
      const n = (t.person || "").trim() || "Sem nome";
      if (nomes.indexOf(n) === -1) nomes.push(n);
    });
    return nomes.sort((a, b) => a.localeCompare(b, "pt-BR"));
  }

  /* menu do topo: mês (padrão) · resumo geral · pessoa escolhida */
  function terceirosMenu(pessoas, view) {
    const nome = view.slice(0, 2) === "p:" ? view.slice(2) : null;
    return (
      '<div class="field td-menu"><label for="tdview">Ver</label>' +
      '<select id="tdview" name="tdview">' +
      '<option value="mes"' + (view === "mes" ? " selected" : "") + ">📅 Compras do mês</option>" +
      '<option value="geral"' + (view === "geral" ? " selected" : "") + ">📊 Resumo geral · todos os valores</option>" +
      /* v1.16.0: o que EU devo (contas divididas recebidas) */
      '<option value="devo"' + (view === "devo" ? " selected" : "") + ">💸 Devo · o que eu devo</option>" +
      (pessoas.length
        ? '<optgroup label="👤 Por pessoa">' +
          pessoas
            .map((p) => '<option value="p:' + esc(p) + '"' + (nome === p ? " selected" : "") + ">" + esc(p) + "</option>")
            .join("") +
          "</optgroup>"
        : "") +
      "</select></div>" +
      /* receber gasto por QR/link (v1.9.0) — aparece em todas as visões */
      '<div class="td-receber"><button class="btn ghost small" data-act="qr-receber">' +
      "📥 Receber gasto por QR Code ou link</button></div>"
    );
  }

  /* os registros em aberto do mês + pessoa filtrados na tela (v1.8.0) */
  function terceirosAbertosFiltrados() {
    const todos = Store.data.third;
    const pessoas = terceirosPessoas(todos.filter((t) => t.dir !== "devo"));
    let pessoaSel = state.thirdPerson || "";
    if (pessoaSel && pessoas.indexOf(pessoaSel) === -1) pessoaSel = "";
    let all = todos.filter(
      (t) => t.date.slice(0, 7) === state.month && t.dir !== "devo"
    );
    if (pessoaSel)
      all = all.filter((t) => ((t.person || "").trim() || "Sem nome") === pessoaSel);
    return all.filter((t) => t.status === "open");
  }

  /* alvo do "Marcar todos como devolvidos": na visão de pessoa vale para
     todos os meses daquela pessoa; na visão de mês, só o mês + filtro */
  function terceirosAlvoMassa() {
    const view = state.thirdView || "mes";
    if (view.slice(0, 2) === "p:") {
      const quem = view.slice(2);
      return Store.data.third.filter(
        (t) =>
          t.dir !== "devo" &&
          ((t.person || "").trim() || "Sem nome") === quem &&
          t.status === "open"
      );
    }
    return terceirosAbertosFiltrados();
  }

  /* v1.16.0 — alvo do "✅ Paguei todos": só as DÍVIDAS em aberto do mês */
  function devoAlvoMassa() {
    return Store.data.third.filter(
      (t) => t.dir === "devo" && t.status === "open" && t.date.slice(0, 7) === state.month
    );
  }

  /* =====================================================================
     RECEBER GASTO DE TERCEIRO POR QR CODE / LINK (v1.9.0)
     O terceiro preenche a página pública "terceiro.html" e devolve o QR.
     Aqui os dados são conferidos e SÓ ENTRAM depois da confirmação.
     ===================================================================== */
  function viewReceber() {
    const voltar =
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="qr-descartar">Voltar</button></div>';

    /* link veio sem dados (ou inválido) — explica e oferece as opções */
    if (!state.qr) {
      return (
        '<div class="top"><div><h1>📥 Receber gasto</h1><div class="sub">QR Code · link de terceiro</div></div></div>' +
        '<div class="empty"><div class="big">🔲</div><h3>Nenhum dado recebido</h3>' +
        "<p>O link abriu <b>sem os dados da compra</b> (valor ausente ou inválido). " +
        "Peça para a pessoa gerar o QR de novo na página <b>terceiro.html</b>.</p>" +
        '<button class="btn" data-act="qr-receber">Opções de recebimento</button>' +
        '<div style="height:9px"></div>' + voltar + "</div>"
      );
    }

    const qr = state.qr;

    /* ============ v1.16.0: CONTA DIVIDIDA recebida ============
       Quem enviou pagou a conta inteira. Aqui só a SUA metade entra nos
       seus lançamentos (identificada como dividida) e a outra metade vira
       dívida — "💸 devo" — no seu Terceiros, no nome de quem enviou. */
    if (qr.sp) {
      const metade = Math.round(qr.v / 2);
      const resumoDiv =
        '<div class="card hero">' +
        '<div class="label">🍽️ Conta dividida — total da conta</div>' +
        '<div class="value">' + fmt(qr.v) + "</div>" +
        '<div class="row">' +
        '<div><div class="k"><i class="dot y"></i>Sua metade</div><div class="v">' +
        fmt(metade) + "</div></div>" +
        '<div><div class="k"><i class="dot g"></i>Data da conta</div><div class="v">' +
        esc(fullDate(qr.dt)) + "</div></div>" +
        "</div>" +
        '<div class="hero-geral">Quem enviou pagou <b>' + fmt(qr.v) +
        "</b> — sua metade é <b>" + fmt(metade) + "</b> e a outra metade <b>" +
        fmt(qr.v - metade) + "</b> fica como sua dívida com ele.</div>" +
        (qr.d ? '<div class="hero-geral">' + esc(qr.d) + "</div>" : "") +
        "</div>";

      const formDiv =
        '<form data-form="third" data-qr="1" data-split="1" class="card" style="padding:16px">' +
        '<div class="sec-title" style="margin-bottom:10px">Confira e confirme</div>' +
        '<div class="field"><label for="qrpessoa">De quem você recebeu</label>' +
        '<input id="qrpessoa" name="person" placeholder="Nome de quem enviou" autocomplete="off" required></div>' +
        '<div class="field"><label>Sua metade (o que entra nos seus lançamentos)</label>' +
        '<div class="amount-wrap"><span class="cur">R$</span>' +
        '<input name="amount" inputmode="decimal" placeholder="0,00" value="' +
        (metade / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) +
        '" required></div></div>' +
        '<div class="field"><label>Categoria</label><select name="catId">' +
        catOptions("out", null) + "</select></div>" +
        '<div class="field"><label>Data da conta</label>' +
        '<input type="date" name="date" value="' + esc(qr.dt) + '"></div>' +
        '<div class="field"><label>Descrição</label>' +
        '<input name="note" maxlength="80" placeholder="Ex.: iFood dividido" value="' +
        esc(qr.d) + '"></div>' +
        '<div class="hint strong" style="margin-bottom:12px">Ao confirmar entram <b>2 registros</b>: ' +
        "um lançamento de <b>saída</b> com a sua metade (marcado como 🤝 dividido) e a outra " +
        "metade como <b>💸 dívida</b> em 👥 Terceiros. Nada foi gravado ainda.</div>" +
        '<div class="form-actions">' +
        '<button class="btn ghost" type="button" data-act="qr-descartar">Descartar</button>' +
        '<button class="btn" type="submit">✅ Adicionar divisão</button>' +
        "</div></form>";

      return (
        '<div class="top"><div><h1>🍽️ Conta dividida</h1>' +
        '<div class="sub">Veio por link · confira antes de confirmar</div></div></div>' +
        resumoDiv + formDiv
      );
    }

    /* parcela só existe em cartão de crédito — com p>1 o vale fica de fora */
    const cards =
      qr.p > 1
        ? Store.cards().filter((c) => Store.cardKind(c) === "credito")
        : pagaveis();
    const precisaCartao = qr.p > 1 && cards.length > 0;
    /* v1.14.0: o link pode trazer os 4 últimos números do cartão (é o que
       está impresso no plástico, então o terceiro conhece). Procura nos
       SEUS cartões; não achou, continua em "— sem cartão —" como antes. */
    const cfAlvo = qr.cf || "";
    const achouCartao = cfAlvo
      ? cards.find((c) => c.final && String(c.final).replace(/\D/g, "") === cfAlvo)
      : null;
    const cardOpts =
      '<option value="">— sem cartão —</option>' +
      cards
        .map(
          (c) =>
            '<option value="' + c.id + '"' +
            (achouCartao && achouCartao.id === c.id ? " selected" : "") +
            ">" + esc(cardLabel(c)) + "</option>"
        )
        .join("");

    const resumo =
      '<div class="card hero">' +
      '<div class="label">📥 Gasto recebido por QR Code</div>' +
      '<div class="value">' + fmt(qr.v) + "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot y"></i>Data da compra</div><div class="v">' + esc(fullDate(qr.dt)) + "</div></div>" +
      '<div><div class="k"><i class="dot g"></i>Total · parcelas</div><div class="v">' +
      (qr.p > 1 ? fmt(qr.v) + " em " + qr.p + "x" : "à vista") + "</div></div>" +
      "</div>" +
      (qr.p > 1
        ? '<div class="hero-geral">Cada parcela: <b>' + fmt(Math.floor(qr.v / qr.p)) +
          "</b> · total da compra <b>" + fmt(qr.v) + "</b></div>"
        : "") +
      (qr.d ? '<div class="hero-geral">' + esc(qr.d) + "</div>" : "") +
      (achouCartao
        ? '<div class="hero-geral">💳 Cartão <b>' + esc(cardLabel(achouCartao)) +
          "</b> — reconhecido pelos últimos " + cfAlvo + " que vieram no link. Dá para trocar abaixo.</div>"
        : "") +
      (!achouCartao && precisaCartao
        ? '<div class="hero-geral">⚠️ As parcelas só valem para cartão de crédito — escolha o cartão usado abaixo.</div>'
        : "") +
      "</div>";

    const form =
      '<form data-form="third" data-qr="1" data-total="1" class="card" style="padding:16px">' +
      '<div class="sec-title" style="margin-bottom:10px">Confira e confirme</div>' +
      '<div class="field"><label for="qrpessoa">Quem comprou</label>' +
      '<input id="qrpessoa" name="person" placeholder="Nome da pessoa" autocomplete="off" required></div>' +
      '<div class="field"><label id="amtLabel">Valor total da compra</label>' +
      '<div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="amount" inputmode="decimal" placeholder="0,00" value="' +
      (qr.v / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) +
      '" required></div></div>' +
      '<div class="row2">' +
      '<div class="field"><label>Data da compra</label>' +
      '<input type="date" name="date" value="' + esc(qr.dt) + '"></div>' +
      '<div class="field"><label>Cartão usado</label>' +
      '<select name="cardId"' + (precisaCartao ? " required" : "") + ">" + cardOpts + "</select>" +
      '<div class="hint">São <b>os seus cartões</b> — o link traz só os ' +
      "4 últimos números, então dá para trocar à vontade se as informações " +
      "vierem diferentes.</div></div>" +
      "</div>" +
      parcNovoHTML("Cada parcela vira um registro no mês correspondente.", qr.p) +
      '<div id="cicloInfo" class="ciclo" hidden></div>' +
      '<div class="field"><label>Obs.</label>' +
      '<input name="note" maxlength="80" placeholder="Ex.: comprou meu sapato" value="' + esc(qr.d) + '"></div>' +
      '<div class="hint strong" style="margin-bottom:12px">Nada foi gravado ainda — confira antes de adicionar.</div>' +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="qr-descartar">Descartar</button>' +
      '<button class="btn" type="submit">✅ Adicionar em Terceiros</button>' +
      "</div></form>";

    return (
      '<div class="top"><div><h1>📥 Receber gasto</h1>' +
      '<div class="sub">Veio por QR Code · confira antes de confirmar</div></div></div>' +
      resumo + form
    );
  }

  /* ---------------- apoio ao recebimento por QR (v1.9.0) ---------------- */
  /* página que o terceiro preenche (pública, sem login) */
  function urlTerceiro() {
    return location.origin + location.pathname.replace(/index\.html$/, "") + "terceiro.html";
  }

  function copiarTexto(txt, okMsg) {
    const ok = function () { toast(okMsg || "Copiado ✓"); };
    /* cópia antiga, usada quando a área de transferência nova é bloqueada */
    const legado = function () {
      try {
        const ta = document.createElement("textarea");
        ta.value = txt;
        ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const deu = document.execCommand("copy");
        document.body.removeChild(ta);
        deu ? ok() : toast("Não deu para copiar — selecione o texto manualmente");
      } catch (e) {
        toast("Não deu para copiar — selecione o texto manualmente");
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(txt).then(ok, legado);
    else legado();
  }

  /* ---------------- enviar UM LANÇAMENTO como gasto de terceiro (v1.9.1) --- */
  /* mesmo formato de link do QR da terceiro.html: valor, data, parcelas e
     descrição. NÃO vai cartão nem nome — quem recebe escolhe os dele. */
  let shareTexto = "";
  let shareGif = "";

  function linkReceber(total, n, iso, desc, cf, sp) {
    const qs =
      "?v=" + total +
      "&dt=" + encodeURIComponent(iso || today()) +
      "&p=" + (n || 1) +
      /* v1.14.0: os 4 últimos números do cartão — é o que está impresso no
         plástico, então o terceiro conhece. NÃO vai o número completo nem o
         nome: só serve para quem recebe já achar o cartão dele. */
      (cf
        ? "&cf=" + encodeURIComponent(String(cf).replace(/\D/g, "").slice(0, 4))
        : "") +
      /* v1.16.0: conta dividida — quem recebe abre a tela de divisão e a
         outra metade vira "💸 eu devo" no Terceiros dele */
      (sp ? "&sp=1" : "") +
      (desc ? "&d=" + encodeURIComponent(String(desc).slice(0, 80)) : "");
    return (
      location.origin +
      location.pathname.replace(/index\.html$/, "") +
      "#/receber" + qs
    );
  }

  function resumoQR(total, n, iso, desc) {
    return (
      (desc ? desc + " · " : "") + fmt(total) +
      (n > 1 ? " em " + n + "x" : "") +
      " · " + fullDate(iso || today())
    );
  }

  /* gera o QR dentro do próprio formulário — ele continua preenchido, então
     dá para compartilhar e depois ainda salvar o lançamento (ou o contrário) */
  function txShare() {
    const form = document.querySelector('#modal-root form[data-form="tx"]');
    if (!form) return;
    const bruto = parseMoney(form.amount ? form.amount.value : "");
    if (!(bruto > 0)) {
      const el = form.querySelector('[name="amount"]');
      if (el) el.focus();
      return toast("Informe o valor para compartilhar");
    }
    /* mesma regra do app: parcela só existe em cartão (dest = "card:...") */
    const dest = form.dest ? String(form.dest.value || "") : "";
    const n =
      dest.indexOf("card:") === 0
        ? Math.min(24, Math.max(1, Number(form.installments && form.installments.value) || 1))
        : 1;
    const vm = form.querySelector('[name="vmode"]:checked');
    /* o valor pode ter sido digitado por PARCELA — o link leva o total */
    const total = n > 1 && vm && vm.value === "parc" ? bruto * n : bruto;
    const iso = (form.date && form.date.value) || today();
    let desc = String((form.note && form.note.value) || "").trim();
    if (!desc && form.catId && form.catId.selectedIndex >= 0) {
      desc = String(form.catId.options[form.catId.selectedIndex].text || "")
        .replace(/^\S+\s+/, "") /* tira o ícone da categoria */
        .trim();
    }
    desc = desc.slice(0, 80);

    /* v1.14.0: leva os 4 últimos números do cartão para quem recebe já
       abrir com o cartão certo em vez de "— sem cartão —" */
    const cardId = dest.indexOf("card:") === 0 ? dest.slice(5) : null;
    const cSel = cardId ? Store.card(cardId) : null;
    const cf = cSel && cSel.final ? String(cSel.final).replace(/\D/g, "").slice(0, 4) : "";

    /* v1.16.0: se essa conta está marcada como DIVIDIDA, o link já nasce
       como divisão — quem recebe cria a dele e fica com a outra metade
       como dívida, sem ninguém digitar nada duas vezes */
    const cbSplit = form.querySelector('[name="splitOn"]');
    const ehDividida = !!(cbSplit && cbSplit.checked) && n <= 1;

    const link = linkReceber(total, n, iso, desc, cf, ehDividida);
    const resumo = resumoQR(total, n, iso, desc);
    shareTexto =
      (ehDividida ? "Conta dividida: " : "Gasto de terceiro: ") + resumo + "\n" + link;
    shareGif = "";
    let imgHTML = "";
    if (typeof qrcode === "function") {
      try {
        const qr = qrcode(0, "M");
        qr.addData(link);
        qr.make();
        imgHTML = qr.createImgTag(6, 10, "QR Code do gasto");
        shareGif = qr.createDataURL(10, 12);
      } catch (e) {
        imgHTML = "";
        shareGif = "";
      }
    }

    const velho = document.getElementById("txQrBox");
    if (velho) velho.remove();
    form.insertAdjacentHTML(
      "beforeend",
      '<div id="txQrBox" class="card" style="margin-top:14px;padding:14px">' +
        '<div class="hint" style="margin-top:0;margin-bottom:8px"><b>📤 QR gerado</b> — envie para quem vai lançar ' +
        "no app dele (ele lê com a câmera ou abre o link e confirma).</div>" +
        (imgHTML
          ? '<div style="text-align:center">' + imgHTML + "</div>"
          : '<div class="hint">Não deu para gerar a imagem do QR — use o link abaixo.</div>') +
        '<div class="hint strong" style="margin-top:8px">' + esc(resumo) + "</div>" +
        '<div class="field"><label>Link do gasto</label><input readonly value="' + esc(link) + '"></div>' +
        '<div class="form-actions">' +
        '<button class="btn ghost" type="button" data-act="tx-share-zap">🟢 WhatsApp</button>' +
        '<button class="btn ghost" type="button" data-act="tx-share-copy">📋 Copiar link</button>' +
        "</div>" +
        '<div class="form-actions">' +
        (shareGif ? '<button class="btn ghost" type="button" data-act="tx-share-png">⬇️ Imagem do QR</button>' : "") +
        '<button class="btn ghost" type="button" data-act="tx-share-close">Fechar</button>' +
        "</div>" +
        '<div class="hint">O link leva <b>valor, data da compra, parcelas, ' +
        "descrição e os 4 últimos números do cartão</b> — nunca o número " +
        "completo. Quem recebe confere tudo e ajusta o cartão dele se preciso.</div>" +
        '<div class="hint">O lançamento ainda <b>não foi salvo</b> — use <b>Adicionar</b> acima se quiser ' +
        "guardar uma cópia também no seu app.</div>" +
      "</div>"
    );
    const box = document.getElementById("txQrBox");
    if (box && box.scrollIntoView) box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    toast("QR gerado ✓");
  }

  /* aceita a URL inteira ou só o trecho "#/receber?..." */
  function qrHash(txt) {
    const t = String(txt == null ? "" : txt).trim();
    if (!t) return null;
    let frag = t;
    const i = t.indexOf("#");
    if (i >= 0) frag = t.slice(i + 1);
    if (frag.charAt(0) === "/") frag = frag.slice(1);
    const j = frag.indexOf("?");
    if (j < 0 || !/^receber$/i.test(frag.slice(0, j))) return null;
    return "receber" + frag.slice(j);
  }

  /* folha com as formas de receber: câmera, link da página e colar link */
  function qrSheet() {
    const temCam =
      typeof BarcodeDetector !== "undefined" &&
      navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia;
    openSheet(
      "<h2>📥 Receber gasto de terceiro</h2>" +
      '<div class="hint" style="margin-top:0">Mande para a pessoa o link abaixo: ela preenche a compra ' +
      "e te devolve o <b>QR Code</b> (ou o próprio link).</div>" +
      '<div class="field"><label>Link para quem vai comprar</label>' +
      '<input id="qrPageUrl" readonly value="' + esc(urlTerceiro()) + '"></div>' +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="qr-copiar-pag">📋 Copiar link</button>' +
      (temCam ? '<button class="btn" type="button" data-act="qr-scan">📷 Ler QR com a câmera</button>' : "") +
      "</div>" +
      '<div class="field" style="margin-top:14px"><label>Ou cole aqui o link que você recebeu</label>' +
      '<input id="qrLink" placeholder="https://…#/receber?v=24000&amp;dt=2026-10-07&amp;p=3" autocomplete="off"></div>' +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="close-modal">Cancelar</button>' +
      '<button class="btn" type="button" data-act="qr-abrir">Abrir gasto</button></div>'
    );
  }

  /* câmera embutida (Chrome/Android) — leitor de QR sem biblioteca extra */
  let camStream = null;
  function qrPararCam() {
    if (!camStream) return;
    try {
      camStream.getTracks().forEach(function (t) { t.stop(); });
    } catch (e) {}
    camStream = null;
  }
  function qrScan() {
    if (
      typeof BarcodeDetector === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      return toast("Este navegador não tem leitor de QR embutido — use a câmera do celular ou cole o link");
    }
    openSheet(
      "<h2>📷 Ler QR Code</h2>" +
      '<div class="hint" style="margin-top:0">Aponte para o QR Code enviado pela pessoa.</div>' +
      '<video id="qrVideo" playsinline muted autoplay style="width:100%;min-height:190px;' +
      'border-radius:14px;background:#000;object-fit:cover"></video>' +
      '<div class="hint" id="qrScanMsg">Procurando o QR…</div>' +
      '<div class="form-actions"><button class="btn ghost" type="button" data-act="close-modal">Cancelar</button></div>'
    );
    const video = document.getElementById("qrVideo");
    const msg = document.getElementById("qrScanMsg");
    let analisando = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then(function (stream) {
        camStream = stream;
        video.srcObject = stream;
        return video.play();
      })
      .then(function () {
        const det = new BarcodeDetector({ formats: ["qr_code"] });
        const tick = function () {
          if (!document.body.contains(video)) return qrPararCam(); /* sheet fechou */
          if (video.readyState < 2) return requestAnimationFrame(tick);
          if (analisando) return requestAnimationFrame(tick);
          analisando = true;
          det
            .detect(video)
            .then(function (codes) {
              analisando = false;
              if (!codes || !codes.length) return requestAnimationFrame(tick);
              const h = qrHash(codes[0].rawValue);
              qrPararCam();
              if (!h) {
                closeSheet();
                return toast("Esse QR não é de gasto deste app");
              }
              closeSheet();
              go(h);
            })
            .catch(function () {
              analisando = false;
              requestAnimationFrame(tick);
            });
        };
        tick();
      })
      .catch(function () {
        qrPararCam();
        if (msg) msg.textContent = "Sem acesso à câmera — cole o link abaixo.";
        toast("Não consegui abrir a câmera");
      });
  }

  function viewThird() {
    /* separado por mês — mesma navegação (‹ ›) dos lançamentos */
    const todos = Store.data.third.slice().sort((a, b) =>
      (b.date + String(b.createdAt)).localeCompare(a.date + String(a.createdAt))
    );
    /* v1.16.0: os "💸 devo" (o que EU devo por conta dividida) ficam FORA
       das telas de "a receber" — senão a mesma dívida aparecia dos dois
       lados e inflava o Painel. Eles têm tela própria. */
    const semDevo = todos.filter((t) => t.dir !== "devo");
    const pessoas = terceirosPessoas(semDevo);
    let view = state.thirdView || "mes";
    /* a pessoa escolhida pode ter sumido (registro apagado) — volta ao padrão */
    if (view.slice(0, 2) === "p:" && pessoas.indexOf(view.slice(2)) === -1) view = "mes";
    const menu = terceirosMenu(pessoas, view);

    if (view === "devo") return viewDevo(todos, menu);
    if (view === "geral") return thirdGeral(semDevo, pessoas, menu);
    if (view.slice(0, 2) === "p:") return thirdPessoa(semDevo, view.slice(2), menu);

    /* filtro por pessoa dentro do mês selecionado */
    let pessoaSel = state.thirdPerson || "";
    if (pessoaSel && pessoas.indexOf(pessoaSel) === -1) pessoaSel = "";
    let all = semDevo.filter((t) => t.date.slice(0, 7) === state.month);
    if (pessoaSel)
      all = all.filter((t) => ((t.person || "").trim() || "Sem nome") === pessoaSel);
    /* v1.21.0 — filtro por cartão: o seletor conta SEM ele, a lista COM ele */
    const base3 = all;
    if (state.thirdCard) all = all.filter((t) => cardOk(t.cardId, state.thirdCard));
    const open = all.filter((t) => t.status === "open");
    const paid = all.filter((t) => t.status === "paid");
    /* v1.29.0 — "A receber" é o que FALTA · "Devolvido" é o que JÁ ENTROU
       (pago cheio + parciais) */
    const sumOpen = open.reduce((s, t) => s + Store.thirdFalta(t), 0);
    const sumPaid = all.reduce((s, t) => s + Store.thirdPago(t), 0);
    /* o que falta receber contando TODOS os meses (linha extra no cartão) */
    const sumOpenGeral = (state.thirdCard
      ? semDevo.filter((t) => cardOk(t.cardId, state.thirdCard))
      : semDevo
    )
      .filter((t) => t.status === "open")
      .reduce((s, t) => s + Store.thirdFalta(t), 0);
    /* o que EU devo neste mês — aviso no topo (v1.16.0) */
    const devoMes = todos.filter(
      (t) => t.dir === "devo" && t.status === "open" && t.date.slice(0, 7) === state.month
    );

    let list = all;
    if (state.thirdFilter === "open") list = open;
    if (state.thirdFilter === "paid") list = paid;

    /* seletor de pessoa (só aparece se tiver mais de uma) */
    const filtroPessoa = pessoas.length > 1
      ? '<div class="field td-menu"><label for="tdpessoa">Pessoa</label>' +
        '<select id="tdpessoa" name="tdpessoa">' +
        '<option value=""' + (pessoaSel ? "" : " selected") + ">👥 Todas</option>" +
        pessoas
          .map((p) => '<option value="' + esc(p) + '"' + (pessoaSel === p ? " selected" : "") + ">👤 " + esc(p) + "</option>")
          .join("") +
        "</select></div>"
      : "";

    const mes = esc(monthLabel(state.month));
    /* v1.21.0 — seletor de cartão ao lado do de pessoa */
    const selCartao = cardFilter(base3, state.thirdCard, "tdcard");
    const filtros =
      filtroPessoa || selCartao
        ? '<div class="filtros-row">' + filtroPessoa + selCartao + "</div>"
        : "";
    /* recado do "nada por aqui" já dizendo quem e que cartão */
    const semNada =
      (pessoaSel ? " de " + esc(pessoaSel) : "") +
      (state.thirdCard ? " " + esc(cardFiltroNome(state.thirdCard)) : "");
    const body = list.length
      ? '<div class="rows">' + list.map(rowThird).join("") + "</div>"
      : '<div class="empty"><div class="big">👥</div><h3>' +
        (state.thirdFilter === "paid"
          ? "Nada devolvido" + semNada + " em " + mes
          : state.thirdFilter === "open"
            ? "Nenhuma dívida em aberto" + semNada + " em " + mes
            : "Nada registrado" + semNada + " em " + mes) +
        "</h3><p>Registre aqui quando alguém comprar usando <b>o seu cartão</b>. Assim você separa o que é gasto seu do gasto dos outros.</p>" +
        '<button class="btn" data-act="new-third">Novo gasto de terceiro</button></div>';

    return (
      '<div class="top"><div><h1>Gastos de terceiros</h1>' +
      '<div class="sub">Compras feitas por outros no seu cartão</div></div>' +
      monthNav() +
      "</div>" +
      menu +
      filtros +

      '<div class="card hero">' +
      '<div class="label">A receber em ' + mes +
      (pessoaSel ? " · " + esc(pessoaSel) : "") +
      (state.thirdCard ? " · " + esc(cardFiltroCurto(state.thirdCard)) : "") +
      "</div>" +
      '<div class="value">' + fmt(sumOpen) + "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot y"></i>Em aberto</div><div class="v">' + open.length + " lançamento(s)</div></div>" +
      '<div><div class="k"><i class="dot g"></i>Devolvido</div><div class="v">' + fmt(sumPaid) + "</div></div>" +
      "</div>" +
      (sumOpenGeral !== sumOpen
        ? '<div class="hero-geral">Total em aberto (todos os meses' +
          (state.thirdCard ? " · " + esc(cardFiltroCurto(state.thirdCard)) : "") +
          '): <b>' + fmt(sumOpenGeral) + "</b></div>"
        : "") +
      "</div>" +

      /* v1.25.0 — resumo 🛵 iFood (SÓ do dono, na 👥 Terceiros dele) */
      (function () {
        const p = Store.par.ativo();
        if (!p || !Store.par.souDono(p)) return "";
        const r = resumoIFood(state.month);
        return r ? rowResumoIFoodTerceiro(r, state.month) : "";
      })() +

      /* v1.15.0 — contas divididas no mês (iFood etc.): o resumo do que a
         pessoa deve SÓ dessas, separado do resto dos terceiros */
      (function () {
        const divididas = all.filter((x) => x.splitOf);
        if (!divididas.length) return "";
        const somaDiv = divididas.reduce((s, x) => s + x.amount, 0);
        const abertas = divididas.filter((x) => x.status === "open").length;
        return (
          '<div class="card split-card">' +
          '<div class="sc-t">🍽️ Contas divididas em ' + mes + "</div>" +
          '<div class="sc-v">' + fmt(somaDiv) + "</div>" +
          '<div class="orc-dica">' +
          divididas.length +
          " pedido(s) · " +
          (abertas
            ? "<b>" + abertas + "</b> ainda sem acerto"
            : "tudo acertado ✓") +
          "</div></div>"
        );
      })() +

      /* v1.16.0 — aviso do que EU devo neste mês (contas divididas recebidas) */
      (function () {
        if (!devoMes.length) return "";
        const somaDevo = devoMes.reduce((s, x) => s + Store.thirdFalta(x), 0);
        const quem = {};
        devoMes.forEach((x) => (quem[x.person || "alguém"] = 1));
        return (
          '<div class="card devo-card" data-act="td-devo-view" style="cursor:pointer">' +
          '<div class="sc-t">💸 Devo neste mês</div>' +
          '<div class="sc-v">' + fmt(somaDevo) + "</div>" +
          '<div class="orc-dica">' + devoMes.length + " conta(s) dividida(s) com <b>" +
          esc(Object.keys(quem).join(", ")) +
          "</b> — toque para acertar</div></div>"
        );
      })() +

      '<div class="chips">' +
      chip("open", "Em aberto (" + open.length + ")", state.thirdFilter, "third") +
      chip("paid", "Devolvidos (" + paid.length + ")", state.thirdFilter, "third") +
      chip("all", "Todos", state.thirdFilter, "third") +
      "</div>" +
      (open.length
        ? '<div class="td-massa"><button class="btn ghost small" data-act="td-paid-all">' +
          "✅ Marcar todos como devolvidos (" + open.length + ")</button></div>"
        : "") +
      body
    );
  }

  /* ---------- v1.16.0: visão "💸 Devo" — o que EU devo ---------- */
  /* Só as contas divididas que você RECEBEU: a outra metade fica aqui até
     você pagar. Ação principal é o ✓ de cada linha ou o "Paguei todos". */
  function viewDevo(todos, menu) {
    const mes = esc(monthLabel(state.month));
    const itens = todos.filter(
      (t) => t.dir === "devo" && t.date.slice(0, 7) === state.month
    );
    const abertos = itens.filter((t) => t.status === "open");
    /* v1.29.0 — "Devo" é o que FALTA pagar · "Já paguei" é o que saiu */
    const soma = abertos.reduce((s, t) => s + Store.thirdFalta(t), 0);
    const somaPago = itens.reduce((s, t) => s + Store.thirdPago(t), 0);

    const corpo = itens.length
      ? '<div class="rows">' + itens.map(rowThird).join("") + "</div>"
      : '<div class="empty"><div class="big">💸</div><h3>Nada a pagar em ' + mes + "</h3>" +
        "<p>Quando você <b>receber uma conta dividida</b> por link, a outra metade " +
        "aparece aqui — é o que você deve para quem enviou. Ao pagar, toque no <b>✓</b> " +
        "da linha (ou use <b>✅ Paguei todos</b>).</p>" +
        '<button class="btn ghost" data-act="td-view-mes">Voltar para 📅 Compras do mês</button></div>';

    return (
      '<div class="top"><div><h1>💸 Devo</h1>' +
      '<div class="sub">Contas divididas recebidas · o que falta pagar</div></div>' +
      monthNav() +
      "</div>" +
      menu +
      '<div class="card hero devo-hero">' +
      '<div class="label">💸 Devo em ' + mes + "</div>" +
      '<div class="value">' + fmt(soma) + "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot r"></i>Em aberto</div><div class="v">' +
      abertos.length + " conta(s)</div></div>" +
      '<div><div class="k"><i class="dot g"></i>Já paguei</div><div class="v">' +
      fmt(somaPago) + "</div></div>" +
      "</div></div>" +
      (abertos.length > 1
        ? '<div class="td-massa"><button class="btn ghost small" data-act="td-pay-all">' +
          "✅ Paguei todos (" + abertos.length + ")</button></div>"
        : "") +
      corpo
    );
  }

  /* ---------- visão: resumo geral (junta todos os valores, por pessoa) ---------- */
  function thirdGeral(todos, pessoas, menu) {
    const soma = todos.reduce((s, t) => s + t.amount, 0);
    const open = todos.filter((t) => t.status === "open");
    const paid = todos.filter((t) => t.status === "paid");
    /* v1.29.0 — falta × já recebido (parciais entram nos dois) */
    const sumOpen = open.reduce((s, t) => s + Store.thirdFalta(t), 0);
    const sumPaid = todos.reduce((s, t) => s + Store.thirdPago(t), 0);

    const body = pessoas.length
      ? '<div class="rows">' +
        pessoas
          .map((p) => {
            const itens = todos.filter((t) => ((t.person || "").trim() || "Sem nome") === p);
            const abertos = itens.filter((t) => t.status === "open");
            const total = itens.reduce((s, t) => s + t.amount, 0);
            const dev = abertos.reduce((s, t) => s + t.amount, 0);
            const sub = ['<span class="pill">' + itens.length + " compra(s)</span>"];
            sub.push(
              dev
                ? '<span class="status-open">a devolver ' + fmt(dev) + "</span>"
                : '<span class="status-paid">✓ tudo devolvido</span>'
            );
            return (
              '<div class="td-item td-pessoa" data-act="td-pessoa" data-p="' + esc(p) + '" role="button" tabindex="0">' +
              '<div class="avatar">' + esc(p.slice(0, 2)) + "</div>" +
              '<div class="row-mid"><div class="t">' + esc(p) + '</div><div class="s">' + sub.join("") + "</div></div>" +
              '<div class="td-pessoa-val"><div class="row-val">' + fmt(total) + '</div><div class="td-total-lbl">total</div></div>' +
              '<span class="arrow">›</span></div>'
            );
          })
          .join("") +
        "</div>" +
        '<div class="hint" style="margin-top:10px">Toque numa pessoa para ver todas as compras dela.</div>'
      : '<div class="empty"><div class="big">👥</div><h3>Nenhum gasto de terceiro ainda</h3>' +
        "<p>Registre aqui quando alguém comprar usando <b>o seu cartão</b>.</p>" +
        '<button class="btn" data-act="new-third">Novo gasto de terceiro</button></div>';

    return (
      '<div class="top"><div><h1>Gastos de terceiros</h1>' +
      '<div class="sub">Resumo geral · todos os meses</div></div></div>' +
      menu +
      '<div class="card hero">' +
      '<div class="label">Total geral de terceiros</div>' +
      '<div class="value">' + fmt(soma) + "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot y"></i>A receber</div><div class="v">' + fmt(sumOpen) + "</div></div>" +
      '<div><div class="k"><i class="dot g"></i>Devolvido</div><div class="v">' + fmt(sumPaid) + "</div></div>" +
      "</div>" +
      '<div class="hero-geral">' + todos.length + " compra(s) · " + pessoas.length + " pessoa(s)</div>" +
      "</div>" +
      body
    );
  }

  /* ---------- visão: todas as compras de uma pessoa ---------- */
  function thirdPessoa(todos, nome, menu) {
    const meus = todos.filter((t) => ((t.person || "").trim() || "Sem nome") === nome);
    const open = meus.filter((t) => t.status === "open");
    const paid = meus.filter((t) => t.status === "paid");
    const soma = meus.reduce((s, t) => s + t.amount, 0);
    /* v1.29.0 — falta × já recebido (parciais entram nos dois) */
    const sumOpen = open.reduce((s, t) => s + Store.thirdFalta(t), 0);
    const sumPaid = meus.reduce((s, t) => s + Store.thirdPago(t), 0);

    let list = meus;
    if (state.thirdFilter === "open") list = open;
    if (state.thirdFilter === "paid") list = paid;

    const quem = esc(nome);
    const body = list.length
      ? '<div class="rows">' + list.map(rowThird).join("") + "</div>"
      : '<div class="empty"><div class="big">👥</div><h3>' +
        (state.thirdFilter === "paid"
          ? "Nada devolvido de " + quem
          : state.thirdFilter === "open"
            ? quem + " não deve nada"
            : "Nada registrado de " + quem) +
        "</h3><p>Use os filtros acima para ver as outras compras de " + quem + ".</p></div>";

    return (
      '<div class="top"><div><h1>Gastos de terceiros</h1>' +
      '<div class="sub">Todas as compras de ' + quem + " · todos os meses</div></div></div>" +
      menu +
      '<div class="card hero">' +
      '<div class="label">Total de ' + quem + "</div>" +
      '<div class="value">' + fmt(soma) + "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot y"></i>A receber</div><div class="v">' + fmt(sumOpen) + "</div></div>" +
      '<div><div class="k"><i class="dot g"></i>Devolvido</div><div class="v">' + fmt(sumPaid) + "</div></div>" +
      "</div>" +
      '<div class="hero-geral">' + meus.length + " compra(s) · todos os meses</div>" +
      "</div>" +

      '<div class="chips">' +
      chip("open", "Em aberto (" + open.length + ")", state.thirdFilter, "third") +
      chip("paid", "Devolvidos (" + paid.length + ")", state.thirdFilter, "third") +
      chip("all", "Todos", state.thirdFilter, "third") +
      "</div>" +
      (open.length
        ? '<div class="td-massa"><button class="btn ghost small" data-act="td-paid-all">' +
          "✅ Marcar todos como devolvidos (" + open.length + ")</button></div>"
        : "") +
      body
    );
  }

  function rowThird(t) {
    const isPaid = t.status === "paid";
    const card = t.cardId ? Store.card(t.cardId) : null;
    const sub = [];
    if (t.note) sub.push(esc(t.note));
    /* v1.15.0 — veio de uma conta dividida (iFood, mercado...) */
    if (t.splitOf) sub.push('<span class="pill split-pill">🍽️ conta dividida</span>');
    /* v1.19 — espelho do cartão compartilhado (gasto lançado pela outra pessoa) */
    if (t.gastoId) sub.push('<span class="pill mirror-pill">📱 compartilhado</span>');
    sub.push('<span class="pill">' + esc(fullDate(t.date)) + "</span>");
    if (card) sub.push('<span class="pill card-pill">' + esc(card.name) + (card.final ? " •" + esc(card.final) : "") + "</span>");
    /* parcelado: número da parcela e valor total da compra */
    if (t.group) {
      sub.push('<span class="pill parcela">' + t.group.n + "/" + t.group.total + "</span>");
      sub.push('<span class="pill total-pill">total ' + fmt(Store.groupTotal(t)) + "</span>");
    }
    /* v1.14.0: a data da compra difere do vencimento da parcela */
    if (Store.compraDifere(t))
      sub.push('<span class="pill bought-pill" title="Dia da compra">comp. ' +
        ddmmaa(Store.dataCompra(t)) + "</span>");
    /* v1.16.0: é o que EU devo (conta dividida recebida) — outro rótulo */
    const devo = t.dir === "devo";
    /* v1.29.0 — pagou parcial: o valor da direita vira o que FALTA e a
       linha mostra quanto já entrou */
    const falta = Store.thirdFalta(t);
    if (!isPaid && Math.round(Number(t.recebido) || 0) > 0)
      sub.push(
        '<span class="pill pago-pill">pago ' +
          fmt(t.recebido) +
          " de " +
          fmt(t.amount) +
          "</span>"
      );
    sub.push(
      '<span class="' + (isPaid ? "status-paid" : "status-open") + '">' +
        (isPaid ? (devo ? "✓ pago" : "✓ devolvido") : devo ? "💸 eu devo" : "a devolver") +
        "</span>"
    );

    /* v1.22: conta dividida automática que chegou do outro aparelho —
       o gasto do cartão já tem o seu selo 📱 ali em cima */
    if (t.divId)
      sub.push('<span class="pill mirror-pill">🤝 compartilhado</span>');

    return (
      '<div class="td-item' + (devo ? " devo-item" : "") + '">' +
      '<div class="avatar ' + (isPaid ? "paid" : "") + '">' + esc((t.person || "?").slice(0, 2)) + "</div>" +
      '<div class="row-mid" data-act="edit-third" data-id="' + t.id + '" style="cursor:pointer">' +
      '<div class="t">' + esc(t.person || "Sem nome") + "</div>" +
      '<div class="s">' + sub.join("") + "</div></div>" +
      '<div style="text-align:right">' +
      '<div class="row-val ' + (isPaid ? "" : "out") + '" style="' + (isPaid ? "color:var(--ink-3)" : "") + '">' +
      fmt(isPaid ? t.amount : falta) + "</div>" +
      "</div>" +
      '<button class="check ' + (isPaid ? "done" : "") + '" data-act="toggle-third" data-id="' + t.id +
      '" aria-label="' + (devo ? "Marcar como pago" : "Marcar como devolvido") + '">' +
      (isPaid ? "✓" : "") + "</button>" +
      "</div>"
    );
  }

  /* =====================================================================
     TELA: RELATÓRIOS
     ===================================================================== */
  /* =====================================================================
     TELA: 🛵 iFood — pedidos de comida dos DOIS lados (v1.23.0)
     O pedido É um lançamento normal (categoria iFood): por isso ele já
     conta em Relatórios, caixa e fatura — aqui fica só a VISÃO com o
     total do mês, a divisão de 50/50 e o saldo entre vocês.
     ===================================================================== */
  /* folha de novo pedido (v1.23.0) — rápida: valor, data, cartão, obs.
     O "quem pediu" é quem está criando (eu), então não precisa de campo. */
  function pedidoSheet() {
    const cards = pagaveis();
    const opts =
      '<option value="">— sem cartão —</option>' +
      cards
        .map(
          (c) =>
            '<option value="' + esc(c.id) + '">' + esc(cardLabel(c)) + "</option>"
        )
        .join("");
    /* v1.26.0 — dividido: com vínculo ativo o NOME da outra pessoa já
       vem na lista e pré-marcado (é só confirmar); sem vínculo, só
       "Não dividido" (não tem com quem dividir). */
    const p = Store.par.ativo();
    const nomeVinc = p ? parNome(p) : "";
    const optsDiv = p
      ? '<option value="1" selected>🤝 Dividido com ' +
        esc(nomeVinc) +
        " (metade para cada)</option>" +
        '<option value="">Não dividido (valor cheio, só para mim)</option>'
      : '<option value="">Não dividido</option>';
    openSheet(
      "<h2>🛵 Novo pedido</h2>" +
      '<p class="hint">Vira um lançamento normal com a categoria <b>iFood</b> — ' +
      "já conta em Relatórios, caixa e fatura, e sincroniza com o outro aparelho.</p>" +
      '<form data-form="pedido">' +
      '<div class="field"><label>Valor</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="amount" inputmode="decimal" placeholder="0,00" required></div></div>' +
      '<div class="row2"><div class="field"><label>Data</label>' +
      '<input type="date" name="date" value="' + today() + '"></div>' +
      '<div class="field"><label>Cartão</label><select name="cardId">' +
      opts +
      "</select></div></div>" +
      '<div class="field"><label>Dividido com</label><select name="dividido">' +
      optsDiv +
      "</select></div>" +
      '<div class="field"><label>Loja / obs.</label><input name="note" maxlength="80" ' +
      'placeholder="Ex.: iFood, Rappi, pizzaria..."></div>' +
      '<div class="form-actions"><button class="btn" type="submit">✅ Adicionar pedido</button></div>' +
      "</form>"
    );
  }

  function rowPedido(t) {
    /* v1.26.0 — a linha da nuvem não tem id de lançamento: para abrir a
       folha, acha o lançamento local correspondente (pedidoId) */
    const alvo =
      t.fonte === "linha"
        ? Store.data.transactions.find((x) => x && x.pedidoId === t.id)
        : t;
    const c = t.cardId ? Store.card(t.cardId) : null;
    const p = Store.par.ativo();
    const quem =
      t.pedidoQuem === "ela" ? (p ? parNome(p) : "ela") : "você";
    const boughtAt = alvo ? alvo.boughtAt : null;
    return (
      '<div class="row-item"' +
      (alvo ? ' data-act="edit-tx" data-id="' + alvo.id + '"' : "") +
      ">" +
      '<div class="row-ico">🛵</div>' +
      '<div class="row-mid"><div class="t">' +
      esc(t.note || "Pedido") +
      "</div>" +
      '<div class="s">' +
      /* v1.25.0: a compra foi para OUTRO ciclo (fatura) → mostra o dia
         em que você comprou, igual aos lançamentos */
      (boughtAt && boughtAt !== t.date
        ? '<span class="pill bought-pill" title="Data da compra">comp. ' +
          esc(ddmmaa(boughtAt)) +
          "</span>"
        : "") +
      '<span class="pill">' + esc(ddmmaa(t.date)) + "</span>" +
      '<span class="pill">' + esc(quem) + "</span>" +
      /* v1.26.0: conta dividida → o outro aparelho recebe a metade */
      (t.pedidoDividido ? '<span class="pill">🤝 dividido</span>' : "") +
      (c ? '<span class="pill card-pill">' + esc(cardLabel(c)) + "</span>" : "") +
      "</div></div>" +
      '<div class="row-val out">' + fmt(t.amount) + "</div></div>"
    );
  }

  /* v1.25.0 — RESUMO 🛵 iFood do mês visível: calculado na hora a partir
     dos pedidos (NÃO é lançamento — não grava, não sincroniza, some
     sozinho se apagar um pedido). Cada um vê só a SUA metade (total ÷ 2)
     quando há vínculo; sem vínculo, o total. */
  function resumoIFood(mk) {
    const doMes = pedidosDoMes(mk);
    if (!doMes.length) return null;
    const total = doMes.reduce((s, t) => s + t.amount, 0);
    const temPar = !!Store.par.ativo();
    return {
      n: doMes.length,
      total: total,
      temPar: temPar,
      valor: temPar ? Math.round(total / 2) : total
    };
  }

  /* a linha do resumo na 👥 Terceiros do dono (toca → abre a aba) */
  function rowResumoIFoodTerceiro(r, mk) {
    return (
      '<div class="td-item ifood-res" data-act="goto" data-route="ifood" ' +
      'role="button" tabindex="0" title="Ver todos os pedidos na aba 🛵 iFood">' +
      '<div class="avatar">🛵</div>' +
      '<div class="row-mid"><div class="t">iFood · ' + esc(monthLabel(mk)) + "</div>" +
      '<div class="s"><span class="pill">sua metade</span>' +
      '<span class="pill">' + r.n + " pedido(s)</span></div></div>" +
      '<div style="text-align:right"><div class="row-val out">' + fmt(r.valor) + "</div>" +
      '<div class="td-total-lbl">metade</div></div>' +
      "</div>"
    );
  }

  /* o card do resumo nos 🧾 Lançamentos (parceira, ou sem vínculo) */
  function cardResumoIFood(r, mk) {
    return (
      '<div class="card ifood-res" data-act="goto" data-route="ifood" ' +
      'role="button" tabindex="0" title="Ver todos os pedidos na aba 🛵 iFood">' +
      '<div class="bk-resumo">🛵 iFood · ' + esc(monthLabel(mk)) + "</div>" +
      '<div class="compat-v">' + fmt(r.valor) + "</div>" +
      '<div class="compat-s">' +
      (r.temPar ? "sua metade" : "total do mês") +
      " · " +
      r.n +
      " pedido(s) · toque para ver os detalhes ›</div>" +
      "</div>"
    );
  }

  /* v1.26.0 — a FONTE dos pedidos do mês, usada pela ABA e pelo RESUMO
     (assim os dois mostram o mesmo número nos DOIS aparelhos): as
     LINHAS da nuvem (pedidos_par) + o lançamento local que ainda não
     tem linha (pedido criado offline / sem vínculo). */
  function pedidosDoMes(mk) {
    const pPar = Store.par.ativo();
    const meu =
      Store.auth && Store.auth.session() ? Store.auth.session().user_id : null;
    const linhas = pPar
      ? Store.pedidos
          .linhas()
          .filter(
            (r) =>
              r &&
              !r.removido_em &&
              r.par_id === pPar.id &&
              String(r.data || "").slice(0, 7) === mk
          )
          .map(function (r) {
            const copia = r.card_id
              ? Store.data.cards.find((c) => c && c.par === r.card_id) || null
              : null;
            return {
              id: r.id,
              fonte: "linha",
              amount: Math.round(Number(r.valor) || 0),
              date: r.data,
              note: r.nota || "",
              cardId: copia ? copia.id : null,
              pedidoQuem: meu && r.autor === meu ? "eu" : "ela",
              pedidoDividido: !!r.dividido
            };
          })
      : [];
    const idsLinhas = {};
    linhas.forEach((l) => (idsLinhas[l.id] = true));
    return linhas.concat(
      Store.transactions().filter(
        (t) =>
          t &&
          t.type === "out" &&
          t.catId === "out_ifood" &&
          t.date.slice(0, 7) === mk &&
          !(t.pedidoId && idsLinhas[t.pedidoId])
      )
    );
  }

  function viewIfood() {
    const mk = state.month;
    const doMes = pedidosDoMes(mk);
    const total = doMes.reduce((s, t) => s + t.amount, 0);
    const eu = doMes
      .filter((t) => t.pedidoQuem !== "ela")
      .reduce((s, t) => s + t.amount, 0);
    const ela = total - eu;
    const temPar = !!Store.par.ativo();
    /* o nome do OUTRO lado — em vez de "Ela/Ele", que no celular dela
       sairia ao contrário (v1.23.0) */
    const nomeOutro = temPar ? parNome(Store.par.ativo()) : "";
    const metade = Math.round(total / 2);
    const saldo = eu - metade; /* >0 = ela ainda deve para você */
    const nEu = doMes.filter((t) => t.pedidoQuem !== "ela").length;
    const nEla = doMes.length - nEu;

    let lista = doMes;
    if (state.ifoodQuem === "eu")
      lista = doMes.filter((t) => t.pedidoQuem !== "ela");
    else if (state.ifoodQuem === "ela")
      lista = doMes.filter((t) => t.pedidoQuem === "ela");
    if (state.ifoodCard)
      lista = lista.filter((t) => cardOk(t.cardId, state.ifoodCard));
    lista = lista
      .slice()
      .sort((a, b) =>
        (b.date + String(b.createdAt || "")).localeCompare(
          a.date + String(a.createdAt || "")
        )
      );

    const chips =
      '<div class="chips">' +
      chip("all", "Todos (" + doMes.length + ")", state.ifoodQuem, "ifood") +
      chip("eu", "Eu (" + nEu + ")", state.ifoodQuem, "ifood") +
      (temPar
        ? chip("ela", esc(nomeOutro || "Ela") + " (" + nEla + ")", state.ifoodQuem, "ifood")
        : "") +
      "</div>";
    const selCartao = cardFilter(doMes, state.ifoodCard, "ifoodcard");
    const filtros = selCartao
      ? '<div class="filtros-row">' + selCartao + "</div>"
      : "";

    const corpo = lista.length
      ? '<div class="rows">' + lista.map(rowPedido).join("") + "</div>"
      : '<div class="empty"><div class="big">🛵</div><h3>Nenhum pedido em ' +
        esc(monthLabel(mk)) +
        "</h3><p>Toque em <b>＋</b> para registrar o primeiro pedido.</p></div>";

    return (
      '<div class="top"><div><h1>🛵 iFood</h1>' +
      '<div class="sub">Pedidos de comida · ' + esc(monthLabel(mk)) + "</div></div>" +
      monthNav() +
      "</div>" +
      '<div class="card hero">' +
      '<div class="label">Total do mês</div>' +
      '<div class="value">' + fmt(total) + "</div>" +
      '<div class="row">' +
      '<div><div class="k"><i class="dot b"></i>Pedidos</div><div class="v">' +
      doMes.length +
      "</div></div>" +
      '<div><div class="k"><i class="dot y"></i>Metade de cada</div><div class="v">' +
      fmt(metade) +
      "</div></div>" +
      "</div>" +
      (temPar
        ? '<div class="hero-geral">Você pagou <b>' +
          fmt(eu) +
          "</b> · " +
          esc(nomeOutro || "Ela") +
          " pagou <b>" +
          fmt(ela) +
          "</b> — " +
          (saldo > 0
            ? "falta <b>" + fmt(saldo) + "</b> para " + esc(nomeOutro || "ela")
            : saldo < 0
              ? "falta <b>" + fmt(-saldo) + "</b> para você"
              : "tudo certo ✓") +
          "</div>"
        : '<div class="hero-geral">Você pagou <b>' + fmt(eu) + "</b></div>") +
      "</div>" +
      chips +
      filtros +
      corpo
    );
  }

  function viewReport() {
    const cur = state.month;
    const months = [];
    for (let i = 5; i >= 0; i--) months.push(addMonths(cur, -i));

    const data = months.map((mk) => {
      const l = Store.txOfMonth(mk);
      return { mk, in: Store.sumIn(l), out: Store.sumOut(l) };
    });
    const max = Math.max(1, ...data.map((d) => Math.max(d.in, d.out)));

    const chart =
      '<div class="chart">' +
      data
        .map((d) => {
          const hi = Math.round((d.in / max) * 100);
          const ho = Math.round((d.out / max) * 100);
          const [y, m] = d.mk.split("-");
          return (
            '<div class="col"><div class="bars">' +
            '<div class="b in" style="height:' + hi + '%" title="' + fmt(d.in) + '"></div>' +
            '<div class="b out" style="height:' + ho + '%" title="' + fmt(d.out) + '"></div>' +
            "</div><div class=\"cl\">" + MESES[Number(m) - 1].slice(0, 3) + "</div></div>"
          );
        })
        .join("") +
      "</div>" +
      '<div class="legend"><span><i class="dot g" style="margin-right:5px"></i>Entradas</span>' +
      '<span><i class="dot r" style="margin-right:5px"></i>Saídas</span></div>';

    /* categorias do mês */
    const list = Store.txOfMonth(cur).filter((t) => t.type === "out");
    const totalOut = list.reduce((s, t) => s + t.amount, 0);
    const byCat = {};
    list.forEach((t) => (byCat[t.catId] = (byCat[t.catId] || 0) + t.amount));

    /* gasto por categoria em cada um dos 6 meses (base do filtro) */
    const porCat6 = {};
    months.forEach((mk) =>
      Store.txOfMonth(mk)
        .filter((t) => t.type === "out")
        .forEach((t) => (porCat6[t.catId] = (porCat6[t.catId] || 0) + t.amount))
    );
    /* categoria escolhida — se sumiu dos dados, volta para "Todas".
       (atenção: o teste é por "existe", não por valor — categoria com
       R$ 0,00 no período continua válida e entra no filtro) */
    let catSel = state.repCat || "";
    if (catSel && porCat6[catSel] === undefined) catSel = "";
    const filtroCat =
      Object.keys(porCat6).length > 1
        ? '<div class="field td-menu"><label for="repcat">Categoria</label>' +
          '<select id="repcat" name="repcat">' +
          '<option value=""' + (catSel ? "" : " selected") + ">🏷️ Todas as categorias</option>" +
          Object.keys(porCat6)
            .sort((a, b) => porCat6[b] - porCat6[a])
            .map(
              (id) =>
                '<option value="' + esc(id) + '"' + (catSel === id ? " selected" : "") + ">" +
                catIcon(id) + " " + esc(catName(id)) + "</option>"
            )
            .join("") +
          "</select></div>"
        : "";

    const cats = Object.keys(byCat)
      .map((id) => ({ id, v: byCat[id] }))
      .sort((a, b) => b.v - a.v)
      .slice(0, 8);

    /* uma linha do ranking (usada inteira ou só na categoria escolhida) */
    const linhaCat = (id, v) => {
      const pct = totalOut ? Math.round((v / totalOut) * 100) : 0;
      return (
        '<div class="cat-row"><div class="top-l"><b><span class="bar-ico">' +
        catIcon(id) +
        "</span>" + esc(catName(id)) + "</b><span>" + fmt(v) + " · " + pct + "%</span></div>" +
        '<div class="track"><i style="width:' + pct + '%"></i></div></div>'
      );
    };

    const catHtml = catSel
      ? linhaCat(catSel, byCat[catSel] || 0)
      : cats.length
        ? cats.map((c) => linhaCat(c.id, c.v)).join("")
        : '<p style="color:var(--ink-2);font-size:14px">Sem saídas registradas em ' + esc(monthLabel(cur)) + ".</p>";

    const avgOut = Math.round(data.reduce((s, d) => s + d.out, 0) / data.length);
    const avgIn = Math.round(data.reduce((s, d) => s + d.in, 0) / data.length);
    const biggest = list.slice().sort((a, b) => b.amount - a.amount)[0];
    const tdOpen = Store.thirdOpenSum();

    /* de onde veio o dinheiro (entradas por categoria) */
    const listIn = Store.txOfMonth(cur).filter((t) => t.type === "in");
    const totalIn = listIn.reduce((s, t) => s + t.amount, 0);
    const byIn = {};
    listIn.forEach((t) => (byIn[t.catId] = (byIn[t.catId] || 0) + t.amount));
    const catsIn = Object.keys(byIn)
      .map((id) => ({ id, v: byIn[id] }))
      .sort((a, b) => b.v - a.v);
    const entHtml = catsIn.length
      ? '<div class="sec-title">Onde entrou o dinheiro em ' + esc(monthLabel(cur)) + "</div>" +
        '<div class="card">' +
        catsIn
          .map((c) => {
            const pct = totalIn ? Math.round((c.v / totalIn) * 100) : 0;
            return (
              '<div class="cat-row cat-in"><div class="top-l"><b><span class="bar-ico">' +
              catIcon(c.id) +
              "</span>" + esc(catName(c.id)) +
              "</b><span>" + fmt(c.v) + " · " + pct + "%</span></div>" +
              '<div class="track"><i style="width:' + pct + '%"></i></div></div>'
            );
          })
          .join("") +
        '<div class="orc-dica">Total recebido no mês: <b>' + fmt(totalIn) + "</b></div>" +
        "</div>"
      : "";

    /* limites por categoria */
    const orcamentos = Store.budgetStatus(cur);
    const orcHtml = orcamentos.length
      ? '<div class="sec-title">🎯 Orçamento de ' + esc(monthLabel(cur)) + "</div>" +
        '<div class="card">' + orcamentos.map(orcRow).join("") + "</div>"
      : "";

    /* detalhe da categoria escolhida: 6 meses + gastos do mês */
    const detHtml = catSel
      ? (function () {
          const serie = months.map((mk) => ({
            mk,
            v: Store.txOfMonth(mk)
              .filter((t) => t.type === "out" && t.catId === catSel)
              .reduce((s, t) => s + t.amount, 0)
          }));
          const maxC = Math.max(1, ...serie.map((d) => d.v));
          const media = Math.round(serie.reduce((s, d) => s + d.v, 0) / serie.length);
          const maior = serie.slice().sort((a, b) => b.v - a.v)[0];
          const itens = list.filter((t) => t.catId === catSel).sort((a, b) => b.amount - a.amount);
          const pctMes = totalOut ? Math.round(((byCat[catSel] || 0) / totalOut) * 100) : 0;
          return (
            '<div class="sec-title">🔎 ' + catIcon(catSel) + " " + esc(catName(catSel)) + " · detalhe</div>" +
            '<div class="card">' +
            '<div class="stat-list">' +
            '<div class="s"><span>Gasto em ' + esc(monthLabel(cur)) + "</span><b>" +
            fmt(byCat[catSel] || 0) + " · " + pctMes + "% das saídas</b></div>" +
            '<div class="s"><span>Média (6 meses)</span><b>' + fmt(media) + "</b></div>" +
            '<div class="s"><span>Maior mês</span><b>' + esc(monthLabel(maior.mk)) + " · " + fmt(maior.v) + "</b></div>" +
            "</div>" +
            '<div class="sec-sub">Gasto mês a mês</div>' +
            serie
              .map((d) =>
                '<div class="cat-row"><div class="top-l"><b>' + esc(monthLabel(d.mk)) +
                "</b><span>" + fmt(d.v) + "</span></div>" +
                '<div class="track"><i style="width:' + Math.round((d.v / maxC) * 100) + '%"></i></div></div>'
              )
              .join("") +
            "</div>" +
            (itens.length
              ? '<div class="sec-sub">Gastos desta categoria em ' + esc(monthLabel(cur)) + "</div>" +
                '<div class="rows">' + itens.map(rowTx).join("") + "</div>"
              : '<div class="hint" style="margin-top:10px">Nenhum lançamento desta categoria no mês selecionado.</div>')
          );
        })()
      : "";

    /* comparação lado a lado com outro mês */
    const opcoesCmp = [];
    for (let i = 1; i <= 12; i++) opcoesCmp.push(addMonths(cur, -i));
    let cmpMk = state.repCmp || addMonths(cur, -1);
    if (opcoesCmp.indexOf(cmpMk) === -1) cmpMk = addMonths(cur, -1);
    const linhaCmp = (mk) => {
      const l = Store.txOfMonth(mk);
      return { mk, in: Store.sumIn(l), out: Store.sumOut(l), saldo: Store.balanceOf(mk) };
    };
    const colCmp = (c) =>
      '<div class="cmp-col"><div class="h">📅 ' + esc(monthLabel(c.mk)) + "</div>" +
      '<div class="r"><span>Entradas</span><b class="in">' + fmt(c.in) + "</b></div>" +
      '<div class="r"><span>Saídas</span><b class="out">' + fmt(c.out) + "</b></div>" +
      '<div class="r"><span>Saldo</span><b class="' + (c.saldo < 0 ? "neg" : "") + '">' + fmt(c.saldo) + "</b></div>" +
      "</div>";
    const cA = linhaCmp(cur);
    const cB = linhaCmp(cmpMk);
    const dOut = cA.out - cB.out;
    const pctOut = cB.out ? Math.round((Math.abs(dOut) / cB.out) * 100) : 0;
    let diffTxt, diffCls = "";
    if (!cB.out) {
      diffTxt = "Não havia saídas registradas em " + esc(monthLabel(cmpMk)) + " para comparar";
    } else if (pctOut < 1) {
      diffTxt = "↔️ Saídas praticamente iguais às de " + esc(monthLabel(cmpMk)) + " · " + fmt(cA.out);
    } else {
      const menos = dOut < 0;
      diffCls = menos ? "ok" : "bad";
      diffTxt =
        (menos ? "👇" : "👆") + " Saídas <b>" + pctOut + "% " + (menos ? "a menos" : "a mais") +
        "</b> que em " + esc(monthLabel(cmpMk)) + " · " + fmt(cA.out) + " vs " + fmt(cB.out);
    }
    const cmpHtml =
      '<div class="sec-title">⚖️ Comparar meses</div>' +
      '<div class="field td-menu"><label for="repcmp">Comparar ' + esc(monthLabel(cur)) + " com</label>" +
      '<select id="repcmp" name="repcmp">' +
      opcoesCmp
        .map((mk) => '<option value="' + mk + '"' + (mk === cmpMk ? " selected" : "") + ">" + esc(monthLabel(mk)) + "</option>")
        .join("") +
      "</select></div>" +
      '<div class="cmp-card">' + colCmp(cA) + colCmp(cB) + "</div>" +
      '<div class="cmp-diff ' + diffCls + '">' + diffTxt + "</div>";

    return (
      '<div class="top"><div><h1>Relatórios</h1><div class="sub">Últimos 6 meses</div></div>' +
      monthNav() + "</div>" +

      '<div class="card">' + chart + "</div>" +

      cmpHtml +

      '<div class="grid3">' +
      mini("📊", "Média saídas", fmt(avgOut), "bad") +
      mini("📈", "Média entradas", fmt(avgIn), "ok") +
      mini("👥", "A receber", fmt(tdOpen), "warn") +
      "</div>" +

      filtroCat +
      '<div class="sec-title">Onde foi o dinheiro em ' + esc(monthLabel(cur)) +
      ' <button data-act="budgets">🎯 limites</button></div>' +
      '<div class="card">' + catHtml + "</div>" +

      detHtml +
      entHtml +
      orcHtml +

      '<div class="sec-title">Resumo</div>' +
      '<div class="card stat-list">' +
      '<div class="s"><span>Saldo anterior (' + esc(monthLabel(addMonths(cur, -1))) + ')</span><b class="' + (Store.balanceBefore(cur) < 0 ? "r" : "") + '">' + fmt(Store.balanceBefore(cur)) + "</b></div>" +
      '<div class="s"><span>Entradas do mês</span><b style="color:var(--in)">' + fmt(Store.sumIn(Store.txOfMonth(cur))) + "</b></div>" +
      '<div class="s"><span>Saídas do mês</span><b style="color:var(--out)">' + fmt(totalOut) + "</b></div>" +
      '<div class="s"><span>Saldo do mês (o que sobrou)</span><b class="' + (Store.balanceOf(cur) < 0 ? "r" : "g") + '">' + fmt(Store.balanceOf(cur)) + "</b></div>" +
      '<div class="s"><span><b>Caixa ao fim do mês</b></span><b class="' + (Store.cashAt(cur) < 0 ? "r" : "g") + '">' + fmt(Store.cashAt(cur)) + "</b></div>" +
      '<div class="s"><span>Maior gasto</span><b>' + (biggest ? esc(catName(biggest.catId)) + " · " + fmt(biggest.amount) : "—") + "</b></div>" +
      '<div class="s"><span>Dívidas de terceiros</span><b>' + fmt(tdOpen) + "</b></div>" +
      "</div>" +

      /* v1.11.0 — o mesmo resumo em PDF, para guardar ou mandar pra alguém */
      '<button class="btn ghost" data-act="pdf-mes" data-mes="' + cur + '" ' +
      'style="margin-top:10px">📄 Baixar o relatório de ' + esc(monthLabel(cur)) +
      " em PDF</button>"
    );
  }

  /* =====================================================================
     RELATÓRIO DO MÊS EM PDF (v1.11.0 · completo na v1.12.0)
     Junta os números do mês e manda pro relatorio.js (jsPDF) desenhar.
     ===================================================================== */
  async function baixarPDFMes(mk) {
    try {
      if (!window.RelatorioPDF)
        return toast("O gerador de PDF não carregou — abra o app de novo");
      const l = Store.txOfMonth(mk);
      if (!l.length) return toast("Sem lançamentos em " + monthLabel(mk));

      toast("📄 Gerando o PDF…");

      /* série dos 6 meses que terminam em mk (a mesma base do gráfico) */
      const serie = [];
      for (let i = 5; i >= 0; i--) {
        const k = addMonths(mk, -i);
        serie.push({
          rot: MESES[Number(k.split("-")[1]) - 1].slice(0, 3),
          in: Store.sumIn(Store.txOfMonth(k)),
          out: Store.sumOut(Store.txOfMonth(k))
        });
      }
      const outs = l.filter((t) => t.type === "out");
      const ins = l.filter((t) => t.type === "in");
      const maior = outs.slice().sort((a, b) => b.amount - a.amount)[0];
      const br = (d) => String(d || "").split("-").reverse().join("/");

      /* ---- v1.12.0: o resto do relatório ---- */

      /* tabela linha a linha, em ordem de data */
      const lancs = l
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((t) => ({
          d: br(t.date),
          desc: t.desc || t.note || catName(t.catId),
          cat: catName(t.catId),
          v: t.amount,
          tipo: t.type,
          /* parcela em que está (3/12) quando a compra foi parcelada */
          parc: t.group && t.group.total > 1 ? t.group.n + "/" + t.group.total : ""
        }));

      /* fatura de cada cartão de crédito no mês (vale e empréstimo ficam
         de fora — como na Home, eles não têm "fatura do mês") */
      const faturas = Store.cards()
        .filter((c) => Store.cardKind(c) === "credito")
        .map((c) => {
          const inv = Store.cardInvoice(c.id, mk);
          return {
            nome: c.name + (c.final ? " •" + c.final : ""),
            total: inv.total,
            outros: inv.others
          };
        });

      /* quanto do mês veio parcelado */
      const parcelados = l.filter((t) => t.type === "out" && t.group && t.group.total > 1);

      /* terceiros do mês, agrupados por pessoa (e o que saiu do SEU cartão)
         v1.16.0: "💸 devo" fica de fora — não é gasto de terceiro nem é
         dinheiro que vão me devolver */
      const tdMes = Store.data.third.filter(
        (t) => String(t.date || "").slice(0, 7) === mk && t.dir !== "devo"
      );
      const porPessoa = {};
      tdMes.forEach((t) => {
        const p = t.person || "Sem nome";
        if (!porPessoa[p]) porPessoa[p] = { pessoa: p, total: 0, cartao: 0 };
        porPessoa[p].total += t.amount || 0;
        if (t.cardId) porPessoa[p].cartao += t.amount || 0;
      });
      const terceiros = Object.keys(porPessoa)
        .map((k) => porPessoa[k])
        .sort((a, b) => b.total - a.total);
      const tdAbrir = tdMes
        .filter((t) => t.status !== "paid")
        .reduce((s, t) => s + (t.amount || 0), 0);

      /* v1.12.0: o jsPDF (356 KB) só é baixado AGORA — antes ele era
         analisado em toda abertura do app (deixava o celular mais lento) */
      await window.RelatorioPDF.carregar();

      const doc = window.RelatorioPDF.gerar({
        mesLabel: monthLabel(mk),
        geradoEm: br(today()),
        entradas: Store.sumIn(l),
        saidas: Store.sumOut(l),
        saldo: Store.balanceOf(mk),
        caixa: Store.cashAt(mk),
        mediaIn: Math.round(serie.reduce((s, d) => s + d.in, 0) / serie.length),
        mediaOut: Math.round(serie.reduce((s, d) => s + d.out, 0) / serie.length),
        maior: maior
          ? { catNome: catName(maior.catId), amount: maior.amount, data: br(maior.date) }
          : null,
        nIn: ins.length,
        nOut: outs.length,
        /* v1.12.0 */
        lancs: lancs,
        faturas: faturas,
        parcelado: parcelados.reduce((s, t) => s + t.amount, 0),
        parceladoN: parcelados.length,
        terceiros: terceiros,
        tdAbrir: tdAbrir,
        versao: APP_VERSION
      });
      const nome = "relatorio-" + mk + ".pdf";
      doc.save(nome);
      toast("📄 Relatório de " + monthLabel(mk) + " salvo: " + nome);
    } catch (e) {
      toast("Não deu para gerar o PDF — tente de novo");
    }
  }

  /* =====================================================================
     PARCELAMENTO (compartilhado: lançamentos e gastos de terceiros)
     ===================================================================== */
  /* campos usados ao CRIAR: parcelas, seletor total/parcela, prévia e
     "já paguei" — aparecem só quando o destino é cartão */
  function parcNovoHTML(dica, sel) {
    /* sel = parcela pré-escolhida (usada pelo QR recebido, v1.9.0) */
    const escolhida = Math.min(24, Math.max(1, Number(sel) || 1));
    return (
      '<div class="field" id="parcField" hidden><label>Parcelas</label>' +
      '<select name="installments">' +
      Array.from({ length: 24 }, (_, i) => i + 1)
        .map((n) => '<option value="' + n + '"' + (n === escolhida ? " selected" : "") + ">" + n + "x " + (n > 1 ? "(mês a mês)" : "à vista") + "</option>")
        .join("") +
      "</select>" +
      '<div class="seg seg-vmode" id="vmodeField" hidden>' +
      '<label class="s-tot"><input type="radio" name="vmode" value="total" checked><span>Valor total</span></label>' +
      '<label class="s-pc"><input type="radio" name="vmode" value="parc"><span>Valor da parcela</span></label>' +
      "</div>" +
      '<div class="hint strong" id="parcPreview"></div>' +
      '<div class="hint">' + dica + "</div></div>" +
      '<div class="field" id="paidField" hidden><label>Já paguei</label>' +
      '<input name="paid" type="number" min="0" max="23" inputmode="numeric" value="0">' +
      '<div class="hint">Compra antiga? As parcelas quitadas não geram registro ' +
      "— ex.: 12x com 3 pagas cria só da <b>4/12</b> até a <b>12/12</b>.</div></div>"
    );
  }

  /* forma de exibir ao EDITAR uma parcela já existente */
  function parcEditHTML(item) {
    const g = item.group;
    return (
      '<div class="field"><label>Parcela</label><div class="field" style="margin:0"><input value="' +
      (g ? g.n + " de " + g.total : "à vista") + '" disabled></div>' +
      '<div class="hint">' +
      (g
        ? "Valor da parcela " + fmt(item.amount) + " · total da compra " + fmt(Store.groupTotal(item))
        : "Ao editar, altera apenas este registro.") +
      "</div></div>"
    );
  }

  /* divide o total pelas parcelas (com ajuste de centavos nas primeiras).
     Devolve o vetor da 1ª à última, null quando o valor digitado é o de cada
     parcela, ou "curto" quando o total não dá nem um centavo por parcela. */
  function parcelaValores(bruto, total, modo) {
    if (modo === "parc") return null;
    const unit = Math.floor(bruto / total);
    if (unit <= 0) return "curto";
    const resto = bruto - unit * total;
    const v = [];
    for (let i = 0; i < total; i++) v.push(unit + (i < resto ? 1 : 0));
    return v;
  }

  /* =====================================================================
     MODAIS: LANÇAMENTO
     ===================================================================== */
  /* =====================================================================
     v1.15.0 — CONTA DIVIDIDA (iFood, mercado, café...)
     O lançamento fica com o valor INTEIRO (é o que saiu da carteira) e a
     metade da outra pessoa vira um registro em Terceiros (a receber),
     ligado ao lançamento por `splitOf`. Sem cardId: assim a fatura do
     cartão não conta duas vezes a mesma compra.
     ===================================================================== */
  function splitDoTx(txId) {
    if (!txId) return null;
    return Store.data.third.find((x) => x.splitOf === txId) || null;
  }

  /* seção "🤝 Essa conta foi dividida" dentro do formulário de lançamento */
  /* v1.16.0: `splitDir: "devo"` marca um lançamento que VEIO de uma divisão
     recebida — aí o valor do lançamento já é só a minha metade. */
  function splitDevo(txId, vinc) {
    if (vinc && vinc.dir === "devo") return true;
    const tx = txId ? Store.tx(txId) : null;
    return !!(tx && tx.splitDir === "devo");
  }

  function splitSection(t) {
    /* só para saída — entrada não se divide */
    if (t && t.type !== "out") return "";
    const vinc = t ? splitDoTx(t.id) : null;
    const devo = t ? splitDevo(t.id, vinc) : false;
    const nomes = terceirosPessoas(Store.data.third);
    /* v1.22: a PESSOA DO VÍNCULO entra na lista — dividir com ela faz a
       metade viajar sozinha pro aparelho do outro (conta dividida automática) */
    try {
      const pPar = Store.par.ativo();
      const nomeVinc = pPar ? parNome(pPar) : "";
      if (nomeVinc && nomes.indexOf(nomeVinc) < 0) nomes.unshift(nomeVinc);
    } catch (e) {}
    const sel = vinc ? String(vinc.person || "").trim() : "";
    return (
      '<div class="split-box' + (devo ? " split-devo" : "") + '" id="splitBox">' +
      '<label class="chk-row"><input type="checkbox" name="splitOn"' +
      (vinc ? " checked" : "") +
      "><span>" +
      (devo
        ? "💸 Conta dividida recebida — você deve a outra metade"
        : "🤝 Essa conta foi dividida (metade pra cada)") +
      "</span></label>" +
      '<div id="splitDet"' + (vinc ? "" : " hidden") + ">" +
      '<div class="field"><label for="splitPerson">' +
      (devo ? "De quem você recebeu" : "Dividida com") +
      "</label>" +
      '<input id="splitPerson" name="splitPerson" list="splitPessoas" autocomplete="off" ' +
      'placeholder="' + (devo ? "Nome de quem enviou" : "Nome (ex.: Bete)") +
      '" value="' + esc(sel) + '">' +
      '<datalist id="splitPessoas">' +
      nomes.map((p) => '<option value="' + esc(p) + '"></option>').join("") +
      "</datalist></div>" +
      '<div class="split-prev" id="splitPrev"></div>' +
      '<div class="hint">' +
      (devo
        ? "Esse lançamento é só a <b>sua metade</b> — a outra metade fica como sua dívida " +
          "em <b>👥 Terceiros → 💸 Devo</b>, no mesmo mês."
        : "O lançamento fica com o valor <b>inteiro</b> — é o que saiu da sua " +
          "carteira — e a metade dela vira cobrança em <b>👥 Terceiros</b>, no mesmo mês.") +
      "</div>" +
      "</div></div>"
    );
  }

  /* mostra/esconde os detalhes e a prévia "X deve R$ Y" enquanto digita */
  function syncSplit(form) {
    if (!form) return;
    const box = $("#splitBox", form);
    if (!box) return;
    const on = box.querySelector('[name="splitOn"]');
    const det = $("#splitDet", form);
    if (det) det.hidden = !(on && on.checked);
    const prev = $("#splitPrev", form);
    if (!prev) return;
    if (!on || !on.checked) {
      prev.innerHTML = "";
      return;
    }
    const nome =
      String((form.splitPerson && form.splitPerson.value) || "").trim() || "a outra pessoa";
    const bruto = parseMoney(form.amount ? form.amount.value : "");
    const txId = form.dataset.id;
    const devo = txId ? splitDevo(txId, splitDoTx(txId)) : false;
    if (!bruto) {
      prev.innerHTML = "Informe o valor para ver quanto cada um paga";
      return;
    }
    /* divisão recebida: o valor do campo JÁ é a minha metade */
    prev.innerHTML = devo
      ? "<b>você deve " + fmt(bruto) + " para " + esc(nome) + "</b> · essa é a sua parte"
      : "<b>" + esc(nome) + " deve " + fmt(Math.round(bruto / 2)) + "</b> · você fica com " +
        fmt(bruto - Math.round(bruto / 2));
  }

  /* cria/atualiza/apaga o registro de cobrança junto com o lançamento */
  function aplicarSplit(form, txId, base, quer) {
    const vinc = splitDoTx(txId);
    if (!quer) {
      if (vinc) {
        Store.removeThird(vinc.id);
        /* v1.22: era a pessoa do vínculo? A divisão some no outro aparelho */
        if (vinc.divId)
          Store.par.removerDivisao(vinc.divId).catch(function () {});
        return "cobrança removida";
      }
      return "";
    }
    const nome = String((form.splitPerson && form.splitPerson.value) || "").trim();
    if (!nome || base.amount <= 0) return "";
    /* v1.16.0: divisão RECEBIDA — o lançamento já é só a minha metade,
       então a dívida vale o valor INTEIRO (não divide de novo) */
    const devo = splitDevo(txId, vinc);
    const metade = devo ? base.amount : Math.round(base.amount / 2);
    const patch = {
      person: nome,
      amount: metade,
      date: base.date,
      splitOf: txId,
      note: base.note || ""
    };
    if (devo) patch.dir = "devo";
    const novo = vinc
      ? Store.updateThird(vinc.id, patch)
      : Store.addThird(Object.assign({ split: true, status: "open" }, patch));
    /* v1.22: dividi com a PESSOA DO VÍNCULO? A metade dela viaja pro
       outro aparelho sozinha (conta dividida automática). Mudou o nome
       para fora do vínculo → desfaz o que tinha ido pro servidor. */
    if (novo) {
      const iaPar = !!novo.divId;
      Store.par
        .enviarDivisao(novo)
        .then(function (id) {
          if (!id && iaPar && novo.divId) {
            const velho = novo.divId;
            Store.updateThird(novo.id, { divId: null });
            Store.par.removerDivisao(velho).catch(function () {});
          }
        })
        .catch(function () {});
    }
    return devo
      ? "💸 você deve " + fmt(metade) + " para " + nome
      : "🤝 " + nome + " deve " + fmt(metade);
  }

  function txSheet(id) {
    const t = id ? Store.tx(id) : null;
    const type = t ? t.type : "out";
    const dest = t ? (t.cardId ? "card:" + t.cardId : "acc:" + (t.accId || "")) : "";
    const accounts = Store.accounts();
    const cards = pagaveis();

    /* marca o destino ORIGINAL ao editar — sem isso o select voltava para a
       1ª conta e o "Salvar" trocava o cartão da parcela por uma conta */
    const destOpts =
      '<optgroup label="Contas">' +
      accounts
        .map(
          (a) =>
            '<option value="acc:' + a.id + '"' + (dest === "acc:" + a.id ? " selected" : "") + ">" +
            esc(a.name) + "</option>"
        )
        .join("") +
      "</optgroup>" +
      (cards.length
        ? '<optgroup label="Cartões e vales">' +
          cards
            .map(
              (c) =>
                '<option value="card:' + c.id + '"' + (dest === "card:" + c.id ? " selected" : "") + ">" +
                esc(cardLabel(c)) + "</option>"
            )
            .join("") +
          "</optgroup>"
        : "");

    const parcelasRow = t
      ? parcEditHTML(t)
      : parcNovoHTML("Cada parcela vira um lançamento no mês correspondente.");

    openSheet(
      '<h2>' + (t ? "Editar lançamento" : "Novo lançamento") + "</h2>" +
      '<form data-form="tx" data-id="' + (t ? t.id : "") + '"' + (t && t.group ? ' data-grupo="1"' : "") + ">" +
      '<div class="seg">' +
      '<label class="s-in"><input type="radio" name="type" value="in" ' + (type === "in" ? "checked" : "") + "><span>↑ Entrada</span></label>" +
      '<label class="s-out"><input type="radio" name="type" value="out" ' + (type === "out" ? "checked" : "") + "><span>↓ Saída</span></label>" +
      "</div>" +
      '<div class="field"><label id="amtLabel">Valor</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="amount" inputmode="decimal" placeholder="0,00" value="' +
      (t ? (t.amount / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") +
      '" required></div></div>' +
      '<div class="field"><label>Categoria</label><select name="catId" id="catSel">' +
      catOptions(type, t ? t.catId : null) +
      "</select></div>" +
      '<div class="field"><label>Pago com</label><select name="dest" id="destSel">' + destOpts + "</select></div>" +
      /* v1.34.0 — ↑ Entrada em CONTA: rendimento pelo total (você digita
         o saldo do banco e o app calcula a diferença sozinho) */
      '<div class="rd-box" id="rdAtalho" hidden>' +
      '<div class="rd-t">📈 Rendimento pelo total</div>' +
      '<div class="rd-saldo" id="txRdSaldo"></div>' +
      '<div class="field"><label>Total no banco</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="rdtotal" inputmode="decimal" placeholder="0,00"></div></div>' +
      '<div id="txRdPrev"></div>' +
      "</div>" +
      parcelasRow +
      '<div class="row2">' +
      '<div class="field"><label>Data</label><input type="date" name="date" value="' + (t ? t.date : today()) + '"></div>' +
      '<div class="field"><label>Descrição</label><input name="note" placeholder="Opcional" value="' + esc(t ? t.note : "") + '"></div>' +
      "</div>" +
      infoCompra(t) +
      splitSection(t) +
      '<div id="cicloInfo" class="ciclo" hidden></div>' +
      '<div class="form-actions">' +
      (t ? '<button type="button" class="btn danger" data-act="del-tx" data-id="' + t.id + '">Excluir</button>' : "") +
      '<button class="btn" type="submit">' + (t ? "Salvar" : "Adicionar") + "</button>" +
      "</div>" +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="tx-share">📤 Compartilhar com terceiro</button>' +
      "</div></form>"
    );
    setTimeout(syncDest, 0);
    /* v1.34.0 — o bloco de rendimento acompanha os campos desde a abertura */
    const fTx = $('#modal-root form[data-form="tx"]');
    if (fTx) syncRdAtalho(fTx);
  }

  function catOptions(kind, selected) {
    return Store.categories(kind)
      .map(
        (c) =>
          '<option value="' + c.id + '"' + (c.id === selected ? " selected" : "") + ">" +
          c.icon + " " + esc(c.name) + "</option>"
      )
      .join("");
  }

  /* mostra/esconde parcelas e "já paguei" conforme destino/tipo */
  function syncDest() {
    syncParcelas($("#modal-root form"));
    syncFatura($("#modal-root form"));
  }

  /* esconde/mostra o parcelamento e calcula a prévia do valor.
     Vale para lançamentos (dest = "card:...") e para gastos de terceiros
     (select "Cartão usado") — mesma regra nos dois formulários. */
  function syncParcelas(form) {
    if (!form) return;
    const tipo = form.querySelector('[name="type"]:checked');
    const saida = !tipo || tipo.value === "out";
    /* parcelas só em cartão de CRÉDITO — vale (VR/VA) é à vista e
       empréstimo nem entra como destino de pagamento */
    let cardId = null;
    if (form.dest && String(form.dest.value || "").indexOf("card:") === 0)
      cardId = form.dest.value.slice(5);
    else if (form.cardId) cardId = form.cardId.value || null;
    const cSel = cardId ? Store.card(cardId) : null;
    const noCartao = !!cSel && Store.cardKind(cSel) === "credito";
    const n = Number(form.installments ? form.installments.value : 1) || 1;
    const verParc = noCartao && saida;
    const parc = $("#parcField", form);
    if (parc) parc.hidden = !verParc;
    const pago = $("#paidField", form);
    if (pago) pago.hidden = !(verParc && n > 1);
    /* v1.15.0 — a conta dividida só faz sentido em saída à vista:
       parcelado já nasce dividido em meses e entrada não se divide */
    const sb = $("#splitBox", form);
    if (sb) {
      const ehGrupo = form.dataset.grupo === "1";
      sb.hidden = !(saida && n <= 1 && !ehGrupo);
      if (!sb.hidden) syncSplit(form);
    }
    const ativo = verParc && n > 1;
    const vm = $("#vmodeField", form);
    if (vm) vm.hidden = !ativo || form.dataset.total === "1";
    const editando = form.dataset.grupo === "1";
    /* QR recebido (v1.9.0): o valor é SEMPRE o total da compra */
    const soTotal = form.dataset.total === "1";
    const marcas = form.querySelector('[name="vmode"]:checked');
    const modo = ativo && !soTotal && marcas && marcas.value === "parc" ? "parc" : "total";
    const lbl = $("#amtLabel", form);
    if (lbl) {
      lbl.textContent = editando
        ? "Valor da parcela"
        : !ativo
          ? "Valor"
          : modo === "total"
            ? "Valor total da compra"
            : "Valor da parcela";
    }
    const prev = $("#parcPreview", form);
    if (!prev) return;
    if (!ativo) {
      prev.textContent = "";
      return;
    }
    const bruto = parseMoney(form.amount ? form.amount.value : "");
    if (modo === "total") {
      const unit = Math.floor(bruto / n);
      const resto = bruto - unit * n;
      prev.textContent = !bruto
        ? "Informe o total da compra — ele é dividido em " + n + "x"
        : n +
          "x de " +
          fmt(unit) +
          (resto ? " a " + fmt(unit + 1) : "") +
          " = " +
          fmt(bruto);
    } else {
      prev.textContent = !bruto
        ? "Informe o valor de cada parcela"
        : "Total da compra: " + fmt(bruto * n);
    }
  }

  /* v1.9.2 — avisa em qual FATURA a compra cai e onde as parcelas vão
     nascer. Vale só para lançamento novo (editar um registro já criado não
     mexe nas parcelas) e some quando a data já é o próprio vencimento. */
  function syncFatura(form) {
    if (!form) return;
    const box = $("#cicloInfo", form);
    if (!box) return;
    const esconder = function () {
      box.hidden = true;
      box.innerHTML = "";
    };
    if (form.dataset.id) return esconder();
    const tipo = form.querySelector('[name="type"]:checked');
    if (tipo && tipo.value !== "out") return esconder();
    let cardId = null;
    if (form.dest && String(form.dest.value || "").indexOf("card:") === 0)
      cardId = form.dest.value.slice(5);
    else if (form.cardId) cardId = form.cardId.value || null;
    if (!cardId) return esconder();
    const iso = (form.date && form.date.value) || today();
    const ciclo = Store.cicloFatura(cardId, iso);
    if (!ciclo || ciclo.vence === iso) return esconder();
    /* parcelas já pagas andam os meses delas para frente */
    const total = Math.max(1, Number(form.installments ? form.installments.value : 1) || 1);
    const pagas =
      total > 1 ? Math.max(0, Math.floor(Number(form.paid ? form.paid.value : 0) || 0)) : 0;
    const primeira = Store.addMesesISO(ciclo.vence, pagas);
    box.hidden = false;
    box.innerHTML =
      "<b>🗓️ Fatura:</b> a compra de <b>" +
      fullDate(iso) +
      "</b> entra na fatura que <b>fecha " +
      fullDate(ciclo.fecha) +
      "</b> e <b>vence " +
      fullDate(ciclo.vence) +
      "</b>." +
      "<br>→ " +
      (pagas
        ? "com " + pagas + " já paga" + (pagas > 1 ? "s" : "") +
          ", as próximas começam em <b>" + fullDate(primeira) + "</b>"
        : "as parcelas nascem em <b>" + fullDate(primeira) + "</b>") +
      " e seguem mês a mês." +
      '<span class="dica">Assim o caixa desconta quando a fatura é paga, e não no dia da compra.</span>';
  }

  /* =====================================================================
     MODAIS: CARTÃO
     ===================================================================== */
  /* de qual conta sai o dinheiro das compras deste cartão */
  function cardAccRow(c) {
    const alvo = (c && c.accId) || Store.defaultAccId();
    return (
      '<div class="field"><label>Conta que paga</label><select name="accId">' +
      Store.accounts()
        .map((a) => '<option value="' + a.id + '"' + (a.id === alvo ? " selected" : "") + ">" +
          (a.icon || "🏦") + " " + esc(a.name) + "</option>")
        .join("") +
      '</select><div class="hint">As compras do cartão já descontam do saldo desta conta no mês da parcela.</div></div>'
    );
  }

  /* só os campos do tipo escolhido ficam visíveis (crédito · vale · empréstimo) */
  function syncCardForm(form) {
    if (!form || !form.kind) return;
    const k = form.kind.value;
    const mostra = (id, on) => {
      const el = $("#" + id, form);
      if (el) el.hidden = !on;
    };
    mostra("fCredito", k === "credito");
    mostra("fVale", k === "vale");
    mostra("fEmp", k === "emprestimo");
    mostra("fAcc", k !== "vale");
    const titulo = $("#cardTitle");
    if (titulo) {
      const rotulo = k === "vale" ? "vale" : k === "emprestimo" ? "empréstimo" : "cartão";
      titulo.textContent = (form.dataset.id ? "Editar " : "Novo ") + rotulo;
    }
  }

  function cardSheet(id) {
    const c = id ? Store.card(id) : null;
    const color = c ? c.color : CARD_COLORS[0];
    const k = Store.cardKind(c);
    const ehNovo = !c;
    const tipoSel =
      '<div class="field"><label>Tipo</label><select name="kind">' +
      '<option value="credito"' + (k === "credito" ? " selected" : "") + ">💳 Cartão de crédito</option>" +
      '<option value="vale"' + (k === "vale" ? " selected" : "") + ">🍽️ Vale — VR / VA</option>" +
      '<option value="emprestimo"' + (k === "emprestimo" ? " selected" : "") + ">🏦 Empréstimo ou financiamento</option>" +
      "</select>" +
      '<div class="hint">Crédito tem fatura, vale tem saldo mensal e empréstimo mostra o que falta pagar.</div></div>';

    /* ---------- CRÉDITO (padrão) ---------- */
    const fCredito =
      '<div id="fCredito">' +
      '<div class="row2">' +
      '<div class="field"><label>Final (4 dígitos)</label><input name="final" inputmode="numeric" maxlength="4" placeholder="1234" value="' +
      esc(c ? c.final : "") + '"></div>' +
      '<div class="field"><label>Limite total</label><input name="limit" inputmode="decimal" placeholder="Opcional" value="' +
      (c && c.limit ? (c.limit / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") + '"></div>' +
      "</div>" +
      '<div class="row2">' +
      '<div class="field"><label>Dia do fechamento</label><input name="closing" type="number" min="1" max="31" value="' + (c ? c.closing : 1) + '"></div>' +
      '<div class="field"><label>Dia do vencimento</label><input name="due" type="number" min="1" max="31" value="' + (c ? c.due : 10) + '"></div>' +
      "</div></div>";

    /* ---------- VALE (VR/VA) ---------- */
    const fVale =
      '<div id="fVale">' +
      '<div class="row2">' +
      '<div class="field"><label>Qual vale</label><select name="sub">' +
      '<option value="vr"' + ((c && c.sub === "va") ? "" : " selected") + ">🍽️ VR — refeição</option>" +
      '<option value="va"' + ((c && c.sub === "va") ? " selected" : "") + ">🛒 VA — alimentação</option>" +
      "</select></div>" +
      '<div class="field"><label>Crédito mensal</label><input name="credito" inputmode="decimal" placeholder="Ex.: 1100" value="' +
      (c && c.credito ? (c.credito / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") + '"></div>' +
      "</div>" +
      '<div class="hint">O que a empresa deposita todo mês. Vale não tem fechamento nem parcela — é à vista. ' +
      "Dá para lançar esse crédito como ↑ Entrada direto do cartão.</div>" +
      "</div>";

    /* ---------- EMPRÉSTIMO / FINANCIAMENTO ---------- */
    const fEmp =
      '<div id="fEmp">' +
      '<div class="row2">' +
      '<div class="field"><label>Qual tipo</label><select name="subEmp">' +
      '<option value="emp"' + ((c && c.sub === "fin") ? "" : " selected") + ">🏦 Empréstimo bancário</option>" +
      '<option value="fin"' + ((c && c.sub === "fin") ? " selected" : "") + ">🏠 Financiamento</option>" +
      "</select></div>" +
      '<div class="field"><label>Valor liberado</label><input name="liberado" inputmode="decimal" placeholder="Ex.: 10000" value="' +
      (c && c.liberado ? (c.liberado / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") + '"></div>' +
      "</div>" +
      '<div class="row2">' +
      '<div class="field"><label>Nº de parcelas</label><input name="parcelas" type="number" min="1" max="600" value="' +
      (c && c.parcelas ? c.parcelas : 12) + '"></div>' +
      '<div class="field"><label>Valor da parcela</label><input name="valorParcela" inputmode="decimal" placeholder="Ex.: 350,90" value="' +
      (c && c.valorParcela ? (c.valorParcela / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") + '"></div>' +
      "</div>" +
      '<div class="row2">' +
      '<div class="field"><label>Dia do vencimento</label><input name="dueEmp" type="number" min="1" max="31" value="' + (c ? c.due : 10) + '"></div>' +
      '<div class="field"><label>Taxa % ao mês</label><input name="taxa" inputmode="decimal" placeholder="Opcional" value="' +
      (c && c.taxa ? String(c.taxa) : "") + '"></div>' +
      "</div>" +
      (ehNovo
        ? '<div class="row2">' +
          '<div class="field"><label>Parcelas já pagas</label><input name="pagas" type="number" min="0" max="599" value="0">' +
          '<div class="hint">Financiamento antigo? Informe quantas já foram quitadas.</div></div>' +
          '<div class="field"><label>Lançar o valor recebido como ↑ Entrada?</label>' +
          '<div class="seg seg-entrada">' +
          '<label class="s-in"><input type="radio" name="entra" value="sim" checked><span>Sim</span></label>' +
          '<label class="s-out"><input type="radio" name="entra" value="nao"><span>Não</span></label>' +
          "</div>" +
          '<div class="hint">Deixe em «Não» se esse dinheiro já entrou no Saldo inicial.</div></div>' +
          "</div>"
        : '<div class="hint">Ao editar, as parcelas já criadas não mudam — só o que fica no rosto do cartão.</div>') +
      "</div>";

    openSheet(
      '<h2 id="cardTitle">' + (c ? "Editar " : "Novo ") +
      (k === "vale" ? "vale" : k === "emprestimo" ? "empréstimo" : "cartão") + "</h2>" +
      /* v1.20 — cartão DELA que bate com o compartilhado: continua
         editável, mas avisa que os lançamentos sincronizam sozinhos */
      (c && c.par && !c.parCriado
        ? '<div class="par-card-aviso">🤝 Compartilhado — lançar normalmente com este cartão já manda o gasto pro vínculo sozinho.</div>'
        : "") +
      '<form data-form="card" data-id="' + (c ? c.id : "") + '">' +
      '<div class="field"><label>Nome</label><input name="name" placeholder="Ex.: Nubank, VR da empresa, Financiamento do carro..." value="' +
      esc(c ? c.name : "") + '" required></div>' +
      tipoSel +
      fCredito +
      fVale +
      fEmp +
      '<div id="fAcc">' + (Store.accounts().length > 1 ? cardAccRow(c) : "") + "</div>" +
      '<div class="field"><label>Cor</label><div class="tag-list" id="colorList">' +
      CARD_COLORS.map(
        (col) =>
          '<button type="button" class="tag" data-color="' + col + '" style="' +
          (col === color ? "border-color:var(--ink);box-shadow:0 0 0 2px var(--ink) inset" : "") +
          '"><span style="width:18px;height:18px;border-radius:50%;background:' + col + '"></span></button>'
      ).join("") +
      '<input type="hidden" name="color" value="' + color + '"></div></div>' +
      '<div class="form-actions">' +
      (c ? '<button type="button" class="btn danger" data-act="del-card" data-id="' + c.id + '">Excluir</button>' : "") +
      '<button class="btn" type="submit">' + (c ? "Salvar" : "Cadastrar") + "</button>" +
      "</div></form>"
    );
    syncCardForm($("#modal-root form"));
  }

  /* v1.20 — cartão 🤝 que NASCEU do compartilhamento (cópia da projeção):
     folha de SOMENTE LEITURA — nome, limite e fechamento vêm do dono a
     cada sincronização. O recado principal: lançamento normal com este
     cartão vira gasto do vínculo SOZINHO, sem a engrenagem ⚙️. */
  function parCardInfoSheet(c) {
    const p = Store.par.ativo();
    const proj = p
      ? Store.par.cartoes(p).find((x) => x && x.id === c.par)
      : null;
    const nome = p ? parNome(p) : "quem convidou";
    openSheet(
      '<h2>🤝 ' + esc(c.name) + (c.final ? " •" + esc(c.final) : "") + "</h2>" +
      '<div class="par-card-info">' +
      "<p>Cartão <b>compartilhado com " + esc(nome) +
      "</b> — limite, fechamento e vencimento vêm dele: por aqui não dá para editar.</p>" +
      "<p>💡 <b>É só lançar normalmente</b> (＋, escolhendo este cartão) que o " +
      "gasto aparece no app dele <b>sozinho</b> — sem a engrenagem ⚙️.</p>" +
      "</div>" +
      (proj ? parCartaoView(proj) : "") +
      '<div class="form-actions"><button class="btn ghost" data-act="close-modal">Fechar</button></div>'
    );
  }

  /* =====================================================================
     MODAIS: TERCEIRO
     ===================================================================== */
  function thirdSheet(id) {
    const t = id ? Store.thirdItem(id) : null;
    const cards = pagaveis();
    const cardOpts =
      '<option value="">— sem cartão —</option>' +
      cards
        .map(
          (c) =>
            '<option value="' + c.id + '"' + (t && t.cardId === c.id ? " selected" : "") + ">" +
            esc(cardLabel(c)) + "</option>"
        )
        .join("");

    const parcelas = t
      ? parcEditHTML(t)
      : parcNovoHTML("Cada parcela vira um registro no mês correspondente.");

    openSheet(
      "<h2>" + (t ? "Editar gasto de terceiro" : "Gasto de terceiro") + "</h2>" +
      '<form data-form="third" data-id="' + (t ? t.id : "") + '"' + (t && t.group ? ' data-grupo="1"' : "") + ">" +
      '<div class="field"><label>Quem comprou</label><input name="person" placeholder="Nome da pessoa" value="' +
      esc(t ? t.person : "") + '" required></div>' +
      '<div class="field"><label id="amtLabel">Valor</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="amount" inputmode="decimal" placeholder="0,00" value="' +
      (t ? (t.amount / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") +
      '" required></div></div>' +
      '<div class="row2">' +
      '<div class="field"><label>' +
      /* v1.14.0: o campo datava o VENCIMENTO da parcela, mas o rótulo pedia
         "data da compra" — agora diz o que realmente é */
      (t && Store.compraDifere(t) ? "Vence em" : "Data da compra") +
      '</label><input type="date" name="date" value="' + (t ? t.date : today()) + '"></div>' +
      '<div class="field"><label>Cartão usado</label><select name="cardId">' + cardOpts + "</select></div>" +
      "</div>" +
      parcelas +
      infoCompra(t) +
      '<div id="cicloInfo" class="ciclo" hidden></div>' +
      '<div class="field"><label>Obs.</label><input name="note" placeholder="Ex.: comprou meu sapato" value="' + esc(t ? t.note : "") + '"></div>' +
      (t
        ? '<div class="field"><label>Situação</label><select name="status">' +
          '<option value="open"' + (t.status === "open" ? " selected" : "") + ">A devolver</option>" +
          '<option value="paid"' + (t.status === "paid" ? " selected" : "") + ">Já devolvido</option>" +
          "</select></div>"
        : "") +
      /* v1.29.0 — pagamento parcial: quanto já entrou, quanto falta e o
         histórico (quem paga menos que o total fica "aberto" até fechar) */
      (t
        ? (function () {
            const falta = Store.thirdFalta(t);
            const pag = Array.isArray(t.pagamentos) ? t.pagamentos : [];
            return (
              '<div class="pag-box">' +
              '<div class="pag-t">💰 Pagamento parcial</div>' +
              '<div class="pag-l"><span>Já pago</span><b>' + fmt(Store.thirdPago(t)) + "</b></div>" +
              '<div class="pag-l"><span>' +
              (t.dir === "devo" ? "Falta pagar" : "Falta receber") +
              '</span><b class="' + (falta ? "neg" : "") + '">' + fmt(falta) + "</b></div>" +
              (pag.length
                ? '<div class="pag-list">' +
                  pag
                    .map(function (p, i) {
                      return (
                        '<div class="pag-item"><span>' +
                        esc(fullDate(p.data)) +
                        "</span><b>" +
                        fmt(p.valor) +
                        '</b><button type="button" class="pag-x" data-act="del-pagamento" data-id="' +
                        t.id +
                        '" data-i="' +
                        i +
                        '" aria-label="Remover pagamento">🗑</button></div>'
                      );
                    })
                    .join("") +
                  "</div>"
                : '<div class="pag-dica">Nenhum pagamento registrado ainda.</div>') +
              '<button type="button" class="btn ghost small" data-act="add-pagamento" data-id="' +
              t.id +
              '">＋ Registrar pagamento</button>' +
              "</div>"
            );
          })()
        : "") +
      '<div class="form-actions">' +
      (t ? '<button type="button" class="btn danger" data-act="del-third" data-id="' + t.id + '">Excluir</button>' : "") +
      '<button class="btn" type="submit">' + (t ? "Salvar" : "Adicionar") + "</button>" +
      "</div></form>"
    );
  }

  /* v1.29.0 — folha de PAGAMENTO PARCIAL: registra quanto entrou (vem
     completando o que falta) e mostra o histórico com 🗑 para desfazer */
  function pagamentoSheet(id) {
    const t = id ? Store.thirdItem(id) : null;
    if (!t) return;
    const falta = Store.thirdFalta(t);
    openSheet(
      "<h2>💰 Registrar pagamento</h2>" +
      '<p class="sheet-intro">' +
      esc(t.person || "Sem nome") +
      " · dívida de <b>" +
      fmt(t.amount) +
      "</b> · já pago <b>" +
      fmt(Store.thirdPago(t)) +
      "</b>" +
      (falta ? " · falta <b>" + fmt(falta) + "</b>" : " · ✓ quitado") +
      "</p>" +
      '<form data-form="pagamento" data-id="' + t.id + '">' +
      '<div class="field"><label>Valor pago</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="valor" inputmode="decimal" placeholder="0,00" value="' +
      (falta
        ? (falta / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })
        : "") +
      '" required></div>' +
      '<div class="hint">Quem paga menos que o total continua com a dívida ' +
      "aberta pelo valor que falta.</div></div>" +
      '<div class="field"><label>Data do pagamento</label><input type="date" name="data" value="' +
      today() +
      '"></div>' +
      '<div class="form-actions"><button class="btn" type="submit">Registrar</button></div>' +
      "</form>"
    );
  }

  /* =====================================================================
     MODAL: AJUSTES / BACKUP
     ===================================================================== */
  /* bloco de backup dentro dos Ajustes */
  function backupCard() {
    const st = Store.stats();
    const lb = Store.settings().lastBackup;
    const dias = lb ? Math.floor((Date.now() - new Date(lb).getTime()) / 86400000) : null;
    const velho = !lb || dias >= 7;
    const quando = lb ? new Date(lb).toLocaleDateString("pt-BR") : "nunca";
    const idade =
      !lb ? "você nunca fez backup"
      : dias === 0 ? "feito hoje"
      : dias === 1 ? "feito ontem"
      : "feito há " + dias + " dias";
    return (
      '<div class="sec-title">Backup dos seus dados</div>' +
      '<div class="card bk">' +
      '<div class="bk-resumo">📦 ' + st.tx + " lançamento(s) · " + st.cards + " cartão(ões) · " +
      st.third + " pessoa(s)" + (st.recs ? " · 🔁 " + st.recs + " conta(s) fixa(s)" : "") +
      (st.accs ? " · 💰 " + st.accs + " conta(s)" : "") + "</div>" +
      '<div class="bk-ultimo' + (velho && (st.tx || st.cards || st.third) ? " warn" : "") + '">' +
      "Último export: " + quando + " <span>(" + idade + ")</span></div>" +
      '<div class="bk-btns">' +
      '<button class="btn" data-act="export">📤 Exportar</button>' +
      '<button class="btn ghost" data-act="import">📥 Importar</button>' +
      "</div>" +
      '<div class="bk-dica">Exportar gera um arquivo <b>.json</b> com tudo — envie para o Google Drive, ' +
      "WhatsApp ou Arquivos do celular. Para trocar de aparelho, é só Importar lá.</div>" +
      "</div>" +
      /* v1.24.1 — cópias automáticas: comparar com o que está aqui agora */
      '<div class="sec-title">🕐 Cópias de segurança</div>' +
      '<div class="card pad0">' +
      (function () {
        const copias = Store.auth.copias();
        if (!copias.length)
          return (
            '<div class="acc-row"><span class="ai">Nenhuma cópia guardada ainda — ' +
            "o app cria uma antes de baixar da nuvem.</span></div>"
          );
        return copias
          .map(function (c) {
            const quando = new Date(c.em).toLocaleString("pt-BR");
            return (
              '<div class="acc-row">' +
              '<span class="ai">🕐 ' +
              esc(quando) +
              "<br><small>" +
              c.tx +
              " lançamento(s) · " +
              c.entradas +
              " entrada(s)</small></span>" +
              '<button class="btn ghost small" data-act="conferir-copia" data-em="' +
              esc(c.em) +
              '">🔍 Conferir</button>' +
              "</div>"
            );
          })
          .join("");
      })() +
      "</div>" +
      '<div class="bk-dica">Cada cópia é guardada <b>antes de o app baixar da nuvem</b>. ' +
      "Toque em <b>🔍 Conferir</b> para ver se tem algo que sumiu — e recuperar <b>só o que falta</b>.</div>"
    );
  }

  /* folha de limites por categoria */
  function budgetsSheet() {
    const b = Store.budgets();
    const cats = Store.categories().filter(
      (c) => !(c.id.indexOf("in_") === 0 || c.kind === "in")
    );
    const linhas = cats
      .map((c) => {
        const v = b[c.id] || 0;
        return (
          '<div class="field orc-linha"><label>' + c.icon + " " + esc(c.name) + "</label>" +
          '<div class="amount-wrap"><span class="cur">R$</span>' +
          '<input name="b_' + c.id + '" inputmode="decimal" placeholder="Sem limite" value="' +
          (v ? (v / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") +
          '"></div></div>'
        );
      })
      .join("");

    openSheet(
      "<h2>🎯 Orçamento por categoria</h2>" +
      '<p class="sheet-intro">Quanto você quer gastar por mês em cada categoria? ' +
      "Quando chegar perto do limite, o app avisa. Deixe em branco o que não quiser controlar.</p>" +
      '<form data-form="budgets">' + linhas +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="close-modal">Cancelar</button>' +
      '<button class="btn" type="submit">Salvar limites</button></div></form>'
    );
  }

  /* =====================================================================
     v1.34.0 — RENDIMENTO PELO TOTAL (a ideia do usuário): o "último
     total informado" é o PRÓPRIO saldo da conta (não há o que guardar);
     você digita o total do banco e o app calcula a diferença.
     ===================================================================== */
  function calcRendimento(accId, total) {
    const saldo = accId ? Store.accBalanceAt(accId, monthKey(today())) : 0;
    if (!(total > 0)) return { saldo: saldo, estado: "vazio" };
    if (total === saldo) return { saldo: saldo, estado: "igual" };
    if (total < saldo) return { saldo: saldo, menor: saldo - total, estado: "menor" };
    return { saldo: saldo, dif: total - saldo, estado: "ok" };
  }
  function rdSaldoHtml(saldo) {
    return 'Saldo no app agora: <b>' + fmt(saldo) + "</b>";
  }
  function rdPrevHtml(r) {
    if (r.estado === "vazio")
      return '<div class="rd-hint">Digite o total que está no banco — o app calcula o rendimento.</div>';
    if (r.estado === "igual")
      return '<div class="rd-prev igual">Igual ao saldo — nada a registrar.</div>';
    if (r.estado === "menor")
      return '<div class="rd-prev ruim">⚠️ Está ' + fmt(r.menor) +
        " MENOR que o saldo — se você sacou, use 💸 Transferir ou ↑ Saída.</div>";
    return '<div class="rd-prev ok">📈 Rendimento: <b>' + fmt(r.dif) + "</b></div>";
  }
  /* preenche o valor com a diferença sem pisar no que a pessoa digitou */
  function rdAplicaValor(inp, dif) {
    if (!inp) return;
    const digitado = String(inp.value || "").trim();
    const meu = String(inp.dataset.rdvalor || "");
    if (digitado && digitado !== meu) return; /* editou na mão: respeita */
    inp.value = (dif / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
    inp.dataset.rdvalor = inp.value;
  }
  function rdLimpaValor(inp) {
    if (!inp) return;
    const meu = String(inp.dataset.rdvalor || "");
    if (meu && String(inp.value || "").trim() === meu) {
      inp.value = "";
      delete inp.dataset.rdvalor;
    }
  }

  /* =====================================================================
     MODAIS: MOVIMENTAR ENTRE CONTAS (transferência / rendimento)
     ===================================================================== */
  function moveSheet() {
    const accs = Store.accounts();
    if (accs.length < 2) return toast("Cadastre pelo menos 2 contas nos Ajustes");
    const opt = (sel) =>
      accs
        .map((a) => '<option value="' + a.id + '"' + (a.id === sel ? " selected" : "") + ">" +
          (a.icon || "🏦") + " " + esc(a.name) + "</option>")
        .join("");
    const banco = Store.defaultAccId();

    openSheet(
      "<h2>💸 Movimentar contas</h2>" +
      '<p class="sheet-intro">Transferir <b>não</b> é gasto — o dinheiro só muda de lugar. ' +
      "Rendimento é dinheiro novo e entra como <b>entrada</b>.</p>" +
      '<form data-form="move">' +
      '<div class="seg">' +
      '<label class="s-mv"><input type="radio" name="modo" value="tr" checked><span>💸 Transferir</span></label>' +
      '<label class="s-rd"><input type="radio" name="modo" value="rd"><span>📈 Rendimento</span></label>' +
      "</div>" +
      '<div id="blocoTr">' +
      '<div class="row2">' +
      '<div class="field"><label>Sai de</label><select name="from">' + opt(accs[0].id) + "</select></div>" +
      '<div class="field"><label>Entra em</label><select name="to">' +
      opt(accs.length > 1 ? accs[1].id : accs[0].id) + "</select></div>" +
      "</div>" +
      "</div>" +
      '<div id="blocoRd" hidden>' +
      '<div class="field"><label>Entrou em</label><select name="acc">' + opt(banco) + "</select></div>" +
      '<div class="field"><label>Descrição</label><input name="note" value="Rendimento"></div>' +
      /* v1.34.0 — rendimento pelo TOTAL: mostra o saldo e calcula sozinho */
      '<div class="rd-box">' +
      '<div class="rd-saldo" id="rdSaldo"></div>' +
      '<div class="field"><label>Total no banco (opcional)</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="total" inputmode="decimal" placeholder="0,00"></div>' +
      '<div class="hint">Digite o total atual da conta: o app calcula o rendimento para você.</div></div>' +
      '<div id="rdPrev"></div>' +
      "</div>" +
      "</div>" +
      '<div class="row2">' +
      '<div class="field"><label>Valor</label><div class="amount-wrap"><span class="cur">R$</span>' +
      '<input name="amount" inputmode="decimal" placeholder="0,00" required></div></div>' +
      '<div class="field"><label>Data</label><input name="date" type="date" value="' + today() + '"></div>' +
      "</div>" +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="close-modal">Cancelar</button>' +
      '<button class="btn" type="submit">Salvar</button></div></form>'
    );
  }

  /* mostra o bloco certo (transferir x rendimento) */
  function syncMove(form) {
    if (!form || form.dataset.form !== "move") return;
    const modo = form.querySelector("[name=modo]:checked");
    const m = modo ? modo.value : "tr";
    const tr = form.querySelector("#blocoTr");
    const rd = form.querySelector("#blocoRd");
    if (tr) tr.hidden = m !== "tr";
    if (rd) rd.hidden = m !== "rd";
  }

  /* v1.34.0 — modo 📈: saldo × total do banco → diferença na hora */
  function syncRendimento(form) {
    if (!form || form.dataset.form !== "move") return;
    const modo = form.querySelector("[name=modo]:checked");
    if (!modo || modo.value !== "rd") return;
    const accSel = form.querySelector('[name="acc"]');
    const accId = accSel ? accSel.value : "";
    const inpTotal = form.querySelector('[name="total"]');
    const total = inpTotal ? parseMoney(inpTotal.value) : 0;
    const r = calcRendimento(accId, total);
    const sal = $("#rdSaldo");
    if (sal) sal.innerHTML = rdSaldoHtml(r.saldo);
    const prev = $("#rdPrev");
    if (prev) prev.innerHTML = rdPrevHtml(r);
    const inpValor = form.querySelector('[name="amount"]');
    if (r.estado === "ok") rdAplicaValor(inpValor, r.dif);
    else if (r.estado !== "vazio") rdLimpaValor(inpValor);
  }

  /* v1.34.0 — no LANÇAMENTO: ↑ Entrada com destino = CONTA mostra o
     bloco "saldo × total do banco" e preenche o valor com a diferença */
  function syncRdAtalho(form) {
    if (!form || form.dataset.form !== "tx") return;
    const box = $("#rdAtalho", form);
    if (!box) return;
    const tipo = form.querySelector('[name="type"]:checked');
    const entrada = !tipo || tipo.value === "in";
    const dest = form.dest ? String(form.dest.value || "") : "";
    const accId = dest.indexOf("acc:") === 0 ? dest.slice(4) : "";
    const mostrar = entrada && !!accId;
    box.hidden = !mostrar;
    const inpValor = form.querySelector('[name="amount"]');
    if (!mostrar) {
      rdLimpaValor(inpValor);
      return;
    }
    const inpTotal = form.querySelector('[name="rdtotal"]');
    const total = inpTotal ? parseMoney(inpTotal.value) : 0;
    const r = calcRendimento(accId, total);
    const sal = $("#txRdSaldo", form);
    if (sal) sal.innerHTML = rdSaldoHtml(r.saldo);
    const prev = $("#txRdPrev", form);
    if (prev) prev.innerHTML = rdPrevHtml(r);
    if (r.estado === "ok") {
      rdAplicaValor(inpValor, r.dif);
      /* rendimento não é salário: sugere a categoria certa */
      const cat = form.querySelector('[name="catId"]');
      if (cat && !form.dataset.rdcat) {
        cat.value = "in_invest";
        form.dataset.rdcat = "1";
      }
    } else if (r.estado !== "vazio") {
      rdLimpaValor(inpValor);
    }
  }

  function pinSheet(trocando) {
    openSheet(
      (trocando ? "<h2>Trocar PIN</h2>" : "<h2>🔒 Ativar bloqueio</h2>") +
      '<p class="sheet-intro">Escolha um PIN de 4 a 6 números. É ele que será pedido toda vez que alguém abrir o app.</p>' +
      '<form data-form="pin">' +
      '<div class="row2">' +
      '<div class="field"><label>Novo PIN</label>' +
      '<input name="pin" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" autocomplete="new-password" required></div>' +
      '<div class="field"><label>Repita o PIN</label>' +
      '<input name="pin2" inputmode="numeric" pattern="[0-9]*" maxlength="6" placeholder="••••" autocomplete="new-password" required></div>' +
      "</div>" +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="close-modal">Cancelar</button>' +
      '<button class="btn" type="submit">' + (trocando ? "Salvar PIN" : "Ativar bloqueio") + "</button>" +
      "</div></form>"
    );
  }

  /* seção: compartilhar o app (QR Code + link) */
  function shareSection() {
    const url = location.origin + location.pathname;
    const qrisco = "https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=8&data=" +
      encodeURIComponent(url);
    return (
      '<div class="sec-title">📱 Compartilhar o app</div>' +
      '<div class="card share-card">' +
      '<img class="qr-img" src="' + qrisco + '" width="188" height="188" alt="QR Code do aplicativo" ' +
      'onerror="this.style.display=\'none\';var a=document.getElementById(\'qrSemNet\');if(a)a.style.display=\'block\'">' +
      '<div class="qr-semnet" id="qrSemNet" style="display:none">Sem internet para desenhar o QR Code — use o link abaixo.</div>' +
      '<div class="qr-url">' + esc(url) + "</div>" +
      '<div class="bk-btns share-btns">' +
      '<button class="btn" data-act="share">📤 Compartilhar</button>' +
      '<button class="btn ghost" data-act="share-copy">📋 Copiar link</button>' +
      "</div>" +
      '<div class="bk-dica">Aponte a câmera do celular para o código QR e o app abre direto na instalação (PWA). ' +
      "Dá também para mandar o link pelo WhatsApp.</div>" +
      "</div>"
    );
  }

  /* seção de avisos (notificação de vencimento de fatura) */
  function notifSection() {
    const tem = "Notification" in window;
    const perm = tem ? Notification.permission : "unsupported";
    let status, btn;
    if (!tem) {
      status = "Este navegador não tem notificações.";
      btn = "";
    } else if (perm === "granted") {
      status = "✅ Avisos ligados — você recebe na barra do celular quando a fatura está para vencer (3 dias).";
      btn = '<button class="btn ghost small" data-act="notif-test">🔔 Enviar aviso de teste</button>';
    } else if (perm === "denied") {
      status = "🚫 Avisos bloqueados. Para liberar: toque no cadeado/ícone ao lado do endereço do site → Permissões → Notificações → Permitir.";
      btn = "";
    } else {
      status = "Receba um aviso no celular quando a fatura do cartão estiver para vencer.";
      btn = '<button class="btn" data-act="notif-on">🔔 Ativar avisos de vencimento</button>';
    }
    return (
      '<div class="sec-title">🔔 Avisos</div>' +
      '<div class="card">' +
      '<p style="margin:0 0 12px;font-size:14px;color:var(--ink-2);line-height:1.5">' + status + "</p>" +
      (btn ? '<div class="bk-btns">' + btn + "</div>" : "") +
      '<div class="bk-dica">O aviso vale para faturas próximas do vencimento — e só enquanto o app estiver aberto ou instalado (PWA não tem servidor de push).</div>' +
      "</div>"
    );
  }

  /* mostra o código de recuperação logo após ativar o bloqueio */  function codigoSheet() {
    const cod = Store.settings().recCode || "";
    openSheet(
      "<h2>📌 Anote seu código de recuperação</h2>" +
      '<p class="sheet-intro">Se você esquecer o PIN, é com este código que entra. ' +
      "Guarde em um lugar seguro — anote no papel ou mande para você mesmo (WhatsApp/Drive).</p>" +
      '<div class="rec-code">' + esc(cod) + "</div>" +
      '<div class="form-actions"><button class="btn" data-act="close-modal">Já anotei</button></div>'
    );
  }

  /* seção do bloqueio dentro dos Ajustes */
  function lockSection() {
    const s = Store.settings();
    const ativo = Store.pinAtivo();
    const temCred = !!s.cred;
    const bioOk = state.bioDisp === true && "credentials" in navigator;

    if (!ativo) {
      return (
        '<div class="sec-title">🔒 Bloqueio do app</div>' +
        '<div class="card">' +
        '<p style="margin:0 0 12px;font-size:14px;color:var(--ink-2);line-height:1.5">' +
        "Peça o PIN toda vez que abrir o app: ninguém que pegue seu celular vê seus lançamentos.</p>" +
        '<button class="btn ghost" data-act="pin-on">Ativar bloqueio com PIN</button>' +
        "</div>"
      );
    }

    return (
      '<div class="sec-title">🔒 Bloqueio do app</div>' +
      '<div class="card">' +
      '<div class="bk-resumo">🔒 Ativo · ' + (s.pinLen || 4) + " dígito" +
      ((s.pinLen || 4) > 1 ? "s" : "") + (temCred ? " · digital/rosto" : "") + "</div>" +
      '<div class="bk-btns">' +
      '<button class="btn ghost" data-act="pin-change">Trocar PIN</button>' +
      '<button class="btn danger" data-act="pin-off">Desativar</button>' +
      "</div>" +
      (bioOk
        ? '<div class="bk-btns"><button class="btn ghost" data-act="' +
          (temCred ? "bio-off" : "bio-on") + '">' +
          (temCred ? "Remover digital/rosto" : "🔓 Abrir com digital/rosto") + "</button></div>"
        : '<div class="bk-dica">Este navegador não oferece digital/rosto — o PIN é o caminho.</div>') +
      '<div class="bk-btns"><button class="btn ghost" data-act="lock-now">Bloquear agora</button></div>' +
      '<div class="bk-dica">📌 Código de recuperação: <b>' + esc(s.recCode || "—") +
      "</b> — guarde em local seguro; é por ele que você volta a entrar se esquecer o PIN.</div>" +
      "</div>"
    );
  }

  /* se o aparelho tem digital/rosto de verdade (só a API não basta) */
  function checarBio() {
    if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable)
      return;
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
      .then((ok) => {
        state.bioDisp = ok;
        const h2 = document.querySelector("#modal-root h2");
        if (h2 && h2.textContent.trim() === "Ajustes") settingsSheet();
      })
      .catch(() => {});
  }

  /* conta conectada + sincronização (seção dos Ajustes) */
  function contaSection() {
    const st = Store.auth.status();
    return (
      '<div class="sec-title">👤 Conta na nuvem</div>' +
      '<div class="card" style="margin:0">' +
      '<div class="conta-email">' + esc(st.email) + "</div>" +
      '<div class="conta-sync" id="syncTxt">' + esc(st.label) + "</div>" +
      '<p style="margin:8px 0 12px;font-size:13px;color:var(--ink-2);line-height:1.5">' +
      "Seus dados ficam salvos na nuvem e aparecem em qualquer aparelho onde você entrar com esta conta. " +
      "Sem internet, o app continua funcionando e sincroniza sozinho depois.</p>" +
      '<div class="conta-acoes">' +
      '<button class="btn ghost" data-act="sync-now">🔄 Sincronizar</button>' +
      '<button class="btn ghost" data-act="logout">Sair da conta</button>' +
      "</div></div>"
    );
  }

  /* ---------- v1.17.0: 🤝 cartão compartilhado (vínculo entre contas) ---------- */
  function parSouDono(p) {
    const s = Store.auth.session();
    return !!(p && s && p.dono === s.user_id);
  }
  /* como a OUTRA pessoa aparece para mim (cada lado tem o seu nome) */
  function parNome(p) {
    if (!p) return "";
    return parSouDono(p)
      ? p.nome_parceiro || "a outra pessoa"
      : p.nome_dono || "quem te convidou";
  }

  function compartSection() {
    const ativo = Store.par.ativo();
    const pend = Store.par.pendente();

    /* --- convite criado, esperando a outra pessoa aceitar --- */
    if (!ativo && pend) {
      const cod = pend.convite || "";
      const link = parLink(cod);
      const qr = parQR(link);
      return (
        '<div class="sec-title">🤝 Cartão compartilhado</div>' +
        '<div class="card par-card">' +
        '<div class="par-status">⏳ Convite criado para <b>' +
        esc(pend.nome_parceiro || "a outra pessoa") +
        "</b></div>" +
        '<div class="par-code">' + esc(cod) + "</div>" +
        (qr ? '<div class="par-qr">' + qr + "</div>" : "") +
        '<div class="hint">Mande o código (ou o QR) para ela. No app dela: ' +
        "⚙️ Ajustes → 🤝 Cartão compartilhado → digitar o código.</div>" +
        '<div class="bk-btns share-btns">' +
        '<button class="btn" data-act="par-share">📤 Compartilhar</button>' +
        '<button class="btn ghost" data-act="par-copy">📋 Copiar código</button>' +
        '<button class="btn ghost" data-act="par-refresh">🔄 Atualizar</button>' +
        "</div>" +
        '<div class="par-acoes">' +
        '<button class="btn ghost small" data-act="par-cancelar" data-id="' +
        pend.id +
        '">Cancelar convite</button>' +
        "</div>" +
        "</div>"
      );
    }

    /* --- vínculo ativo --- */
    if (ativo) {
      const dono = parSouDono(ativo);
      return (
        '<div class="sec-title">🤝 Cartão compartilhado</div>' +
        '<div class="card par-card par-ativo">' +
        '<div class="par-status">✅ Vinculado com <b>' + esc(parNome(ativo)) + "</b></div>" +
        /* v1.18: o dono ESCOLHE (v1.19: PODE SER VÁRIO), ela SÓ ENXERGA */
        (dono ? parEscolhaCartao(ativo) : parVeCartao(ativo)) +
        /* v1.19: os gastos no cartão compartilhado, dos dois lados */
        parGastosSection(ativo, dono) +
        '<div class="hint">' +
        (dono
          ? "Vínculo ativo ✓ — ela vê o <b>limite</b> dos cartões marcados acima. " +
            "Os gastos dela caem sozinhos nos seus <b>👥 Terceiros</b>."
          : "Vínculo ativo ✓ — você vê o <b>limite dos cartões</b> acima antes de gastar. " +
            "Seus gastos aparecem nos <b>👥 Terceiros</b> dele.") +
        "</div>" +
        '<div class="bk-btns share-btns">' +
        '<button class="btn ghost" data-act="par-refresh">🔄 Atualizar</button>' +
        '<button class="btn ghost" data-act="par-desvincular" data-id="' +
        ativo.id +
        '">✂️ Desvincular</button>' +
        "</div>" +
        "</div>"
      );
    }

    /* --- sem vínculo: criar convite OU entrar com código recebido --- */
    return (
      '<div class="sec-title">🤝 Cartão compartilhado</div>' +
      '<div class="card par-card">' +
      '<p class="par-dica">Compartilhe <b>um cartão</b> com outra pessoa: ela vê o ' +
      "<b>limite disponível</b> antes de gastar e o gasto dela cai nos seus " +
      "<b>👥 Terceiros</b> sozinho — sem mandar link nenhum.</p>" +
      '<div class="bk-btns share-btns">' +
      '<button class="btn" data-act="par-novo">＋ Criar convite</button>' +
      "</div>" +
      '<div class="par-ou">— já recebi um código —</div>' +
      '<form data-form="par" class="par-form">' +
      '<div class="field"><label for="parCod">Código do convite</label>' +
      '<input id="parCod" name="codigo" placeholder="Ex.: A7K2Q9" maxlength="7" ' +
      'autocomplete="off" autocapitalize="characters" style="text-transform:uppercase" required></div>' +
      '<div class="field"><label for="parNome">Como você chama quem te convidou</label>' +
      '<input id="parNome" name="nome" placeholder="Ex.: William" maxlength="40" autocomplete="off"></div>' +
      '<div class="form-actions"><button class="btn" type="submit">✅ Entrar no vínculo</button></div>' +
      "</form>" +
      "</div>"
    );
  }

  /* ---------- v1.18/1.19: os cartões compartilhados ---------- */
  /* O dono MARCA o que ela enxerga — podem ser VÁRIOS (v1.19). Só crédito:
     é ele que tem "limite" de verdade (vale é saldo mensal, empréstimo é dívida). */
  function parEscolhaCartao(p) {
    const credito = Store.cards().filter((c) => Store.cardKind(c) === "credito");
    const marcados = Store.par.cartoes(p).map((c) => c.id);

    if (!credito.length) {
      return (
        '<p class="par-dica">Cadastre um <b>cartão de crédito</b> na aba Cartões ' +
        "para " + esc(parNome(p)) + " ver o limite antes de gastar.</p>"
      );
    }

    const checks = credito
      .map(function (c) {
        const on = marcados.indexOf(c.id) >= 0;
        return (
          '<label class="par-check">' +
          '<input type="checkbox" data-act="par-cartao" data-par="' + esc(p.id) +
          '" value="' + esc(c.id) + '"' + (on ? " checked" : "") + ">" +
          "<span>" + esc(c.name || "Cartão") +
          (c.final ? " •" + esc(c.final) : "") +
          (Number(c.limit) > 0 ? " · " + fmt(c.limit) : " · sem limite") +
          "</span></label>"
        );
      })
      .join("");

    const rostos = Store.par.cartoes(p).map(parCartaoView).join("");

    return (
      '<div class="par-cartao-sel">' +
      '<div class="field"><label>Quais cartões ela vê</label>' +
      '<div class="par-checks">' + checks + "</div></div>" +
      '<p class="hint">' +
      (marcados.length
        ? "Ela enxerga o <b>limite</b> e o <b>disponível</b> de " +
          (marcados.length > 1 ? marcados.length + " cartões" : "este cartão") +
          " antes de gastar."
        : "Marque os cartões para ela ver o limite antes de gastar.") +
      "</p>" +
      rostos +
      "</div>"
    );
  }

  /* ela está vinculada e quer VER o limite dos cartões dele */
  function parVeCartao(p) {
    const lista = Store.par.cartoes(p);
    if (!lista.length)
      return (
        '<p class="par-dica">⏳ ' + esc(parNome(p)) +
        " ainda não escolheu os cartões para compartilhar com você.</p>"
      );
    return lista.map(parCartaoView).join("");
  }

  /* ---------- v1.19: os gastos no cartão compartilhado ---------- */
  /* Os DOIS lados veem a lista. Ela lança/importa (botões abaixo); o dono
     vê os mesmos gastos espelhados — e cada um vira também um registro em
     👥 Terceiros do lado dele (pill 📱). */
  function parGastosSection(p, dono) {
    /* v1.22: a engrenagem ⚙️ virou SÓ o status do vínculo. Os gastos
       moram nas abas destinadas — 👥 Terceiros (dono) e 🧾 Lançamentos
       (parceira) — e sincronizam sozinhos nos dois sentidos. */
    return (
      '<div class="par-gastos">' +
      '<div class="sec-title par-gastos-t">🛒 Gastos no cartão</div>' +
      '<p class="par-dica">' +
      (dono
        ? "Cada gasto deste cartão aparece em <b>👥 Terceiros</b> (com o " +
          "selo 📱 compartilhado) — é lá que você marca como pago ou exclui. " +
          "Os lançamentos não se misturam: os seus ficam em " +
          "<b>🧾 Lançamentos</b>."
        : "É só lançar normalmente com o cartão <b>🤝 compartilhado</b> que o " +
          "gasto já vira gasto <b>aqui sozinho</b> — e os seus " +
          "<b>🧾 Lançamentos</b> continuam só os seus (os dele ficam nos " +
          "<b>👥 Terceiros</b> dele).") +
      "</p>" +
      '<p class="par-dica par-auto">💡 Sem botões aqui: o lançamento normal ' +
      "(＋) feito com o cartão <b>🤝 compartilhado</b> já vira gasto " +
      "aqui sozinho — e os gastos do vínculo aparecem nas abas certas.</p>" +
      (Store.par.resumoEspelho
        ? '<div class="par-dica">🔄 Espelho: ' + esc(Store.par.resumoEspelho) + "</div>"
        : "") +
      "</div>"
    );
  }

  /* o rosto do cartão compartilhado — ela lê, só o dono muda */
  function parCartaoView(c) {
    const cor = /^#[0-9a-f]{6}$/i.test(c.cor || "") ? c.cor : CARD_COLORS[0];
    const limite = Math.max(0, Number(c.limite) || 0);
    const usado = Math.max(0, Number(c.usado) || 0);
    const disp = Math.max(0, Number(c.disponivel) || 0);
    const pct = limite > 0 ? Math.min(100, Number(c.pct) || 0) : 0;
    const fecha = String(Math.min(Number(c.fecha) || 1, 28)).padStart(2, "0");
    const vence = String(Math.min(Number(c.vence) || 10, 28)).padStart(2, "0");
    return (
      '<div class="cc par-cc" style="background:linear-gradient(135deg,' +
      cor + "," + shade(cor) + ')">' +
      '<div class="cc-badge">💳 Cartão compartilhado</div>' +
      '<div class="nm">' + esc(c.nome || "Cartão") +
      (c.final ? " •" + esc(c.final) : "") + "</div>" +
      '<div class="inv"><small>Disponível</small>' + fmt(disp) + "</div>" +
      (limite > 0
        ? '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
          '<div class="bar-lbl">Limite usado ' + pct + "% · de " + fmt(limite) + "</div>"
        : '<div class="bar-lbl">Sem limite cadastrado</div>') +
      '<div class="meta">' +
      "<div>Fechamento<b>" + fecha + "</b></div>" +
      "<div>Vencimento<b>" + vence + "</b></div>" +
      "<div>Usado<b>" + fmt(usado) + "</b></div>" +
      "</div></div>"
    );
  }

  /* v1.18: mexeu no cartão (limite, final, cor, exclusão) → reempurra a
     projeção para ela ver o número novo. Só eu sendo o dono; falha aqui
     não pode atrapalhar o salvamento do cartão. */
  function reenviarCartaoPar() {
    try {
      const p = Store.par.ativo();
      if (!p || !Store.par.souDono(p)) return;
      Store.par.reenviarCartao().catch(function () {});
    } catch (e) {}
  }

  function settingsSheet() {
    const cats = Store.categories();
    const accs = Store.accounts();
    const somaIni = Store.openingTotal();
    const linhasAcc = accs
      .map((a) => {
        const v = a.opening || 0;
        const usada = Store.accUsed(a.id);
        return (
          '<div class="field orc-linha acc-linha">' +
          '<span class="ai">' + (a.icon || "🏦") + "</span>" +
          '<input class="acc-name" name="n_' + a.id + '" value="' + esc(a.name) + '" aria-label="Nome da conta">' +
          '<div class="amount-wrap"><span class="cur">R$</span>' +
          '<input name="o_' + a.id + '" inputmode="decimal" placeholder="0,00" value="' +
          (v ? (v / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "") +
          '"></div>' +
          '<label class="acc-res" title="Reserva de emergência — fica FORA do Disponível da Home">' +
          '<input type="checkbox" name="r_' + a.id + '"' + (a.reserva ? " checked" : "") + ">" +
          "<span>🛡️</span></label>" +
          (usada
            ? ""
            : '<button type="button" class="rec-del" data-act="del-acc" data-id="' + a.id + '" title="Remover conta">×</button>') +
          "</div>"
        );
      })
      .join("");
    openSheet(
      "<h2>Ajustes</h2>" +
      '<div class="settings-list">' +
      '<button data-act="install">📲 Instalar no celular<span class="arrow">›</span></button>' +
      '<button data-act="check-update">🔄 Verificar atualização<span class="arrow">›</span></button>' +
      "</div>" +
      '<div class="field escala-field">' +
      "<label>📐 Tamanho da tela · <b id=\"escalaVal\">" + escalaLida() + "%</b></label>" +      '<div class="escala-row">' +
      '<span class="escala-lbl">A−</span>' +
      '<input type="range" name="escala" min="' + ESCALA_MIN + '" max="' + ESCALA_MAX + '" step="5" value="' +
      escalaLida() + '" aria-label="Tamanho da tela">' +
      '<span class="escala-lbl">A+</span>' +
      "</div>" +
      '<div class="hint">Arraste para deixar o aplicativo maior ou menor neste aparelho. ' +
      "O ajuste vale só para o celular de quem mexeu.</div>" +
      '<button class="btn ghost small" data-act="escala-reset" style="margin-top:8px">Voltar ao padrão (100%)</button>' +
      "</div>" +
      notifSection() +
      shareSection() +
      backupCard() +
      lockSection() +
      '<div class="sec-title">💰 Contas (dinheiro separado)</div>' +
      '<form data-form="openings">' +
      linhasAcc +
      '<div class="form-actions">' +
      '<button class="btn" type="submit">Salvar contas</button></div>' +
      "</form>" +
      '<div class="hint">Saldo inicial = o que você <b>já tem</b> em cada conta antes do primeiro lançamento. ' +
      "A soma das contas é o <b>Caixa</b> do Painel (agora " + fmt(somaIni) + "). " +
      "Marque com <b>🛡️</b> as contas de <b>EMERGÊNCIA</b> (cofrinho, poupança): " +
      "elas ficam <b>fora do Disponível</b> da Home.</div>" +
      '<div class="field" style="margin-top:14px"><label>Nova conta</label>' +
      '<form data-form="acc" style="display:flex;gap:8px">' +
      '<input name="icon" value="🏦" maxlength="4" style="width:56px;text-align:center" aria-label="Ícone da conta">' +
      '<input name="name" placeholder="Ex.: Cofrinho" required style="flex:1;min-width:0">' +
      '<button class="btn small" type="submit" style="align-self:center">＋</button>' +
      "</form>" +
      '<div class="hint">Ex.: 🐷 Cofrinho, 🏦 Conta, 💵 Dinheiro, 📈 Poupança.</div></div>' +
      '<div class="sec-title">Categorias</div>' +
      '<div class="field"><label>Adicionar categoria</label>' +
      '<form data-form="cat" style="display:flex;gap:8px">' +
      '<input name="name" placeholder="Nome da categoria" required style="flex:1">' +
      '<select name="kind" style="width:110px"><option value="out">Saída</option><option value="in">Entrada</option></select>' +
      '<button class="btn small" type="submit">＋</button></form></div>' +
      '<div class="tag-list">' +
      cats
        .map(
          (c) =>
            '<span class="tag">' + c.icon + " " + esc(c.name) +
            (c.id.indexOf("out_") === 0 || c.id.indexOf("in_") === 0
              ? ""
              : ' <button data-act="del-cat" data-id="' + c.id + '">×</button>') +
            "</span>"
        )
        .join("") +
      "</div>" +
      '<div class="hint" style="font-size:12px;color:var(--ink-3);margin-top:10px">' +
      "Categorias padrão não podem ser removidas.</div>" +
      contaSection() +
      compartSection() +
      '<div class="settings-list danger">' +
      '<button data-act="reset">🗑️ Apagar todos os dados deste aparelho<span class="arrow">›</span></button>' +
      "</div>" +
      '<div class="app-version">Finanças · versão ' + APP_VERSION + " · publicado em " +
      BUILD_DATE + "</div>" +
      '<input type="file" id="importFile" accept="application/json,.json" hidden>'
    );
  }

  /* =====================================================================
     TELA: LOGIN (obrigatório — cada pessoa vê só os próprios dados)
     ===================================================================== */
  function loginHTML() {
    return (
      '<div class="login-box">' +
      '<img class="login-logo" src="icon.svg" alt="">' +
      "<h1>Minha Vida Financeira</h1>" +
      '<p class="login-sub">Entre para guardar seus dados na nuvem e usar o app em qualquer aparelho.</p>' +
      '<button type="button" class="btn btn-google" data-act="login-google">' +
      '<span class="g-ico">G</span> Entrar com Google</button>' +
      '<div class="login-div"><span>ou com e-mail</span></div>' +
      '<form data-form="login">' +
      '<input type="email" name="email" placeholder="Seu e-mail" autocomplete="email" inputmode="email" required>' +
      '<input type="password" name="pass" placeholder="Senha (mín. 6 caracteres)" autocomplete="current-password" minlength="6" required>' +
      '<div class="login-err" id="loginErr" role="alert"></div>' +
      '<div class="login-btns">' +
      '<button class="btn" type="submit" name="op" value="in">Entrar</button>' +
      '<button class="btn ghost" type="submit" name="op" value="up">Criar conta</button>' +
      "</div></form>" +
      '<button type="button" class="login-forgot" data-act="login-forgot">Esqueci minha senha</button>' +
      '<a class="login-link" href="privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>' +
      "</div>"
    );
  }

  function mostrarLogin(msg) {
    const root = document.getElementById("login-root");
    if (!root) return;
    root.innerHTML = loginHTML();
    document.body.classList.add("nao-logado");
    const err = document.getElementById("loginErr");
    if (msg && err) err.textContent = msg;
  }

  /* link de recuperação aberto → o app pede a senha nova (antes o link só
     entrava na conta e a senha continuava a mesma, sem tela nenhuma) */
  function novaSenhaSheet() {
    openSheet(
      '<h2>🔒 Defina sua nova senha</h2>' +
        '<p style="color:var(--ink-2);font-size:14.5px;line-height:1.5;margin:0 0 18px">' +
        "O link do e-mail foi aceito. Agora escolha uma senha nova " +
        "(mínimo de 6 caracteres) para a sua conta.</p>" +
        '<form data-form="nova-senha">' +
        '<div class="field"><label>Nova senha</label>' +
        '<input type="password" name="p1" minlength="6" autocomplete="new-password" ' +
        'placeholder="••••••" required></div>' +
        '<div class="field"><label>Repita a nova senha</label>' +
        '<input type="password" name="p2" minlength="6" autocomplete="new-password" ' +
        'placeholder="••••••" required></div>' +
        '<div class="login-err" id="novaSenhaErr" role="alert"></div>' +
        '<div class="form-actions"><button class="btn" type="submit">' +
        "Salvar nova senha</button></div>" +
        "</form>"
    );
  }

  /* traduz os erros do serviço em português */
  function erroLogin(e) {
    const m = String((e && e.message) || e || "");
    if (/Failed to fetch|NetworkError|Network request failed/i.test(m))
      return "Sem conexão — verifique a internet";
    if (/Invalid login credentials/i.test(m))
      return "E-mail ou senha incorretos";
    if (/already registered|already been registered/i.test(m))
      return "Este e-mail já tem conta — toque em Entrar";
    if (/password/i.test(m) && /characters/i.test(m))
      return "A senha precisa de pelo menos 6 caracteres";
    if (/Email not confirmed/i.test(m))
      return "Confirme o link enviado ao seu e-mail";
    if (e && e.status === 429)
      return "Muitas tentativas — aguarde alguns minutos";
    if (e && e.status >= 500) return "Serviço fora do ar — tente em instantes";
    return m || "Não foi possível entrar";
  }

  function entrarComForm(form, fd, ev) {
    const email = String(fd.get("email") || "").trim();
    const pass = String(fd.get("pass") || "");
    const criar = ev && ev.submitter && ev.submitter.value === "up";
    const err = document.getElementById("loginErr");
    if (err) err.textContent = "";
    const btn = (ev && ev.submitter) || form.querySelector('button[type="submit"]');
    if (btn) btn.disabled = true;
    const fn = criar ? Store.auth.signUp : Store.auth.signIn;
    fn(email, pass)
      .then(() => location.reload())
      .catch((e) => {
        if (btn) btn.disabled = false;
        const el = document.getElementById("loginErr");
        if (el) el.textContent = erroLogin(e);
      });
  }

  /* =====================================================================
     TELA: CONVITE DO CARTÃO COMPARTILHADO (v1.17.0)
     Abre por link/QR (#/par?c=XXXXXX) — o código vem preenchido; a pessoa
     só confirma o nome e toca em Entrar. Também é o espelho do formulário
     que fica em ⚙️ Ajustes.
     ===================================================================== */
  function viewPar() {
    const codigo = state.parQ || "";
    const ativo = Store.par.ativo();
    return (
      '<div class="top"><div><h1>🤝 Cartão compartilhado</h1>' +
      '<div class="sub">Convite para vincular contas</div></div></div>' +
      '<div class="card par-card">' +
      '<p class="par-dica">Quem te convidou compartilha <b>um cartão</b> com você: ' +
      "você vê o <b>limite disponível</b> antes de gastar e os gastos que lançar " +
      "entram no app dele sozinho.</p>" +
      (ativo
        ? '<div class="par-status">✅ Você já está vinculado com <b>' +
          esc(parNome(ativo)) +
          "</b></div>"
        : "") +
      '<form data-form="par">' +
      '<div class="field"><label for="parCodQ">Código do convite</label>' +
      '<input id="parCodQ" name="codigo" value="' +
      esc(codigo) +
      '" placeholder="Ex.: A7K2Q9" maxlength="7" autocomplete="off" ' +
      'autocapitalize="characters" style="text-transform:uppercase" required></div>' +
      '<div class="field"><label for="parNomeQ">Como você chama quem te convidou</label>' +
      '<input id="parNomeQ" name="nome" placeholder="Ex.: William" maxlength="40" autocomplete="off"></div>' +
      '<div class="form-actions">' +
      '<button class="btn ghost" type="button" data-act="par-voltar">Voltar</button>' +
      '<button class="btn" type="submit">✅ Entrar no vínculo</button>' +
      "</div></form>" +
      "</div>" +
      '<div class="hint">Entre na sua conta antes de aceitar — cada pessoa vê só os próprios dados.</div>'
    );
  }

  /* =====================================================================
     RENDER
     ===================================================================== */
  const VIEWS = {
    home: viewHome,
    tx: viewTx,
    cards: viewCards,
    third: viewThird,
    /* pedidos de comida dos DOIS lados (v1.23.0) */
    ifood: viewIfood,
    report: viewReport,
    /* gasto recebido por QR/link (v1.9.0) */
    receber: viewReceber,
    /* convite do cartão compartilhado por link/QR (v1.17.0) */
    par: viewPar
  };

  /* hash mostrado na barra de endereço (mantém os dados do QR em #/receber
     e o código do convite em #/par) */
  function hashAtual() {
    return "#" + state.route +
      (state.route === "receber" && state.qrRaw ? "?" + state.qrRaw : "") +
      (state.route === "par" && state.parRaw ? "?" + state.parRaw : "");
  }

  function render() {
    if (!Store.auth || !Store.auth.session()) return; /* sem login não há app */
    $("#view").innerHTML = (VIEWS[state.route] || viewHome)();
    /* a prévia do parcelamento da tela de recebimento acompanha o cartão */
    if (state.route === "receber") {
      syncParcelas($('#view form[data-form="third"]'));
      syncFatura($('#view form[data-form="third"]'));
    }
    $$("#tabbar button").forEach((b) =>
      b.classList.toggle("active", b.dataset.route === state.route)
    );
    /* FAB: novo lançamento em Início/Lançamentos, novo gasto de terceiro em
       Terceiros e novo pedido na aba 🛵 — mesma disposição das telas */
    const ehTerceiros = state.route === "third";
    const ehIfood = state.route === "ifood";
    $("#fab").hidden = !(
      ehTerceiros ||
      ehIfood ||
      state.route === "home" ||
      state.route === "tx"
    );
    $("#fab").dataset.act = ehTerceiros
      ? "new-third"
      : ehIfood
        ? "new-pedido"
        : "new-tx";
    $("#fab").setAttribute(
      "aria-label",
      ehTerceiros
        ? "Novo gasto de terceiro"
        : ehIfood
          ? "Novo pedido"
          : "Novo lançamento"
    );
    if (location.hash.slice(1) !== hashAtual().slice(1))
      history.replaceState(null, "", hashAtual());
  }

  /* lê #/receber?v=..&dt=..&p=..&d=.. e valida — QR/link vindo de fora,
     então NADA é aceito sem passar por aqui (e nada é gravado sem confirmação) */
  function lerQR(qs) {
    const q = {};
    String(qs || "").split("&").forEach(function (kv) {
      if (!kv) return;
      const i = kv.indexOf("=");
      const k = i < 0 ? kv : kv.slice(0, i);
      let val = i < 0 ? "" : kv.slice(i + 1);
      try { val = decodeURIComponent(val.replace(/\+/g, " ")); } catch (e) {}
      q[k] = val;
    });
    const v = Math.round(Number(q.v));
    if (!(v > 0) || v > 99999999) return null; /* teto: R$ 999.999,99 */
    const dt = /^\d{4}-\d{2}-\d{2}$/.test(q.dt || "") ? q.dt : today();
    const p = Math.min(24, Math.max(1, Math.floor(Number(q.p) || 1)));
    const d = String(q.d || "").replace(/[<>]/g, "").slice(0, 80);
    /* v1.14.0: 4 últimos números do cartão, quando o remetente trouxe */
    const cf = String(q.cf || "").replace(/\D/g, "").slice(0, 4);
    /* v1.16.0: sp=1 → o link é de CONTA DIVIDIDA. Quem enviou pagou a
       conta inteira: a outra metade é o que EU devo para ele. */
    const sp = q.sp === "1" || q.sp === "true";
    return { v: v, dt: dt, p: p, d: d, cf: cf, sp: sp };
  }

  /* lê #/par?c=XXXXXX — convite do cartão compartilhado (v1.17.0).
     Aceita o código com ou sem máscara; o resto é ignorado. */
  function lerPar(qs) {
    let cod = "";
    String(qs || "").split("&").forEach(function (kv) {
      if (!kv) return;
      const i = kv.indexOf("=");
      const k = i < 0 ? kv : kv.slice(0, i);
      let val = i < 0 ? "" : kv.slice(i + 1);
      try { val = decodeURIComponent(val.replace(/\+/g, " ")); } catch (e) {}
      if (k === "c") cod = val;
    });
    cod = String(cod).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    return cod.length >= 4 ? cod : null;
  }

  /* link do convite (mesma base dos links de gasto) */
  function parLink(cod) {
    return (
      location.origin +
      location.pathname.replace(/index\.html$/, "") +
      "#/par?c=" + cod
    );
  }
  /* texto enviado pelo WhatsApp / copiado */
  function parTexto(p) {
    return (
      "🤝 Convite para o cartão compartilhado no app de finanças\n" +
      "Código: " + p.convite + "\n" +
      parLink(p.convite)
    );
  }
  /* QR do convite — mesmo gerador do QR de gasto (funciona offline) */
  function parQR(link) {
    if (typeof qrcode !== "function") return "";
    try {
      const qr = qrcode(0, "M");
      qr.addData(link);
      qr.make();
      return qr.createImgTag(5, 8, "QR Code do convite");
    } catch (e) {
      return "";
    }
  }
  /* mensagem amigável para as falhas do vínculo */
  function erroPar(e) {
    const m = String((e && e.message) || e || "");
    if (e && (e.status === 404 || /does not exist|42P01|schema cache/i.test(m)))
      return "Serviço de vínculo não configurado no banco ainda";
    if (/failed to fetch|network|offline/i.test(m)) return "Sem internet — tente de novo";
    return m || "Não deu para concluir";
  }

  /* aceita "receber?v=.." (com dados), "/receber?v=.." (como vem no link
     do QR) ou "third" (rota simples das abas) */
  function go(hash) {
    const h = String(hash == null ? "" : hash);
    const i = h.indexOf("?");
    const query = i >= 0 ? h.slice(i + 1) : "";
    let route = i >= 0 ? h.slice(0, i) : h;
    if (route.charAt(0) === "/") route = route.slice(1);
    if (!VIEWS[route]) route = "home";
    state.route = route;
    state.qr = route === "receber" ? lerQR(query) : null;
    state.qrRaw = state.qr ? query : "";
    /* v1.17.0: convite do cartão compartilhado (#/par?c=XXXXXX) */
    state.parQ = route === "par" ? lerPar(query) : null;
    state.parRaw = state.parQ ? query : "";
    window.scrollTo(0, 0);
    render();
  }

  /* =====================================================================
     AÇÕES
     ===================================================================== */
  /* ---------------- atualização do app ---------------- */
  /* lê a versão publicada direto no sw.js (sem cache) */
  function remoteVersion() {
    return fetch("sw.js", { cache: "no-store" })
      .then((r) => r.text())
      .then((t) => {
        const m = t.match(/VERSION\s*=\s*"([^"]+)"/);
        return m ? m[1] : null;
      })
      .catch(() => null);
  }

  /* faixa fixa avisando que saiu versão nova */
  function showUpdateBar(v) {
    if (document.getElementById("update-bar")) return;
    const bar = document.createElement("div");
    bar.id = "update-bar";
    bar.innerHTML =
      '⬆️ Nova versão <b>v' + esc(v) + '</b> disponível <button type="button">Atualizar</button>';
    bar.querySelector("button").onclick = () => {
      bar.textContent = "Atualizando…";
      navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {});
      setTimeout(() => location.reload(), 900);
    };
    document.body.appendChild(bar);
  }

  const actions = {
    /* ---------------- conta / nuvem ---------------- */
    "login-google"() {
      const el = document.getElementById("loginErr");
      if (el) el.textContent = "Abrindo o Google…";
      Store.auth.signInGoogle().catch((e) => {
        if (el) el.textContent = erroLogin(e);
      });
    },
    /* "Esqueci minha senha" — manda o link de redefinição pro e-mail */
    "login-forgot"() {
      const err = document.getElementById("loginErr");
      const form = document.querySelector('form[data-form="login"]');
      const email = form && form.email ? String(form.email.value || "").trim() : "";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        if (err) err.textContent = "Digite seu e-mail acima antes de pedir a senha";
        if (form && form.email) form.email.focus();
        return;
      }
      if (err) err.textContent = "Enviando o link…";
      Store.auth.recover(email)
        .then(() => {
          if (err)
            err.innerHTML =
              "✅ Link enviado para <b>" + esc(email) +
              "</b> — abra o e-mail e escolha uma nova senha. " +
              "Se não achar, olhe a pasta <b>Spam</b>.";
        })
        .catch((e) => {
          if (err) err.textContent = erroLogin(e);
        });
    },
    "sync-now"() {
      const el = document.getElementById("syncTxt");
      if (el) el.textContent = "Sincronizando…";
      /* v1.17.0: junto com os dados, atualiza os vínculos */
      Store.par.puxar().catch(function () {});
      Store.auth.syncNow()
        .then((r) => {
          if (el) el.textContent = Store.auth.status().label;
          /* v1.11.1: em conflito o sheet já abriu com as opções — não diga
             "sincronizado" para não dar a impressão de que tudo passou */
          if (r === "conflict") return;
          if (r === "local-newer" || r === "empty") toast("Enviado para a nuvem ✓");
          else toast("Sincronizado ✓");
        })
        .catch((e) => {
          if (el) el.textContent = Store.auth.status().label;
          toast(erroLogin(e));
        });
    },
    logout() {
      askConfirm(
        "Sair da conta?",
        "Seus dados continuam guardados na nuvem. Para usar de novo, é só entrar.",
        () => {
          Store.auth.signOut().then(() => location.reload());
        },
        "Sair"
      );
    },

    goto(el) { go(el.dataset.route); },
    month(el) { state.month = addMonths(state.month, Number(el.dataset.d)); render(); },
    filter(el) {
      if (el.dataset.kind === "tx") state.txFilter = el.dataset.f;
      else if (el.dataset.kind === "ifood") state.ifoodQuem = el.dataset.f;
      else state.thirdFilter = el.dataset.f;
      render();
    },
    /* limpa a busca da tela de Lançamentos */
    "busca-clear"() {
      state.busca = "";
      render();
      const inp = document.querySelector('#view [name="busca"]');
      if (inp) inp.focus();
    },
    /* agrupamento da lista: por dia ou por categoria */
    "tx-agrup"(el) {
      state.txAgrup = el.dataset.v === "cat" ? "cat" : "dia";
      render();
    },
    /* resumo geral → toque numa pessoa abre as compras dela */
    "td-pessoa"(el) {
      state.thirdView = "p:" + el.dataset.p;
      state.thirdFilter = "all";
      render();
    },
    /* restaura o tamanho da tela para o padrão (100%) */
    "escala-reset"() {
      salvarEscala(100);
      const inp = document.querySelector('[name="escala"]');
      if (inp) inp.value = 100;
      toast("Tamanho restaurado para o padrão");
    },
    /* avisos de vencimento (notificação do celular) */
    "notif-on"() {
      pedirNotificacao().then((p) => {
        if (p === "granted") {
          notificar("🔔 Avisos ativados", "Você será avisado quando a fatura estiver perto do vencimento.");
          toast("Avisos ativados ✓");
          settingsSheet(); /* redesenha a seção com o novo estado */
        } else if (p === "denied") {
          toast("Permissão negada — libere nas configurações do site");
        } else if (p === "unsupported") {
          toast("Este navegador não tem notificações");
        } else {
          toast("Aviso não ativado");
        }
      });
    },
    "notif-test"() {
      notificar("💳 Aviso de teste", "É assim que você será avisado quando a fatura estiver para vencer.");
      toast("Aviso de teste enviado — olhe a barra do celular");
    },
    /* compartilhar o app (QR Code fica na seção acima) */
    share() {
      const url = location.origin + location.pathname;
      if (navigator.share) {
        navigator
          .share({ title: "Minha Vida Financeira", text: "Meu controle financeiro no celular 📱", url: url })
          .catch(() => {});
        return;
      }
      actions["share-copy"]();
    },
    "share-copy"() {
      const url = location.origin + location.pathname;
      const ok = () => toast("Link copiado ✓");
      /* cópia antiga, usada quando a área de transferência nova não pode */
      const legado = () => {
        try {
          const ta = document.createElement("textarea");
          ta.value = url;
          ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          const deu = document.execCommand("copy");
          document.body.removeChild(ta);
          deu ? ok() : toast("Não deu para copiar — selecione o link manualmente");
        } catch (e) {
          toast("Não deu para copiar — selecione o link manualmente");
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(ok, legado);
      } else {
        legado();
      }
    },
    /* ---------------- cartão compartilhado / vínculo (v1.17.0) ------------ */
    "par-novo"() {
      openSheet(
        '<h2>🤝 Criar convite</h2>' +
          '<p style="color:var(--ink-2);font-size:14.5px;line-height:1.5;margin:0 0 16px">' +
          "A outra pessoa vai digitar este código no app dela para vocês dois " +
          "ficarem vinculados e compartilharem um cartão.</p>" +
          '<form data-form="par-novo">' +
          '<div class="field"><label for="parNovoNome">Como você chama a outra pessoa</label>' +
          '<input id="parNovoNome" name="nome" placeholder="Ex.: Ana" maxlength="40" ' +
          'autocomplete="off"></div>' +
          '<div class="form-actions">' +
          '<button class="btn ghost" type="button" data-act="close-modal">Cancelar</button>' +
          '<button class="btn" type="submit">Criar convite</button>' +
          "</div></form>"
      );
    },
    "par-share"() {
      const p = Store.par.pendente();
      if (!p || !p.convite) return toast("Não há convite aberto para compartilhar");
      const texto = parTexto(p);
      if (navigator.share) {
        navigator
          .share({ title: "Cartão compartilhado", text: texto })
          .catch(() => {});
        return;
      }
      copiarTexto(texto, "Convite copiado ✓ — mande para a outra pessoa");
    },
    "par-copy"() {
      const p = Store.par.pendente();
      if (!p || !p.convite) return toast("Não há código para copiar");
      copiarTexto(p.convite + "\n" + parLink(p.convite), "Código copiado ✓");
    },
    "par-refresh"() {
      Store.par
        .puxar()
        .then(() => {
          settingsSheet();
          toast("Vínculos atualizados ✓");
        })
        .catch((e) => toast(erroPar(e)));
    },
    "par-cancelar"(el) {
      const id = el.dataset.id;
      askConfirm(
        "Cancelar este convite?",
        "A outra pessoa não poderá mais entrar com este código.",
        () => {
          Store.par
            .remover(id)
            .then(() => {
              settingsSheet();
              toast("Convite cancelado");
            })
            .catch((e) => toast(erroPar(e)));
        },
        "Cancelar convite"
      );
    },
    "par-desvincular"(el) {
      const id = el.dataset.id;
      const p = Store.par.lista().find((x) => x && x.id === id);
      askConfirm(
        "Desvincular de " + parNome(p) + "?",
        "Vocês deixam de compartilhar o cartão. O que já foi lançado não some.",
        () => {
          Store.par
            .remover(id)
            .then(() => {
              settingsSheet();
              toast("Vínculo removido");
            })
            .catch((e) => toast(erroPar(e)));
        },
        "Desvincular"
      );
    },
    "par-voltar"() {
      go("home");
    },
    /* ---------------- receber gasto por QR/link (v1.9.0) ---------------- */
    "qr-receber"() { qrSheet(); },
    "qr-descartar"() {
      state.qr = null;
      state.qrRaw = "";
      go("third");
      toast("Gasto descartado — nada foi gravado");
    },
    "qr-abrir"() {
      const inp = document.getElementById("qrLink");
      const h = qrHash(inp && inp.value);
      if (!h) return toast("Esse link não parece ser um gasto deste app");
      closeSheet();
      go(h);
    },
    "qr-scan"() { qrScan(); },
    "qr-copiar-pag"() {
      copiarTexto(urlTerceiro(), "Link copiado ✓ — mande para quem vai comprar");
    },
    /* ---------------- enviar lançamento como gasto de terceiro (v1.9.1) --- */
    "tx-share"() { txShare(); },
    "tx-share-zap"() {
      if (!shareTexto) return toast("Gere o QR primeiro");
      const url = "https://wa.me/?text=" + encodeURIComponent(shareTexto);
      const w = window.open(url, "_blank");
      if (!w) location.href = url; /* navegador bloqueou a nova aba */
    },
    "tx-share-copy"() {
      const el = document.querySelector("#txQrBox input[readonly]");
      copiarTexto(el ? el.value : shareTexto.split("\n").pop(), "Link copiado ✓");
    },
    /* baixa a imagem do QR — o gerador devolve GIF, então converte em PNG
       (canvas não é bloqueado por data URL); se falhar, baixa o original */
    "tx-share-png"() {
      const gif = shareGif;
      if (!gif) return;
      const baixar = function (u, nome) {
        const a = document.createElement("a");
        a.href = u;
        a.download = nome;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      };
      const im = new Image();
      im.onload = function () {
        try {
          const cv = document.createElement("canvas");
          cv.width = im.width;
          cv.height = im.height;
          cv.getContext("2d").drawImage(im, 0, 0);
          baixar(cv.toDataURL("image/png"), "gasto-terceiro.png");
        } catch (e) {
          baixar(gif, "gasto-terceiro.gif");
        }
      };
      im.onerror = function () { baixar(gif, "gasto-terceiro.gif"); };
      im.src = gif;
    },
    "tx-share-close"() {
      const box = document.getElementById("txQrBox");
      if (box) box.remove();
      shareTexto = "";
      shareGif = "";
    },

    "close-modal"() { closeSheet(); },
    budgets() { budgetsSheet(); },

    /* ---------- conciliação com o extrato (v1.13.0) ---------- */
    conferir(el) {
      state.concMes = (el && el.dataset.mes) || state.month;
      conciliarSheet(state.concMes);
    },
    /* muda de mês DENTRO da folha — não mexe na aba de baixo */
    "conc-month"(el) {
      const d = Number(el.dataset.d) || 0;
      const mk = state.concMes || state.month;
      const prox = new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1 + d, 1);
      state.concMes = prox.getFullYear() + "-" +
        String(prox.getMonth() + 1).padStart(2, "0");
      conciliarSheet(state.concMes);
    },
    /* marca/desmarca UM lançamento, sem fechar a folha */
    "conc-toggle"(el) {
      Store.toggleReconcile(el.dataset.id);
      const mk = state.concMes || state.month;
      conciliarSheet(mk);           /* reabre com o contador atualizado */
      render(false);                /* e atualiza o botão da aba */
    },
    "conc-todos"(el) {
      const mk = el.dataset.mes || state.month;
      const n = Store.reconcileAll(mk, true);
      conciliarSheet(mk);
      render(false);
      toast(n ? "✔ " + n + " lançamento(s) conferido(s)" : "Tudo já estava conferido");
    },
    "conc-nenhum"(el) {
      const mk = el.dataset.mes || state.month;
      Store.reconcileAll(mk, false);
      conciliarSheet(mk);
      render(false);
      toast("Marcações limpas — o mês volta a ficar por conferir");
    },
    /* ---------------- v1.32.0 — 📋 fatura do cartão ---------------- */
    "fatura-cartao"(el) {
      faturaSheet(el.dataset.id, state.month);
    },
    "fatura-month"(el) {
      const d = Number(el.dataset.d) || 0;
      const mk = state.faturaMes || state.month;
      const prox = new Date(
        Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1 + d, 1
      );
      state.faturaMes =
        prox.getFullYear() + "-" + String(prox.getMonth() + 1).padStart(2, "0");
      faturaSheet(state.faturaCard, state.faturaMes);
    },
    /* marca/desmarca UMA linha — o MESMO ✔ do "Conferir com o extrato" */
    "fatura-toggle"(el) {
      Store.toggleReconcile(el.dataset.id);
      faturaSheet(state.faturaCard, state.faturaMes);
      render(false);
    },
    "fatura-todos"() {
      const n = Store.reconcileCard(state.faturaCard, state.faturaMes, true);
      faturaSheet(state.faturaCard, state.faturaMes);
      render(false);
      toast(n ? "✔ " + n + " item(ns) conferido(s)" : "Tudo já estava conferido");
    },
    "fatura-limpar"() {
      Store.reconcileCard(state.faturaCard, state.faturaMes, false);
      faturaSheet(state.faturaCard, state.faturaMes);
      render(false);
      toast("Marcações limpas — só deste cartão");
    },
    /* v1.33.0 — apagar um item suspeito DIRETO da fatura (com desfazer) */
    "fatura-del"(el) {
      const id = el.dataset.id;
      const ehTx = el.dataset.tipo === "tx";
      const copia = ehTx ? Store.tx(id) : Store.thirdItem(id);
      if (!copia) return;
      const rotulo =
        fmt(copia.amount) + " · " +
        (copia.note || copia.person || catName(copia.catId));
      askConfirm(
        "Apagar este item?",
        rotulo + " — você pode desfazer logo em seguida.",
        function () {
          if (ehTx) Store.removeTx(id);
          else Store.removeThird(id);
          faturaSheet(state.faturaCard, state.faturaMes);
          render(false);
          toast("Item apagado", function () {
            if (ehTx) Store.restoreTx(copia);
            else Store.restoreThird(copia);
            faturaSheet(state.faturaCard, state.faturaMes);
            render(false);
            toast("Item restaurado ✓");
          });
        },
        "Apagar"
      );
    },
    /* ---------------------------------------------------------- */

    /* v1.11.0 — PDF do mês: sai da tela de Relatórios ou do aviso da virada */
    "pdf-mes"(el) {
      const mk = (el && el.dataset.mes) || state.month;
      if ($("#modal-root").innerHTML) closeSheet();
      baixarPDFMes(mk);
    },
    /* v1.11.1 — conflito entre aparelhos: a nuvem mudou por último */
    "conflito-enviar"() {
      closeSheet();
      Store.auth.push()
        .then(() => {
          render();
          toast("Suas alterações foram para a nuvem ✓");
        })
        .catch(() =>
          toast("Sem conexão — reenviamos sozinho quando a internet voltar")
        );
    },
    "conflito-baixar"() {
      closeSheet();
      Store.auth.aplicarNuvem()
        .then((r) => {
          render();
          if (r === "applied") {
            toast("Baixado da nuvem ✓ o que estava aqui ficou guardado", function () {
              if (Store.auth.restaurarCopia()) {
                render();
                toast("Voltamos para o que estava aqui");
              }
            });
          } else {
            toast("A nuvem está igual — nada mudou");
          }
        })
        .catch(() => toast("Não deu para baixar — tente de novo"));
    },
    /* v1.24.1 — compara cada cópia com o que está no aparelho AGORA */
    "conferir-copia"(el) {
      const r = Store.auth.conferirCopia(el && el.dataset.em);
      if (!r) return toast("Nenhuma cópia encontrada");
      const quando = new Date(r.em).toLocaleString("pt-BR");
      const f = r.falta;
      const nTx = (f.tx || []).length;
      const nTd = (f.third || []).length;
      const nCards = (f.cards || []).length;
      const total = nTx + nTd + nCards;
      const linhas = (f.tx || [])
        .slice(0, 8)
        .map(function (t) {
          return (
            (t.type === "in" ? "↑ " : "↓ ") +
            fmt(t.amount) +
            " · " +
            esc(t.note || catName(t.catId) || "sem nome") +
            " · " +
            esc(ddmmaa(t.date))
          );
        })
        .join("<br>");
      openSheet(
        "<h2>🔍 Conferir cópia</h2>" +
        '<p class="hint">Comparando a cópia de <b>' +
        esc(quando) +
        "</b> com o que está no aparelho <b>agora</b>.</p>" +
        '<div class="card">' +
        (total === 0
          ? '<div class="bk-resumo">✅ Nada faltando — a cópia não tem nada que os dados atuais não tenham.</div>'
          : '<div class="bk-resumo">⚠️ Faltam <b>' +
            total +
            "</b> item(ns) que só a cópia tem:</div>" +
            (nTx
              ? '<div class="bk-dica">' +
                nTx +
                " lançamento(s):<br>" +
                linhas +
                (nTx > 8 ? "<br>…" : "") +
                "</div>"
              : "") +
            (nTd ? '<div class="bk-dica">' + nTd + " gasto(s) de terceiro</div>" : "") +
            (nCards ? '<div class="bk-dica">' + nCards + " cartão(ões)</div>" : "")) +
        "</div>" +
        '<div class="form-actions">' +
        (total
          ? '<button class="btn" data-act="recuperar-faltantes" data-em="' +
            esc(r.em) +
            '">➕ Recuperar só o que falta</button>'
          : "") +
        '<button class="btn ghost" data-act="close-modal">Fechar</button></div>'
      );
    },
    /* v1.24.1 — adiciona só os ausentes (nunca apaga o que já está aqui) */
    "recuperar-faltantes"(el) {
      let r = null;
      try {
        r = Store.auth.recuperarFaltantes(el && el.dataset.em);
      } catch (e) {}
      closeSheet();
      render();
      toast(
        r && r.recuperados
          ? r.recuperados + " item(ns) recuperado(s) ✓ já foi para a nuvem"
          : "Nada para recuperar — tudo já está aqui"
      );
    },
    /* v1.11.1 — o .json do mês que fechou (mesmo arquivo de Ajustes) */
    "backup-mes"(el) {
      const mk = (el && el.dataset.mes) || "";
      if ($("#modal-root").innerHTML) closeSheet();
      try {
        const nome = mk
          ? "backup-financas-" + mk + ".json"
          : "backup-financas-" + today() + ".json";
        const texto = Store.exportJSON();
        const arquivo = new File([texto], nome, { type: "application/json" });
        /* celular: abre a folha de compartilhar (Drive, WhatsApp, Arquivos) */
        if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
          navigator
            .share({ files: [arquivo], title: "Backup Minha Vida Financeira" })
            .then(() => {
              Store.markBackup();
              toast("Backup compartilhado ✓");
            })
            .catch(() => toast("Backup cancelado"));
          return;
        }
        const blob = new Blob([texto], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = nome;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
        Store.markBackup();
        toast("Backup salvo: " + nome);
      } catch (e) {
        toast("Não deu para gerar o backup — tente de novo");
      }
    },
    move() { moveSheet(); },
    "del-acc"(el) {
      const id = el.dataset.id;
      const a = Store.account(id);
      if (!a) return;
      if (Store.accUsed(id))
        return toast("A conta " + a.name + " tem movimentação — não dá para remover");
      askConfirm(
        "Remover conta " + a.name + "?",
        "A conta está sem movimentação, então nada muda nos seus saldos.",
        () => {
          Store.removeAccount(id);
          settingsSheet();
          render();
          toast("Conta removida");
        },
        "Remover"
      );
    },
    "new-rec"() { recSheet(); },
    "del-rec"(el) {
      const r = Store.rec(el.dataset.id);
      if (!r) return;
      askConfirm(
        "Remover conta fixa?",
        (r.note || catName(r.catId)) + " · " + fmt(r.amount) + " todo dia " + r.day +
          ". Os lançamentos já criados continuam na sua lista.",
        () => {
          Store.removeRec(r.id);
          closeSheet();
          render();
          toast("Conta fixa removida");
        },
        "Remover"
      );
    },

    /* ---------------- bloqueio ---------------- */
    "pin-on"() { pinSheet(false); },
    "pin-change"() { pinSheet(true); },
    "pin-key"(el) { pinDigite(el.dataset.k); },
    "pin-back"() { pinApaga(); },
    "lock-bio"() { if (Store.settings().cred) desbloquearBio(); },
    "lock-rec-show"() {
      const r = document.getElementById("lockRec");
      if (r) {
        r.hidden = false;
        const i = r.querySelector("input");
        if (i) i.focus();
      }
    },
    "lock-now"() { mostrarLock(); },
    "pin-off"() {
      askConfirm(
        "Desativar bloqueio?",
        "O app volta a abrir sem pedir PIN. Seus dados continuam salvos neste aparelho.",
        () => {
          Store.clearPin();
          settingsSheet();
          toast("Bloqueio desativado");
        },
        "Desativar"
      );
    },
    async "bio-on"() {
      try {
        if (!navigator.credentials || !window.PublicKeyCredential)
          return toast("Este navegador não suporta digital/rosto");
        const disp = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        if (!disp)
          return toast("Nenhuma digital/rosto cadastrada neste aparelho");
        const cred = await navigator.credentials.create({
          publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            rp: { name: "Minha Vida Financeira" },
            user: {
              id: crypto.getRandomValues(new Uint8Array(16)),
              name: "usuario",
              displayName: "Você"
            },
            pubKeyCredParams: [
              { type: "public-key", alg: -7 },
              { type: "public-key", alg: -257 }
            ],
            authenticatorSelection: {
              authenticatorAttachment: "platform",
              userVerification: "required",
              residentKey: "preferred"
            },
            attestation: "none",
            timeout: 30000
          }
        });
        if (!cred) return;
        Store.setSetting("cred", bufToB64(cred.rawId));
        settingsSheet();
        toast("Digital/rosto ativado ✓");
      } catch (e) {
        toast("Não foi possível ativar (talvez cancelado)");
      }
    },
    "bio-off"() {
      Store.setSetting("cred", null);
      settingsSheet();
      toast("Digital/rosto removido");
    },
    "check-update"() {
      closeSheet();
      if (location.protocol.indexOf("http") !== 0) {
        toast("Executando localmente · versão " + APP_VERSION);
        return;
      }
      toast("Verificando atualização…");
      remoteVersion().then((v) => {
        if (!v) { toast("Não foi possível verificar agora"); return; }
        if (v === APP_VERSION) { toast("Você já está na versão " + APP_VERSION + " ✅"); return; }
        toast("Nova versão " + v + " encontrada! Atualizando…");
        navigator.serviceWorker.getRegistration().then((r) => r && r.update()).catch(() => {});
        setTimeout(() => location.reload(), 1200);
      });
    },
    "confirm-yes"() {
      const fn = pendingConfirm;
      pendingCancel = null; /* confirmou: o "cancelar" não vale mais */
      closeSheet();
      if (fn) fn();
    },
    /* botão "↩ Desfazer" do aviso */
    "toast-undo"() {
      const fn = esconderToast();
      if (fn) fn();
    },
    /* confirmação com dois caminhos (parcela × compra inteira) */
    "confirm-a"() {
      const p = pendingConfirm2;
      pendingConfirm2 = null;
      closeSheet();
      if (p && p.op1.fn) p.op1.fn();
    },
    "confirm-b"() {
      const p = pendingConfirm2;
      pendingConfirm2 = null;
      closeSheet();
      if (p && p.op2.fn) p.op2.fn();
    },

    "new-tx"() { txSheet(null); },
    "edit-tx"(el) { txSheet(el.dataset.id); },
    "del-tx"(el) {
      const t = Store.tx(el.dataset.id);
      if (!t) return;
      /* parcela de compra: oferece apagar só ela ou a compra inteira */
      if (t.group) {
        const gid = t.group.gid;
        const copia = Object.assign({}, t);
        const total = Store.groupTotal(t);
        askConfirmDuas(
          "Excluir " + t.group.n + " de " + t.group.total + "?",
          "Só esta parcela (" + fmt(t.amount) + "), ou a compra inteira de " +
            t.group.total + "x (total " + fmt(total) + ")?",
          { rot: "Só esta", fn: () => excluirTxCopia(copia, gid, false) },
          { rot: "Compra inteira", fn: () => excluirTxCopia(copia, gid, true) }
        );
        return;
      }
      askConfirm(
        "Excluir lançamento?",
        fmt(t.amount) + " · " + (t.note || catName(t.catId)),
        () => excluirTxCopia(Object.assign({}, t), null, false)
      );
    },

    "new-card"() { cardSheet(null); },
    "edit-card"(el) {
      const c = Store.card(el.dataset.id);
      /* v1.20 — cópia que NASCEU do compartilhamento: só leitura, os
         dados vêm do dono. (O cartão DELA que foi marcado continua
         editável normal — só ganha o aviso no rodapé.) */
      if (c && c.parCriado) return parCardInfoSheet(c);
      cardSheet(el.dataset.id);
    },
    "del-card"(el) {
      const c = Store.card(el.dataset.id);
      if (!c) return;
      askConfirm(
        "Excluir cartão?",
        "Os lançamentos vinculados a " + c.name + " serão mantidos, apenas sem vínculo.",
        () => {
          Store.removeCard(c.id);
          reenviarCartaoPar(); /* v1.18: cartão compartilhado foi excluído */
          closeSheet();
          render();
          toast("Cartão excluído");
        }
      );
    },
    /* vale (VR/VA): transforma o crédito do mês em ↑ Entrada para o
       Caixa fechar — o dinheiro do vale é dinheiro de verdade */
    "vale-credito"(el) {
      const c = Store.card(el.dataset.id);
      if (!c) return;
      const mk = state.month;
      const v = Store.valeSaldo(c.id, mk);
      if (!v || !(v.credito > 0)) return toast("Informe o crédito mensal do vale (✏️ editar)");
      if (v.lancado > 0) return toast("O crédito de " + monthLabel(mk) + " já foi lançado");
      /* se estiver olhando o mês de agora, marca o dia de hoje; num mês
         antigo/futuro fica no dia 1 (serve só para agrupar no relatório) */
      const agora = monthKey(today());
      Store.addTx({
        type: "in",
        amount: v.credito,
        date: mk === agora ? today() : mk + "-01",
        catId: "in_vale",
        accId: null,
        cardId: c.id,
        note: (c.sub === "va" ? "VA" : "VR") + " · " + c.name + " — crédito de " + monthLabel(mk)
      });
      toast("↑ " + fmt(v.credito) + " lançados como crédito de " + monthLabel(mk));
      render();
    },

    /* v1.28.0 — ✅ Pago a fatura: marca/desmarca e o limite acompanha */
    "fatura-paga"(el) {
      const c = Store.card(el.dataset.id);
      if (!c) return;
      const mk = el.dataset.mk || state.month;
      const pago = Store.faturaPaga(c.id, mk);
      Store.marcarFatura(c.id, mk, !pago);
      toast(
        !pago
          ? "✅ Fatura de " + monthLabel(mk) + " marcada como paga — o limite voltou"
          : "Fatura de " + monthLabel(mk) + " desmarcada — volta a contar no limite"
      );
      render();
    },

    "new-third"() { thirdSheet(null); },
    "new-pedido"() { pedidoSheet(); },
    "edit-third"(el) { thirdSheet(el.dataset.id); },
    "toggle-third"(el) {
      const t = Store.thirdItem(el.dataset.id);
      if (!t) return;
      const paid = t.status === "paid";
      const devo = t.dir === "devo";
      Store.updateThird(t.id, {
        status: paid ? "open" : "paid",
        paidAt: paid ? null : today()
      });
      /* v1.19 — é espelho do cartão compartilhado? manda o status pro gasto */
      if (t.gastoId && !paid) Store.par.enviarGastos().catch(function () {});
      /* v1.29.0 — conta dividida? o ✓ também sincroniza (o resto do
         registro já ia no salvar) — sem isto o outro lado ficava vendo
         a dívida aberta */
      if (t.divId) Store.par.enviarDivisao(t).catch(function () {});
      render();
      toast(
        paid
          ? devo ? "Voltou para 'eu devo'" : "Voltou para 'a devolver'"
          : devo ? "Pago ✓ — dívida acertada" : "Marcado como devolvido ✓"
      );
    },
    /* v1.29.0 — pagamento parcial (quem paga menos que o total) */
    "add-pagamento"(el) {
      pagamentoSheet(el.dataset.id);
    },
    "del-pagamento"(el) {
      const id = el.dataset.id;
      const idx = Number(el.dataset.i);
      const rem = Store.removerPagamento(id, idx);
      if (!rem) return;
      const t = Store.thirdItem(id);
      if (t && t.divId) Store.par.enviarDivisao(t).catch(function () {});
      if (t) thirdSheet(t.id); /* reabre a folha com a lista atualizada */
      render();
      toast(
        "Pagamento removido ✓",
        function () {
          Store.registrarPagamento(id, rem.valor, rem.data);
          const t2 = Store.thirdItem(id);
          if (t2 && t2.divId) Store.par.enviarDivisao(t2).catch(function () {});
          if (t2) thirdSheet(t2.id);
          render();
          toast("Pagamento restaurado ✓");
        }
      );
    },
    /* marca VÁRIOS de uma vez (com desfazer) */
    "td-paid-all"() {      const alvos = terceirosAlvoMassa();
      if (!alvos.length) return;
      /* v1.29.0 — o que este botão acerta é o que FALTA (parciais contam) */
      const total = alvos.reduce((s, t) => s + Store.thirdFalta(t), 0);
      const noMes = (state.thirdView || "mes") === "mes";
      const onde = noMes
        ? " em " + monthLabel(state.month) + (state.thirdPerson ? " (" + state.thirdPerson + ")" : "")
        : " (todos os meses)";
      askConfirm(
        "Marcar como devolvido" + onde + "?",
        alvos.length + " registro(s) · " + fmt(total) +
          " passam a \"Já devolvido\". Você pode desfazer logo em seguida.",
        () => {
          const antes = alvos.map((t) => ({ id: t.id, paidAt: t.paidAt || null }));
          alvos.forEach((t) => Store.updateThird(t.id, { status: "paid", paidAt: today() }));
          render();
          toast(alvos.length + " marcado(s) como devolvido(s) ✓", () => {
            antes.forEach((a) => Store.updateThird(a.id, { status: "open", paidAt: a.paidAt }));
            render();
            toast("Marcação desfeita ✓");
          });
        },
        "Marcar todos"
      );
    },
    /* v1.30.0 — 🧭 simulador de compra (só análise, não grava nada) */
    "simular"() {
      simuladorSheet();
    },

    /* v1.16.0 — trocar para a visão "💸 Devo" (aviso no topo do Terceiros) */
    "td-devo-view"() {
      state.thirdView = "devo";
      render();
    },
    "td-view-mes"() {
      state.thirdView = "mes";
      render();
    },
    /* v1.16.0 — acertar o mês inteiro de uma vez (contas divididas) */
    "td-pay-all"() {
      const alvos = devoAlvoMassa();
      if (!alvos.length) return;
      /* v1.29.0 — o que este botão acerta é o que FALTA (parciais contam) */
      const total = alvos.reduce((s, t) => s + Store.thirdFalta(t), 0);
      askConfirm(
        "Pagar tudo em " + monthLabel(state.month) + "?",
        alvos.length + " conta(s) dividida(s) · " + fmt(total) +
          " passam a \"Pago\". Você pode desfazer logo em seguida.",
        () => {
          const antes = alvos.map((t) => ({ id: t.id, paidAt: t.paidAt || null }));
          alvos.forEach((t) => Store.updateThird(t.id, { status: "paid", paidAt: today() }));
          render();
          toast(alvos.length + " dívida(s) acertada(s) ✓", () => {
            antes.forEach((a) => Store.updateThird(a.id, { status: "open", paidAt: a.paidAt }));
            render();
            toast("Marcação desfeita ✓");
          });
        },
        "Paguei todos"
      );
    },
    "del-third"(el) {
      const t = Store.thirdItem(el.dataset.id);
      if (!t) return;
      if (t.group) {
        const gid = t.group.gid;
        const copia = Object.assign({}, t);
        askConfirmDuas(
          "Excluir " + t.group.n + " de " + t.group.total + " de " + t.person + "?",
          "Só esta parcela (" + fmt(t.amount) + "), ou a compra inteira de " +
            t.group.total + "x (total " + fmt(Store.groupTotal(t)) + ")?",
          { rot: "Só esta", fn: () => excluirThirdCopia(copia, gid, false) },
          { rot: "Compra inteira", fn: () => excluirThirdCopia(copia, gid, true) }
        );
        return;
      }
      askConfirm(
        "Excluir registro?",
        t.person + " · " + fmt(t.amount),
        () => excluirThirdCopia(Object.assign({}, t), null, false)
      );
    },

    settings() {
      settingsSheet();
      checarBio();
    },
    install() {
      if (deferredInstall) {
        deferredInstall.prompt();
        deferredInstall.userChoice.then(() => (deferredInstall = null));
        return;
      }
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      openSheet(
        "<h2>📲 Instalar no celular</h2>" +
        '<div style="font-size:14.5px;line-height:1.6;color:var(--ink-2)">' +
        (ios
          ? "<b style=\"color:var(--ink)\">iPhone / iPad (Safari)</b><br>1. Abra o app no Safari.<br>2. Toque no botão <b>Compartilhar</b> (quadrado com seta).<br>3. Escolha <b>Adicionar à Tela de Início</b>.<br>4. Confirme em <b>Adicionar</b>."
          : "<b style=\"color:var(--ink)\">Android (Chrome)</b><br>1. Abra o app no Chrome.<br>2. Toque nos três pontos ⋮.<br>3. Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.<br>4. Confirme em <b>Instalar</b>.") +
        "</div>" +
        '<div class="card" style="margin-top:14px;font-size:13.5px;line-height:1.55;color:var(--ink-2)">' +
        "⚠️ O endereço precisa ser <b>http://</b> ou <b>https://</b> (ex.: um servidor local ou um site público) — " +
        "arquivo direto (<code>file://</code>) não pode ser instalado. Depois de instalado, funciona offline.</div>" +
        '<div class="form-actions"><button class="btn" data-act="close-modal">Entendi</button></div>'
      );
    },
    "del-cat"(el) {
      if (!Store.removeCategory(el.dataset.id)) {
        toast("Categoria em uso — não foi possível remover");
        return;
      }
      settingsSheet();
      render();
      toast("Categoria removida");
    },
    export() {
      const texto = Store.exportJSON();
      const nome = "backup-financas-" + today() + ".json";
      const arquivo = new File([texto], nome, { type: "application/json" });

      /* celular: abre a folha do Android — manda direto para o Google Drive,
         WhatsApp, E-mail ou Arquivos do aparelho */
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        navigator
          .share({ files: [arquivo], title: "Backup Minha Vida Financeira" })
          .then(() => {
            Store.markBackup();
            settingsSheet();
            toast("Backup compartilhado ✓");
          })
          .catch(() => {
            settingsSheet();
            toast("Exportação cancelada");
          });
        return;
      }

      /* PC / navegador sem compartilhamento: baixa o arquivo */
      const blob = new Blob([texto], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = nome;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      Store.markBackup();
      settingsSheet();
      toast("Backup salvo: " + nome);
    },
    import() {
      const st = Store.stats();
      const abrir = () => {
        /* reabre os Ajustes para o input de arquivo existir no DOM */
        settingsSheet();
        const inp = $("#importFile");
        if (!inp) return;
        inp.onchange = () => {
          const f = inp.files[0];
          if (!f) { settingsSheet(); return; }
          const r = new FileReader();
          r.onload = () => {
            try {
              /* v1.11.1: guarda uma cópia do que temos aqui ANTES de trocar
                 tudo — se o arquivo errado for importado, dá para desfazer */
              const deuCopia = Store.auth.guardarCopia();
              const res = Store.importJSON(r.result);
              closeSheet();
              render();
              toast(
                "Backup importado ✓ " + res.tx + " lançamentos",
                deuCopia
                  ? function () {
                      if (Store.auth.restaurarCopia()) {
                        render();
                        toast("Importação desfeita ✓ os dados antigos voltaram");
                      }
                    }
                  : null
              );
            } catch (e) {
              settingsSheet();
              toast("Arquivo inválido — use um backup .json deste app");
            }
          };
          r.onerror = () => { settingsSheet(); toast("Não foi possível ler o arquivo"); };
          r.readAsText(f);
        };
        inp.oncancel = () => settingsSheet();
        inp.click();
      };

      if (st.tx || st.cards || st.third) {
        askConfirm(
          "Importar backup?",
          "O arquivo escolhido vai SUBSTITUIR tudo o que está neste aparelho (" +
            st.tx + " lançamentos, " + st.cards + " cartões, " + st.third +
            " pessoas). Se quiser guardar o que tem agora, cancele e exporte primeiro.",
          abrir,
          "Substituir tudo"
        );
      } else {
        abrir();
      }
    },
    reset() {
      askConfirm("Apagar tudo?", "Todos os lançamentos, cartões e terceiros serão perdidos.",
        () => {
          /* v1.11.1: cópia antes de apagar — dá para voltar atrás */
          const deuCopia = Store.auth.guardarCopia();
          Store.reset();
          closeSheet();
          go("home");
          toast("Dados apagados", deuCopia
            ? function () {
                if (Store.auth.restaurarCopia()) {
                  render();
                  toast("Nada foi perdido ✓ os dados voltaram");
                }
              }
            : null);
        });
    }
  };

  /* ---------------- eventos globais ---------------- */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (el) {
      const fn = actions[el.dataset.act];
      if (fn) { e.preventDefault(); fn(el); }
      return;
    }
    const tab = e.target.closest("#tabbar [data-route]");
    if (tab) go(tab.dataset.route);
  });

  document.addEventListener("change", (e) => {
    if (e.target.name === "type") {
      const form = e.target.closest("form");
      const sel = form && form.querySelector("[name=catId]");
      if (sel) {
        const keep = Store.cat(sel.value);
        sel.innerHTML = catOptions(e.target.value, keep && keep.kind === e.target.value ? keep.id : null);
      }
    }
    if (
      e.target.name === "dest" ||
      e.target.name === "type" ||
      e.target.name === "installments" ||
      e.target.name === "cardId" ||
      e.target.name === "vmode" ||
      e.target.name === "date" ||
      e.target.name === "paid"
    ) {
      syncParcelas(e.target.closest("form"));
      syncFatura(e.target.closest("form"));
    }
    /* v1.15.0 — ligar/desligar a conta dividida mostra os campos e a prévia */
    if (e.target.name === "splitOn") syncSplit(e.target.closest("form"));
    /* cadastro de cartão: trocar o tipo mostra só os campos dele */
    if (e.target.name === "kind" && e.target.form && e.target.form.dataset.form === "card")
      syncCardForm(e.target.form);
    if (e.target.name === "modo") syncMove(e.target.closest("form"));
    /* v1.34.0 — rendimento pelo total acompanha conta/tipo/destino */
    syncRendimento(e.target.closest("form"));
    syncRdAtalho(e.target.closest("form"));
    /* menu de visão da tela de Terceiros (mês · resumo geral · pessoa) */
    if (e.target.name === "tdview") {
      state.thirdView = e.target.value;
      render();
    }
    /* filtro por pessoa dentro da visão por mês */
    if (e.target.name === "tdpessoa") {
      state.thirdPerson = e.target.value;
      render();
    }
    /* v1.21.0 — filtro por cartão nas telas de Lançamentos e Terceiros */
    if (e.target.name === "txcard") {
      state.txCard = e.target.value;
      render();
    }
    if (e.target.name === "tdcard") {
      state.thirdCard = e.target.value;
      render();
    }
    /* v1.23.0 — filtro por cartão da aba 🛵 iFood */
    if (e.target.name === "ifoodcard") {
      state.ifoodCard = e.target.value;
      render();
    }
    /* relatórios: categoria destacada e mês de comparação */
    if (e.target.name === "repcat") {
      state.repCat = e.target.value;
      render();
    }
    if (e.target.name === "repcmp") {
      state.repCmp = e.target.value;
      render();
    }
    /* barra deslizante de tamanho da tela (Ajustes) — grava ao soltar */
    if (e.target.name === "escala") salvarEscala(e.target.value);
    /* v1.19 — o dono MARCA os cartões que ela enxerga (podem ser vários) */
    if (e.target.dataset && e.target.dataset.act === "par-cartao") {
      const parId = e.target.dataset.par;
      const wrap = e.target.closest(".par-checks") || document;
      const ids = $$('input[data-act="par-cartao"]:checked', wrap).map((x) => x.value);
      Store.par
        .definirCartoes(parId, ids)
        .then(() => {
          settingsSheet();
          toast(
            ids.length
              ? ids.length + " cartão(ões) compartilhado(s) ✓ ela já vê o limite"
              : "Nenhum cartão compartilhado"
          );
        })
        .catch((err) => toast(erroPar(err)));
    }
  });

  /* a prévia do parcelamento acompanha o valor enquanto digita */
  document.addEventListener("input", (e) => {
    if (e.target.name === "amount") {
      syncParcelas(e.target.closest("form"));
      syncSplit(e.target.closest("form"));
    }
    /* o nome de quem divide atualiza a prévia "X deve R$ Y" */
    if (e.target.name === "splitPerson") syncSplit(e.target.closest("form"));
    /* o aviso da fatura acompanha a data enquanto digita */
    if (e.target.name === "date") syncFatura(e.target.closest("form"));
    /* escala da interface muda em tempo real enquanto arrasta */
    if (e.target.name === "escala") aplicarEscala(e.target.value);
    /* busca dos lançamentos: filtra enquanto digita e mantém o cursor
       no campo (o render troca o HTML inteiro) */
    if (e.target.name === "busca") {
      state.busca = e.target.value;
      render();
      const inp = document.querySelector('#view [name="busca"]');
      if (inp) {
        inp.focus();
        const v = inp.value;
        try { inp.setSelectionRange(v.length, v.length); } catch (err) {}
      }
    }
    /* v1.34.0 — rendimento pelo total recalcula enquanto digita */
    syncRendimento(e.target.closest("form"));
    syncRdAtalho(e.target.closest("form"));
  });

  document.addEventListener("click", (e) => {
    const sw = e.target.closest("#colorList [data-color]");
    if (!sw) return;
    const list = $("#colorList");
    $$("[data-color]", list).forEach((b) => (b.style.cssText = ""));
    sw.style.cssText = "border-color:var(--ink);box-shadow:0 0 0 2px var(--ink) inset";
    list.querySelector("[name=color]").value = sw.dataset.color;
  });

  document.addEventListener("submit", (e) => {
    const form = e.target.closest("form[data-form]");
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.form;
    const fd = new FormData(form);

    if (kind === "login") return entrarComForm(form, fd, e);
    if (kind === "nova-senha") {
      const p1 = String(fd.get("p1") || "");
      const p2 = String(fd.get("p2") || "");
      const err = document.getElementById("novaSenhaErr");
      const falha = (m) => {
        if (err) err.textContent = m;
      };
      if (p1.length < 6) return falha("A senha precisa de pelo menos 6 caracteres");
      if (p1 !== p2) return falha("As duas senhas não batem");
      if (err) err.textContent = "Salvando…";
      Store.auth.setPassword(p1)
        .then(() => {
          closeSheet();
          render();
          toast("Senha alterada ✓ use a nova da próxima vez");
        })
        .catch((e) => falha(erroLogin(e)));
      return;
    }
    if (kind === "tx") return saveTx(form, fd);
    if (kind === "card") return saveCard(form, fd);
    if (kind === "third") return saveThird(form, fd);
    /* v1.29.0 — pagamento parcial de uma dívida */
    if (kind === "pagamento") return savePagamento(form, fd);
    /* v1.23.0 — pedido da aba 🛵 iFood */
    if (kind === "pedido") return savePedido(form, fd);
    if (kind === "openings") {
      Store.accounts().forEach((a) => {
        const nome = String(fd.get("n_" + a.id) || "").trim();
        Store.updateAccount(a.id, {
          name: nome || a.name,
          opening: parseMoney(fd.get("o_" + a.id)),
          /* v1.24.0: 🛡️ reserva de emergência (cofrinho/poupança) */
          reserva: !!fd.get("r_" + a.id)
        });
      });
      settingsSheet();
      render();
      toast("Contas atualizadas ✓");
      return;
    }
    if (kind === "acc") {
      const nome = String(fd.get("name") || "").trim();
      if (!nome) return toast("Informe o nome da conta");
      Store.addAccount({
        name: nome,
        icon: String(fd.get("icon") || "").trim() || "🏦",
        type: "bank",
        opening: 0
      });
      settingsSheet();
      render();
      toast("Conta criada — informe o saldo inicial dela ✓");
      return;
    }
    if (kind === "move") {
      const amount = parseMoney(fd.get("amount"));
      if (amount <= 0) return toast("Informe o valor");
      const date = String(fd.get("date") || today());
      if (fd.get("modo") === "rd") {
        const accId = String(fd.get("acc") || "") || Store.defaultAccId();
        Store.addTx({
          type: "in",
          amount,
          date,
          catId: "in_invest",
          accId,
          cardId: null,
          note: String(fd.get("note") || "").trim() || "Rendimento"
        });
        closeSheet();
        render();
        toast("📈 Rendimento de " + fmt(amount) + " registrado ✓");
        return;
      }
      const from = String(fd.get("from") || "");
      const to = String(fd.get("to") || "");
      if (!from || !to) return toast("Escolha as contas");
      if (from === to) return toast("Escolha duas contas diferentes");
      Store.addTransfer({ from, to, amount, date, note: "" });
      closeSheet();
      render();
      toast("💸 " + fmt(amount) + " movido entre contas ✓ (não é gasto)");
      return;
    }
    if (kind === "rec") {
      const amount = parseMoney(fd.get("amount"));
      if (amount <= 0) return toast("Informe o valor");
      const dest = String(fd.get("dest") || "");
      const isCard = dest.indexOf("card:") === 0;
      const tipo = fd.get("type") === "in" ? "in" : "out";
      Store.addRec({
        type: tipo,
        amount,
        day: Math.min(31, Math.max(1, Number(fd.get("day")) || 1)),
        catId: fd.get("catId") || (tipo === "in" ? "in_salario" : "out_outros"),
        note: String(fd.get("note") || "").trim(),
        cardId: isCard ? dest.slice(5) : null,
        accId: isCard ? null : dest.slice(4) || null,
        start: today().slice(0, 7)
      });
      const gerados = Store.syncRecs(today());
      closeSheet();
      go("tx");
      toast(
        gerados.length
          ? "Conta fixa criada — já lançei a de " + monthLabel(today().slice(0, 7)) + " ✓"
          : "Conta fixa criada ✓"
      );
      return;
    }
    if (kind === "pin") {
      const p1 = String(fd.get("pin") || "").trim();
      const p2 = String(fd.get("pin2") || "").trim();
      if (!/^\d{4,6}$/.test(p1)) return toast("O PIN precisa de 4 a 6 números");
      if (p1 !== p2) return toast("Os PINs não são iguais");
      Store.setPin(p1).then(() => {
        if (!Store.settings().recCode) Store.setSetting("recCode", gerarCodigo());
        render();
        codigoSheet();
        toast("🔒 Bloqueio ativado");
      });
      return;
    }
    if (kind === "rec-code") {
      const cod = String(fd.get("code") || "").trim().toUpperCase();
      if (cod && cod === Store.settings().recCode) {
        Store.clearPin();
        destravar();
        render();
        toast("PIN removido — ative um novo nos Ajustes");
      } else {
        toast("Código incorreto");
      }
      return;
    }
    if (kind === "budgets") {
      const mapa = {};
      Store.categories().forEach((c) => {
        const v = parseMoney(fd.get("b_" + c.id));
        if (v > 0) mapa[c.id] = v;
      });
      Store.setBudgets(mapa);
      budgetsSheet();
      render();
      toast(Object.keys(mapa).length ? "Limites salvos" : "Orçamentos removidos");
      return;
    }
    /* ---------- v1.17.0: convite do cartão compartilhado ---------- */
    if (kind === "par-novo") {
      const nome = String(fd.get("nome") || "").trim().slice(0, 40);
      const btnN = (e && e.submitter) || form.querySelector('button[type="submit"]');
      if (btnN) btnN.disabled = true;
      Store.par
        .criar(nome)
        .then((row) => {
          settingsSheet();
          toast(
            "Convite criado ✓ mande o código para " +
              (row && row.nome_parceiro ? row.nome_parceiro : "a outra pessoa")
          );
        })
        .catch((e) => {
          if (btnN) btnN.disabled = false;
          toast(erroPar(e));
        });
      return;
    }
    if (kind === "par") {
      const codigo = String(fd.get("codigo") || "").trim();
      const nomeDono = String(fd.get("nome") || "").trim().slice(0, 40);
      if (codigo.replace(/[^A-Za-z0-9]/g, "").length < 4)
        return toast("Digite o código do convite");
      const btnP = (e && e.submitter) || form.querySelector('button[type="submit"]');
      if (btnP) btnP.disabled = true;
      Store.par
        .aceitar(codigo, nomeDono)
        .then(() => {
          if (state.route === "par") go("home");
          else settingsSheet();
          toast("Vínculo aceito ✓ vocês dois estão conectados");
        })
        .catch((e) => {
          if (btnP) btnP.disabled = false;
          toast(erroPar(e));
        });
      return;
    }
    if (kind === "cat") {
      const name = String(fd.get("name") || "").trim();
      if (!name) return;
      Store.addCategory({ name, kind: fd.get("kind"), icon: fd.get("kind") === "in" ? "➕" : "📌" });
      settingsSheet();
      render();
      toast("Categoria adicionada");
    }
  });

  function saveTx(form, fd) {
    const amount = parseMoney(fd.get("amount"));
    if (amount <= 0) return toast("Informe o valor");
    /* v1.15.0 — conta dividida: confere ANTES de gravar qualquer coisa.
       Só vale para saída à vista que não seja parcela de grupo. */
    const splitLigado = !!(form.querySelector('[name="splitOn"]') || {}).checked;
    const splitNome = String(fd.get("splitPerson") || "").trim();
    const nParc = Number(fd.get("installments") || 1) || 1;
    const splitOk =
      splitLigado &&
      String(fd.get("type") || "out") === "out" &&
      nParc <= 1 &&
      !form.dataset.grupo;
    if (splitOk && !splitNome) return toast("Informe com quem a conta foi dividida");
    const dest = String(fd.get("dest") || "");
    const isCard = dest.indexOf("card:") === 0;
    const base = {
      type: fd.get("type"),
      amount,
      date: fd.get("date") || today(),
      catId: fd.get("catId"),
      note: String(fd.get("note") || "").trim(),
      cardId: isCard ? dest.slice(5) : null,
      accId: isCard ? null : dest.slice(4) || null
    };
    const id = form.dataset.id;
    if (id) {
      Store.updateTx(id, base);
      /* v1.23.0: pedido editado → empurra a mudança */
      if (base.catId === "out_ifood") empurraPedido(Store.tx(id));
      const msgSplit = aplicarSplit(form, id, base, splitOk);
      toast("Lançamento atualizado" + (msgSplit ? " · " + msgSplit : ""));
    } else {
      /* parcela é coisa de cartão de CRÉDITO — vale (VR/VA) é à vista */
      const cSel = isCard ? Store.card(base.cardId) : null;
      const podeParcelar = !!cSel && Store.cardKind(cSel) === "credito";
      const total =
        podeParcelar && base.type === "out" ? Math.max(1, Number(fd.get("installments")) || 1) : 1;
      const pagas = Math.max(0, Math.floor(Number(fd.get("paid")) || 0));
      /* v1.9.2: no cartão a compra nasce na fatura certa — a 1ª parcela é
         datada do vencimento do ciclo em que a compra caiu (fecha >= data
         da compra), e as parcelas já pagas avançam os meses delas */
      let naFatura = false;
      if (podeParcelar && base.type === "out") {
        const ciclo = Store.cicloFatura(base.cardId, base.date);
        if (ciclo && ciclo.vence !== base.date) {
          /* v1.14.0: guarda o dia da compra ANTES de datar a parcela no
             vencimento da fatura. Sem isto a data original era destruída —
             a compra de dia 25 num cartão que fecha dia 22 "pulava" dois
             meses e sumia do mês em que foi feita. */
          base.boughtAt = base.date;
          base.date = Store.addMesesISO(ciclo.vence, total > 1 ? pagas : 0);
          naFatura = true;
        }
      }
      const restam = total - pagas;
      if (total > 1) {
        if (restam <= 0)
          return toast("Todas as " + total + " parcelas já foram pagas — nada a lançar");
        /* modo "Valor total": o preço digitado é o da compra inteira e é
           dividido entre as parcelas (com ajuste de centavos) */
        const valores = parcelaValores(base.amount, total, fd.get("vmode"));
        if (valores === "curto")
          return toast(
            "Valor total baixo demais para " + total + " parcelas"
          );
        Store.addInstallments(base, restam, pagas + 1, total, valores);
        toast(
          restam + "x parcela criada" +
            (valores ? " de " + fmt(valores[pagas]) : "") +
            (pagas ? " · da " + (pagas + 1) + "/" + total : "") +
            (naFatura ? " · 1ª em " + fullDate(base.date) : "")
        );
      } else {
        const novo = Store.addTx(base);
        /* v1.23.0: pedido novo pela folha normal → já vai pro servidor */
        if (base.catId === "out_ifood") empurraPedido(novo);
        const msgSplit = aplicarSplit(form, novo.id, base, splitOk);
        toast(
          "Lançamento adicionado" +
            (naFatura ? " · fatura vence " + fullDate(base.date) : "") +
            (msgSplit ? " · " + msgSplit : "")
        );
      }
    }
    closeSheet();
    render();
    /* v1.20 - lançamento num cartão 🤝: manda pro vínculo JÁ, sem esperar
       a próxima sincronização (se falhar, o puxar de repente repete) */
    if (base.cardId && Store.par && Store.par.enviarMeusGastos)
      Store.par.enviarMeusGastos().catch(function () {});
    const aviso = avisoOrcamento(base);
    if (aviso) setTimeout(() => toast(aviso), 1500);
  }

  /* avisa quando um lançamento encosta/estoura o limite da categoria */
  function avisoOrcamento(t) {
    if (!t || t.type !== "out") return null;
    const limite = Store.budgets()[t.catId] || 0;
    if (!limite) return null;
    const gasto = Store.spentInMonth(monthKey(t.date), t.catId);
    if (gasto > limite)
      return "⚠️ Estourou " + catName(t.catId) + ": " + fmt(gasto) + " de " + fmt(limite);
    if (gasto >= limite * 0.8)
      return "🟡 " + catName(t.catId) + " já usou " +
        Math.round((gasto / limite) * 100) + "% do limite (" + fmt(limite) + ")";
    return null;
  }

  /* primeiro dia `dia` de hoje em diante — é daí que as parcelas de um
     empréstimo passam a contar (se o dia deste mês já passou, cai no
     próximo). Usa data local para não pular o dia por causa do fuso. */
  function isoLocal(dt) {
    return (
      dt.getFullYear() +
      "-" + String(dt.getMonth() + 1).padStart(2, "0") +
      "-" + String(dt.getDate()).padStart(2, "0")
    );
  }
  function proximoVenc(dia) {
    const d = Math.min(31, Math.max(1, Number(dia) || 10));
    const hj = new Date();
    const y = hj.getFullYear();
    const m = hj.getMonth();
    const hoje = new Date(y, m, hj.getDate());
    const neste = new Date(y, m, Math.min(d, new Date(y, m + 1, 0).getDate()));
    if (neste >= hoje) return isoLocal(neste);
    return isoLocal(new Date(y, m + 1, Math.min(d, new Date(y, m + 2, 0).getDate())));
  }

  function saveCard(form, fd) {
    const kind = String(fd.get("kind") || "credito");
    const name = String(fd.get("name") || "").trim();
    if (!name)
      return toast(kind === "emprestimo" ? "Informe o nome (ex.: Financiamento do carro)" : "Informe o nome do cartão");

    const patch = { kind, name, color: fd.get("color") || CARD_COLORS[0] };
    let pagas = 0;
    let comEntrada = false;

    if (kind === "vale") {
      patch.sub = fd.get("sub") === "va" ? "va" : "vr";
      patch.credito = parseMoney(fd.get("credito"));
      patch.limit = 0;
      patch.closing = 1;
      patch.due = 1;
    } else if (kind === "emprestimo") {
      patch.sub = fd.get("subEmp") === "fin" ? "fin" : "emp";
      patch.liberado = parseMoney(fd.get("liberado"));
      patch.parcelas = Math.min(600, Math.max(1, Math.floor(Number(fd.get("parcelas")) || 1)));
      patch.valorParcela = parseMoney(fd.get("valorParcela"));
      patch.taxa = Math.max(0, Number(fd.get("taxa")) || 0);
      patch.due = Math.min(31, Math.max(1, Number(fd.get("dueEmp")) || 10));
      patch.closing = 1; /* não existe fechamento em empréstimo */
      patch.limit = 0;
      patch.final = "";
      if (form.querySelector('[name="accId"]')) patch.accId = fd.get("accId") || null;
      if (patch.valorParcela <= 0) return toast("Informe o valor de cada parcela");
      if (!form.dataset.id) {
        pagas = Math.max(0, Math.floor(Number(fd.get("pagas")) || 0));
        if (pagas >= patch.parcelas)
          return toast("As parcelas já pagas precisa ser menor que o total");
        comEntrada = fd.get("entra") === "sim";
        if (comEntrada && !(patch.liberado > 0))
          return toast("Informe o valor liberado — ou escolha «Não» na entrada");
      }
    } else {
      patch.final = String(fd.get("final") || "").replace(/\D/g, "").slice(0, 4);
      patch.limit = parseMoney(fd.get("limit"));
      patch.closing = Math.min(31, Math.max(1, Number(fd.get("closing")) || 1));
      patch.due = Math.min(31, Math.max(1, Number(fd.get("due")) || 10));
      if (form.querySelector('[name="accId"]')) patch.accId = fd.get("accId") || null;
    }

    if (form.dataset.id) {
      Store.updateCard(form.dataset.id, patch);
      reenviarCartaoPar(); /* v1.18: ela vê o número novo */
      toast(kind === "emprestimo" ? "Empréstimo atualizado" : "Cartão atualizado");
      closeSheet();
      render();
      return;
    }

    const item = Store.addCard(patch);
    let recado = kind === "vale" ? "Vale cadastrado" : "Cartão cadastrado";

    if (kind === "emprestimo") {
      const restam = patch.parcelas - pagas;
      if (restam > 0) {
        /* primeira parcela que ainda VAI vencer, mês a mês até o fim */
        Store.addInstallments(
          {
            type: "out",
            amount: patch.valorParcela,
            date: proximoVenc(patch.due),
            catId: "out_emprestimo",
            accId: null,
            cardId: item.id,
            note: patch.name
          },
          restam,
          pagas + 1,
          patch.parcelas,
          null
        );
      }
      if (comEntrada) {
        Store.addTx({
          type: "in",
          amount: patch.liberado,
          date: isoLocal(new Date()),
          catId: "in_emprestimo",
          accId: patch.accId || null,
          cardId: null,
          note: patch.name + " — valor liberado"
        });
      }
      recado =
        (patch.sub === "fin" ? "Financiamento" : "Empréstimo") +
        ": " + restam + "x de " + fmt(patch.valorParcela) +
        (comEntrada ? " · ↑ entrada lançada" : "");
    }

    if (kind === "credito") reenviarCartaoPar(); /* v1.18 */
    toast(recado);
    closeSheet();
    render();
  }

  /* v1.16.0 — CONFIRMAR UMA CONTA DIVIDIDA RECEBIDA (link com sp=1).
     Cria OS DOIS registros de uma vez:
       1. lançamento de SAÍDA com a SUA metade (é o que sai da carteira),
          já identificado por `splitDir` — a pill 🤝 aparece na lista;
       2. registro em Terceiros com a OUTRA metade, `dir: "devo"` — o que
          VOCÊ deve para quem enviou, ligado ao lançamento por `splitOf`.
     Sem cartão: a fatura nunca conta duas vezes a mesma conta. */
  function salvarDivisao(form, fd) {
    const amount = parseMoney(fd.get("amount"));
    const person = String(fd.get("person") || "").trim();
    if (!person) return toast("Informe de quem você recebeu a conta");
    if (amount <= 0) return toast("Informe o valor da sua metade");
    const data = fd.get("date") || today();
    const note = String(fd.get("note") || "").trim();
    const cats = Store.categories("out");
    const catId = fd.get("catId") || (cats.length ? cats[0].id : null);
    const novo = Store.addTx({
      type: "out",
      amount,
      date: data,
      catId: catId,
      note: note || "Conta dividida",
      cardId: null,
      /* conta padrão: a saída da sua metade sai do caixa normal */
      accId: Store.defaultAccId(),
      splitDir: "devo"
    });
    Store.addThird({
      person: person,
      amount: amount,
      date: data,
      note: note,
      dir: "devo",
      splitOf: novo.id,
      split: true,
      /* v1.22: veio do link/QR — não é a "conta dividida automática",
         então NÃO vai pro servidor (o autor já tem os dele) */
      divManual: true,
      status: "open"
    });
    /* o registro é datado no dia da conta — abre o app no mês certo */
    state.month = String(data).slice(0, 7);
    state.qr = null;
    state.qrRaw = "";
    toast(
      "🍽️ Divisão registrada · sua metade " + fmt(amount) +
        " nos lançamentos · 💸 você deve " + fmt(amount) + " para " + person
    );
    go("third");
  }

  /* v1.22: depois de salvar um registro em 👥 Terceiros —
     · feito no cartão 🤝 (dono) → vira GASTO do vínculo NA HORA (chega
       no aparelho dela como lançamento 🤝);
     · divisão com a pessoa do vínculo → a metade viaja pro outro aparelho
       sozinha (conta dividida automática).
     Falha de rede não derruba nada: o puxar de repete sozinho. */
  function empurraTerceiro(t) {
    if (!t || !Store.par) return;
    try {
      Store.par.enviarDivisao(t).catch(function () {});
      Store.par.enviarMeuTerceiro(t).catch(function () {});
    } catch (e) {}
  }

  /* v1.23.0 — pedido da aba 🛵: vai pro servidor agora; se a rede
     falhar, a varredura do puxar empurra sozinha na próxima. */
  function empurraPedido(t) {
    if (!t || !Store.pedidos) return;
    try {
      Store.pedidos.enviar(t).catch(function () {});
    } catch (e) {}
  }

  /* v1.23.0 — salva um pedido novo (categoria iFood, sem parcelamento)
     v1.25.0 — MESMA REGRA dos lançamentos: no cartão, a compra nasce na
     fatura certa (vencimento). Vencimento dia 10 e comprei dia 6 com o
     fechamento no dia 20 → cai no mês SEGUINTE. A data da compra fica
     em `boughtAt` (pill "comp."). Sem cartão → usa a data digitada. */
  function savePedido(form, fd) {
    const valor = parseMoney(fd.get("amount"));
    if (!(valor > 0)) return toast("Informe o valor do pedido");
    const cardId = String(fd.get("cardId") || "");
    let data = String(fd.get("date") || today());
    let boughtAt = null;
    if (cardId) {
      const ciclo = Store.cicloFatura(cardId, data);
      if (ciclo && ciclo.vence !== data) {
        boughtAt = data;
        data = ciclo.vence;
      }
    }
    /* v1.26.0 — dividido? quem criou fica com o VALOR CHEIO (pagou) e o
       OUTRO aparelho recebe a metade, já rotulado com o nome. */
    const dividido = String(fd.get("dividido") || "") === "1";
    const pPar = Store.par.ativo();
    const tx = Store.addTx({
      type: "out",
      amount: valor,
      date: data,
      boughtAt: boughtAt,
      note: String(fd.get("note") || "").trim(),
      catId: "out_ifood",
      cardId: cardId || null,
      accId: cardId ? null : Store.defaultAccId(),
      pedidoQuem: "eu",
      pedidoDividido: dividido,
      pedidoDivididoCom: dividido && pPar ? parNome(pPar) : null
    });
    empurraPedido(tx);
    closeSheet();
    render();
    toast(
      "Pedido registrado ✓" +
        (dividido && pPar ? " · dividido com " + parNome(pPar) : "") +
        (pPar ? "" : " · só local (sem vínculo)")
    );
  }

  /* v1.29.0 — grava um pagamento parcial: soma no "já pago", fecha a
     conta sozinho quando bate o total e sincroniza (conta dividida) */
  function savePagamento(form, fd) {
    const id = form.dataset.id;
    const t = Store.thirdItem(id);
    if (!t) return toast("Registro não encontrado");
    const valor = parseMoney(fd.get("valor"));
    if (valor <= 0) return toast("Informe o valor pago");
    const eraAberto = t.status !== "paid";
    const data = String(fd.get("data") || today());
    Store.registrarPagamento(id, valor, data);
    const t2 = Store.thirdItem(id);
    if (t2 && t2.divId) Store.par.enviarDivisao(t2).catch(function () {});
    closeSheet();
    render();
    const falta = Store.thirdFalta(t2);
    toast(
      eraAberto && t2 && t2.status === "paid"
        ? "✓ Quitado — a dívida foi acertada"
        : "Pagamento de " + fmt(valor) + " registrado · falta " + fmt(falta)
    );
  }

  function saveThird(form, fd) {
    /* link dividido (v1.16.0): não é gasto de terceiro — é a sua parte */
    if (form.dataset.split === "1") return salvarDivisao(form, fd);    let item = null;
    const amount = parseMoney(fd.get("amount"));
    const person = String(fd.get("person") || "").trim();
    if (!person) return toast("Informe quem comprou");
    if (amount <= 0) return toast("Informe o valor");
    const base = {
      person,
      amount,
      date: fd.get("date") || today(),
      cardId: fd.get("cardId") || null,
      note: String(fd.get("note") || "").trim()
    };
    if (fd.has("status")) {
      base.status = fd.get("status");
      base.paidAt = base.status === "paid" ? today() : null;
    }
    if (form.dataset.id) {
      item = Store.updateThird(form.dataset.id, base);
      toast("Registro atualizado");
    } else {
      /* mesma regra dos lançamentos: parcela só em cartão de crédito
         (vale é à vista) — dizendo quantas já foram pagas */
      const cSel = base.cardId ? Store.card(base.cardId) : null;
      const podeParcelar = !!cSel && Store.cardKind(cSel) === "credito";
      const total = podeParcelar
        ? Math.max(1, Number(fd.get("installments")) || 1)
        : 1;
      const pagas = Math.max(0, Math.floor(Number(fd.get("paid")) || 0));
      /* mesma regra do lançamento (v1.9.2): nasce no vencimento da fatura */
      let naFatura = false;
      if (podeParcelar) {
        const ciclo = Store.cicloFatura(base.cardId, base.date);
        if (ciclo && ciclo.vence !== base.date) {
          /* v1.14.0: mesma regra do lançamento — a data da compra viaja
             junto, e o QR/link do terceiro passa a trazer ela de volta */
          base.boughtAt = base.date;
          base.date = Store.addMesesISO(ciclo.vence, total > 1 ? pagas : 0);
          naFatura = true;
        }
      }
      const restam = total - pagas;
      if (total > 1) {
        if (restam <= 0)
          return toast(
            "Todas as " + total + " parcelas já foram pagas — nada a lançar"
          );
        const valores = parcelaValores(base.amount, total, fd.get("vmode"));
        if (valores === "curto")
          return toast(
            "Valor total baixo demais para " + total + " parcelas"
          );
        const criadas = Store.addThirdInstallments(base, restam, pagas + 1, total, valores);
        toast(
          restam + "x parcela criada" +
            (valores ? " de " + fmt(valores[pagas]) : "") +
            (pagas ? " · da " + (pagas + 1) + "/" + total : "") +
            (naFatura ? " · 1ª em " + fullDate(base.date) : "")
        );
        criadas.forEach(empurraTerceiro);
      } else {
        item = Store.addThird(base);
        toast(
          "Gasto de terceiro registrado" +
            (naFatura ? " · fatura vence " + fullDate(base.date) : "")
        );
      }
    }
    if (item) empurraTerceiro(item);
    /* tela de recebimento por QR (v1.9.0): confirma e volta para a aba */
    if (form.dataset.qr) {
      state.qr = null;
      state.qrRaw = "";
      go("third");
      return;
    }
    closeSheet();
    render();
  }

  /* =====================================================================
     BLOQUEIO DO APP (PIN + digital/rosto)
     ===================================================================== */
  let pinBuf = "";
  let ultimaSaida = 0;

  function bufToB64(buf) {
    let s = "";
    new Uint8Array(buf).forEach((b) => (s += String.fromCharCode(b)));
    return btoa(s);
  }
  function b64ToBuf(b64) {
    const s = atob(b64);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }
  function gerarCodigo() {
    const alf = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let c = "";
    for (let i = 0; i < 6; i++) c += alf[Math.floor(Math.random() * alf.length)];
    return c;
  }

  function lockHTML() {
    const s = Store.settings();
    const len = s.pinLen || 4;
    const temBio = !!s.cred && "credentials" in navigator;
    return (
      '<div class="lock" id="lock">' +
      '<div class="lock-box">' +
      '<div class="lock-ico">🔐</div>' +
      "<h2>Minha Vida Financeira</h2>" +
      '<div class="lock-msg">Digite seu PIN de ' + len + " dígito" + (len > 1 ? "s" : "") + "</div>" +
      '<div class="pin-dots" id="pinDots"></div>' +
      '<div class="lock-err" id="lockErr"></div>' +
      '<div class="keypad">' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9]
        .map((n) => '<button type="button" data-act="pin-key" data-k="' + n + '">' + n + "</button>")
        .join("") +
      '<button type="button" data-act="lock-bio" class="kp-bio' + (temBio ? "" : " hide") + '" aria-label="Usar digital">🔓</button>' +
      '<button type="button" data-act="pin-key" data-k="0">0</button>' +
      '<button type="button" data-act="pin-back" aria-label="Apagar">⌫</button>' +
      "</div>" +
      '<button type="button" class="lock-rec-link" data-act="lock-rec-show">Esqueci meu PIN</button>' +
      '<div class="lock-rec" id="lockRec" hidden>' +
      '<div class="lock-msg">Digite o código de recuperação que você guardou ao ativar o bloqueio:</div>' +
      '<form data-form="rec-code" class="lock-rec-form">' +
      '<input name="code" placeholder="Ex.: K7M2Q9" autocapitalize="characters" maxlength="8" required>' +
      '<button class="btn small" type="submit">Desbloquear</button>' +
      "</form></div>" +
      "</div></div>"
    );
  }

  function mostrarLock() {
    if (!Store.auth.session()) return; /* sem login não mostra o PIN */
    if (!Store.pinAtivo()) return;
    if (document.getElementById("lock")) return;
    pinBuf = "";
    $("#lock-root").innerHTML = lockHTML();
    pinAtualizar();
  }
  function destravar() {
    pinBuf = "";
    $("#lock-root").innerHTML = "";
  }
  function pinAtualizar() {
    const len = Store.settings().pinLen || 4;
    const dots = document.getElementById("pinDots");
    if (!dots) return;
    let h = "";
    for (let i = 0; i < len; i++) h += '<i class="' + (i < pinBuf.length ? "on" : "") + '"></i>';
    dots.innerHTML = h;
    if (pinBuf.length >= len) {
      Store.checkPin(pinBuf).then((ok) => {
        const err = document.getElementById("lockErr");
        if (ok) return destravar();
        pinBuf = "";
        pinAtualizar();
        const box = document.querySelector(".lock-box");
        if (box) {
          box.classList.remove("shake");
          void box.offsetWidth; /* reinicia a animação */
          box.classList.add("shake");
        }
        if (err) { const e2 = document.getElementById("lockErr"); if (e2) e2.textContent = "PIN incorreto"; }
      });
    }
  }
  function pinDigite(k) {
    const len = Store.settings().pinLen || 4;
    if (pinBuf.length >= len) pinBuf = "";
    pinBuf += k;
    pinAtualizar();
  }
  function pinApaga() {
    pinBuf = pinBuf.slice(0, -1);
    pinAtualizar();
  }
  async function desbloquearBio() {
    try {
      const cred = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [
            { type: "public-key", id: b64ToBuf(Store.settings().cred) }
          ],
          userVerification: "required",
          timeout: 30000
        }
      });
      if (cred) destravar();
    } catch (e) {
      toast("Biometria não concluída — use o PIN");
    }
  }

  /* ---------------- boot ---------------- */
  let deferredInstall = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstall = e;
  });

  window.addEventListener("hashchange", () => go(location.hash.slice(1)));

  /* primeira sincronização ao abrir: puxa o que está na nuvem e, no
     primeiro acesso desta conta neste aparelho, pergunta se quer começar
     com os dados que já estavam guardados aqui (versão antiga/local). */
  async function primeiraVez() {
    const sessao = Store.auth.session();
    if (!sessao) return;
    const marca = "fin_login_v1_" + sessao.user_id;
    let primeira = false;
    try {
      primeira = !localStorage.getItem(marca);
    } catch (e) {}
    try {
      const r = await Store.auth.pull();
      /* v1.11.1: já baixou (ou deixou o conflito em aberto) — agora sim
         reenvia o que estava pendente. Antes de puxar seria perigoso:
         poderia sobrescrever o que outro aparelho acabou de mandar. */
      if (r !== "conflict") Store.auth.reenviar();
      if (primeira) {
        try {
          localStorage.setItem(marca, "1");
        } catch (e) {}
        const st = Store.stats();
        const semDadosAqui =
          !st.tx && !st.cards && !st.third && !st.recs && !st.trf;
        if (semDadosAqui) {
          const legado = Store.auth.legacyInfo();
          if (legado && (legado.tx || legado.cards || legado.third)) {
            /* nem a nuvem nem esta conta têm nada aqui: oferece os dados
               que já estavam guardados neste aparelho (versão anterior) */
            askConfirm(
              "Importar o que já estava aqui?",
              "Encontramos neste aparelho " +
                legado.tx +
                " lançamento(s), " +
                legado.cards +
                " cartão(ões) e " +
                legado.third +
                " registro(s) de terceiros. Quer começar a usar com eles?",
              () => {
                if (Store.auth.useLegacy()) {
                  render();
                  toast("Dados importados ✓ Sincronizando…");
                }
              },
              "Importar",
              () => Store.auth.startFresh() /* recusou: começa do zero */
            );
          } else {
            Store.auth.startFresh();
          }
        } else if (r === "empty") {
          /* dados só neste aparelho: sobe sem perguntar */
          Store.auth.push().catch(() => {});
        } else if (r === "conflict") {
          /* v1.11.1: o sheet de conflito já abriu — deixa a pessoa escolher
             (empurrar aqui agora apagaria o que o outro aparelho mandou) */
        } else if (r === "applied") {
          render();
          toast("Dados sincronizados da nuvem ✓");
        } else {
          /* nuvem mais antiga: o que está aqui manda */
          Store.auth.push().catch(() => {});
        }
      } else if (r === "conflict") {
        /* v1.11.1: conflito na abertura — o sheet cuida disso */
      } else if (r === "applied") {
        render();
      }
    } catch (e) {
      /* sem internet: segue com o que está no aparelho; tenta de novo na próxima */
      syncFallback();
    }
  }

  function syncFallback() {
    const el = document.getElementById("syncTxt");
    if (el) el.textContent = Store.auth.status().label;
  }

  function iniciarApp() {
    go(location.hash.slice(1) || "home");

    /* contas fixas: cria sozinho o que já venceu neste mês */
    try {
    const gerados = Store.syncRecs(today());
    if (gerados.length)
      setTimeout(
        () => toast("🔁 " + gerados.length + " conta(s) fixa(s) lançada(s) por você"),
        1400
      );
  } catch (e) {}

  /* lembrete de vencimento de fatura (3 dias) — 1 aviso por mês.
     Se o usuário permitiu notificações, o aviso também sai do app. */
  function checarVencimentos() {
    try {
      const dHoje = new Date().getDate();
      const mk = today().slice(0, 7);
      const perto = Store.cards().filter((c) => {
        /* vale (VR/VA) não vence — crédito é pré-pago */
        if (Store.cardKind(c) === "vale") return false;
        const dias = (Number(c.due) || 10) - dHoje;
        return dias >= 0 && dias <= 3;
      });
      if (perto.length) {
        const flag = "fin_aviso_fatura_" + mk;
        if (localStorage.getItem(flag) !== today()) {
          localStorage.setItem(flag, today());
          const c = perto[0];
          const dias = (Number(c.due) || 10) - dHoje;
          const inv = Store.cardInvoice(c.id, mk);
          const emprestimo = Store.cardKind(c) === "emprestimo";
          const txt =
            (emprestimo ? "Parcela de " : "Fatura ") + c.name +
              (dias === 0 ? " vence HOJE" : " vence em " + dias + " dia(s)") +
              (inv.total ? " · " + fmt(inv.total) : "");
          notificar(
            (emprestimo ? "🏦 " : "💳 ") + txt,
            emprestimo ? "Abra o app para conferir as parcelas." : "Abra o app para conferir a fatura."
          );
          toast((emprestimo ? "🏦 " : "💳 ") + txt);
        }
      }
    } catch (e) {}
  }
  try {
    setTimeout(checarVencimentos, 5600);
    /* mantém o celular avisando enquanto o app ficar aberto */
    setInterval(checarVencimentos, 30 * 60 * 1000);
  } catch (e) {}

  /* lembrete de backup: se passar 7 dias sem exportar, avisa uma vez por dia */
  (function lembreteBackup() {
    try {
      if (location.protocol.indexOf("http") !== 0) return;
      const st = Store.stats();
      if (!st.tx && !st.cards && !st.third) return;
      const lb = Store.settings().lastBackup;
      const dias = lb ? Math.floor((Date.now() - new Date(lb).getTime()) / 86400000) : 0;
      if (lb && dias < 7) return;
      const hoje = today();
      if (localStorage.getItem("fin_aviso_backup") === hoje) return;
      localStorage.setItem("fin_aviso_backup", hoje);
      setTimeout(
        () =>
          toast(
            lb
              ? "Faz " + dias + " dias sem exportar backup ⚙️"
              : "Você ainda não fez backup ⚙️ Ajustes"
          ),
        4200
      );
    } catch (e) {}
  })();

  /* relatório do mês que fechou (v1.11.0): 1 aviso por mês, na primeira
     abertura. Um site estático não roda em segundo plano — então o
     "automático" aqui é: percebe que o mês virou e oferece o PDF pronto,
     com um toque. Guarda o MÊS oferecido (não a data) pra não encher o saco. */
  (function lembreteRelatorio() {
    try {
      if (location.protocol.indexOf("http") !== 0) return;
      const anterior = addMonths(today().slice(0, 7), -1);
      /* só faz sentido se houver o que contar no mês que fechou */
      if (!Store.txOfMonth(anterior).length) return;
      if (localStorage.getItem("fin_rel_ofertado") === anterior) return;
      localStorage.setItem("fin_rel_ofertado", anterior);
      setTimeout(() => {
        /* trava na frente? sheet aberto? então deixa pra próxima abertura */
        if (document.getElementById("lock")) return;
        if ($("#modal-root").innerHTML) return;
        openSheet(
          '<h2>📅 Fechou ' + esc(monthLabel(anterior)) + "</h2>" +
            '<p style="color:var(--ink-2);font-size:14.5px;line-height:1.5;margin:0 0 16px">' +
            "Que tal guardar o mês? Sai o <b>relatório em PDF</b> (resumo: " +
            "entradas, saídas, saldo, caixa e maior gasto) e o <b>backup .json</b> " +
            "— o mesmo arquivo de ⚙️ Ajustes → 📥 Exportar, só que com o nome do mês.</p>" +
            '<div class="form-actions dupla">' +
            '<button class="btn" data-act="pdf-mes" data-mes="' + anterior + '">' +
            "📄 PDF do mês</button>" +
            '<button class="btn ghost" data-act="backup-mes" data-mes="' + anterior + '">' +
            "📥 Backup .json</button></div>" +
            '<div class="form-actions">' +
            '<button class="btn ghost" data-act="close-modal">Agora não</button>' +
            "</div>"
        );
      }, 7000);
    } catch (e) {}
  })();

    /* ---------------- bloqueio: inicia travado + trava ao voltar pro app ---------------- */
    if (Store.pinAtivo()) mostrarLock();

    /* nuvem: puxa o que está salvo na conta (e oferece o import no 1º acesso) */
    primeiraVez();
    /* v1.17.0: puxa os vínculos do cartão compartilhado (aceitei/convidei
       em outro aparelho → aparece aqui ao abrir) */
    Store.par.puxar().catch(function () {});
  } /* fim iniciarApp() */

  /* sessão caiu no meio do uso → volta para a tela de login avisando se
     ficou algo pendente (v1.11.1: nada some, fica salvo no aparelho) */
  Store.auth.onExpired(() => {
    try {
      closeSheet();
    } catch (e) {}
    const n = Store.auth.pendentes();
    mostrarLogin(
      n > 0
        ? "Sua sessão expirou — entre de novo para enviar " + n + " " +
          (n > 1
            ? "alterações que estão guardadas"
            : "alteração que está guardada") +
          " neste aparelho"
        : "Sua sessão expirou — entre de novo"
    );
  });

  /* v1.11.1 — outro aparelho mandou coisa nova enquanto este tinha
     alterações pendentes: em vez de apagar em silêncio, pergunta */
  Store.auth.onConflict((info) => {
    try {
      if (document.getElementById("lock")) return;   /* travado: espera */
      if ($("#modal-root").innerHTML) return;        /* sheet aberto: espera */
      const n = Store.auth.pendentes();
      /* v1.24.1: dois motivos possíveis — alterações pendentes OU a nuvem
         ter MENOS lançamentos (outro aparelho enviou cópia mais antiga) */
      const menos = info && info.menos;
      const motivo = menos
        ? "A <b>nuvem tem " +
          info.nuvem +
          " lançamentos</b> e este aparelho tem <b>" +
          info.local +
          "</b> — parece que <b>outro aparelho enviou uma cópia mais antiga</b>." +
          (n
            ? " Aqui também há <b>" + n + " alteração(ões) não enviada(s)</b>."
            : "")
        : "Este aparelho tem <b>" +
          n +
          " " +
          (n > 1 ? "alterações" : "alteração") +
          "</b> que ainda não tinha enviado, e a nuvem mudou depois — " +
          "provavelmente outro aparelho ou computador.";
      openSheet(
        '<h2>🔄 Duas versões dos dados</h2>' +
          '<p style="color:var(--ink-2);font-size:14.5px;line-height:1.5;margin:0 0 16px">' +
          motivo +
          " <b>O que fica?</b> (se escolher baixar, o que está aqui fica guardado — dá para recuperar em " +
          "⚙️ Ajustes → 🕐 Cópias de segurança → 🔍 Conferir)</p>" +
          '<div class="form-actions">' +
          '<button class="btn" data-act="conflito-enviar">' +
          "📤 Manter o que está aqui e enviar</button></div>" +
          '<div class="form-actions">' +
          '<button class="btn ghost" data-act="conflito-baixar">' +
          "📥 Baixar da nuvem (o que está aqui fica guardado)</button></div>"
      );
    } catch (e) {}
  });

  /* veio do Google com os tokens? limpa a URL. Sem conta: tela de login.
     r pode ser: true (normal) · "recovery" (link da recuperação) ·
     "expirado"/"erro" (link vencido) · false (nada na URL) */
  Store.auth.consumeRedirect()
    .then((r) => {
      const aviso =
        r === "expirado"
          ? "⏰ O link de recuperação expirou — peça outro"
          : r === "erro"
          ? "⚠️ Não deu pra usar esse link — peça outro"
          : null;
      const logado = !!Store.auth.session();
      if (logado) iniciarApp();
      else mostrarLogin(aviso || undefined);
      if (aviso && logado) toast(aviso);
      /* link da recuperação aceito: hora de escolher a senha nova */
      if (r === "recovery") setTimeout(novaSenhaSheet, 350);
    })
    .catch((e) => {
      console.error("Login Google:", e);
      if (Store.auth.session()) iniciarApp();
      else
        mostrarLogin(
          "Não foi possível entrar com o Google — tente de novo"
        );
    });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      ultimaSaida = Date.now();
    } else {
      /* v1.17.0: voltou para o app → vê se a outra pessoa aceitou o convite */
      if (Store.auth && Store.auth.session())
        Store.par.puxar().catch(function () {});
      if (ultimaSaida && Date.now() - ultimaSaida > 60000) {
        mostrarLock();
        ultimaSaida = 0;
      }
    }
  });

  /* teclado físico no PIN (quando o bloqueio está aberto) */
  document.addEventListener("keydown", (e) => {
    if (!document.getElementById("lock")) return;
    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      pinDigite(e.key);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      pinApaga();
    }
  });

  /* v1.11.1 — pede ao navegador armazenamento PERMANENTE: ele não pode
     "liberar espaço" e apagar seus dados sem você pedir */
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch (e) {}

  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    navigator.serviceWorker
      .register("sw.js")
      .then(function (reg) {
        /* força checagem de versão para não ficar preso no cache antigo */
        reg.update();
        /* compara a versão publicada com a que está rodando */
        remoteVersion().then(function (v) {
          if (v && v !== APP_VERSION) showUpdateBar(v);
        });
      })
      .catch(function () {});
  } else {
    /* modo local (file://) — mostra a versão uma vez por sessão */
    console.info("Finanças v" + APP_VERSION + " (" + BUILD_DATE + ")");
  }
})();
