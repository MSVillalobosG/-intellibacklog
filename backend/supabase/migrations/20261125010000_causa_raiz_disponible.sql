-- INTELLIBACKLOG · Causa raíz siempre disponible y el líder crea causas nuevas.
--
--  1. El analista puede elegir CUALQUIER causa raíz activa del catálogo, no solo las de la aplicación del caso (muchos casos llegan
--     por correo sin aplicación y se quedaban sin opciones). Se reemplaza trg_case_management_before_update con esa única diferencia
--     (copia de 20261117000000). La ficha muestra primero las causas de la aplicación del caso.
--  2. El líder N2 puede CREAR causas raíz (permiso nuevo root_causes.create). Activarlas o desactivarlas sigue siendo del administrador
--     (catalogs.manage). El analista solo elige entre las disponibles.

insert into public.role_permissions (role_id, permission)
select id, 'root_causes.create' from public.roles where code = 'LEADER_N2'
on conflict do nothing;

drop policy if exists root_cause_catalog_insert on public.root_cause_catalog;
create policy root_cause_catalog_insert on public.root_cause_catalog for insert to authenticated
  with check ((select public.current_user_has_permission('catalogs.manage')) or (select public.current_user_has_permission('root_causes.create')));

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
  -- Renombrar un valor de catálogo propaga el texto a los casos: no es una gestión del analista ni debe auditarse caso por caso.
  if current_setting('app.catalog_rename', true) = 'on' then return new; end if;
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
    select name into v_cs from public.helpeople_statuses where public.normalize_text(name) = public.normalize_text(new.case_status) and is_active;
    if not found then raise exception 'Estado del caso no válido: "%".', new.case_status; end if;
    new.case_status := v_cs;
  end if;

  -- 2. Causa raíz: una causa activa del catálogo (el grupo y el texto los pone la base).
  if new.root_cause_id is distinct from old.root_cause_id then
    if new.root_cause_id is null then
      new.root_cause := null; new.root_cause_group := null;
    else
      select * into v_cause from public.root_cause_catalog where id = new.root_cause_id;
      -- Cualquier causa ACTIVA del catálogo (decisión del líder, 25/11/2026): ya no se exige que sea de la aplicación del caso,
      -- porque muchos casos llegan sin aplicación. La lista de la ficha ofrece primero las de la aplicación del caso.
      if not v_bypass and (v_cause.id is null or not v_cause.is_active) then
        raise exception 'La causa raíz no existe o está desactivada. Elige una causa activa del catálogo.';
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
