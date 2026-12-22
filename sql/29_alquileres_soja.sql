-- 29_alquileres_soja.sql — Alquileres en quintales de soja (campos familiares) + descuentos/ajustes por cuota
-- Correr en Supabase → SQL Editor (pegar ESTE archivo .sql). Es seguro correrlo más de una vez.
-- No borra ni cambia datos: solo agrega columnas, una tabla nueva y amplía la precisión de "kg" de las cuotas.

-- ── 1) Índices: ahora hay más de una serie (novillo MAG, soja Rosario por semana, soja Rosario por mes) ──
alter table public.alquiler_indices add column if not exists serie         text not null default 'novillo_mag';
alter table public.alquiler_indices add column if not exists unidad        text not null default '$/kg';  -- unidad de "promedio": '$/kg' o '$/qq'
alter table public.alquiler_indices add column if not exists periodo_desde date;                           -- rango de la captura (Granar)
alter table public.alquiler_indices add column if not exists periodo_hasta date;
alter table public.alquiler_indices add column if not exists valor_origen  numeric(16,4);                  -- valor tal cual figura en la fuente (ej. 551788.89 $/tn)
alter table public.alquiler_indices add column if not exists unidad_origen text;                           -- '$/tn'

-- Antes el mes era único; ahora es único por serie
alter table public.alquiler_indices drop constraint if exists alquiler_indices_mes_key;
create unique index if not exists uq_alquiler_indices_serie_mes on public.alquiler_indices (serie, mes);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'alquiler_indices_serie_chk') then
    alter table public.alquiler_indices
      add constraint alquiler_indices_serie_chk
      check (serie in ('novillo_mag','soja_semana','soja_mes'));
  end if;
end $$;

-- ── 2) Contratos: serie de índice y desglose de hectáreas ──
alter table public.alquiler_contratos add column if not exists serie_indice   text not null default 'novillo_mag';
alter table public.alquiler_contratos add column if not exists has_totales    numeric;   -- hectáreas totales del campo (ej. 535)
alter table public.alquiler_contratos add column if not exists has_monte      numeric;   -- no productivas: monte (ej. 23,5)
alter table public.alquiler_contratos add column if not exists has_canal_bajo numeric;   -- no productivas: canal / bajo (ej. 19)
alter table public.alquiler_contratos add column if not exists fraccion_num   integer;   -- parte del campo indiviso: numerador (ej. 1)
alter table public.alquiler_contratos add column if not exists fraccion_den   integer;   -- denominador (ej. 15 → 1/15)

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'alquiler_contratos_serie_chk') then
    alter table public.alquiler_contratos
      add constraint alquiler_contratos_serie_chk
      check (serie_indice in ('novillo_mag','soja_semana','soja_mes'));
  end if;
end $$;

-- ── 3) Cuotas: la cantidad (kg o qq) admite 4 decimales (123,125 qq no puede redondearse a 123,13) ──
alter table public.alquiler_cuotas alter column kg type numeric(14,4);

-- ── 4) Descuentos (restan) y ajustes a favor (suman) de cada cuota ──
create table if not exists public.alquiler_ajustes (
  id              uuid primary key default gen_random_uuid(),
  cuota_id        uuid not null references public.alquiler_cuotas(id) on delete cascade,
  tipo            text not null check (tipo in ('descuento','ajuste_favor')),
  concepto        text not null,                       -- 'Impuesto inmobiliario rural 2026 · partida X', etc.
  monto           numeric(16,2) not null check (monto >= 0),
  fecha           date,
  comprobante_url text,
  observaciones   text,
  creado_por      text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_alquiler_ajustes_cuota on public.alquiler_ajustes (cuota_id);

select bloquear_tabla('alquiler_ajustes', 'admin');

notify pgrst, 'reload schema';

-- ── Verificación (muestra el resultado de esta última consulta) ──
select
  (select count(*) from information_schema.columns where table_name = 'alquiler_indices'
     and column_name in ('serie','unidad','periodo_desde','periodo_hasta','valor_origen','unidad_origen')) as indices_cols_6,
  (select count(*) from information_schema.columns where table_name = 'alquiler_contratos'
     and column_name in ('serie_indice','has_totales','has_monte','has_canal_bajo','fraccion_num','fraccion_den')) as contratos_cols_6,
  (select numeric_scale from information_schema.columns where table_name = 'alquiler_cuotas' and column_name = 'kg') as kg_decimales_4,
  (select count(*) from pg_indexes where indexname = 'uq_alquiler_indices_serie_mes') as indice_unico_1,
  (select relrowsecurity from pg_class
      where relname = 'alquiler_ajustes' and relnamespace = 'public'::regnamespace) as ajustes_rls_true;
