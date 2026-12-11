-- =============================================================================
-- 16_margenes.sql  —  Márgenes brutos por lote
-- Idempotente. Ejecutar en Supabase → SQL Editor.
-- =============================================================================

-- ── lote_ciclos ──────────────────────────────────────────────────────────────
create table if not exists lote_ciclos (
  id                    uuid primary key default gen_random_uuid(),
  lote_id               uuid references lotes(id),
  cultivo               text not null,
  campania              text not null,
  fecha_inicio          date,
  fecha_fin             date,
  hectareas             numeric,
  hectareas_ganaderia   numeric default 0,
  uso                   text default 'agricola',
  plurianual            boolean default false,
  vida_util_campanias   int,
  campania_implantacion text,
  ocupacion_desde       date,
  ocupacion_hasta       date,
  estado                text default 'abierto',
  observaciones         text,
  created_at            timestamptz default now()
);

-- ── margenes_lote ─────────────────────────────────────────────────────────────
create table if not exists margenes_lote (
  id           uuid primary key default gen_random_uuid(),
  ciclo_id     uuid references lote_ciclos(id) on delete cascade,
  campania     text not null,
  base_labores text default 'real',
  estado       text default 'borrador',
  cerrado_at   timestamptz,
  es_estimado  boolean default false,
  tc_usd       numeric,
  ingreso_ars  numeric,
  ingreso_usd  numeric,
  costo_ars    numeric,
  costo_usd    numeric,
  margen_ars   numeric,
  margen_usd   numeric,
  margen_ha_ars numeric,
  margen_ha_usd numeric,
  unique (ciclo_id, campania)
);

-- ── margen_lineas ─────────────────────────────────────────────────────────────
create table if not exists margen_lineas (
  id              uuid primary key default gen_random_uuid(),
  margen_id       uuid references margenes_lote(id) on delete cascade,
  tipo            text,
  rubro           text,
  concepto        text,
  origen          text default 'auto',
  cantidad        numeric,
  unidad          text,
  precio_unitario numeric,
  monto_ars_calc  numeric,
  monto_usd_calc  numeric,
  monto_ars       numeric,
  monto_usd       numeric,
  ajustada        boolean default false,
  excluida        boolean default false,
  nota            text,
  orden           int
);

-- ── margen_precios ────────────────────────────────────────────────────────────
create table if not exists margen_precios (
  id           uuid primary key default gen_random_uuid(),
  campania     text,
  producto     text,
  tipo         text,
  precio       numeric,
  unidad       text,
  observaciones text,
  unique (campania, producto, tipo)
);

-- ── margen_carne ──────────────────────────────────────────────────────────────
create table if not exists margen_carne (
  id               uuid primary key default gen_random_uuid(),
  ciclo_id         uuid references lote_ciclos(id) on delete cascade,
  campania         text,
  hectareas        numeric,
  kg_producidos    numeric,
  fecha_desde      date,
  fecha_hasta      date,
  origen           text default 'manual',
  nota             text,
  unique (ciclo_id, campania, fecha_desde)
);

-- ── margen_alquiler_campo ─────────────────────────────────────────────────────
create table if not exists margen_alquiler_campo (
  id               uuid primary key default gen_random_uuid(),
  campo            text,
  campania         text,
  monto_total_ars  numeric,
  hectareas_base   numeric,
  nota             text,
  unique (campo, campania)
);

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table lote_ciclos            enable row level security;
alter table margenes_lote          enable row level security;
alter table margen_lineas          enable row level security;
alter table margen_precios         enable row level security;
alter table margen_carne           enable row level security;
alter table margen_alquiler_campo  enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where tablename='lote_ciclos' and policyname='public_all') then
    create policy "public_all" on lote_ciclos for all using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='margenes_lote' and policyname='public_all') then
    create policy "public_all" on margenes_lote for all using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='margen_lineas' and policyname='public_all') then
    create policy "public_all" on margen_lineas for all using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='margen_precios' and policyname='public_all') then
    create policy "public_all" on margen_precios for all using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='margen_carne' and policyname='public_all') then
    create policy "public_all" on margen_carne for all using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename='margen_alquiler_campo' and policyname='public_all') then
    create policy "public_all" on margen_alquiler_campo for all using (true) with check (true);
  end if;
end $$;

select bloquear_tabla('lote_ciclos',           'admin');
select bloquear_tabla('margenes_lote',          'admin');
select bloquear_tabla('margen_lineas',          'admin');
select bloquear_tabla('margen_precios',         'admin');
select bloquear_tabla('margen_carne',           'admin');
select bloquear_tabla('margen_alquiler_campo',  'admin');
