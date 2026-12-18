-- 28_control_arca_historial.sql — Historial del control con ARCA: un control por firma y por período
-- Correr en Supabase → SQL Editor, DESPUÉS de 27_control_arca.sql. Es seguro correrlo más de una vez.
-- No toca facturas ni nada de lo cargado: solo agrega columnas e índice a arca_controles.

alter table arca_controles add column if not exists actualizado_at  timestamptz not null default now();
alter table arca_controles add column if not exists actualizado_por text;

-- Un solo control por firma y período: al volver a subir el Excel del mismo mes se reemplaza.
create unique index if not exists uq_arca_controles_firma_periodo
  on arca_controles (firma, periodo_desde, periodo_hasta);

notify pgrst, 'reload schema';

-- VERIFICACIÓN: tiene que dar 2 filas (las dos columnas nuevas) y después 1 fila (el índice).
select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'arca_controles'
  and column_name in ('actualizado_at','actualizado_por')
order by 1;

select indexname from pg_indexes
where schemaname = 'public' and tablename = 'arca_controles' and indexname = 'uq_arca_controles_firma_periodo';
