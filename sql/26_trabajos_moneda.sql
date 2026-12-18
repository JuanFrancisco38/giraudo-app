-- 26_trabajos_moneda.sql — Cargar insumos, tarifa y contratista en dólares o en pesos
-- Correr en Supabase → SQL Editor ANTES de que se publique el cambio en el formulario.
-- Es seguro correrlo más de una vez. Los importes siguen guardándose en PESOS (todo lo
-- existente sigue funcionando igual); estas columnas sólo guardan lo que se tipeó en dólares.

-- Insumos: moneda en la que se cargó, valores originales y dólar usado
alter table trabajo_insumos
  add column if not exists moneda_ingreso       text    not null default 'ARS' check (moneda_ingreso in ('ARS','USD')),
  add column if not exists precio_unit_ingreso  numeric,
  add column if not exists total_ingreso        numeric,
  add column if not exists tc_ingreso           numeric;

-- Tarifa del trabajo (tarifa por ha o por rollo)
alter table trabajos
  add column if not exists tarifa_moneda   text    not null default 'ARS' check (tarifa_moneda in ('ARS','USD')),
  add column if not exists tarifa_ingreso  numeric,
  add column if not exists tarifa_tc       numeric;

-- Costo del contratista
alter table trabajo_contratista
  add column if not exists moneda_ingreso  text    not null default 'ARS' check (moneda_ingreso in ('ARS','USD')),
  add column if not exists costo_ingreso   numeric,
  add column if not exists tc_ingreso      numeric;

notify pgrst, 'reload schema';

-- Verificación: tienen que salir 10 filas (4 de insumos + 3 de trabajos + 3 de contratista)
select table_name, column_name, data_type, column_default
  from information_schema.columns
 where (table_name = 'trabajo_insumos'     and column_name in ('moneda_ingreso','precio_unit_ingreso','total_ingreso','tc_ingreso'))
    or (table_name = 'trabajos'            and column_name in ('tarifa_moneda','tarifa_ingreso','tarifa_tc'))
    or (table_name = 'trabajo_contratista' and column_name in ('moneda_ingreso','costo_ingreso','tc_ingreso'))
 order by table_name, column_name;
