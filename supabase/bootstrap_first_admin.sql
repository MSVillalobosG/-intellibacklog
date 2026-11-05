-- Primer administrador. Pasos:
-- 1) Authentication > Users > "Add user" en el panel de Supabase (correo + contraseña, "Auto Confirm User").
-- 2) Ejecuta este script en el SQL Editor cambiando el correo y los datos. Solo se hace una vez;
--    después los demás usuarios se crean desde el módulo "Gestión de usuarios" de la aplicación.
do $$
declare v_id uuid;
begin
  select id into v_id from auth.users where email = 'admin@ejemplo.com';
  if v_id is null then raise exception 'Crea primero el usuario en Authentication > Users.'; end if;
  insert into public.profiles (id, username, full_name, email) values (v_id, 'admin', 'Administrador', 'admin@ejemplo.com');
  insert into public.user_roles (user_id, role_id) select v_id, id from public.roles where code = 'ADMIN';
end $$;
