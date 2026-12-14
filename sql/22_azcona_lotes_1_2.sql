-- Verificar / crear Lote 1 y Lote 2 de Azcona (propios, sin propietario_id)
-- Ejecutar en Supabase → SQL Editor

-- Paso 1: revisar qué lotes de Azcona ya existen
SELECT id, campo, lote, hectareas, activo
FROM lotes
WHERE campo = 'Azcona' AND propietario_id IS NULL
ORDER BY lote;

-- Paso 2: insertar los que falten (solo si no existen ya con ese campo+lote)
-- Lote 1 de Azcona (12 ha)
INSERT INTO lotes (campo, lote, hectareas, activo)
SELECT 'Azcona', '1', 12, true
WHERE NOT EXISTS (
  SELECT 1 FROM lotes WHERE campo = 'Azcona' AND lote = '1' AND propietario_id IS NULL
);

-- Lote 2 de Azcona (19 ha)
INSERT INTO lotes (campo, lote, hectareas, activo)
SELECT 'Azcona', '2', 19, true
WHERE NOT EXISTS (
  SELECT 1 FROM lotes WHERE campo = 'Azcona' AND lote = '2' AND propietario_id IS NULL
);

-- Verificar resultado
SELECT id, campo, lote, hectareas, activo
FROM lotes
WHERE campo = 'Azcona' AND propietario_id IS NULL
ORDER BY lote;
