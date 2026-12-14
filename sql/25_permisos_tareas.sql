-- 25_permisos_tareas.sql — Qué secciones de Tareas ve cada usuario + pantalla inicial
-- Correr en Supabase → SQL Editor DESPUÉS de que Code termine y se publique T3 (filtro por sección).
-- Es seguro correrlo más de una vez. Juan y Francisco (admin) ven todo: secciones_tareas = null.

-- Marcos: ganadería, trabajos de campo, mantenimiento y reparaciones
update permisos_usuario
   set secciones_tareas = array['ganaderia','campo','mantenimiento'],
       landing = 'tareas'
 where usuario = 'marcos';

-- Juan Wilhelm: mantenimiento, campo, compras y ganadería
update permisos_usuario
   set secciones_tareas = array['mantenimiento','campo','compras','ganaderia'],
       landing = 'tareas'
 where usuario = 'juanw';

-- Maxi (veterinario): se le da el módulo 'tareas' (conserva ganadería) pero sólo ve la sección Ganadería
update permisos_usuario
   set modulos = array_append(modulos, 'tareas')
 where usuario = 'maxi'
   and not ('tareas' = any(modulos));

update permisos_usuario
   set secciones_tareas = array['ganaderia']
 where usuario = 'maxi';

notify pgrst, 'reload schema';

-- Verificación: tienen que verse estas filas
--   francisco / juan  -> ["admin"], secciones null
--   juanw  -> ["lluvias","tareas"], mantenimiento,campo,compras,ganaderia, landing tareas
--   marcos -> ["lluvias","tareas"], ganaderia,campo,mantenimiento, landing tareas
--   maxi   -> ["ganaderia","tareas"], ganaderia
select usuario, modulos, secciones_tareas, landing from permisos_usuario order by usuario;
