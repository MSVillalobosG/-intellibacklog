-- INTELLIBACKLOG · 40 casos de DEMOSTRACIÓN (is_demo = true, origin = 'demo'). TODOS los datos son ficticios.
-- Cubre: los 8 estados de gestión (y casos recién asignados), escalamientos al proveedor / administrador / N3,
-- cierres completos e incompletos, las 15 aplicaciones principales y todas las inconsistencias de la regla 9.
-- Requisitos: migraciones aplicadas (incluido el catálogo base) y al menos un analista creado (ver supabase/README.md).
-- Es idempotente: ejecutarlo de nuevo no duplica casos. Cambia los correos de los analistas que recibirán los casos:
do $$
declare
  v_owner1 uuid;
  v_owner2 uuid;
  v_id uuid;
  v_owner uuid;
  v_app uuid;
  v_cause uuid;
  r record;
  v_closed boolean;
  v_recv timestamptz;
  v_closed_at timestamptz;
  v_minutes numeric;
begin
  select id into v_owner1 from public.profiles where email = 'analista1@ejemplo.com';
  if v_owner1 is null then raise exception 'No existe un perfil con el correo analista1@ejemplo.com; ajusta el correo en este script.'; end if;
  select id into v_owner2 from public.profiles where email = 'analista2@ejemplo.com';
  v_owner2 := coalesce(v_owner2, v_owner1);

  for r in select * from (values
    -- n, aplicación, asunto, estado de gestión, estado Helpeople, días desde recepción, días a vencimiento, dueño (1, 2, 0 = sin dueño), tipo de error, prioridad, días sin gestión, extras
    (1,  'GESTOR', 'Error al cargar la lista de clientes', 'Diagnostico SN2', 'Abierta', 2, 3, 1, 'Error de Aplicación', 'Alta', 0, ''),
    (2,  'SIFI', 'Diferencia en saldo del reporte diario', 'Diagnostico SN2', 'Aceptada', 3, 1, 1, 'Error de Aplicación', 'Alta', 1, ''),
    (3,  'PORTAL TRANSACCIONAL', 'No permite registrar la operación', 'Diagnostico SN2', 'Abierta', 1, 0, 2, 'Error de Aplicación', 'Alta', 0, ''),
    (4,  'ORION', 'Lentitud en la consulta de posiciones', 'Pendiente Respuesta Infraestructura', 'Abierta', 6, 2, 2, 'Error de Infraestructura', 'Media', 2, ''),
    (5,  'SIF', 'Usuario sin acceso al módulo de órdenes', 'Pendiente Respuesta Usuario', 'Abierta', 5, 5, 1, 'Error de Usuario', 'Baja', 3, ''),
    (6,  'PROMETEO', 'El cierre mensual no finaliza', 'Escalado Al Proveedor', 'Abierta', 8, 4, 2, 'Error de Aplicación', 'Alta', 2, 'prov:2'),
    (7,  'ONE ID', 'Autenticación rechazada para un grupo de usuarios', 'Escalado Al Proveedor', 'Abierta', 12, 6, 1, 'Error de Aplicación', 'Alta', 9, 'prov:9'),
    (8,  'NEFFI', 'Error en el cálculo de comisiones', 'Escalado Al Proveedor', 'Abierta', 10, 3, 2, 'Error de Aplicación', 'Media', 8, ''),
    (9,  'COR INTERNO', 'Archivo de conciliación con formato inválido', 'Escalado Al Administrador', 'Abierta', 4, 7, 1, 'Error de Infraestructura', 'Media', 1, ''),
    (10, 'CALYPSO Corfi', 'Diferencia en la valoración del portafolio', 'Escalado Al Proveedor', 'Aceptada', 7, 2, 2, 'Error de Aplicación', 'Alta', 1, 'prov:1;n3'),
    (11, 'WEB TESORERIA', 'Transferencia pendiente de aplicar', 'Pendiente Ejecución SBD', 'Abierta', 3, 2, 1, 'Cambio de Datos', 'Media', 1, ''),
    (12, 'PORTAL CLIENTES', 'El cliente no recibe el correo de confirmación', 'Pendiente Ejecución Operadores', 'Abierta', 4, 3, 2, 'Requerimiento', 'Baja', 2, ''),
    (13, 'WEB INMOBILIARIA', 'Actualización de datos de un contrato', 'Pendiente Respuesta Usuario', 'Suspendida', 9, 10, 1, 'Cambio de Datos', 'Baja', 4, ''),
    (14, 'E-TRADING', 'Orden duplicada en el libro', 'Diagnostico SN2', 'Abierta', 15, -3, 2, 'Error de Aplicación', 'Alta', 12, ''),
    (15, 'GESTOR', 'Reporte de movimientos sin totales', 'Diagnostico SN2', 'Abierta', 20, -6, 1, 'Error de Aplicación', 'Media', 14, ''),
    (16, 'WHATSAPP CORPORATIVO', 'Mensajes automáticos sin enviar', null, 'Abierta', 0, 4, 2, null, 'Media', null, ''),
    (17, 'SIFI', 'Solicitud de información sobre parámetros', null, 'Abierta', 0, 6, 1, null, 'Baja', null, ''),
    (18, 'ORION', 'Caso recibido sin responsable asignado', null, 'Abierta', 1, 5, 0, null, 'Media', null, ''),
    (19, 'SIF', 'Consulta de saldos por periodo (histórico)', 'Cerrada', 'Cerrada', 40, null, 0, 'Solicitud Información', 'Baja', 38, 'cierre'),
    (20, 'GESTOR', 'Ajuste de parámetros de un reporte', 'Cerrada', 'Cerrada', 30, null, 1, 'Error de Usuario', 'Baja', 28, 'cierre'),
    (21, 'SIFI', 'Interrupción breve del servicio de consulta', 'Cerrada', 'Cerrada', 25, null, 2, 'Error de Infraestructura', 'Alta', 22, 'cierre;afecta;indisp:45;corr;no1ra'),
    (22, 'PORTAL TRANSACCIONAL', 'Operación rechazada por validación', 'Cerrada', 'Cerrada', 22, null, 1, 'Error de Aplicación', 'Media', 20, 'cierre'),
    (23, 'ORION', 'Actualización de datos maestros', 'Cerrada', 'Cerrada', 18, null, 2, 'Cambio de Datos', 'Baja', 16, 'cierre'),
    (24, 'SIF', 'Usuario bloqueado por intentos fallidos', 'Cerrada', 'Cerrada', 21, null, 1, 'Error de Usuario', 'Baja', 20, 'cierre'),
    (25, 'PROMETEO', 'Fallo en la generación de extractos', 'Cerrada', 'Cerrada', 35, null, 2, 'Error de Aplicación', 'Media', 30, 'cierre;no1ra'),
    (26, 'ONE ID', 'Solicitud de información sobre perfiles', 'Cerrada', 'Cerrada', 28, null, 1, 'Solicitud Información', 'Baja', 27, 'cierre'),
    (27, 'NEFFI', 'Nuevo reporte solicitado por el área', 'Cerrada', 'Cerrada', 33, null, 2, 'Requerimiento', 'Baja', 30, 'cierre'),
    (28, 'COR INTERNO', 'Corrección de datos de un cliente', 'Cerrada', 'Cerrada', 27, null, 1, 'Cambio de Datos', 'Media', 25, 'cierre'),
    (29, 'PORTAL CLIENTES', 'Pantalla en blanco al iniciar sesión', 'Cerrada', 'Cerrada', 19, null, 2, 'Error de Aplicación', 'Alta', 17, 'cierre;afecta'),
    (30, 'WEB TESORERIA', 'Diferencia en cuadre de tesorería', 'Cerrada', 'Cerrada', 24, null, 1, 'Error de Aplicación', 'Alta', 21, 'cierre;n3'),
    (31, 'CALYPSO Corfi', 'Carga de precios con error de formato', 'Cerrada', 'Cerrada', 32, null, 2, 'Error de Aplicación', 'Media', 29, 'cierre'),
    (32, 'E-TRADING', 'Desconexión intermitente del servicio de órdenes', 'Cerrada', 'Cerrada', 26, null, 1, 'Error de Infraestructura', 'Alta', 24, 'cierre;indisp:20'),
    (33, 'WEB INMOBILIARIA', 'Cerrado sin causa raíz (caso de ejemplo)', 'Cerrada', 'Cerrada', 45, null, 2, 'Error de Usuario', 'Baja', 44, 'cierre;norc'),
    (34, 'GESTOR', 'Otro cerrado sin causa raíz (caso de ejemplo)', 'Cerrada', 'Cerrada', 50, null, 1, 'Error de Aplicación', 'Baja', 48, 'cierre;norc'),
    (35, 'SIFI', 'Cerrado sin tipo de error ni datos de cierre (ejemplo)', 'Cerrada', 'Cerrada', 55, null, 2, null, 'Baja', 52, 'cierre;campos'),
    (36, 'ORION', 'Cerrado en la plataforma pero abierto en Helpeople', 'Cerrada', 'Abierta', 14, null, 1, 'Error de Usuario', 'Media', 10, 'cierre'),
    (37, 'SIF', 'Cerrado en la plataforma pero suspendido en Helpeople', 'Cerrada', 'Suspendida', 16, null, 2, 'Cambio de Datos', 'Baja', 12, 'cierre'),
    (38, 'PROMETEO', 'Abierto en la plataforma pero cerrado en Helpeople', 'Diagnostico SN2', 'Cerrada', 11, null, 1, 'Error de Aplicación', 'Media', 6, ''),
    (39, 'GESTOR', 'Pendiente del usuario pero cerrado en Helpeople', 'Pendiente Respuesta Usuario', 'Cerrada', 13, null, 2, 'Error de Usuario', 'Baja', 7, ''),
    (40, 'PORTAL TRANSACCIONAL', 'Caso anulado por duplicado (ejemplo)', 'Diagnostico SN2', 'Anulada', 6, null, 1, 'Error de Aplicación', 'Baja', 5, 'void')
  ) as t (n, app, subject, mgmt, hp, recv_days, due_days, owner_n, err, prio, last_days, extra)
  loop
    v_id := null;
    v_owner := case r.owner_n when 1 then v_owner1 when 2 then v_owner2 else null end;
    v_recv := now() - r.recv_days * interval '1 day';
    v_closed := r.mgmt = 'Cerrada';

    -- import_bypass solo vale para cargas del servidor (sin usuario) y permite cargar casos ya cerrados o escalados.
    insert into public.cases (request_id, provider_service_number, application, subject, affected_user, description,
        owner_id, is_demo, origin, received_at, due_at, import_bypass)
    values ('DEMO-2026-' || lpad(r.n::text, 3, '0'),
        case when r.mgmt = 'Escalado Al Proveedor' then 'TKT-DEMO-' || lpad(r.n::text, 3, '0') end,
        r.app, r.subject, 'Solicitante de prueba ' || lpad(r.n::text, 2, '0'),
        'Caso ficticio de demostración. No corresponde a una solicitud real.',
        v_owner, true, 'demo', v_recv,
        case when r.due_days is null then null else now() + r.due_days * interval '1 day' end, true)
    on conflict (area_id, request_id) do nothing
    returning id, application_id into v_id, v_app;
    if v_id is null then continue; end if;

    -- Primera causa del catálogo de la aplicación (si la aplicación no tiene, el cierre queda sin causa).
    select id into v_cause from public.root_cause_catalog where application_id = v_app and is_active order by code limit 1;
    if r.extra like '%norc%' then v_cause := null; end if;

    v_closed_at := v_recv + greatest(1, r.recv_days / 3) * interval '1 day';
    v_minutes := round(extract(epoch from (v_closed_at - v_recv)) / 60);

    if r.mgmt is not null or r.hp is not null then
      update public.case_management set
        current_management_status = r.mgmt,
        case_status = r.hp,
        priority = r.prio,
        error_type = case when r.extra like '%campos%' then null else r.err end,
        last_managed_at = case when r.last_days is null then null when v_closed then v_closed_at else now() - r.last_days * interval '1 day' end,
        first_response_by_n2_at = case when r.mgmt is null then null else v_recv + interval '2 hours' end,
        escalated_to_n3 = case when r.extra like '%n3%' then true end,
        escalated_to_n3_at = case when r.extra like '%n3%' then v_recv + interval '1 day' end,
        last_provider_response_at = case when r.extra like '%prov:%'
          then now() - (substring(r.extra from 'prov:(\d+)'))::int * interval '1 day' end,
        customer_affected = case when v_closed and r.extra not like '%campos%' then r.extra like '%afecta%' end,
        caused_outage = case when v_closed and r.extra not like '%campos%' then r.extra like '%indisp:%' end,
        outage_minutes = case when r.extra like '%indisp:%' then (substring(r.extra from 'indisp:(\d+)'))::numeric end,
        correction_applied = case when v_closed and r.extra not like '%campos%' then r.extra like '%corr%' end,
        resolved_on_first_delivery = case when v_closed and r.extra not like '%campos%' then r.extra not like '%no1ra%' end,
        root_cause_id = case when v_closed and r.extra not like '%campos%' then v_cause end,
        closed_at = case when v_closed then v_closed_at end,
        solution_minutes = case when v_closed then v_minutes end
      where case_id = v_id;
    end if;

    if r.extra like '%void%' then
      update public.cases set voided_at = now() - interval '2 days', void_reason = 'Caso de demostración anulado por duplicado.', status = 'Anulado'
        where id = v_id;
    end if;
    update public.cases set import_bypass = false where id = v_id;
  end loop;
end $$;
