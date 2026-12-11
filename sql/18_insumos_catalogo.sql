-- =============================================================================
-- 18_insumos_catalogo.sql  —  Catálogo de insumos con categoría para márgenes
-- Idempotente. Ejecutar en Supabase → SQL Editor.
-- =============================================================================

create table if not exists insumos_catalogo (
  nombre      text primary key,
  categoria   text not null,  -- Agroquímicos | Semillas | Fertilizantes | otros
  observaciones text
);

-- Habilitar RLS
alter table insumos_catalogo enable row level security;

-- Política: lectura pública autenticada, escritura solo admin
create policy if not exists "insumos_catalogo_read"
  on insumos_catalogo for select
  using (auth.role() = 'authenticated');

create policy if not exists "insumos_catalogo_write"
  on insumos_catalogo for all
  using (auth.jwt() ->> 'email' in (select email from usuarios where rol = 'admin'));

select bloquear_tabla('insumos_catalogo', 'admin');
