-- =============================================================================
-- Gerenciador de Finanças: banco na nuvem (Supabase / PostgreSQL 15+)
--
-- A nuvem guarda uma cópia dos dados de cada workspace para sincronizar os
-- aparelhos (desktop, celular e web). Cada aparelho continua com o próprio banco
-- e funciona sem internet; a nuvem só recebe e repassa as alterações.
--
-- Como funciona (detalhes em supabase/README.md):
-- - Cada gravação ganha uma versão (version, por registro) e um número de ordem
--   global (server_seq). Os aparelhos recebem "o que mudou desde o número X".
-- - Os aparelhos enviam alterações por sync_push e recebem por sync_pull.
-- - Cada pessoa só lê e grava nos workspaces de que é membro (Row Level Security).
-- - Nada é apagado de verdade: excluir preenche deleted_at, e isso não se desfaz.
--
-- Não altere este arquivo depois de aplicado no Supabase: crie outra migração.
-- =============================================================================

create schema if not exists private;

-- Número de ordem das alterações (cursor do sync_pull).
create sequence public.sync_seq as bigint;

-- -----------------------------------------------------------------------------
-- Workspaces e membros
-- -----------------------------------------------------------------------------

create table public.workspaces (
  id uuid primary key,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- owner e editor alteram; viewer só lê.
  role text not null check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create index workspace_members_user on public.workspace_members (user_id);

-- -----------------------------------------------------------------------------
-- Dados sincronizados. Os IDs (UUID) vêm dos aparelhos. created_at, updated_at e
-- deleted_at também: são os horários em que a pessoa fez a alteração.
-- -----------------------------------------------------------------------------

create table public.categories (
  id uuid primary key,
  -- null = uma das 8 categorias padrão, iguais em todos os aparelhos e fixas.
  workspace_id uuid references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  legacy_id integer unique,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  version bigint not null,
  server_seq bigint not null,
  updated_by uuid
);

create table public.banks (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 255),
  balance_cents bigint not null,
  is_active boolean not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  version bigint not null,
  server_seq bigint not null,
  updated_by uuid
);

create table public.transactions (
  id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  transaction_type text not null check (transaction_type in ('receita', 'despesa')),
  amount_cents bigint not null check (amount_cents > 0),
  occurred_on date not null,
  description text not null check (char_length(btrim(description)) between 1 and 255),
  category_id uuid not null references public.categories (id),
  bank_id uuid references public.banks (id),
  -- 1 = efetuada, 0 = pendente
  status smallint not null check (status in (0, 1)),
  -- Quem lançou (conta da nuvem).
  created_by uuid,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  version bigint not null,
  server_seq bigint not null,
  updated_by uuid
);

create index categories_sync on public.categories (workspace_id, server_seq);
create index banks_sync on public.banks (workspace_id, server_seq);
create index transactions_sync on public.transactions (workspace_id, server_seq);

-- As 8 categorias padrão, com os mesmos UUIDs dos aparelhos
-- (src/server/database/migrations/0005-uuid-e-exclusao-logica.js).
insert into public.categories (id, workspace_id, name, legacy_id, created_at, updated_at, version, server_seq) values
  ('87c56339-51ca-43c7-a7b3-beb6d4e127b7', null, 'Salário', 1, now(), now(), 1, 0),
  ('97665c61-5ddf-4f5d-a9e9-e6b040f2ecef', null, 'Conta', 2, now(), now(), 1, 0),
  ('cb64ec7d-51fc-4204-b1bd-1fc0312f4103', null, 'Alimentação', 3, now(), now(), 1, 0),
  ('8b46b9a3-6a85-4d8e-9bf8-2d3bed5777ba', null, 'Saúde', 4, now(), now(), 1, 0),
  ('b4ca6d66-0815-4229-be11-a82a5fa35a4b', null, 'Transporte', 5, now(), now(), 1, 0),
  ('f308b1e5-26af-4441-9a95-54adec62580f', null, 'Lazer', 6, now(), now(), 1, 0),
  ('360afbe6-9856-4657-be0e-c10b5879005d', null, 'Aluguel', 7, now(), now(), 1, 0),
  ('31ad2723-a1f1-49d6-8774-b162291fdcdb', null, 'Investimento', 8, now(), now(), 1, 0);

-- -----------------------------------------------------------------------------
-- Funções auxiliares (schema private: não ficam expostas pela API)
-- -----------------------------------------------------------------------------

-- A pessoa conectada é membro do workspace? (security definer: lê workspace_members
-- sem depender das próprias regras de acesso dessa tabela.)
create function private.is_member(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = auth.uid()
  );
$$;

-- A pessoa conectada pode alterar os dados do workspace (dona ou editora)?
create function private.can_write(p_workspace uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = auth.uid() and m.role in ('owner', 'editor')
  );
$$;

-- Carimbo de toda gravação nos dados sincronizados.
create function private.stamp_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id is distinct from old.workspace_id then
      raise exception 'Um registro não pode mudar de workspace.' using errcode = '42501';
    end if;
    if old.deleted_at is not null and new.deleted_at is null then
      raise exception 'Um registro excluído não pode voltar.' using errcode = '42501';
    end if;
    new.version := old.version + 1;
    new.created_at := old.created_at;
  else
    new.version := 1;
  end if;

  -- Gravações do mesmo workspace pegam o número de ordem uma de cada vez (a trava
  -- dura até o fim da transação). Assim, um número menor nunca aparece depois de
  -- um maior, e um aparelho que já recebeu até o número X não perde nada.
  if new.workspace_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 0));
  end if;
  new.server_seq := nextval('public.sync_seq');
  new.updated_by := auth.uid();

  -- Relógio do aparelho adiantado não pode "ganhar" todos os conflitos.
  if new.updated_at is null or new.updated_at > now() + interval '5 minutes' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- Uma transação só usa categoria padrão ou do próprio workspace, e banco do próprio workspace.
create function private.check_transaction_references() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from public.categories c
    where c.id = new.category_id and (c.workspace_id is null or c.workspace_id = new.workspace_id)
  ) then
    raise exception 'Categoria não encontrada neste workspace.' using errcode = '23503';
  end if;
  if new.bank_id is not null and not exists (
    select 1 from public.banks b where b.id = new.bank_id and b.workspace_id = new.workspace_id
  ) then
    raise exception 'Banco não encontrado neste workspace.' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger categories_stamp before insert or update on public.categories
  for each row execute function private.stamp_change();
create trigger banks_stamp before insert or update on public.banks
  for each row execute function private.stamp_change();
create trigger transactions_stamp before insert or update on public.transactions
  for each row execute function private.stamp_change();
create trigger transactions_references before insert or update on public.transactions
  for each row execute function private.check_transaction_references();

-- -----------------------------------------------------------------------------
-- Regras de acesso (Row Level Security)
-- -----------------------------------------------------------------------------

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.categories enable row level security;
alter table public.banks enable row level security;
alter table public.transactions enable row level security;

create policy "membros veem o workspace" on public.workspaces
  for select to authenticated using (private.is_member(id));

create policy "membros veem os membros" on public.workspace_members
  for select to authenticated using (private.is_member(workspace_id));

create policy "veem as padrão e as do workspace" on public.categories
  for select to authenticated using (workspace_id is null or private.is_member(workspace_id));
create policy "quem edita cria categorias" on public.categories
  for insert to authenticated with check (workspace_id is not null and private.can_write(workspace_id));
create policy "quem edita altera categorias" on public.categories
  for update to authenticated using (private.can_write(workspace_id)) with check (private.can_write(workspace_id));

create policy "membros veem os bancos" on public.banks
  for select to authenticated using (private.is_member(workspace_id));
create policy "quem edita cria bancos" on public.banks
  for insert to authenticated with check (private.can_write(workspace_id));
create policy "quem edita altera bancos" on public.banks
  for update to authenticated using (private.can_write(workspace_id)) with check (private.can_write(workspace_id));

create policy "membros veem as transações" on public.transactions
  for select to authenticated using (private.is_member(workspace_id));
create policy "quem edita cria transações" on public.transactions
  for insert to authenticated with check (private.can_write(workspace_id));
create policy "quem edita altera transações" on public.transactions
  for update to authenticated using (private.can_write(workspace_id)) with check (private.can_write(workspace_id));

-- Permissões: o Supabase dá acesso total às tabelas novas para anon e authenticated.
-- Aqui ficam só as necessárias, e ninguém apaga linhas (excluir = deleted_at).
revoke all on public.workspaces, public.workspace_members, public.categories, public.banks, public.transactions from anon, authenticated;
grant select on public.workspaces, public.workspace_members to authenticated;
grant select, insert, update on public.categories, public.banks, public.transactions to authenticated;
revoke all on sequence public.sync_seq from anon, authenticated;
grant usage on sequence public.sync_seq to authenticated;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon;
grant execute on function private.is_member(uuid), private.can_write(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- API da sincronização (chamada pelos aparelhos)
-- -----------------------------------------------------------------------------

-- Cria o workspace na nuvem com o mesmo ID do aparelho, tendo a pessoa conectada
-- como dona. Chamar de novo é inofensivo; o ID de um workspace alheio é recusado.
create function public.create_workspace(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'Faça login para sincronizar.' using errcode = '28000';
  end if;
  if exists (select 1 from public.workspaces w where w.id = p_id) then
    if private.is_member(p_id) then
      return;
    end if;
    raise exception 'Este workspace pertence a outra conta.' using errcode = '42501';
  end if;
  insert into public.workspaces (id, name) values (p_id, p_name);
  insert into public.workspace_members (workspace_id, user_id, role) values (p_id, auth.uid(), 'owner');
end;
$$;

-- Aplica uma alteração vinda de um aparelho e diz o que aconteceu com ela.
-- Regras (na ordem):
--   1. registro novo: entra;
--   2. registro já excluído na nuvem: recusado (a exclusão vence);
--   3. exclusão: entra sempre;
--   4. o aparelho partiu da versão atual (base_version): entra;
--   5. versão desatualizada: vence a alteração mais recente (updated_at);
--      no empate, fica a da nuvem.
-- Recusada, a resposta traz o registro como está na nuvem, para o aparelho aplicar.
create function private.apply_change(p_table text, p_workspace uuid, p_change jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_id uuid := (p_change ->> 'id')::uuid;
  v_base bigint := coalesce((p_change ->> 'base_version')::bigint, 0);
  v_data jsonb := coalesce(p_change -> 'data', '{}'::jsonb);
  v_updated timestamptz := (p_change ->> 'updated_at')::timestamptz;
  v_created timestamptz := coalesce((p_change ->> 'created_at')::timestamptz, (p_change ->> 'updated_at')::timestamptz);
  v_deleted timestamptz := (p_change ->> 'deleted_at')::timestamptz;
  v_cur record;
  v_found boolean;
  v_action text;
  v_version bigint;
  v_seq bigint;
  v_row jsonb;
begin
  if v_id is null or v_updated is null then
    raise exception 'Alteração sem id ou sem updated_at.' using errcode = '22023';
  end if;

  if p_table = 'categories' then
    select c.workspace_id, c.version, c.updated_at, c.deleted_at into v_cur from public.categories c where c.id = v_id for update;
  elsif p_table = 'banks' then
    select b.workspace_id, b.version, b.updated_at, b.deleted_at into v_cur from public.banks b where b.id = v_id for update;
  elsif p_table = 'transactions' then
    select t.workspace_id, t.version, t.updated_at, t.deleted_at into v_cur from public.transactions t where t.id = v_id for update;
  else
    raise exception 'Tabela desconhecida: %', p_table using errcode = '22023';
  end if;
  v_found := found;

  if not v_found then
    v_action := 'insert';
  elsif v_cur.workspace_id is distinct from p_workspace then
    return jsonb_build_object('table', p_table, 'id', v_id, 'status', 'forbidden');
  elsif v_cur.deleted_at is not null then
    v_action := 'reject';
  elsif v_deleted is not null then
    v_action := 'delete';
  elsif v_cur.version = v_base or v_updated > v_cur.updated_at then
    v_action := 'update';
  else
    v_action := 'reject';
  end if;

  if v_action = 'reject' then
    if p_table = 'categories' then select to_jsonb(c) into v_row from public.categories c where c.id = v_id;
    elsif p_table = 'banks' then select to_jsonb(b) into v_row from public.banks b where b.id = v_id;
    else select to_jsonb(t) into v_row from public.transactions t where t.id = v_id;
    end if;
    return jsonb_build_object(
      'table', p_table, 'id', v_id, 'status', 'rejected',
      'reason', case when v_cur.deleted_at is not null then 'deleted' else 'conflict' end,
      'row', v_row
    );
  end if;

  if p_table = 'categories' then
    if v_action = 'insert' then
      insert into public.categories (id, workspace_id, name, created_at, updated_at, deleted_at)
      values (v_id, p_workspace, v_data ->> 'name', v_created, v_updated, v_deleted)
      returning version, server_seq into v_version, v_seq;
    elsif v_action = 'delete' then
      update public.categories set deleted_at = v_deleted, updated_at = v_updated where id = v_id
      returning version, server_seq into v_version, v_seq;
    else
      update public.categories set name = v_data ->> 'name', updated_at = v_updated where id = v_id
      returning version, server_seq into v_version, v_seq;
    end if;
  elsif p_table = 'banks' then
    if v_action = 'insert' then
      insert into public.banks (id, workspace_id, name, balance_cents, is_active, created_at, updated_at, deleted_at)
      values (v_id, p_workspace, v_data ->> 'name', (v_data ->> 'balance_cents')::bigint, (v_data ->> 'is_active')::boolean,
              v_created, v_updated, v_deleted)
      returning version, server_seq into v_version, v_seq;
    elsif v_action = 'delete' then
      update public.banks set deleted_at = v_deleted, updated_at = v_updated where id = v_id
      returning version, server_seq into v_version, v_seq;
    else
      update public.banks
      set name = v_data ->> 'name', balance_cents = (v_data ->> 'balance_cents')::bigint,
          is_active = (v_data ->> 'is_active')::boolean, updated_at = v_updated
      where id = v_id
      returning version, server_seq into v_version, v_seq;
    end if;
  else
    if v_action = 'insert' then
      insert into public.transactions (id, workspace_id, transaction_type, amount_cents, occurred_on, description,
                                       category_id, bank_id, status, created_by, created_at, updated_at, deleted_at)
      values (v_id, p_workspace, v_data ->> 'transaction_type', (v_data ->> 'amount_cents')::bigint,
              (v_data ->> 'occurred_on')::date, v_data ->> 'description', (v_data ->> 'category_id')::uuid,
              (v_data ->> 'bank_id')::uuid, (v_data ->> 'status')::smallint, auth.uid(), v_created, v_updated, v_deleted)
      returning version, server_seq into v_version, v_seq;
    elsif v_action = 'delete' then
      update public.transactions set deleted_at = v_deleted, updated_at = v_updated where id = v_id
      returning version, server_seq into v_version, v_seq;
    else
      update public.transactions
      set transaction_type = v_data ->> 'transaction_type', amount_cents = (v_data ->> 'amount_cents')::bigint,
          occurred_on = (v_data ->> 'occurred_on')::date, description = v_data ->> 'description',
          category_id = (v_data ->> 'category_id')::uuid, bank_id = (v_data ->> 'bank_id')::uuid,
          status = (v_data ->> 'status')::smallint, updated_at = v_updated
      where id = v_id
      returning version, server_seq into v_version, v_seq;
    end if;
  end if;

  return jsonb_build_object('table', p_table, 'id', v_id, 'status', 'accepted', 'version', v_version, 'server_seq', v_seq);
end;
$$;

-- Recebe um lote de alterações de um aparelho (até 500) e devolve o resultado de
-- cada uma: accepted (com a nova versão), rejected (com o registro da nuvem),
-- forbidden ou invalid (com a mensagem). Uma alteração inválida não impede as
-- outras. As categorias vêm antes dos bancos, e os bancos antes das transações,
-- para que uma transação possa usar uma categoria criada no mesmo lote.
create function public.sync_push(p_workspace uuid, p_changes jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_results jsonb := '[]'::jsonb;
  v_change jsonb;
begin
  if auth.uid() is null then
    raise exception 'Faça login para sincronizar.' using errcode = '28000';
  end if;
  if not private.can_write(p_workspace) then
    raise exception 'Sem permissão para alterar este workspace.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'Envie uma lista com até 500 alterações.' using errcode = '22023';
  end if;

  for v_change in
    select e.value from jsonb_array_elements(p_changes) with ordinality as e(value, n)
    order by case e.value ->> 'table' when 'categories' then 1 when 'banks' then 2 when 'transactions' then 3 else 4 end, e.n
  loop
    begin
      v_results := v_results || jsonb_build_array(private.apply_change(v_change ->> 'table', p_workspace, v_change));
    exception
      when unique_violation or insufficient_privilege then
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'table', v_change ->> 'table', 'id', v_change ->> 'id', 'status', 'forbidden'));
      when others then
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'table', v_change ->> 'table', 'id', v_change ->> 'id', 'status', 'invalid', 'message', sqlerrm));
    end;
  end loop;

  return jsonb_build_object('results', v_results);
end;
$$;

-- Devolve o que mudou no workspace depois do número de ordem p_since, em ordem,
-- inclusive as exclusões. cursor é o número a guardar para a próxima vez;
-- has_more diz se ainda há mais (chame de novo a partir do cursor).
create function public.sync_pull(p_workspace uuid, p_since bigint default 0, p_limit integer default 500) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 500), 1), 1000);
  v_since bigint := coalesce(p_since, 0);
  v_changes jsonb;
  v_cursor bigint;
  v_more boolean;
begin
  if auth.uid() is null then
    raise exception 'Faça login para sincronizar.' using errcode = '28000';
  end if;
  if not private.is_member(p_workspace) then
    raise exception 'Sem acesso a este workspace.' using errcode = '42501';
  end if;

  with changes as (
    select 'categories' as tbl, c.server_seq as seq, to_jsonb(c) as row
      from public.categories c where c.workspace_id = p_workspace and c.server_seq > v_since
    union all
    select 'banks', b.server_seq, to_jsonb(b)
      from public.banks b where b.workspace_id = p_workspace and b.server_seq > v_since
    union all
    select 'transactions', t.server_seq, to_jsonb(t)
      from public.transactions t where t.workspace_id = p_workspace and t.server_seq > v_since
  ),
  page as (
    select tbl, seq, row, row_number() over (order by seq) as n
    from (select * from changes order by seq limit v_limit + 1) limited
  )
  select
    coalesce(jsonb_agg(jsonb_build_object('table', tbl, 'row', row) order by seq) filter (where n <= v_limit), '[]'::jsonb),
    max(seq) filter (where n <= v_limit),
    count(*) > v_limit
  into v_changes, v_cursor, v_more
  from page;

  return jsonb_build_object('changes', v_changes, 'cursor', coalesce(v_cursor, v_since), 'has_more', coalesce(v_more, false));
end;
$$;

revoke all on function public.create_workspace(uuid, text), public.sync_push(uuid, jsonb), public.sync_pull(uuid, bigint, integer) from public, anon;
grant execute on function public.create_workspace(uuid, text), public.sync_push(uuid, jsonb), public.sync_pull(uuid, bigint, integer) to authenticated;
revoke all on function private.apply_change(text, uuid, jsonb) from public, anon;
grant execute on function private.apply_change(text, uuid, jsonb) to authenticated;
