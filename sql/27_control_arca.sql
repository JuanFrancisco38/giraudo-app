-- 27_control_arca.sql — Control de comprobantes contra ARCA (Mis Comprobantes Recibidos)
-- Correr en Supabase → SQL Editor. Es seguro correrlo más de una vez.
-- Solo crea tablas nuevas: no toca facturas recibidas (boletas) ni nada de lo cargado.

-- ── 1) "No corresponde": comprobantes de ARCA que se decidió no cargar ──────
create table if not exists arca_ignorados (
  id            uuid primary key default gen_random_uuid(),
  firma         text not null check (firma in ('Francisco J. Giraudo','Giraudo SH')),
  cuit_emisor   text not null,                 -- solo dígitos: '30533440300'
  tipo_cbte     text not null,                 -- código ARCA: '1','11','81'...
  punto_venta   integer not null,
  numero        bigint not null,
  motivo        text,                          -- 'Consumo personal', 'Lo carga el contador', etc.
  fecha         date,
  total         numeric,
  denominacion  text,
  creado_por    text,
  created_at    timestamptz not null default now(),
  unique (firma, cuit_emisor, tipo_cbte, punto_venta, numero)
);

-- ── 2) Respaldo: cada control que se guarda (qué se comparó y qué dio) ──────
create table if not exists arca_controles (
  id                    uuid primary key default gen_random_uuid(),
  firma                 text not null check (firma in ('Francisco J. Giraudo','Giraudo SH')),
  periodo_desde         date,
  periodo_hasta         date,
  archivo_nombre        text,
  cant_arca             integer not null default 0,
  cant_cargadas         integer not null default 0,
  cant_faltan           integer not null default 0,
  cant_importe_distinto integer not null default 0,
  cant_no_en_arca       integer not null default 0,
  cant_ignoradas        integer not null default 0,
  detalle               jsonb,                 -- lista de comprobantes con su estado, tal cual se vio
  creado_por            text,
  created_at            timestamptz not null default now()
);

create index if not exists idx_arca_controles_firma_periodo on arca_controles (firma, periodo_desde desc);

-- ── 3) PERMISOS: solo administración (Juan y Francisco) ─────────────────────
select bloquear_tabla('arca_ignorados', 'admin');
select bloquear_tabla('arca_controles', 'admin');

notify pgrst, 'reload schema';

-- ── 4) VERIFICACIÓN (tiene que dar 2 filas: una por tabla, con RLS activado) ─
select c.relname as tabla, c.relrowsecurity as rls_activo
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('arca_ignorados','arca_controles')
order by 1;
