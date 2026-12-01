alter table public.trabajos
  add column if not exists trabajo_origen_id uuid references public.trabajos(id) on delete cascade;
