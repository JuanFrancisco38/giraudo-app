-- 30_extractos_bancarios.sql — Extractos bancarios: solo guardar el documento y poder descargarlo
-- Correr en Supabase → SQL Editor. Es seguro correrlo más de una vez.
-- Solo crea tablas nuevas: no toca nada de lo cargado.

-- ── 1) Cuentas bancarias (cada una dice cada cuántos meses emite extracto) ──
create table if not exists cuentas_bancarias (
  id                 uuid primary key default gen_random_uuid(),
  banco              text not null,
  descripcion        text,                         -- 'Cta. Cte. pesos', 'Caja de ahorro USD'...
  titular            text not null default 'Giraudo SH'
                     check (titular in ('Giraudo SH','Francisco J. Giraudo','Otro')),
  ultimos_digitos    text,                         -- opcional, para distinguir cuentas del mismo banco
  meses_por_extracto smallint not null default 1
                     check (meses_por_extracto in (1,2,3,6,12)),
  mes_inicio         smallint not null default 1
                     check (mes_inicio between 1 and 12),   -- mes en que arranca un período (1 = enero)
  activa             boolean not null default true,
  observaciones      text,
  creado_por         text,
  created_at         timestamptz not null default now()
);

-- ── 2) Extractos: un archivo por cuenta y período ───────────────────────────
create table if not exists extractos_bancarios (
  id             uuid primary key default gen_random_uuid(),
  cuenta_id      uuid not null references cuentas_bancarias(id) on delete restrict,
  periodo_desde  date not null,                    -- siempre día 1 del primer mes del período
  periodo_hasta  date not null,                    -- último día del último mes del período
  archivo_url    text not null,
  nombre_archivo text,                             -- nombre original del archivo subido
  observaciones  text,
  subido_por     text,
  created_at     timestamptz not null default now(),
  check (periodo_hasta >= periodo_desde),
  unique (cuenta_id, periodo_desde)
);

create index if not exists idx_extractos_cuenta_periodo on extractos_bancarios (cuenta_id, periodo_desde desc);
create index if not exists idx_extractos_hasta on extractos_bancarios (periodo_hasta);

-- ── 3) Permisos: solo admin, como el resto de Contabilidad ──────────────────
select bloquear_tabla('cuentas_bancarias','admin');
select bloquear_tabla('extractos_bancarios','admin');

notify pgrst, 'reload schema';

-- ── 4) Verificación: tiene que dar 2 tablas, 2 con RLS y 0 filas ────────────
select
  (select count(*) from information_schema.tables
     where table_schema = 'public' and table_name in ('cuentas_bancarias','extractos_bancarios')) as tablas,
  (select count(*) from pg_tables
     where schemaname = 'public' and tablename in ('cuentas_bancarias','extractos_bancarios') and rowsecurity) as con_rls,
  (select count(*) from cuentas_bancarias) as cuentas,
  (select count(*) from extractos_bancarios) as extractos;
