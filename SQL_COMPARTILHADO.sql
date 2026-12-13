-- =====================================================================
-- v1.17.0 — CARTÃO COMPARTILHADO (vínculo entre duas contas)
--
-- COMO USAR: Supabase → projeto → SQL Editor → colar ESTE ARQUIVO
-- inteiro → botão "Run". Roda uma vez só; é seguro rodar de novo.
--
-- O que cria:
--   1. tabela `pares`       → quem está vinculado com quem (+ convite)
--   2. tabela `gastos_par`  → gastos feitos no cartão compartilhado
--   3. regras RLS           → cada conta lê/grava SÓ o que é dela
--   4. trava de segurança   → dono/parceiro não mudam depois de criados
--   5. função `aceitar_convite` → valida o código do lado do banco
-- =====================================================================

-- 1) vínculos ----------------------------------------------------------
create table if not exists public.pares (
  id            uuid primary key default gen_random_uuid(),
  dono          uuid not null,              -- quem TEM o cartão (convida)
  parceiro      uuid,                       -- quem aceita (null = pendente)
  nome_dono     text,                       -- como o parceiro chama o dono
  nome_parceiro text,                       -- como o dono chama o parceiro
  convite       text unique,                -- código de 6 letras (pendente)
  cartao        jsonb,                      -- projeção do cartão (v1.18)
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint pares_par_unico unique (dono, parceiro)
);

-- 2) gastos no cartão compartilhado (v1.18 / v1.19) ---------------------
create table if not exists public.gastos_par (
  id            uuid primary key default gen_random_uuid(),
  par_id        uuid not null references public.pares(id) on delete cascade,
  autor         uuid not null default auth.uid(),
  valor         int not null check (valor > 0),   -- sempre centavos
  data          date not null default current_date,
  nota          text,
  status        text not null default 'open' check (status in ('open','paid')),
  pago_em       date,
  removido_em   timestamptz,                -- deleção propagada (v1.19)
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- 3) segurança (RLS): ninguém enxerga dado alheio, nem com a chave pública
alter table public.pares enable row level security;
alter table public.gastos_par enable row level security;

drop policy if exists "pares select" on public.pares;
create policy "pares select" on public.pares for select to authenticated
  using (auth.uid() = dono or auth.uid() = parceiro);

drop policy if exists "pares insert" on public.pares;
create policy "pares insert" on public.pares for insert to authenticated
  with check (auth.uid() = dono and parceiro is null);

drop policy if exists "pares update" on public.pares;
create policy "pares update" on public.pares for update to authenticated
  using (auth.uid() = dono or auth.uid() = parceiro)
  with check (auth.uid() = dono or auth.uid() = parceiro);

drop policy if exists "pares delete" on public.pares;
create policy "pares delete" on public.pares for delete to authenticated
  using (auth.uid() = dono or auth.uid() = parceiro);

drop policy if exists "gastos select" on public.gastos_par;
create policy "gastos select" on public.gastos_par for select to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "gastos insert" on public.gastos_par;
create policy "gastos insert" on public.gastos_par for insert to authenticated
  with check (auth.uid() = autor and
              exists (select 1 from public.pares p
                      where p.id = par_id
                        and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "gastos update" on public.gastos_par;
create policy "gastos update" on public.gastos_par for update to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())))
  with check (exists (select 1 from public.pares p
                      where p.id = par_id
                        and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "gastos delete" on public.gastos_par;
create policy "gastos delete" on public.gastos_par for delete to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())));

-- 4) trava: o dono não muda; o parceiro só nasce de null → quem aceita
create or replace function public.pares_trava() returns trigger
language plpgsql as $$
begin
  if new.dono is distinct from old.dono then
    raise exception 'Não dá para trocar o dono do vínculo';
  end if;
  if new.parceiro is distinct from old.parceiro
     and not (old.parceiro is null and new.parceiro = auth.uid()) then
    raise exception 'Só quem tem o código pode aceitar o convite';
  end if;
  new.atualizado_em := now();
  return new;
end;
$$;

drop trigger if exists pares_trava on public.pares;
create trigger pares_trava before update on public.pares
  for each row execute function public.pares_trava();

-- 5) aceitar convite: o código é validado AQUI (banco), não no celular
create or replace function public.aceitar_convite(p_codigo text, p_nome_dono text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.pares%rowtype;
  cod text;
begin
  if auth.uid() is null then
    raise exception 'Faça login para aceitar o convite';
  end if;
  cod := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  if length(cod) < 4 then
    raise exception 'Código inválido';
  end if;
  select * into v from public.pares
   where convite = cod and parceiro is null
   for update;
  if not found then
    raise exception 'Código inválido ou já usado';
  end if;
  if v.dono = auth.uid() then
    raise exception 'Este convite é seu — mande o código para a outra pessoa';
  end if;
  update public.pares
     set parceiro = auth.uid(),
         nome_dono = nullif(trim(coalesce(p_nome_dono, '')), ''),
         convite = null
   where id = v.id
   returning * into v;
  return to_jsonb(v);
end;
$$;

revoke execute on function public.aceitar_convite(text, text) from public, anon;
grant  execute on function public.aceitar_convite(text, text) to authenticated;

-- 6) permissões de tabela (o RLS acima continua filtrando linha a linha)
grant select, insert, update, delete on public.pares to authenticated;
grant select, insert, update, delete on public.gastos_par to authenticated;

-- pronto: as tabelas existem e só vocês dois enxergam os próprios dados.

-- =====================================================================
-- v1.19.0 — ESPPELHO AUTOMÁTICO + CARTÕES MÚLTIPLOS
-- (rodar UMA vez; seguro rodar de novo — é idempotente)
-- =====================================================================
-- cada gasto precisa dizer em QUAL dos cartões compartilhados ele foi feito
-- (é o que desconta do "Disponível" do cartão certo e colore o Terceiros)
alter table public.gastos_par
  add column if not exists cartao_id text;

-- =====================================================================
-- v1.22.0 — CONTA DIVIDIDA AUTOMÁTICA (divisoes_par)
-- (rodar UMA vez; seguro rodar de novo — é idempotente)
-- =====================================================================
-- quando eu divido uma conta com a PESSOA DO VÍNCULO, a metade dela viaja
-- sozinha pro aparelho do outro — sem link, sem QR. A linha mora aqui e
-- cada lado materializa do jeito certo: quem dividiu fica com a cobrança,
-- o outro recebe LANÇAMENTO + dívida, com o selo 🤝 compartilhado.
create table if not exists public.divisoes_par (
  id            uuid primary key default gen_random_uuid(),
  par_id        uuid not null references public.pares(id) on delete cascade,
  autor         uuid not null default auth.uid(),
  valor         int not null check (valor > 0),   -- a metade (centavos)
  data          date not null default current_date,
  nota          text,
  destinatario  text,                -- nome do outro lado (como o autor chama)
  status        text not null default 'open' check (status in ('open','paid')),
  pago_em       date,
  removido_em   timestamptz,         -- exclusão/un-split propagado
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.divisoes_par enable row level security;

drop policy if exists "divisoes select" on public.divisoes_par;
create policy "divisoes select" on public.divisoes_par for select to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "divisoes insert" on public.divisoes_par;
create policy "divisoes insert" on public.divisoes_par for insert to authenticated
  with check (auth.uid() = autor and
              exists (select 1 from public.pares p
                      where p.id = par_id
                        and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "divisoes update" on public.divisoes_par;
create policy "divisoes update" on public.divisoes_par for update to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())))
  with check (exists (select 1 from public.pares p
                      where p.id = par_id
                        and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "divisoes delete" on public.divisoes_par;
create policy "divisoes delete" on public.divisoes_par for delete to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())));

grant select, insert, update, delete on public.divisoes_par to authenticated;

-- pronto: a conta dividida com a pessoa vinculada sincroniza sozinha.

-- =====================================================================
-- v1.23.0 — ABA 🛵 iFood (pedidos de comida dos DOIS lados)
-- (rodar UMA vez; seguro rodar de novo — é idempotente)
-- =====================================================================
-- o pedido nasce como LANÇAMENTO normal (categoria 🛵 iFood) no aparelho
-- de quem criou; esta linha é o que viaja para o outro celular VER,
-- editar e excluir — mesmo padrão de gastos_par / divisoes_par.
create table if not exists public.pedidos_par (
  id            uuid primary key default gen_random_uuid(),
  par_id        uuid not null references public.pares(id) on delete cascade,
  autor         uuid not null default auth.uid(),
  valor         int not null check (valor > 0),   -- centavos
  data          date not null default current_date,
  nota          text,                 -- loja / observação
  card_id       text,                 -- cartão usado (id local de quem criou)
  removido_em   timestamptz,           -- exclusão propagada
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.pedidos_par enable row level security;

drop policy if exists "pedidos select" on public.pedidos_par;
create policy "pedidos select" on public.pedidos_par for select to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "pedidos insert" on public.pedidos_par;
create policy "pedidos insert" on public.pedidos_par for insert to authenticated
  with check (auth.uid() = autor and
              exists (select 1 from public.pares p
                      where p.id = par_id
                        and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "pedidos update" on public.pedidos_par;
create policy "pedidos update" on public.pedidos_par for update to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())))
  with check (exists (select 1 from public.pares p
                      where p.id = par_id
                        and (p.dono = auth.uid() or p.parceiro = auth.uid())));

drop policy if exists "pedidos delete" on public.pedidos_par;
create policy "pedidos delete" on public.pedidos_par for delete to authenticated
  using (exists (select 1 from public.pares p
                 where p.id = par_id
                   and (p.dono = auth.uid() or p.parceiro = auth.uid())));

grant select, insert, update, delete on public.pedidos_par to authenticated;

-- pronto: o pedido feito num celular aparece no outro.

-- =====================================================================
-- v1.26.0 — PEDIDO DIVIDIDO (quem cria leva o valor cheio, o outro a metade)
-- (rodar UMA vez; seguro rodar de novo — é idempotente)
-- =====================================================================
-- `dividido` nasce TRUE: os pedidos já existentes viram divididos
-- sozinhos e o aparelho do outro lado ajusta para metade na primeira
-- sincronização. `dividido_com` guarda o nome de quem divide (a pessoa
-- do vínculo vem pré-marcada no formulário).
alter table public.pedidos_par
  add column if not exists dividido boolean not null default true,
  add column if not exists dividido_com text;

-- pronto: dividido com rotulo, sem digitar nada.

-- =====================================================================
-- v1.29.0 — PAGAMENTO PARCIAL (divisoes_par.recebido)
-- (rodar UMA vez; seguro rodar de novo — é idempotente)
-- =====================================================================
-- um terceiro que não paga o valor total: o "quanto já entrou" viaja
-- junto com a dívida para os dois aparelhos verem o mesmo "falta R$ X".
-- fica só o TOTAL por aqui; o histórico de cada pagamento fica no
-- aparelho que registrou.
alter table public.divisoes_par
  add column if not exists recebido int not null default 0;  -- centavos já pagos

-- pronto: parcial sincroniza, e a dívida só fecha quando o total entra.
