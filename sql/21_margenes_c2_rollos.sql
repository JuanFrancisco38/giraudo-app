-- =============================================================================
-- 21_margenes_c2_rollos.sql  —  Rollos y pastaje para márgenes (C2-2)
-- Idempotente. Ejecutar en Supabase → SQL Editor.
-- =============================================================================

-- ── margen_rollos ─────────────────────────────────────────────────────────────
-- Ventas de rollos por ciclo/campaña (hechos = trabajos de enrollado, no se guarda aquí)
create table if not exists margen_rollos (
  id          uuid primary key default gen_random_uuid(),
  ciclo_id    uuid not null references lote_ciclos(id) on delete cascade,
  campania    text not null,
  fecha       date,
  cantidad    numeric not null check (cantidad > 0),
  precio      numeric,          -- precio por rollo (en la moneda indicada)
  moneda      text not null default 'USD' check (moneda in ('ARS','USD')),
  comprador   text,
  nota        text,
  created_at  timestamptz not null default now()
);

-- ── alquiler_contrato_lotes ───────────────────────────────────────────────────
-- Vincula contratos de alquiler (sentido 'cobra') con lotes concretos.
-- Permite distribuir el ingreso de pastaje entre los lotes de un mismo contrato.
create table if not exists alquiler_contrato_lotes (
  id          uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references alquiler_contratos(id) on delete cascade,
  lote_id     uuid not null references lotes(id) on delete cascade,
  unique (contrato_id, lote_id)
);

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table margen_rollos            enable row level security;
alter table alquiler_contrato_lotes  enable row level security;

do $$ begin
  if not exists (
    select 1 from pg_policies
    where tablename = 'margen_rollos' and policyname = 'public_all'
  ) then
    create policy "public_all" on margen_rollos for all using (true) with check (true);
  end if;
  if not exists (
    select 1 from pg_policies
    where tablename = 'alquiler_contrato_lotes' and policyname = 'public_all'
  ) then
    create policy "public_all" on alquiler_contrato_lotes for all using (true) with check (true);
  end if;
end $$;

select bloquear_tabla('margen_rollos',           'admin');
select bloquear_tabla('alquiler_contrato_lotes', 'admin');

-- ── PostgREST: recargar esquema ───────────────────────────────────────────────
notify pgrst, 'reload schema';

-- ── Verificación ─────────────────────────────────────────────────────────────
select
  table_name,
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_name in ('margen_rollos', 'alquiler_contrato_lotes')
  and table_schema = 'public'
order by table_name, ordinal_position;
-- Esperado: margen_rollos (id,ciclo_id,campania,fecha,cantidad,precio,moneda,comprador,nota,created_at)
--           alquiler_contrato_lotes (id,contrato_id,lote_id)
