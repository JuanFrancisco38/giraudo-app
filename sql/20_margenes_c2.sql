-- ── C2-1: Fase C2 de márgenes — base plurianual ──────────────────────────────
-- Idempotente: correr en Supabase → SQL Editor.
-- Después de correr: verificar con
--   select column_name from information_schema.columns
--   where table_name='lote_ciclos' and column_name='implantacion_manual_ars';

-- 1. Campo de implantación manual en el ciclo (opcional; null = sin dato)
alter table lote_ciclos
  add column if not exists implantacion_manual_ars numeric;

-- 2. Campo plurianual (si no existe todavía)
alter table lote_ciclos
  add column if not exists plurianual boolean not null default false;

-- 3. Campo vida_util_campanias (null = pastura permanente, sin prorrateo)
alter table lote_ciclos
  add column if not exists vida_util_campanias integer;

-- 4. Campo campaña de implantación (inicio del ciclo)
alter table lote_ciclos
  add column if not exists campania_implantacion text;

-- ── RLS ───────────────────────────────────────────────────────────────────────
-- lote_ciclos ya tiene RLS habilitado (sql/16_margenes.sql).
-- No hay tablas nuevas en C2-1; los nuevos campos caen bajo la política existente.

-- ── Verificación rápida ───────────────────────────────────────────────────────
select
  column_name,
  data_type,
  is_nullable
from information_schema.columns
where table_name = 'lote_ciclos'
  and column_name in (
    'plurianual','vida_util_campanias','campania_implantacion','implantacion_manual_ars'
  )
order by column_name;
