-- 31_stock_pesos_referencia.sql — Peso de referencia por categoría para el stock valorizado de Proyecciones
-- Correr en Supabase → SQL Editor. Es seguro correrlo más de una vez.
-- Solo crea una tabla nueva: no toca nada de lo cargado.
-- Se usa SOLO para los animales que no tienen pesada ni peso inicial. Después se edita desde Proyecciones.

create table if not exists stock_pesos_referencia (
  categoria      text primary key,
  kg_cabeza      numeric not null check (kg_cabeza > 0),
  actualizado_por text,
  updated_at     timestamptz not null default now()
);

insert into stock_pesos_referencia (categoria, kg_cabeza, actualizado_por) values
  ('Ternero',      180, 'valor inicial'),
  ('Ternera',      170, 'valor inicial'),
  ('Vaquillona',   280, 'valor inicial'),
  ('Novillito',    300, 'valor inicial'),
  ('Novillo',      400, 'valor inicial'),
  ('Vaca',         420, 'valor inicial'),
  ('Vaca Preñada', 430, 'valor inicial'),
  ('Torito',       400, 'valor inicial'),
  ('Toro',         650, 'valor inicial')
on conflict (categoria) do nothing;

select bloquear_tabla('stock_pesos_referencia','admin');

notify pgrst, 'reload schema';

select
  (select count(*) from information_schema.tables
     where table_schema = 'public' and table_name = 'stock_pesos_referencia') as tablas,
  (select count(*) from pg_tables
     where schemaname = 'public' and tablename = 'stock_pesos_referencia' and rowsecurity) as con_rls,
  (select count(*) from stock_pesos_referencia) as filas;
