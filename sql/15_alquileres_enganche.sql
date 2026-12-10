-- ============================================================
-- Fase D: Enganche alquileres con Facturas, Retenciones, Proyecciones
-- Idempotente: seguro correr varias veces
-- ============================================================

-- ── retenciones: columnas nuevas ────────────────────────────
-- La tabla ya existe con: id, fecha, tipo, origen, monto,
-- comprobante, observaciones, created_at
-- Ya bloqueada con módulo 'admin' en 08_rls_funciones.sql
alter table public.retenciones
  add column if not exists sentido        text not null default 'sufrida';
  -- 'sufrida' | 'practicada'
alter table public.retenciones
  add column if not exists contraparte    text;
alter table public.retenciones
  add column if not exists cuit_contraparte text;
alter table public.retenciones
  add column if not exists archivo_url   text;
alter table public.retenciones
  add column if not exists alquiler_cuota_id uuid
    references public.alquiler_cuotas(id) on delete set null;

-- ── alquiler_documentos: FK a retenciones ───────────────────
do $$ begin
  if not exists (
    select 1 from pg_constraint where conname = 'alq_doc_retencion_fk'
  ) then
    alter table public.alquiler_documentos
      add constraint alq_doc_retencion_fk
        foreign key (retencion_id) references public.retenciones(id)
        on delete set null;
  end if;
end $$;
