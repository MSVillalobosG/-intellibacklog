-- Casos de PRUEBA (is_demo = true) para probar la bandeja con Supabase. NO son datos productivos.
-- Ejecutar manualmente en el SQL Editor DESPUÉS de crear un analista (ver supabase/README.md).
-- Cambia el correo del analista que recibirá los casos:
do $$
declare v_owner uuid;
begin
  select id into v_owner from public.profiles where email = 'analista@ejemplo.com';
  if v_owner is null then raise exception 'No existe un perfil con ese correo; ajusta el correo en este script.'; end if;

  insert into public.cases (request_id, provider_service_number, application, subject, status, affected_user, owner_id, is_demo) values
    ('DEMO-2026-001', 'SERV-DEMO-001', 'Atlas', 'Error al guardar cambios en el perfil', 'En gestión', 'Solicitante de prueba 01', v_owner, true),
    ('DEMO-2026-002', 'SERV-DEMO-002', 'Orion', 'Acceso bloqueado después de varios intentos', 'Asignado', 'Solicitante de prueba 02', v_owner, true),
    ('DEMO-2026-003', 'SERV-DEMO-003', 'Atlas', 'La descarga del reporte queda incompleta', 'Pendiente de tercero', null, v_owner, true),
    ('DEMO-2026-004', 'SERV-DEMO-004', 'Nexo', 'No se refleja la actualización de permisos', 'Asignado', 'Solicitante de prueba 03', v_owner, true),
    ('DEMO-2026-005', 'SERV-DEMO-005', 'Orion', 'Mensaje de validación no permite continuar', 'En gestión', 'Solicitante de prueba 04', v_owner, true)
  on conflict (area_id, request_id) do nothing;

  -- Prioridad inicial de los casos de prueba (la gestión se crea vacía con cada caso).
  update public.case_management cm set priority = p.priority
  from public.cases c join (values ('DEMO-2026-001','Alta'),('DEMO-2026-002','Media'),('DEMO-2026-003','Media'),('DEMO-2026-004','Baja'),('DEMO-2026-005','Alta')) as p(request_id, priority)
    on p.request_id = c.request_id
  where cm.case_id = c.id and c.is_demo and cm.priority is null;
end $$;
