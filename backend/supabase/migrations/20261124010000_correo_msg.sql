-- INTELLIBACKLOG · Correo original (.msg) del caso.
--
-- El conector de Outlook guarda el correo que procesó como archivo .msg (SaveAs de Outlook) y lo sube a un almacenamiento PRIVADO.
-- La ficha del caso ofrece «Abrir correo original»: descarga el .msg con un enlace temporal y Outlook lo abre con el hilo, las imágenes
-- y los adjuntos tal como llegaron.
--  1. cases.email_msg_path: ruta del .msg dentro del almacenamiento «correos» ("<id del caso>/<huella del mensaje>.msg"). Solo la escribe
--     el servidor (función ingest-email con el rol de servicio) DESPUÉS de comprobar que el archivo existe.
--  2. Almacenamiento «correos» (privado, máx. 25 MB por archivo). Leer un archivo exige poder ver el caso de su carpeta: la política
--     consulta public.cases con la RLS de quien pide (el analista, solo sus casos; el líder, su área; el administrador no ve casos).
--     Nadie sube, cambia ni borra desde la plataforma: solo el servidor, con un permiso de subida de un solo uso.
-- El esquema «storage» existe en Supabase; en las pruebas locales (PGlite) no, y esa parte se omite.

alter table public.cases add column if not exists email_msg_path text;
comment on column public.cases.email_msg_path is 'Ruta del correo original (.msg) en el almacenamiento privado «correos». La escribe solo el servidor.';

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('correos', 'correos', false, 26214400, array['application/vnd.ms-outlook', 'application/octet-stream'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

    execute 'drop policy if exists correos_leer_si_ve_el_caso on storage.objects';
    execute $p$
      create policy correos_leer_si_ve_el_caso on storage.objects for select to authenticated
      using (
        bucket_id = 'correos'
        and exists (select 1 from public.cases c where c.id::text = (storage.foldername(name))[1] and c.voided_at is null)
      )
    $p$;
  end if;
end $$;
