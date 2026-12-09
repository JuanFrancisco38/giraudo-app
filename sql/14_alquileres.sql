alter table public.partes add column if not exists cuit text;

create table if not exists public.alquiler_indices (
  id uuid primary key default gen_random_uuid(),
  mes date not null unique,
  promedio numeric(14,4) not null,
  captura_url text,
  fuente text default 'MAG (Cañuelas) · elrural.com',
  created_at timestamptz not null default now()
);

create table if not exists public.alquiler_contratos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  sentido text not null check (sentido in ('paga','cobra')),
  parte_id uuid not null references public.partes(id),
  contrato_padre_id uuid references public.alquiler_contratos(id),
  entidad text not null,
  unidad_cuenta text not null default 'kg de novillo',
  campo text,
  lotes text,
  hectareas numeric not null,
  kg_por_ha numeric not null,
  base text not null check (base in ('anual','mensual')),
  primer_mes date not null,
  meses_entre_cuotas int not null,
  cantidad_cuotas int not null,
  indice_mes text not null check (indice_mes in ('anterior','mismo')),
  fecha_inicio date,
  fecha_fin date,
  requiere_factura boolean not null default true,
  requiere_retencion boolean not null default false,
  activo boolean not null default true,
  observaciones text,
  created_at timestamptz not null default now()
);

create table if not exists public.alquiler_cuotas (
  id uuid primary key default gen_random_uuid(),
  contrato_id uuid not null references public.alquiler_contratos(id) on delete cascade,
  numero int not null,
  mes date not null,
  mes_indice date not null,
  campania text,
  kg numeric(12,2) not null,
  indice numeric(14,4),
  total numeric(16,2),
  retencion numeric(16,2),
  neto numeric(16,2),
  fecha_pago date,
  dolar numeric(12,4),
  created_at timestamptz not null default now(),
  unique (contrato_id, numero)
);

create table if not exists public.alquiler_documentos (
  id uuid primary key default gen_random_uuid(),
  cuota_id uuid not null references public.alquiler_cuotas(id) on delete cascade,
  tipo text not null check (tipo in ('liq_previa','factura','factura_emitida','retencion','liq_final','comprobante')),
  archivo_url text,
  nombre text,
  numero text,
  fecha date,
  monto numeric(16,2),
  boleta_id uuid references public.boletas(id) on delete set null,
  retencion_id uuid,
  datos jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists uq_alq_doc_tipo
  on public.alquiler_documentos (cuota_id, tipo)
  where tipo <> 'comprobante';

select bloquear_tabla('alquiler_indices', 'admin');
select bloquear_tabla('alquiler_contratos', 'admin');
select bloquear_tabla('alquiler_cuotas', 'admin');
select bloquear_tabla('alquiler_documentos', 'admin');
