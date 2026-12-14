-- 24b — agrega 'creado_por' a pasos y compras (la app lo envía al agregar)
alter table tarea_pasos   add column if not exists creado_por text;
alter table tarea_compras add column if not exists creado_por text;
notify pgrst, 'reload schema';

-- Verificación: tienen que salir 2 filas (tarea_pasos y tarea_compras)
select table_name, column_name from information_schema.columns
 where table_name in ('tarea_pasos','tarea_compras') and column_name = 'creado_por'
 order by table_name;
