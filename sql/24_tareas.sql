-- Módulo Tareas — T1
-- Correr en Supabase SQL Editor

create table if not exists tareas (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null,
  seccion       text not null check (seccion in ('mantenimiento','campo','ganaderia','compras','administracion')),
  descripcion   text,
  lugar         text,
  prioridad     text not null default 'normal' check (prioridad in ('normal','urgente')),
  fecha_limite  date,
  asignado_a    text,
  estado        text not null default 'pendiente' check (estado in ('pendiente','hecha')),
  creado_por    text,
  created_at    timestamptz default now(),
  completada_at timestamptz,
  completada_por text
);

create table if not exists tarea_pasos (
  id         uuid primary key default gen_random_uuid(),
  tarea_id   uuid not null references tareas(id) on delete cascade,
  texto      text not null,
  hecho      boolean not null default false,
  hecho_at   timestamptz,
  hecho_por  text,
  orden      integer not null default 0,
  created_at timestamptz default now()
);

create table if not exists tarea_compras (
  id           uuid primary key default gen_random_uuid(),
  tarea_id     uuid not null references tareas(id) on delete cascade,
  item         text not null,
  cantidad     text,
  lugar_compra text,
  comprado     boolean not null default false,
  comprado_at  timestamptz,
  comprado_por text,
  orden        integer not null default 0,
  created_at   timestamptz default now()
);

-- Agregar columna secciones_tareas a permisos_usuario si no existe
alter table permisos_usuario add column if not exists secciones_tareas text[];

-- Dar acceso al módulo tareas a juanw y marcos
update permisos_usuario set modulos = array_append(modulos, 'tareas')
  where usuario in ('juanw','marcos') and not ('tareas' = any(coalesce(modulos, '{}')));

select bloquear_tabla('tareas', 'tareas');
select bloquear_tabla('tarea_pasos', 'tareas');
select bloquear_tabla('tarea_compras', 'tareas');
