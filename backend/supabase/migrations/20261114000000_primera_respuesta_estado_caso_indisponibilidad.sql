-- INTELLIBACKLOG · Ajustes finales de la Etapa A: primera respuesta N2, ESTADO CASO gestionable e indisponibilidad.
-- Migración LOCAL, pendiente de autorización; va después de 20261113000000. No borra ni reescribe datos.
--
-- A. Primera respuesta N2 (trigger de case_management): solo el primer cambio real del analista N2 asignado en ese momento. Ya no cuentan el
--    líder, otro usuario, las reasignaciones, las importaciones ni los guardados sin cambios. Una vez fijada nunca se sobrescribe. Está en la
--    base de datos: un UPDATE directo tampoco puede saltarse la regla.
-- B. ESTADO CASO (case_management.case_status) lo edita el analista según su RLS (dueño y caso abierto) o el líder, validado contra el catálogo
--    helpeople_statuses y auditado como «Estado del caso». ESTADO (helpeople_requests.order_status) sigue de solo lectura. La importación del
--    reporte de SN1 ya NO sobrescribe case_status en casos existentes (solo lo siembra al crear el caso, como antes).
--    Compatibilidad: case_inconsistencies comparaba el estado de gestión con case_status porque la importación lo mantenía igual al de SN1. Al
--    dejar de sincronizarse, la vista lee el ESTADO de SN1 (order_status) y usa case_status solo si el caso no tiene fila en SN1 (p. ej. los
--    migrados del Excel): la regla «cerrado aquí / abierto en Helpeople» conserva su significado.
-- C. TIEMPO INDISPONIBILIDAD: la base ya conserva outage_minutes si caused_outage pasa a No y solo los exige al cerrar cuando es Sí; no requiere
--    cambios aquí. El borrado ocurría en el repositorio del frontend y se corrige allí.

create or replace function public.trg_case_management_before_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_action text := coalesce(current_setting('app.action', true), '');
  v_case public.cases%rowtype;
  v_status public.management_statuses%rowtype;
  v_old_status public.management_statuses%rowtype;
  v_type public.error_types%rowtype;
  v_cause public.root_cause_catalog%rowtype;
  v_bypass boolean;
  v_closing boolean := false;
  v_was_closing boolean := false;
  v_missing text[] := '{}';
  v_cs text;
  v_old jsonb;
  v_new jsonb;
  v_derived text[] := array['last_managed_at', 'closed_at', 'updated_by', 'created_at', 'updated_at',
    'first_response_by_n2_at', 'solution_minutes', 'provider_name', 'root_cause', 'root_cause_group'];
begin
  select * into v_case from public.cases where id = new.case_id;
  -- Importaciones del servidor (sin sesión de usuario) pueden cargar histórico con validaciones relajadas.
  v_bypass := v_uid is null and v_case.import_bypass;

  -- 1. Catálogos: lo que se escribe debe existir (se acepta el nombre o el id).
  if new.current_management_status is distinct from old.current_management_status then
    if new.current_management_status is null then
      new.management_status_id := null;
    else
      select * into v_status from public.management_statuses
        where public.normalize_text(name) = public.normalize_text(new.current_management_status) and (is_active or v_bypass);
      if not found then raise exception 'Estado de gestión no válido: "%".', new.current_management_status; end if;
      new.management_status_id := v_status.id;
      new.current_management_status := v_status.name;
    end if;
  elsif new.management_status_id is distinct from old.management_status_id then
    select * into v_status from public.management_statuses where id = new.management_status_id;
    new.current_management_status := v_status.name;
  end if;

  if new.error_type is distinct from old.error_type then
    if new.error_type is null then
      new.error_type_id := null;
    else
      select * into v_type from public.error_types where public.normalize_text(name) = public.normalize_text(new.error_type) and (is_active or v_bypass);
      if not found then raise exception 'Tipo de error no válido: "%".', new.error_type; end if;
      new.error_type_id := v_type.id;
      new.error_type := v_type.name;
    end if;
  elsif new.error_type_id is distinct from old.error_type_id then
    select * into v_type from public.error_types where id = new.error_type_id;
    new.error_type := v_type.name;
  end if;

  -- 1b. ESTADO CASO (case_status): lo edita el analista (o el líder) y debe ser uno del catálogo vigente (helpeople_statuses). Las cargas del
  -- servidor (importación, correo, migración) no pasan por esta validación: siembran el valor al crear el caso y no lo vuelven a tocar.
  if new.case_status is distinct from old.case_status and v_uid is not null and new.case_status is not null then
    select name into v_cs from public.helpeople_statuses where public.normalize_text(name) = public.normalize_text(new.case_status);
    if not found then raise exception 'Estado del caso no válido: "%".', new.case_status; end if;
    new.case_status := v_cs;
  end if;

  -- 2. Causa raíz: del catálogo y de la aplicación del caso (el grupo y el texto los pone la base).
  if new.root_cause_id is distinct from old.root_cause_id then
    if new.root_cause_id is null then
      new.root_cause := null; new.root_cause_group := null;
    else
      select * into v_cause from public.root_cause_catalog where id = new.root_cause_id;
      if not v_bypass and (not v_cause.is_active or v_cause.application_id is distinct from v_case.application_id) then
        raise exception 'La causa raíz no corresponde a la aplicación del caso. Elige una del catálogo de esa aplicación.';
      end if;
      new.root_cause := v_cause.final_cause;
      new.root_cause_group := v_cause.group_name;
      new.root_cause_unmapped := false;
    end if;
  end if;

  -- 3. ¿Cambió algo realmente? Si no, se ignoran también los intentos de tocar columnas automáticas.
  v_old := to_jsonb(old) - v_derived;
  v_new := to_jsonb(new) - v_derived;
  if v_old is not distinct from v_new then
    new.last_managed_at := old.last_managed_at; new.closed_at := old.closed_at; new.updated_by := old.updated_by;
    new.updated_at := old.updated_at; new.first_response_by_n2_at := old.first_response_by_n2_at;
    new.solution_minutes := old.solution_minutes; new.provider_name := old.provider_name;
    new.root_cause := old.root_cause; new.root_cause_group := old.root_cause_group;
    return new;
  end if;

  select coalesce(is_closing, false) into v_closing from public.management_statuses where id = new.management_status_id;
  select coalesce(is_closing, false) into v_was_closing from public.management_statuses where id = old.management_status_id;
  v_closing := coalesce(v_closing, false);
  v_was_closing := coalesce(v_was_closing, false);

  -- 4. Reabrir solo con el procedimiento del líder (con motivo).
  if v_was_closing and not v_closing and v_uid is not null and v_action <> 'reopen' then
    raise exception 'Un caso cerrado solo lo reabre el líder, indicando el motivo.';
  end if;

  -- 5. Escalar al proveedor exige el ticket del proveedor.
  if public.normalize_text(new.current_management_status) = 'escaladoalproveedor'
    and new.management_status_id is distinct from old.management_status_id
    and not v_bypass and nullif(trim(coalesce(v_case.provider_service_number, '')), '') is null then
    raise exception 'Para escalar al proveedor registra primero el ticket del proveedor (Helpdesk proveedor).';
  end if;

  -- 6. Cierre: campos obligatorios, ni desde la interfaz ni desde la API.
  if v_closing and not v_was_closing and not v_bypass then
    if new.error_type_id is null then v_missing := array_append(v_missing, 'tipo de error'); end if;
    if new.root_cause_id is null then v_missing := array_append(v_missing, 'causa raíz'); end if;
    if new.customer_affected is null then v_missing := array_append(v_missing, 'si afectó al cliente'); end if;
    if new.caused_outage is null then v_missing := array_append(v_missing, 'si causó indisponibilidad'); end if;
    if new.caused_outage and new.outage_minutes is null then v_missing := array_append(v_missing, 'minutos de indisponibilidad'); end if;
    if new.correction_applied is null then v_missing := array_append(v_missing, 'si requirió corrección'); end if;
    if new.resolved_on_first_delivery is null then v_missing := array_append(v_missing, 'si resultó en primera entrega'); end if;
    if array_length(v_missing, 1) > 0 then
      raise exception 'No se puede cerrar el caso. Falta: %.', array_to_string(v_missing, ', ');
    end if;
  end if;

  -- 7. Campos calculados (nunca los escribe el cliente).
  if not v_bypass then new.last_managed_at := now(); end if;
  if v_uid is not null then new.updated_by := v_uid; end if;
  new.updated_at := now();

  -- Primera respuesta N2: solo cuenta el primer cambio real hecho por el analista N2 asignado en ese momento. No cuentan el líder, otro
  -- usuario, las reasignaciones, las importaciones ni los guardados sin cambios (estos últimos ya salieron arriba). Una vez fijada, no se toca.
  if old.first_response_by_n2_at is null and v_uid is not null and v_uid = v_case.owner_id and exists (
      select 1 from public.user_roles ur join public.roles ro on ro.id = ur.role_id and ro.code = 'ANALYST_N2' where ur.user_id = v_uid) then
    new.first_response_by_n2_at := now();
  elsif not v_bypass then
    new.first_response_by_n2_at := old.first_response_by_n2_at;
  end if;

  new.provider_name := case
    when public.normalize_text(new.current_management_status) = 'escaladoalproveedor'
      then (select p.name from public.applications a join public.providers p on p.id = a.provider_id where a.id = v_case.application_id)
    else null end;

  if v_closing and not v_was_closing then
    -- En una carga de histórico no se inventan fechas ni tiempos: se conservan los valores originales (o su ausencia).
    if not v_bypass then
      new.closed_at := now();
      new.solution_minutes := case when coalesce(new.received_by_n2_at, v_case.received_at) is null then null
        else greatest(0, round(extract(epoch from (new.closed_at - coalesce(new.received_by_n2_at, v_case.received_at))) / 60)) end;
    end if;
  elsif v_was_closing and not v_closing then
    new.closed_at := null; new.solution_minutes := null;
  else
    new.closed_at := old.closed_at; new.solution_minutes := old.solution_minutes;
  end if;
  return new;
end $$;

create or replace function public.trg_case_management_after_update() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_action text := coalesce(current_setting('app.action', true), '');
  r record;
  v_event text;
  v_desc text;
  v_closing boolean;
  v_label text;
  v_was_closing boolean;
begin
  -- Una carga de histórico escribe su propio evento de importación.
  if (select auth.uid()) is null and (select import_bypass from public.cases where id = new.case_id) then
    return new;
  end if;
  select coalesce(is_closing, false) into v_closing from public.management_statuses where id = new.management_status_id;
  select coalesce(is_closing, false) into v_was_closing from public.management_statuses where id = old.management_status_id;
  v_closing := coalesce(v_closing, false);
  v_was_closing := coalesce(v_was_closing, false);

  for r in select * from (values
    ('current_management_status', 'Estado de gestión', 'STATUS_CHANGED'),
    ('case_status', 'Estado en Helpeople', 'IMPORTED'),
    ('priority', 'Prioridad', 'PRIORITY_CHANGED'),
    ('error_type', 'Tipo de error', 'MANAGEMENT_UPDATED'),
    ('customer_affected', 'Afectación al cliente', 'MANAGEMENT_UPDATED'),
    ('escalated_to_n3', 'Escalamiento a N3', 'ESCALATED'),
    ('last_provider_response_at', 'Respuesta del proveedor', 'PROVIDER_RESPONSE'),
    ('received_by_n2_at', 'Fecha de recepción por SN2', 'DATES_UPDATED'),
    ('outage_minutes', 'Tiempo de indisponibilidad', 'RESULT_UPDATED'),
    ('resolved_on_first_delivery', 'Resultado en primera entrega', 'RESULT_UPDATED'),
    ('caused_outage', 'Indisponibilidad causada', 'RESULT_UPDATED'),
    ('correction_applied', 'Corrección realizada', 'RESULT_UPDATED'),
    ('root_cause', 'Causa raíz', 'ROOT_CAUSE_UPDATED')
  ) as t (col, label, etype)
  loop
    if (v_old -> r.col) is distinct from (v_new -> r.col) then
      v_event := r.etype;
      v_desc := r.label || ' actualizado';
      v_label := r.label;
      -- ESTADO CASO lo cambia ahora un usuario: se audita como gestión del caso (las cargas del servidor siguen siendo «importación»).
      if r.col = 'case_status' and (select auth.uid()) is not null then
        v_event := 'MANAGEMENT_UPDATED'; v_label := 'Estado del caso'; v_desc := 'Estado del caso actualizado';
      end if;
      if r.col = 'current_management_status' then
        if v_closing and not v_was_closing then v_event := 'CASE_CLOSED'; v_desc := 'Caso cerrado';
        elsif v_was_closing and not v_closing then
          -- Con el procedimiento de reapertura el evento (con motivo) lo escribe la función.
          if v_action = 'reopen' then continue; end if;
          v_event := 'CASE_REOPENED'; v_desc := 'Caso reabierto';
        elsif public.normalize_text(new.current_management_status) = 'escaladoalproveedor' then
          v_event := 'PROVIDER_ESCALATED'; v_desc := 'Caso escalado al proveedor';
        end if;
      elsif r.col = 'escalated_to_n3' then v_desc := 'Caso escalado a N3';
      elsif r.col = 'last_provider_response_at' then v_desc := 'Respuesta del proveedor registrada';
      end if;
      perform public.write_audit(new.case_id, v_event, r.col, v_label, v_old ->> r.col, v_new ->> r.col, v_desc);
    end if;
  end loop;
  return new;
end $$;

create or replace function public.import_helpeople_batch(p_import_id uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_area uuid := public.import_batch_guard(p_import_id, 'helpeople');
  v_mode text := coalesce((select value from public.app_parameters where area_id = v_area and key = 'helpeople_unregistered_mode'), 'sin_registrar');
  v_owner_col text := coalesce((select value from public.app_parameters where area_id = v_area and key = 'helpeople_owner_column'), 'USUARIO RADICA');
  r jsonb; i int := 0;
  n_read int := 0; n_created int := 0; n_updated int := 0; n_rejected int := 0; n_skipped int := 0; n_unregistered int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_rid text; v_case public.cases%rowtype; v_status text; v_owner uuid; v_owner_text text; v_app uuid; v_sla boolean;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1; n_read := n_read + 1;
    v_rid := nullif(trim(r ->> 'request_id'), '');
    begin
      if v_rid is null then raise exception 'La fila no tiene IDSOLICITUD.'; end if;
      v_sla := case public.normalize_text(r ->> 'sla_compliance') when 'cumple' then true when 'nocumple' then false else null end;
      select name into v_status from public.helpeople_statuses where public.normalize_text(name) = public.normalize_text(r ->> 'order_status');

      insert into public.helpeople_requests (area_id, request_id, helpeople_status, order_number, order_status, started_at, due_at, nature, service,
          activity, application, filed_by, received_by, responsible_user, responsible_name, description, sla_compliance, closed_at, import_id, updated_at)
        values (v_area, v_rid, r ->> 'helpeople_status', r ->> 'order_number', r ->> 'order_status', (r ->> 'started_at')::timestamptz, (r ->> 'due_at')::timestamptz,
          r ->> 'nature', r ->> 'service', r ->> 'activity', r ->> 'application', r ->> 'filed_by', r ->> 'received_by', r ->> 'responsible_user',
          r ->> 'responsible_name', r ->> 'description', r ->> 'sla_compliance', (r ->> 'closed_at')::timestamptz, p_import_id, now())
        on conflict (area_id, request_id) do update set
          helpeople_status = excluded.helpeople_status, order_number = excluded.order_number, order_status = excluded.order_status,
          started_at = excluded.started_at, due_at = excluded.due_at, nature = excluded.nature, service = excluded.service, activity = excluded.activity,
          application = excluded.application, filed_by = excluded.filed_by, received_by = excluded.received_by, responsible_user = excluded.responsible_user,
          responsible_name = excluded.responsible_name, description = excluded.description, sla_compliance = excluded.sla_compliance,
          closed_at = excluded.closed_at, import_id = excluded.import_id, updated_at = now();

      select * into v_case from public.cases where area_id = v_area and request_id = v_rid;
      if found then
        -- La aplicación no viene en el correo de asignación: se completa con la del reporte de Helpeople si el caso no la tiene.
        v_app := case when v_case.application_id is null then public.resolve_application(r ->> 'application') end;
        update public.cases set due_at = coalesce((r ->> 'due_at')::timestamptz, due_at), sla_met = coalesce(v_sla, sla_met),
          application_id = coalesce(application_id, v_app), order_number = coalesce(order_number, nullif(trim(r ->> 'order_number'), ''))
          where id = v_case.id;
        -- ESTADO CASO es gestionado por N2: una importación posterior no lo sobrescribe. El estado de SN1 queda en helpeople_requests.order_status.
        n_updated := n_updated + 1;
      else
        v_owner_text := case when v_owner_col = 'USUARIO RESPONSABLE OT' then r ->> 'responsible_user' else r ->> 'filed_by' end;
        select p.id into v_owner from public.profiles p
          join public.user_roles ur on ur.user_id = p.id join public.roles ro on ro.id = ur.role_id and ro.code = 'ANALYST_N2'
          where p.is_active and p.area_id = v_area and lower(p.username) = lower(trim(coalesce(v_owner_text, '')));
        if v_owner is null then
          n_skipped := n_skipped + 1;                    -- no es de N2: solo queda en la copia de Helpeople
        elsif v_mode = 'crear' then
          insert into public.cases (request_id, application, subject, affected_user, owner_id, origin, received_at, due_at, sla_met)
            values (v_rid, r ->> 'application', left(coalesce(nullif(r ->> 'service', ''), nullif(r ->> 'description', ''), v_rid), 300),
              nullif(coalesce(r ->> 'requester_name', r ->> 'requester_user'), ''), v_owner, 'importacion_helpeople',
              (r ->> 'started_at')::timestamptz, (r ->> 'due_at')::timestamptz, v_sla)
            returning id into v_case.id;
          if v_status is not null then update public.case_management set case_status = v_status where case_id = v_case.id; end if;
          n_created := n_created + 1;
        else
          n_unregistered := n_unregistered + 1;           -- de N2 pero sin caso: queda "sin registrar"
        end if;
      end if;
    exception when others then
      n_rejected := n_rejected + 1;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', i, 'request_id', v_rid, 'reason', sqlerrm));
    end;
  end loop;

  perform public.import_record_batch(p_import_id, n_read, n_created, n_updated, n_rejected, n_skipped + n_unregistered, v_errors);
  return jsonb_build_object('read', n_read, 'created', n_created, 'updated', n_updated, 'rejected', n_rejected,
    'skipped_not_n2', n_skipped, 'unregistered', n_unregistered, 'errors', v_errors);
end $$;

-- ESTADO CASO editable por quien gestiona el caso (la RLS de case_management sigue decidiendo quién).
grant update (case_status) on public.case_management to authenticated;

create or replace view public.case_inconsistencies with (security_invoker = true) as
with thresholds as (
  select area_id,
    max(value::int) filter (where key = 'days_without_management') as days_management,
    max(value::int) filter (where key = 'days_without_provider_response') as days_provider
  from public.app_parameters group by area_id
), base as (
  select
    c.id, c.area_id, c.request_id, c.subject, c.application, c.status, c.owner_id, o.full_name as owner_name, c.received_at,
    c.migration_flags,
    coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
    cm.current_management_status as management_status, coalesce(h.order_status, cm.case_status) as helpeople_status, cm.last_managed_at,
    cm.last_provider_response_at, cm.error_type_id, cm.root_cause_id, cm.root_cause, cm.root_cause_unmapped,
    cm.customer_affected, cm.caused_outage, cm.outage_minutes, cm.correction_applied, cm.resolved_on_first_delivery,
    (select max(l.created_at) from public.case_audit_log l where l.case_id = c.id and l.event_type = 'PROVIDER_ESCALATED') as provider_escalated_at,
    coalesce(t.days_management, 5) as days_management, coalesce(t.days_provider, 5) as days_provider,
    c.status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado') as is_open
  from public.cases c
  left join public.case_management cm on cm.case_id = c.id
  left join public.helpeople_requests h on h.area_id = c.area_id and h.request_id = c.request_id
  left join public.profiles o on o.id = c.owner_id
  left join thresholds t on t.area_id = c.area_id
  where c.voided_at is null
), reasons as (
  select b.*, 'cerrado_helpeople_abierto' as reason_code, 'Cerrado en la plataforma pero abierto, aceptado o suspendido en Helpeople' as reason
    from base b where b.status = 'Cerrado' and b.helpeople_status in ('Abierta', 'Aceptada', 'Suspendida', 'Pendiente por Aceptación')
  union all
  select b.*, 'abierto_helpeople_cerrado', 'Abierto en la plataforma pero cerrado o anulado en Helpeople'
    from base b where b.is_open and b.helpeople_status in ('Cerrada', 'Anulada')
  union all
  select b.*, 'cerrado_sin_causa_raiz', 'Cerrado sin causa raíz'
    from base b where b.status = 'Cerrado' and b.root_cause_id is null and b.root_cause is null
  union all
  select b.*, 'cierre_incompleto', 'Cerrado sin todos los datos de cierre (tipo de error, impacto, indisponibilidad, corrección o primera entrega)'
    from base b where b.status = 'Cerrado' and (b.error_type_id is null or b.customer_affected is null or b.caused_outage is null
      or b.correction_applied is null or b.resolved_on_first_delivery is null or (b.caused_outage and b.outage_minutes is null))
  union all
  select b.*, 'causa_sin_mapear', 'Causa raíz del histórico sin enlazar al catálogo (pendiente de revisión del líder)'
    from base b where b.root_cause_unmapped
  union all
  select b.*, 'estado_inferido_migracion', 'Estado de gestión inferido en la migración'
    from base b where 'estado_inferido_migracion' = any (b.migration_flags)
  union all
  select b.*, 'sin_gestion', 'Abierto sin gestión hace más de ' || b.days_management || ' días'
    from base b where b.is_open and coalesce(b.last_managed_at, b.received_at) < now() - (b.days_management || ' days')::interval
  union all
  select b.*, 'proveedor_sin_respuesta', 'Escalado al proveedor sin respuesta hace más de ' || b.days_provider || ' días'
    from base b where b.is_open and b.management_status = 'Escalado Al Proveedor'
      and coalesce(b.last_provider_response_at, b.provider_escalated_at, b.last_managed_at, b.received_at) < now() - (b.days_provider || ' days')::interval
  union all
  select b.*, 'vencido_abierto', 'Vencido según Helpeople y aún abierto'
    from base b where b.is_open and b.due_eff < now()
  union all
  select b.*, 'sin_dueno', 'Sin responsable asignado'
    from base b where b.owner_id is null
)
select id, area_id, request_id, subject, application, status, owner_id, owner_name, management_status, helpeople_status,
  due_eff, last_managed_at, reason_code, reason
from reasons;
