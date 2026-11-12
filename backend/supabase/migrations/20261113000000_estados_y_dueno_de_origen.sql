-- INTELLIBACKLOG · Corrección controlada (Etapa A): estados separados, dueño de origen y analista asignado.
--
-- JUSTIFICACIÓN Y EFECTO SOBRE LO EXISTENTE (todo es aditivo o corrige una lectura; no borra ni reescribe datos de negocio):
--  1. ESTADO CASO y ESTADO son datos distintos. case_management.case_status (ESTADO CASO) y helpeople_requests.order_status (ESTADO) se
--     leían mezclados con COALESCE en case_full. Ahora case_full devuelve helpeople_order_status = order_status sin sustituciones
--     (queda NULL si el caso no tiene fila en Base SN1). La sincronización existente (la importación y el correo copian el estado de
--     SN1 a case_status) NO se modifica. case_inconsistencies no usa esa columna: no cambia.
--  2. El analista no podía ver el ESTADO de SN1 de su propio caso porque helpeople_requests solo la lee quien puede importar. Se agrega una
--     política de SOLO LECTURA: se ve la fila de SN1 de un caso solo si la RLS de cases ya deja ver ese caso (analista: los suyos; líder: su
--     área). Nadie obtiene permisos de escritura: sigue sin haber insert/update/delete para usuarios sobre esa tabla.
--  3. Dueño de origen vs analista asignado. En los datos reales «DUEÑO DEL CASO» coincide con «USUARIO RADICA» en el 100 % de los casos y esa
--     columna tiene 10 valores distintos (el equipo N2); el solicitante final es «USUARIO». Por eso el dato de origen ya se conserva en
--     helpeople_requests.filed_by (se expone en case_full como sn1_filed_by) y el analista asignado es cases.owner_id. Falta separar el nombre
--     del saludo del correo: se usaba cases.legacy_owner (dueño del Excel histórico) y se mezclaban dos significados. Se agrega
--     cases.email_owner_name; los casos de correo que tenían ese nombre en legacy_owner lo trasladan (ninguno si todos fueron identificados).
--  4. Un analista asignado debe ser un perfil activo con rol ANALYST_N2 del área. La interfaz ya lo respetaba (list_assignable_analysts) y
--     el correo y la importación también, pero un UPDATE directo de owner_id no se validaba. Se valida en la base (solo sesiones de usuario).
--  5. case_full se amplía AL FINAL con datos de origen (inicio de ORS, cierre de la orden, SLA de SN1, radicado por, responsable OT, dueño
--     histórico y nombre del correo) sin alterar ninguna columna anterior.

-- 1/2. Lectura de la fila de SN1 de los casos que el usuario ya puede ver.
create policy helpeople_requests_select_own_cases on public.helpeople_requests for select to authenticated
  using (exists (
    select 1 from public.cases c
    where c.area_id = helpeople_requests.area_id and c.request_id = helpeople_requests.request_id
  ));

-- 3. Nombre del analista tal como venía en el saludo del correo.
alter table public.cases add column email_owner_name text;
update public.cases set email_owner_name = legacy_owner, legacy_owner = null
  where origin = 'correo' and legacy_owner is not null and email_owner_name is null;
-- Los casos de correo ya creados recuperan el nombre del saludo que quedó registrado en el correo procesado (solo lectura de ese dato).
update public.cases c set email_owner_name = left(pe.payload ->> 'owner_name', 200)
  from public.processed_emails pe
  where pe.case_id = c.id and c.origin = 'correo' and c.email_owner_name is null and nullif(trim(pe.payload ->> 'owner_name'), '') is not null;

-- 1/5. case_full: ESTADO sin mezclar y datos de origen al final.
create or replace view public.case_full with (security_invoker = true) as
select
  c.id, c.area_id, c.status, c.origin, c.voided_at,
  c.request_id,                                   -- IDSOLICITUD
  c.provider_service_number,                      -- HELPDESK PROVEEDOR
  c.application,                                  -- APLICACIÓN
  o.full_name as owner_name,                      -- DUEÑO DEL CASO
  c.owner_id,
  c.subject,                                      -- ASUNTO DEL CASO
  cm.last_managed_at,                             -- FECHA DE ULTIMA GESTIÓN
  cm.last_provider_response_at,                   -- FECHA ULTIMA RESPUESTA DEL PROVEEDOR
  cm.provider_name,                               -- NOMBRE PROVEEDOR
  cm.current_management_status as management_status, -- ESTADO ACTUAL GESTIÓN
  cm.observations,                                -- OBSERVACIONES (última novedad; el historial completo está en el caso)
  cm.error_type,                                  -- TIPO ERROR
  cm.case_status as helpeople_status,             -- ESTADO CASO
  h.order_status as helpeople_order_status,       -- ESTADO: solo el de Base SN1 (ya no se mezcla con ESTADO CASO)
  cm.customer_affected,                           -- Afecto al cliente(S/N)
  cm.escalated_to_n3,                             -- ¿Se escalo a N3?(S/N)
  cm.escalated_to_n3_at,                          -- Fecha en que se escalo a SN3
  cm.solution_minutes,                            -- TIEMPO SOLUCION (MINUTOS)
  cm.received_by_n2_at,                           -- FECHA RECEPCION SN2
  cm.first_response_by_n2_at,                     -- FECHA PRIMERA RESPUESTA SN2
  cm.closed_at,                                   -- FECHA CIERRE
  cm.resolved_on_first_delivery,                  -- RESULTO EN PRIMERA ENTREGA
  cm.caused_outage,                               -- CAUSÓ INDISPONIBILIDAD (S/N)
  cm.outage_minutes,                              -- TIEMPO INDISPONIBILIDAD (MINUTOS)
  cm.correction_applied,                          -- CORRECCION (S/N)
  cm.root_cause_group,                            -- CAUSA RAIZ GRUPO
  cm.root_cause,                                  -- CAUSA RAIZ
  -- Campos nuevos
  cm.priority, c.affected_user, c.description,
  coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
  c.sla_met,
  cm.root_cause_unmapped, c.migration_flags,
  -- Datos de origen de Base SN1 (solo lectura) y del dueño; se agregan al final para no alterar las columnas existentes.
  h.started_at as sn1_started_at,                 -- FECHA INICIO ORS (no es la recepción real por N2)
  h.closed_at as sn1_closed_at,                   -- FECHA CIERRE ORDEN SERVICIO (no es el cierre de N2)
  h.sla_compliance as sn1_sla_compliance,         -- CUMPLIMIENTO SLA tal como viene de SN1
  h.filed_by as sn1_filed_by,                     -- USUARIO RADICA (origen del dueño del caso)
  h.responsible_name as sn1_responsible_name,     -- USUARIO RESPONSABLE OT
  c.legacy_owner,                                 -- dueño del Excel histórico (texto original)
  c.email_owner_name                              -- nombre del analista tal como venía en el saludo del correo
from public.cases c
left join public.case_management cm on cm.case_id = c.id
left join public.profiles o on o.id = c.owner_id
left join public.helpeople_requests h on h.area_id = c.area_id and h.request_id = c.request_id;

-- 4. Validación del responsable (se conserva todo lo demás de la función).
create or replace function public.trg_cases_before_write() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_app uuid;
begin
  new.request_id := trim(new.request_id);
  if new.request_id = '' then raise exception 'El número de solicitud es obligatorio.'; end if;

  if tg_op = 'INSERT' then
    -- El histórico migrado conserva su fecha de recepción original (o su ausencia); no se inventa una.
    if new.origin <> 'migracion' then new.received_at := coalesce(new.received_at, now()); end if;
  elsif new.owner_id is distinct from old.owner_id and v_uid is not null
    and not public.current_user_has_permission('cases.assign') then
    raise exception 'Solo el líder puede reasignar casos.';
  end if;

  -- El responsable debe ser un analista N2 activo del área del caso. Se valida en las operaciones de usuarios (alta y reasignación);
  -- las cargas del servidor (correo, importación, migración) ya resuelven al responsable entre los analistas activos.
  if new.owner_id is not null and v_uid is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) then
    if not exists (
      select 1 from public.profiles p
        join public.user_roles ur on ur.user_id = p.id
        join public.roles ro on ro.id = ur.role_id and ro.code = 'ANALYST_N2'
        where p.id = new.owner_id and p.is_active and p.area_id = new.area_id
    ) then
      raise exception 'El responsable debe ser un analista N2 activo del área del caso.';
    end if;
  end if;

  -- La aplicación sale del catálogo: se guarda el id y el nombre oficial.
  if new.application_id is not null and (tg_op = 'INSERT' or new.application_id is distinct from old.application_id) then
    new.application := (select name from public.applications where id = new.application_id);
  elsif new.application is not null and (tg_op = 'INSERT' or new.application is distinct from old.application) then
    v_app := public.resolve_application(new.application);
    if v_app is not null then
      new.application_id := v_app;
      new.application := (select name from public.applications where id = v_app);
    elsif v_uid is not null and new.origin not in ('demo', 'migracion') then
      raise exception 'La aplicación "%" no está en el catálogo. Elígela de la lista.', new.application;
    end if;
  end if;
  return new;
end $$;

-- 3. Correo de asignación: el nombre del saludo se guarda en email_owner_name (siempre) y legacy_owner deja de usarse aquí.
create or replace function public.ingest_assignment_email(
  p_message_id text, p_received_at timestamptz, p_subject text, p_request_id text, p_order_number text,
  p_owner_username text, p_owner_name text, p_recipient text, p_affected_user text, p_phone text, p_location text,
  p_description text, p_case_subject text, p_metadata jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_area uuid := public.default_area_id();
  v_mail uuid; v_prev text; v_status text; v_error text; v_case uuid; v_owner uuid;
  v_rid text := nullif(trim(p_request_id), '');
  v_order text := nullif(trim(p_order_number), '');
  v_sn1 public.helpeople_requests%rowtype; v_sn1_found boolean := false; v_sn1_result text;
  v_hp_status text;
  v_owner_name text := nullif(btrim(regexp_replace(coalesce(p_owner_name, ''), '\s+', ' ', 'g')), '');
  v_owner_result text;
  v_payload jsonb := jsonb_build_object(
    'subject', p_subject, 'request_id', v_rid, 'order_number', v_order, 'owner_username', p_owner_username, 'owner_name', p_owner_name,
    'recipient', p_recipient, 'affected_user', p_affected_user, 'phone', p_phone, 'location', p_location, 'description', p_description,
    'case_subject', p_case_subject, 'metadata', coalesce(p_metadata, '{}'::jsonb));
begin
  if nullif(trim(p_message_id), '') is null then raise exception 'Falta el id del mensaje.'; end if;

  -- El mismo mensaje no se procesa dos veces; solo se reevalúa si quedó en revisión o rechazado.
  insert into public.processed_emails (area_id, message_id, received_at, subject, request_id, payload)
    values (v_area, trim(p_message_id), p_received_at, left(p_subject, 500), v_rid, v_payload)
    on conflict (area_id, message_id) do nothing returning id into v_mail;
  if v_mail is null then
    select id, status into v_mail, v_prev from public.processed_emails where area_id = v_area and message_id = trim(p_message_id);
    if v_prev not in ('revision', 'rechazado') then
      return jsonb_build_object('status', 'duplicado', 'reason', 'El mensaje ya se había procesado.');
    end if;
    update public.processed_emails set payload = v_payload, request_id = v_rid, updated_at = now() where id = v_mail;
  end if;

  begin
    if v_rid is null then raise exception 'El mensaje no trae el número de solicitud.'; end if;
    select id into v_case from public.cases where area_id = v_area and request_id = v_rid;
    if v_case is not null then
      v_status := 'duplicado'; v_error := 'La solicitud ' || v_rid || ' ya existe.';
    else
      -- Validación de los identificadores contra Base SN1.
      select * into v_sn1 from public.helpeople_requests where area_id = v_area and request_id = v_rid;
      v_sn1_found := found;
      if v_sn1_found and v_order is not null and nullif(trim(v_sn1.order_number), '') is not null and trim(v_sn1.order_number) <> v_order then
        v_status := 'revision';
        v_error := 'La orden de servicio del correo (' || v_order || ') no coincide con la de Base SN1 (' || trim(v_sn1.order_number)
          || ') para la solicitud ' || v_rid || '.';
      elsif not v_sn1_found and (
          (v_order is not null and exists (select 1 from public.helpeople_requests where area_id = v_area and request_id = v_order))
          or exists (select 1 from public.helpeople_requests where area_id = v_area and trim(order_number) = v_rid)) then
        v_status := 'revision';
        v_error := 'Los números del correo parecen intercambiados respecto de Base SN1 (el del asunto figura como orden o el del cuerpo como solicitud). Revisa antes de crear el caso.';
      end if;

      if v_status is null then
        -- Analista responsable: el NOMBRE COMPLETO del saludo del cuerpo contra profiles.full_name (única fuente de resolución:
        -- public.resolve_analyst_by_name). El destinatario y el remitente no intervienen. Solo si el correo no trae nombre se
        -- acepta un usuario enviado a propósito por una fuente confiable (el conector con --dueno-fijo, para pruebas).
        if v_owner_name is not null then
          select r.owner_id, r.result into v_owner, v_owner_result from public.resolve_analyst_by_name(v_owner_name, v_area) r;
        elsif nullif(trim(p_owner_username), '') is not null then
          select p.id into v_owner from public.profiles p join public.user_roles ur on ur.user_id = p.id
            join public.roles r on r.id = ur.role_id and r.code = 'ANALYST_N2'
            where p.is_active and p.area_id = v_area and lower(p.username) = lower(trim(p_owner_username));
          v_owner_result := case when v_owner is null then 'sin_coincidencia' else 'asignado_por_usuario' end;
        else
          v_owner_result := 'sin_nombre';
        end if;
        -- Los datos del correo se conservan tal cual; Base SN1 solo completa lo que el correo no trae (aplicación, vencimiento,
        -- orden si faltaba y estado de Helpeople). La aplicación se toma solo si está en el catálogo: no se inventa.
        insert into public.cases (request_id, order_number, subject, email_subject, assigned_recipient, affected_user, phone, location, description,
            owner_id, email_owner_name, origin, received_at, application_id, due_at, migration_flags)
          values (v_rid, coalesce(v_order, nullif(trim(v_sn1.order_number), '')),
            left(coalesce(nullif(trim(p_case_subject), ''), nullif(trim(p_subject), ''), v_rid), 300),
            left(p_subject, 500), nullif(trim(p_recipient), ''), nullif(trim(p_affected_user), ''), nullif(trim(p_phone), ''), nullif(trim(p_location), ''),
            nullif(trim(p_description), ''), v_owner,
            left(v_owner_name, 200), 'correo', coalesce(p_received_at, now()),
            case when v_sn1_found then public.resolve_application(v_sn1.application) end,
            case when v_sn1_found then v_sn1.due_at end,
            (case when v_sn1_found then '{}'::text[] else array['pendiente_validacion_sn1'] end)
              || (case when v_owner is null then array['analista_sin_identificar'] else '{}'::text[] end))
          returning id into v_case;
        if v_sn1_found then
          select name into v_hp_status from public.helpeople_statuses where public.normalize_text(name) = public.normalize_text(v_sn1.order_status);
          if v_hp_status is not null then
            update public.case_management set case_status = v_hp_status where case_id = v_case;
          end if;
        end if;
        v_status := 'creado';
      end if;
    end if;
  exception when others then
    v_status := 'rechazado'; v_error := sqlerrm; v_case := null;
  end;

  v_sn1_result := case when v_sn1_found then 'coincide' when v_status = 'revision' then 'contradice' else 'sin_coincidencia' end;
  update public.processed_emails set status = v_status, error = v_error, case_id = v_case,
    payload = payload || jsonb_build_object('sn1', v_sn1_result)
      || case when v_status = 'creado' then jsonb_build_object('owner_resolution', jsonb_build_object('name', v_owner_name, 'result', v_owner_result, 'owner_id', v_owner)) else '{}'::jsonb end,
    updated_at = now() where id = v_mail;
  return jsonb_build_object('status', v_status, 'case_id', v_case, 'reason', v_error, 'assigned', v_owner is not null, 'owner_result', v_owner_result, 'sn1', v_sn1_result);
end $$;

revoke all on function public.ingest_assignment_email(text, timestamptz, text, text, text, text, text, text, text, text, text, text, text, jsonb)
  from public, anon, authenticated;
