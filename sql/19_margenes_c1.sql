-- Fase C1: columna modo_alquiler en lote_ciclos
-- 'auto'   → alquiler calculado por días de ocupación (default)
-- 'manual' → usa las líneas de alquiler manuales tal como están, no recalcula

alter table lote_ciclos
  add column if not exists modo_alquiler text not null default 'auto';

-- Restricción de valores válidos
do $$ begin
  if not exists (
    select 1 from information_schema.table_constraints
    where table_name='lote_ciclos' and constraint_name='lote_ciclos_modo_alquiler_check'
  ) then
    alter table lote_ciclos
      add constraint lote_ciclos_modo_alquiler_check
      check (modo_alquiler in ('auto','manual'));
  end if;
end $$;

-- Índices de alquiler (ya existe la tabla; no necesita bloquear_tabla)
-- La tabla alquiler_indices ya existe en sql/14.
