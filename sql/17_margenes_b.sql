-- Fase B: columnas adicionales para margen_lineas y margenes_lote
-- Idempotente: alter column add if not exists

alter table margen_lineas
  add column if not exists id_ref       text,
  add column if not exists tc_estimado  boolean default false,
  add column if not exists es_estimado  boolean default false;

alter table margenes_lote
  add column if not exists lote_id    uuid references lotes(id),
  add column if not exists cultivo    text,
  add column if not exists hectareas  numeric;

-- Índice para consultas por ciclo
create index if not exists margen_lineas_margen_id_idx on margen_lineas(margen_id);
create index if not exists margenes_lote_ciclo_idx     on margenes_lote(ciclo_id);

select bloquear_tabla('margenes_lote', 'admin');
select bloquear_tabla('margen_lineas', 'admin');
select bloquear_tabla('margen_precios', 'admin');
