-- Exclusão da conta pela própria pessoa (LGPD, art. 18): apaga a conta da nuvem e os dados dela.
--
-- - Os workspaces em que a pessoa é o único membro são apagados, e as categorias, os
--   bancos e as transações deles vão junto (estão ligados por "on delete cascade").
-- - Num workspace com outras pessoas (o plano Família, no futuro), só a participação dela
--   sai: os dados continuam para os outros membros.
-- - Por último, a conta (auth.users). As sessões dela deixam de valer.
--
-- Esta é a única exclusão de verdade na nuvem; no resto, excluir é marcar deleted_at.
-- As cópias de segurança diárias que ainda tiverem os dados somem em até 30 dias.
--
-- Aplicar à mão no SQL Editor do Supabase (veja supabase/README.md).

create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Faça login para excluir a conta.' using errcode = '28000';
  end if;

  delete from public.workspaces w
  where exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id = v_user)
    and not exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> v_user);

  -- A participação nos workspaces compartilhados sai junto com a conta (on delete cascade).
  delete from auth.users where id = v_user;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
