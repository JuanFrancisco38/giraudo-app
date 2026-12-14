-- C5: cargarTrabajos usa created_at para desempate de orden estable por fecha
alter table trabajos add column if not exists created_at timestamptz default now();
notify pgrst, 'reload schema';
