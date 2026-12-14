-- 24_tareas.sql — Módulo "Tareas" (operativo del día a día)
-- Correr en Supabase → SQL Editor. Es seguro correrlo más de una vez.

-- ── 1) TAREAS (la "tarjeta") ─────────────────────────────────────────────────
create table if not exists tareas (
  id             uuid primary key default gen_random_uuid(),
  titulo         text not null,
  seccion        text not null
                 check (seccion in ('mantenimiento','campo','ganaderia','compras','administracion')),
  descripcion    text,
  lugar          text,                       -- campo o lugar (texto libre): 'Doña Vica', 'Taller', 'General'
  prioridad      text not null default 'normal' check (prioridad in ('normal','urgente')),
  fecha_limite   date,
  asignado_a     text,                       -- usuario: juan, francisco, marcos, juanw (o null = sin asignar)
  estado         text not null default 'pendiente' check (estado in ('pendiente','hecha')),
  creado_por     text,
  created_at     timestamptz not null default now(),
  completada_at  timestamptz,
  completada_por text
);

-- ── 2) PASOS (el checklist de la tarjeta) ────────────────────────────────────
create table if not exists tarea_pasos (
  id         uuid primary key default gen_random_uuid(),
  tarea_id   uuid not null references tareas(id) on delete cascade,
  texto      text not null,
  hecho      boolean not null default false,
  hecho_at   timestamptz,
  hecho_por  text,
  creado_por text,
  orden      integer not null default 0,
  created_at timestamptz not null default now()
);

-- ── 3) PARA COMPRAR (insumos / repuestos de la tarjeta) ──────────────────────
create table if not exists tarea_compras (
  id           uuid primary key default gen_random_uuid(),
  tarea_id     uuid not null references tareas(id) on delete cascade,
  item         text not null,
  cantidad     text,                         -- texto libre: '2', '5 lts', '1 juego'
  lugar_compra text,                         -- texto libre: 'Ferretería', 'Agronomía', 'Córdoba'
  comprado     boolean not null default false,
  comprado_at  timestamptz,
  comprado_por text,
  creado_por   text,
  orden        integer not null default 0,
  created_at   timestamptz not null default now()
);

-- Por si las tablas ya existían sin 'creado_por' (la app lo guarda al agregar pasos y compras):
alter table tarea_pasos   add column if not exists creado_por text;
alter table tarea_compras add column if not exists creado_por text;

create index if not exists idx_tareas_estado_seccion on tareas (estado, seccion);
create index if not exists idx_tarea_pasos_tarea     on tarea_pasos (tarea_id);
create index if not exists idx_tarea_compras_tarea   on tarea_compras (tarea_id, comprado);

-- ── 4) PERMISOS ──────────────────────────────────────────────────────────────
-- Juan y Francisco son admin (ven todo). Se agrega el módulo 'tareas' a Juan W. y Marcos
-- sin quitarles el que ya tienen (lluvias).
alter table permisos_usuario add column if not exists secciones_tareas text[];
-- secciones_tareas = null  → ve todas las secciones.
-- Ejemplo para limitar a alguien:  update permisos_usuario set secciones_tareas = array['mantenimiento','campo'] where usuario = 'juanw';

update permisos_usuario
   set modulos = array_append(modulos, 'tareas')
 where usuario in ('juanw', 'marcos')
   and not ('tareas' = any(modulos));

-- ── 5) SEGURIDAD (RLS): solo usuarios con módulo 'tareas' (o admin) ─────────
select bloquear_tabla('tareas',         'tareas');
select bloquear_tabla('tarea_pasos',    'tareas');
select bloquear_tabla('tarea_compras',  'tareas');

notify pgrst, 'reload schema';

-- ── 6) VERIFICACIÓN ──────────────────────────────────────────────────────────
-- (a) Tienen que salir las 3 tablas:
select table_name from information_schema.tables
 where table_schema = 'public' and table_name in ('tareas','tarea_pasos','tarea_compras')
 order by table_name;

-- (b) Tiene que salir 'tareas' en Juan W. y Marcos, y la columna nueva en la tabla de permisos:
select usuario, modulos, secciones_tareas from permisos_usuario order by usuario;
