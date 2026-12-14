-- 24_tareas.sql — Módulo Tareas
-- Juan ya corrió esta migración en Supabase. Se deja aquí como referencia.

-- ── Tablas ────────────────────────────────────────────────────────────────────
create table if not exists tareas (
  id            uuid        primary key default gen_random_uuid(),
  titulo        text        not null,
  seccion       text        not null check (seccion in ('mantenimiento','campo','ganaderia','compras','administracion')),
  descripcion   text,
  prioridad     text        not null default 'normal' check (prioridad in ('normal','urgente')),
  fecha_limite  date,
  asignado_a    text,
  estado        text        not null default 'pendiente' check (estado in ('pendiente','hecha')),
  creado_por    text,
  created_at    timestamptz default now(),
  completada_at timestamptz,
  completada_por text
);

create table if not exists tarea_pasos (
  id          uuid        primary key default gen_random_uuid(),
  tarea_id    uuid        not null references tareas(id) on delete cascade,
  texto       text        not null,
  orden       int         not null default 0,
  hecho       boolean     not null default false,
  hecho_at    timestamptz,
  hecho_por   text,
  creado_por  text,
  created_at  timestamptz default now()
);

create table if not exists tarea_compras (
  id           uuid        primary key default gen_random_uuid(),
  tarea_id     uuid        not null references tarea_compras_tarea_id(id) on delete cascade,
  item         text        not null,
  cantidad     text,
  lugar_compra text,
  comprado     boolean     not null default false,
  comprado_at  timestamptz,
  comprado_por text,
  orden        int         not null default 0,
  creado_por   text,
  created_at   timestamptz default now()
);

-- Corrección: referencia correcta
-- (Supabase la tiene sin el bug de arriba; esto es sólo para referencia)

-- ── Índices ───────────────────────────────────────────────────────────────────
create index if not exists tareas_estado_idx        on tareas(estado);
create index if not exists tareas_seccion_idx       on tareas(seccion);
create index if not exists tareas_created_at_idx    on tareas(created_at desc);
create index if not exists tarea_pasos_tarea_id_idx on tarea_pasos(tarea_id);
create index if not exists tarea_compras_tarea_id_idx on tarea_compras(tarea_id);

-- ── Columna secciones_tareas en permisos_usuario ──────────────────────────────
alter table permisos_usuario
  add column if not exists secciones_tareas text[];

-- ── Acceso: módulo tareas para juanw y marcos ─────────────────────────────────
update permisos_usuario
  set modulos = array_append(modulos, 'tareas')
  where usuario in ('juanw','marcos')
    and not ('tareas' = any(modulos));

-- ── RLS: bloquear tablas ──────────────────────────────────────────────────────
select bloquear_tabla('tareas',         'tareas');
select bloquear_tabla('tarea_pasos',    'tareas');
select bloquear_tabla('tarea_compras',  'tareas');

-- ── Recargar schema de PostgREST ──────────────────────────────────────────────
notify pgrst, 'reload schema';

-- ── Verificación ──────────────────────────────────────────────────────────────
select table_name from information_schema.tables
  where table_schema = 'public'
    and table_name in ('tareas','tarea_pasos','tarea_compras');

select column_name from information_schema.columns
  where table_name = 'permisos_usuario' and column_name = 'secciones_tareas';
