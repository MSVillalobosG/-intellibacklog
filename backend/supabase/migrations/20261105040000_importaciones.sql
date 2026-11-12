-- INTELLIBACKLOG · Fase 6: importaciones (reporte de Helpeople, catálogo de causa raíz y migración del histórico).
-- Las funciones de importación validan el permiso dentro y registran el resultado en `imports`.

alter table public.cases add column legacy_owner text;
alter table public.imports add column rows_skipped int not null default 0;

-- Sin inventar datos en cargas de histórico (ver comentarios en las funciones).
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

  if old.first_response_by_n2_at is null and v_uid is not null then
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

-- Descripción del evento de creación según el origen del caso.
create or replace function public.trg_cases_after_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_owner text;
begin
  perform public.write_audit(new.id, 'CASE_CREATED', null, null, null, null,
    case new.origin
      when 'migracion' then 'Caso migrado desde el Excel histórico: ' || new.request_id
      when 'importacion_helpeople' then 'Caso creado desde el reporte de Helpeople: ' || new.request_id
      else 'Caso creado: ' || new.request_id end);
  insert into public.case_management (case_id, received_by_n2_at) values (new.id, new.received_at);
  if new.owner_id is not null then
    select full_name into v_owner from public.profiles where id = new.owner_id;
    insert into public.case_assignments (case_id, assigned_to, assigned_by) values (new.id, new.owner_id, (select auth.uid()));
    perform public.write_audit(new.id, 'ASSIGNED', 'owner', 'Responsable', null, v_owner, 'Caso asignado a ' || v_owner);
  end if;
  return new;
end $$;

-- Sí/No del Excel en cualquier grafía ("SI", "si", "No ", "N/A"): lo que no se entiende queda vacío, no se adivina.
create function public.parse_bool_es(p text) returns boolean
language sql immutable set search_path = ''
as $$
  select case public.normalize_text(p)
    when 'si' then true when 's' then true when 'yes' then true when 'true' then true when '1' then true
    when 'no' then false when 'n' then false when 'false' then false when '0' then false
    else null end
$$;

-- ---------------------------------------------------------------------------
-- Control de importaciones
-- ---------------------------------------------------------------------------
create function public.start_import(p_type text, p_file text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.current_user_has_permission('cases.import') then raise exception 'Solo el líder puede importar archivos.'; end if;
  if p_type not in ('helpeople', 'catalogo_causa_raiz') then raise exception 'Tipo de importación no válido.'; end if;
  insert into public.imports (area_id, type, file_name, user_id) values (public.current_user_area_id(), p_type, left(p_file, 300), (select auth.uid()))
    returning id into v_id;
  return v_id;
end $$;

create function public.finish_import(p_import_id uuid, p_status text default 'terminada') returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.current_user_has_permission('cases.import') then raise exception 'Solo el líder puede importar archivos.'; end if;
  update public.imports set status = case when p_status = 'fallida' then 'fallida' else 'terminada' end, finished_at = now()
    where id = p_import_id and area_id = public.current_user_area_id() and status = 'en_proceso';
end $$;

-- Suma el resultado de un lote al registro de la importación (los errores se guardan hasta un máximo de 300).
create function public.import_record_batch(p_import_id uuid, p_read int, p_created int, p_updated int, p_rejected int, p_skipped int, p_errors jsonb)
returns void
language sql security definer set search_path = ''
as $$
  update public.imports set
    rows_read = rows_read + p_read, rows_created = rows_created + p_created, rows_updated = rows_updated + p_updated,
    rows_rejected = rows_rejected + p_rejected, rows_skipped = rows_skipped + p_skipped,
    details = case when jsonb_array_length(details) >= 300 then details
      else (select coalesce(jsonb_agg(e), '[]'::jsonb) from (select e from jsonb_array_elements(details || p_errors) e limit 300) s) end
  where id = p_import_id
$$;
revoke all on function public.import_record_batch(uuid, int, int, int, int, int, jsonb) from public, anon, authenticated;

create function public.import_batch_guard(p_import_id uuid, p_type text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_area uuid := public.current_user_area_id();
begin
  if not public.current_user_has_permission('cases.import') then raise exception 'Solo el líder puede importar archivos.'; end if;
  if not exists (select 1 from public.imports where id = p_import_id and area_id = v_area and type = p_type and status = 'en_proceso') then
    raise exception 'La importación no existe o ya terminó.';
  end if;
  return v_area;
end $$;
revoke all on function public.import_batch_guard(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Reporte de Helpeople (Base SN1): actualiza estados, vencimientos y SLA de los casos que ya existen y,
-- según el parámetro, crea o deja "sin registrar" las solicitudes de N2 que no existen. Las demás se omiten.
-- ---------------------------------------------------------------------------
create function public.import_helpeople_batch(p_import_id uuid, p_rows jsonb) returns jsonb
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
        update public.cases set due_at = coalesce((r ->> 'due_at')::timestamptz, due_at), sla_met = coalesce(v_sla, sla_met) where id = v_case.id;
        if v_status is not null then
          update public.case_management set case_status = v_status where case_id = v_case.id and case_status is distinct from v_status;
        end if;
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

-- ---------------------------------------------------------------------------
-- Catálogo de causa raíz (hoja "Causa Raíz Nueva"). Idempotente: lo que ya existe se omite.
-- ---------------------------------------------------------------------------
create function public.import_root_causes_batch(p_import_id uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_area uuid := public.import_batch_guard(p_import_id, 'catalogo_causa_raiz');
  r jsonb; i int := 0;
  n_read int := 0; n_created int := 0; n_rejected int := 0; n_skipped int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_app uuid; v_group text; v_final text; v_code text; v_rows int;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1; n_read := n_read + 1;
    v_code := nullif(trim(r ->> 'code'), '');
    v_app := public.resolve_application(r ->> 'application');
    v_group := case public.normalize_text(r ->> 'group_name') when 'tecnologico' then 'Tecnológico' when 'notecnologico' then 'No tecnológico' else null end;
    v_final := coalesce(nullif(trim(r ->> 'final_cause'), ''), nullif(trim(r ->> 'detail2'), ''), nullif(trim(r ->> 'detail'), ''));
    if v_app is null then
      n_rejected := n_rejected + 1;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', i, 'code', v_code, 'reason', 'La aplicación "' || coalesce(r ->> 'application', '') || '" no existe: créala o agrega su equivalencia.'));
    elsif v_code is null or v_group is null or v_final is null then
      n_rejected := n_rejected + 1;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', i, 'code', v_code, 'reason',
        case when v_code is null then 'Falta el código.' when v_group is null then 'El grupo debe ser Tecnológico o No tecnológico.' else 'No tiene causa final ni detalle.' end));
    else
      insert into public.root_cause_catalog (application_id, code, group_name, origin, origin_detail, detail, detail2, final_cause)
        values (v_app, v_code, v_group, nullif(trim(r ->> 'origin'), ''), nullif(trim(r ->> 'origin_detail'), ''), nullif(trim(r ->> 'detail'), ''),
          nullif(trim(r ->> 'detail2'), ''), v_final)
        on conflict (application_id, code, final_cause) do nothing;
      get diagnostics v_rows = row_count;
      if v_rows = 1 then n_created := n_created + 1; else n_skipped := n_skipped + 1; end if;
    end if;
  end loop;
  perform public.import_record_batch(p_import_id, n_read, n_created, 0, n_rejected, n_skipped, v_errors);
  return jsonb_build_object('read', n_read, 'created', n_created, 'skipped_existing', n_skipped, 'rejected', n_rejected, 'errors', v_errors);
end $$;

revoke all on function public.start_import(text, text), public.finish_import(uuid, text), public.import_helpeople_batch(uuid, jsonb),
  public.import_root_causes_batch(uuid, jsonb) from public, anon;
grant execute on function public.start_import(text, text), public.finish_import(uuid, text), public.import_helpeople_batch(uuid, jsonb),
  public.import_root_causes_batch(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Migración del histórico (hoja CASOS). La ejecuta el script local con el rol del servidor (no es ejecutable por clientes).
-- Idempotente: si el caso ya existe no hace nada. Guarda los valores originales y marca lo dudoso; no inventa datos.
-- ---------------------------------------------------------------------------
create function public.migrate_historic_case(p jsonb) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_area uuid := public.default_area_id();
  v_rid text := nullif(trim(p ->> 'request_id'), '');
  v_id uuid; v_owner uuid; v_flags text[] := '{}';
  v_status_raw text := nullif(trim(p ->> 'management_status'), '');
  v_status text; v_hp text; v_type text; v_app uuid;
  v_cause_text text := nullif(trim(p ->> 'root_cause'), '');
  v_cause uuid; v_group text;
  v_obs text := nullif(p ->> 'observations', '');
begin
  if v_rid is null then raise exception 'La fila no tiene IDSOLICITUD.'; end if;
  if exists (select 1 from public.cases where area_id = v_area and request_id = v_rid) then return 'exists'; end if;

  -- Responsable: el valor de DUEÑO DEL CASO del Excel, enlazado al perfil por usuario; si no hay perfil queda sin asignar.
  if nullif(trim(p ->> 'owner'), '') is not null then
    select id into v_owner from public.profiles where area_id = v_area and lower(username) = lower(trim(p ->> 'owner'));
    if v_owner is null then v_flags := array_append(v_flags, 'dueno_sin_perfil'); end if;
  end if;
  v_app := public.resolve_application(p ->> 'application');
  if nullif(trim(p ->> 'application'), '') is not null and v_app is null then v_flags := array_append(v_flags, 'aplicacion_sin_catalogo'); end if;
  if coalesce((p ->> 'dates_without_time')::boolean, false) then v_flags := array_append(v_flags, 'fechas_sin_hora'); end if;

  select name into v_status from public.management_statuses where public.normalize_text(name) = public.normalize_text(v_status_raw);
  v_hp := (select name from public.helpeople_statuses where public.normalize_text(name) = public.normalize_text(p ->> 'helpeople_status'));
  if v_status_raw is not null and v_status is null then v_flags := array_append(v_flags, 'estado_gestion_no_valido'); end if;
  -- Cerrado en Helpeople y sin estado de gestión: se migra como Cerrada, marcado como inferido (decisión 4).
  if v_status is null and v_status_raw is null and v_hp = 'Cerrada' then
    v_status := 'Cerrada'; v_flags := array_append(v_flags, 'estado_inferido_migracion');
  end if;
  v_type := (select name from public.error_types where public.normalize_text(name) = public.normalize_text(p ->> 'error_type'));
  if nullif(trim(p ->> 'error_type'), '') is not null and v_type is null then v_flags := array_append(v_flags, 'tipo_error_no_valido'); end if;

  -- Causa raíz: siempre se guarda el texto original; se enlaza solo si coincide (normalizado) con «Causa Final» y luego
  -- con «Causa Raíz Detalle» de la misma aplicación. Si no coincide queda «sin mapear» (decisión 6).
  if v_cause_text is not null and v_app is not null then
    select id into v_cause from public.root_cause_catalog
      where application_id = v_app and public.normalize_text(final_cause) = public.normalize_text(v_cause_text) order by code, id limit 1;
    if v_cause is null then
      select id into v_cause from public.root_cause_catalog
        where application_id = v_app and public.normalize_text(detail) = public.normalize_text(v_cause_text) order by code, id limit 1;
    end if;
  end if;
  v_group := case public.normalize_text(p ->> 'root_cause_group') when 'tecnologico' then 'Tecnológico' when 'notecnologico' then 'No tecnológico' else null end;

  insert into public.cases (request_id, provider_service_number, application, subject, owner_id, legacy_owner, origin, received_at, import_bypass, migration_flags)
    values (v_rid, nullif(trim(p ->> 'provider_service_number'), ''), nullif(trim(p ->> 'application'), ''), nullif(trim(p ->> 'subject'), ''), v_owner,
      nullif(trim(p ->> 'owner'), ''), 'migracion', (p ->> 'received_at')::timestamptz, true, v_flags)
    returning id into v_id;

  update public.case_management set
    current_management_status = v_status,
    case_status = v_hp,
    error_type = v_type,
    customer_affected = public.parse_bool_es(p ->> 'customer_affected'),
    escalated_to_n3 = public.parse_bool_es(p ->> 'escalated_to_n3'),
    escalated_to_n3_at = (p ->> 'escalated_to_n3_at')::timestamptz,
    solution_minutes = nullif(p ->> 'solution_minutes', '')::numeric,
    received_by_n2_at = (p ->> 'received_at')::timestamptz,
    first_response_by_n2_at = (p ->> 'first_response_at')::timestamptz,
    closed_at = (p ->> 'closed_at')::timestamptz,
    last_managed_at = (p ->> 'last_managed_at')::timestamptz,
    last_provider_response_at = (p ->> 'last_provider_response_at')::timestamptz,
    resolved_on_first_delivery = public.parse_bool_es(p ->> 'resolved_on_first_delivery'),
    caused_outage = public.parse_bool_es(p ->> 'caused_outage'),
    outage_minutes = nullif(p ->> 'outage_minutes', '')::numeric,
    correction_applied = public.parse_bool_es(p ->> 'correction_applied'),
    root_cause_id = v_cause,
    root_cause_original = v_cause_text,
    root_cause_unmapped = (v_cause_text is not null and v_cause is null),
    root_cause_group = case when v_cause is null then v_group else null end,
    root_cause = case when v_cause is null then v_cause_text else null end,
    observations = v_obs
  where case_id = v_id;

  -- Las observaciones del Excel pasan a un evento de importación con el texto original completo.
  perform public.write_audit_ex(v_id, 'IMPORTED', 'observations', 'Observaciones del Excel histórico', null, v_obs,
    'Caso migrado desde el Excel histórico', jsonb_build_object('source', 'excel', 'flags', to_jsonb(v_flags)));
  update public.cases set import_bypass = false where id = v_id;
  return 'created';
end $$;
revoke all on function public.migrate_historic_case(jsonb) from public, anon, authenticated;
