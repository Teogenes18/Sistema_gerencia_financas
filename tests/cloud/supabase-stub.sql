-- O que o Supabase já tem pronto em todo projeto e as migrações usam: os papéis
-- (anon, authenticated, service_role), o schema auth com auth.users e auth.uid(),
-- e a permissão total que ele dá a anon e authenticated nas tabelas novas.
-- Só para os testes (tests/cloud): no Supabase, isto já existe.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (id uuid primary key, email text unique);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
