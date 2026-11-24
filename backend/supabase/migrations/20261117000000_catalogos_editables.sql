-- INTELLIBACKLOG · Listas del Excel (hoja «parametros») administrables: renombrar, ampliar, activar/desactivar y auditar.
-- Migración LOCAL, pendiente de autorización. No borra datos.
--
-- QUÉ CAMBIA Y POR QUÉ
--  1. ESTADO DEL CASO (helpeople_statuses) pasa a ser un catálogo administrable: columna is_active, permisos de escritura para el administrador
--     (catalogs.manage) y el ESTADO CASO que elige el analista solo admite valores activos. Los seis valores actuales los usan la importación de
--     SN1 (se emparejan por nombre) y las reglas de inconsistencias: no se renombran, pero sí se pueden desactivar; los nuevos sí se renombran.
--  2. GRUPOS DE CAUSA RAÍZ: de una restricción fija (Tecnológico / No tecnológico) a la tabla root_cause_groups. Cada grupo declara el indicador
--     del tablero al que cuenta (tecnologico, no_tecnologico u otro); el tablero ya no compara textos. Las importaciones traducen el texto del
--     grupo con resolve_root_cause_group (por nombre y, para los dos grupos base, por su indicador).
--  3. RENOMBRAR: estados de gestión (excepto los del sistema), tipos de error, aplicaciones, proveedores, estados del caso (excepto los seis de
--     SN1) y grupos de causa raíz. El nombre se propaga a los casos existentes (columnas de texto copiadas) en la misma transacción. La
--     propagación marca la transacción con app.catalog_rename = 'on' y las funciones de gestión de casos se apartan: no es gestión del analista
--     (no toca la primera respuesta ni la última gestión) ni se audita caso por caso. Al renombrar una aplicación el nombre anterior queda como
--     equivalencia, para que las importaciones con la grafía vieja sigan resolviendo. También se puede cambiar de categoría un estado de gestión
--     que no sea del sistema (se reajusta el estado de lista de los casos que lo tienen).
--  4. catalog_audit_log: historial inmutable de altas, renombres, activaciones y cambios de las listas, con autor y fecha.
--  5. Se reemplazan (create or replace, misma firma): protect_catalog_keys, trg_case_management_before_update/after_update y
--     trg_cases_after_update_fields (solo agregan la salida temprana de la propagación; el primero además exige ESTADO CASO activo),
--     dashboard_metrics, import_root_causes_batch y migrate_historic_case (solo la traducción del grupo).

-- ---------------------------------------------------------------------------
-- 1. Estado del caso
-- ---------------------------------------------------------------------------
alter table public.helpeople_statuses add column is_active boolean not null default true;
create unique index helpeople_statuses_name_norm on public.helpeople_statuses (public.normalize_text(name));
grant insert (name, sort_order), update (name, sort_order, is_active) on public.helpeople_statuses to authenticated;
create policy helpeople_statuses_insert on public.helpeople_statuses for insert to authenticated
  with check ((select public.current_user_has_permission('catalogs.manage')));
create policy helpeople_statuses_update on public.helpeople_statuses for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));
-- El nombre ahora puede cambiar (solo los no protegidos): el cambio se propaga a los casos por la propia clave foránea.
alter table public.case_management drop constraint if exists case_management_case_status_fk;
alter table public.case_management add constraint case_management_case_status_fk
  foreign key (case_status) references public.helpeople_statuses (name) on update cascade not valid;

-- ---------------------------------------------------------------------------
-- 2. Grupos de causa raíz
-- ---------------------------------------------------------------------------
create table public.root_cause_groups (
  id smallint generated always as identity primary key,
  name text not null unique check (length(trim(name)) > 0),
  bucket text not null default 'otro' check (bucket in ('tecnologico', 'no_tecnologico', 'otro')),
  sort_order int not null default 0,
  is_base boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index root_cause_groups_name_norm on public.root_cause_groups (public.normalize_text(name));
insert into public.root_cause_groups (name, bucket, sort_order, is_base) values
  ('Tecnológico', 'tecnologico', 1, true), ('No tecnológico', 'no_tecnologico', 2, true);
alter table public.root_cause_groups enable row level security;
revoke all on public.root_cause_groups from anon, authenticated;
grant select on public.root_cause_groups to authenticated;
grant insert (name, bucket, sort_order), update (name, bucket, sort_order, is_active) on public.root_cause_groups to authenticated;
create policy root_cause_groups_select on public.root_cause_groups for select to authenticated using (true);
create policy root_cause_groups_insert on public.root_cause_groups for insert to authenticated
  with check ((select public.current_user_has_permission('catalogs.manage')));
create policy root_cause_groups_update on public.root_cause_groups for update to authenticated
  using ((select public.current_user_has_permission('catalogs.manage'))) with check ((select public.current_user_has_permission('catalogs.manage')));
alter table public.root_cause_catalog drop constraint if exists root_cause_catalog_group_name_check;
alter table public.root_cause_catalog add constraint root_cause_catalog_group_fk
  foreign key (group_name) references public.root_cause_groups (name) on update cascade;

-- Traduce el texto de un grupo (de un Excel o de un reporte) al nombre vigente: primero por nombre y, si no, los textos clásicos
-- «tecnológico» / «no tecnológico» al grupo base de su indicador (así siguen funcionando aunque el grupo se renombre).
create function public.resolve_root_cause_group(p text) returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select name from public.root_cause_groups where public.normalize_text(name) = public.normalize_text(p) limit 1),
    (select name from public.root_cause_groups
       where is_base and bucket = case public.normalize_text(p) when 'tecnologico' then 'tecnologico' when 'notecnologico' then 'no_tecnologico' end
       order by id limit 1))
$$;
revoke all on function public.resolve_root_cause_group(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Historial de cambios de las listas (inmutable)
-- ---------------------------------------------------------------------------
create table public.catalog_audit_log (
  id bigint generated always as identity primary key,
  catalog text not null,
  entity text not null,
  action text not null check (action in ('creado', 'renombrado', 'activado', 'desactivado', 'modificado')),
  old_value text,
  new_value text,
  details jsonb not null default '{}'::jsonb,
  actor_id uuid,
  actor_name text not null,
  created_at timestamptz not null default now()
);
create index catalog_audit_log_created_idx on public.catalog_audit_log (created_at desc);
alter table public.catalog_audit_log enable row level security;
revoke all on public.catalog_audit_log from anon, authenticated;
grant select on public.catalog_audit_log to authenticated;
create policy catalog_audit_log_select on public.catalog_audit_log for select to authenticated
  using ((select public.current_user_has_permission('catalogs.manage')));
create trigger catalog_audit_log_immutable before update or delete on public.catalog_audit_log
  for each row execute function public.block_audit_changes();
create trigger catalog_audit_log_no_truncate before truncate on public.catalog_audit_log
  for each statement execute function public.block_audit_changes();

create function public.trg_catalog_audit() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_new jsonb := to_jsonb(new);
  v_uid uuid := (select auth.uid());
  v_actor text := coalesce((select full_name from public.profiles where id = (select auth.uid())), 'Sistema');
  v_entity text := coalesce(v_new ->> 'id', v_new ->> 'name');
  v_diff jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.catalog_audit_log (catalog, entity, action, new_value, actor_id, actor_name)
      values (tg_table_name, v_entity, 'creado', v_new ->> 'name', v_uid, v_actor);
    return null;
  end if;
  if (v_old ->> 'name') is distinct from (v_new ->> 'name') then
    insert into public.catalog_audit_log (catalog, entity, action, old_value, new_value, actor_id, actor_name)
      values (tg_table_name, v_entity, 'renombrado', v_old ->> 'name', v_new ->> 'name', v_uid, v_actor);
  end if;
  if (v_old ->> 'is_active') is distinct from (v_new ->> 'is_active') then
    insert into public.catalog_audit_log (catalog, entity, action, old_value, new_value, actor_id, actor_name)
      values (tg_table_name, v_entity, case when (v_new ->> 'is_active')::boolean then 'activado' else 'desactivado' end, v_new ->> 'name', v_new ->> 'name', v_uid, v_actor);
  end if;
  select coalesce(jsonb_object_agg(k, jsonb_build_object('antes', v_old -> k, 'despues', v_new -> k)), '{}'::jsonb) into v_diff
    from jsonb_object_keys(v_new) k where k not in ('name', 'is_active', 'created_at') and (v_old -> k) is distinct from (v_new -> k);
  if v_diff <> '{}'::jsonb then
    insert into public.catalog_audit_log (catalog, entity, action, new_value, details, actor_id, actor_name)
      values (tg_table_name, v_entity, 'modificado', v_new ->> 'name', v_diff, v_uid, v_actor);
  end if;
  return null;
end $$;
revoke all on function public.trg_catalog_audit() from public, anon, authenticated;
create trigger catalog_audit after insert or update on public.providers for each row execute function public.trg_catalog_audit();
create trigger catalog_audit after insert or update on public.applications for each row execute function public.trg_catalog_audit();
create trigger catalog_audit after insert or update on public.management_statuses for each row execute function public.trg_catalog_audit();
create trigger catalog_audit after insert or update on public.error_types for each row execute function public.trg_catalog_audit();
create trigger catalog_audit after insert or update on public.helpeople_statuses for each row execute function public.trg_catalog_audit();
create trigger catalog_audit after insert or update on public.root_cause_groups for each row execute function public.trg_catalog_audit();

-- ---------------------------------------------------------------------------
-- 4. Renombres: marca de transacción y propagación a los casos
-- ---------------------------------------------------------------------------
create function public.trg_catalog_flag() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (to_jsonb(new) ->> 'name') is distinct from (to_jsonb(old) ->> 'name') or (to_jsonb(new) ->> 'category') is distinct from (to_jsonb(old) ->> 'category') then
    perform set_config('app.catalog_rename', 'on', true);   -- solo vale dentro de esta transacción
  end if;
  return new;
end $$;

create function public.trg_catalog_propagate() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_list text;
begin
  if tg_table_name = 'management_statuses' then
    if new.name is distinct from old.name then
      update public.case_management set current_management_status = new.name where management_status_id = new.id;
    end if;
    if new.category is distinct from old.category then
      v_list := case new.category when 'en_gestion' then 'En gestión' when 'pendiente_tercero' then 'Pendiente de tercero'
        when 'escalado' then 'Escalado' when 'cerrado' then 'Cerrado' else 'Asignado' end;
      update public.cases c set status = v_list from public.case_management cm
        where cm.case_id = c.id and cm.management_status_id = new.id and c.voided_at is null and c.status is distinct from v_list;
    end if;
  elsif tg_table_name = 'error_types' then
    update public.case_management set error_type = new.name where error_type_id = new.id;
  elsif tg_table_name = 'applications' then
    update public.cases set application = new.name where application_id = new.id;
    if public.normalize_text(old.name) is distinct from public.normalize_text(new.name) then
      insert into public.application_aliases (alias, application_id) values (old.name, new.id) on conflict (alias_norm) do nothing;
    end if;
  elsif tg_table_name = 'providers' then
    update public.case_management cm set provider_name = new.name
      where cm.provider_name = old.name and cm.case_id in (
        select c.id from public.cases c join public.applications a on a.id = c.application_id where a.provider_id = new.id);
  elsif tg_table_name = 'root_cause_groups' then
    update public.case_management set root_cause_group = new.name where root_cause_group = old.name;
  end if;
  return null;
end $$;
revoke all on function public.trg_catalog_propagate() from public, anon, authenticated;

create trigger catalog_rename_flag before update on public.management_statuses for each row
  when (old.name is distinct from new.name or old.category is distinct from new.category) execute function public.trg_catalog_flag();
create trigger catalog_rename_flag before update on public.error_types for each row when (old.name is distinct from new.name) execute function public.trg_catalog_flag();
create trigger catalog_rename_flag before update on public.applications for each row when (old.name is distinct from new.name) execute function public.trg_catalog_flag();
create trigger catalog_rename_flag before update on public.providers for each row when (old.name is distinct from new.name) execute function public.trg_catalog_flag();
create trigger catalog_rename_flag before update on public.helpeople_statuses for each row when (old.name is distinct from new.name) execute function public.trg_catalog_flag();
create trigger catalog_rename_flag before update on public.root_cause_groups for each row when (old.name is distinct from new.name) execute function public.trg_catalog_flag();

create trigger catalog_propagate after update on public.management_statuses for each row
  when (old.name is distinct from new.name or old.category is distinct from new.category) execute function public.trg_catalog_propagate();
create trigger catalog_propagate after update on public.error_types for each row when (old.name is distinct from new.name) execute function public.trg_catalog_propagate();
create trigger catalog_propagate after update on public.applications for each row when (old.name is distinct from new.name) execute function public.trg_catalog_propagate();
create trigger catalog_propagate after update on public.providers for each row when (old.name is distinct from new.name) execute function public.trg_catalog_propagate();
create trigger catalog_propagate after update on public.root_cause_groups for each row when (old.name is distinct from new.name) execute function public.trg_catalog_propagate();

-- ---------------------------------------------------------------------------
-- 5. Qué se protege ahora
-- ---------------------------------------------------------------------------
create or replace function public.protect_catalog_keys() returns trigger
language plpgsql set search_path = ''
as $$
declare v_sys boolean;
begin
  if tg_table_name = 'management_statuses' then
    v_sys := old.is_closing or public.normalize_text(old.name) in ('escaladoalproveedor', 'diagnosticosn2', 'cerrada');
    if new.is_closing is distinct from old.is_closing then
      raise exception 'Un estado de gestión no pasa de «cierra el caso» a «no cierra»: crea uno nuevo y desactiva este.';
    end if;
    if v_sys and (new.name is distinct from old.name or new.category is distinct from old.category) then
      raise exception 'Este estado lo usan las reglas del sistema: no se puede renombrar ni cambiar de categoría.';
    end if;
    if old.is_active and not new.is_active and v_sys then
      raise exception 'Este estado lo usan las reglas del sistema y no se puede desactivar.';
    end if;
  elsif tg_table_name = 'helpeople_statuses' then
    if new.name is distinct from old.name and public.normalize_text(old.name) in ('abierta', 'aceptada', 'pendienteporaceptacion', 'suspendida', 'cerrada', 'anulada') then
      raise exception 'Este estado lo usan la importación de Helpeople y las reglas del sistema: no se puede renombrar. Puedes desactivarlo o crear otro.';
    end if;
  elsif tg_table_name = 'root_cause_groups' then
    if old.is_active and not new.is_active and old.is_base then
      raise exception 'Este grupo lo usan los indicadores del tablero y no se puede desactivar.';
    end if;
    if new.bucket is distinct from old.bucket and exists (select 1 from public.root_cause_catalog where group_name = old.name) then
      raise exception 'Este grupo ya tiene causas raíz: el indicador al que cuenta no se cambia.';
    end if;
  elsif tg_table_name = 'root_cause_catalog' then
    if new.application_id is distinct from old.application_id or new.code is distinct from old.code or new.final_cause is distinct from old.final_cause
      or (new.group_name is distinct from old.group_name and coalesce(current_setting('app.catalog_rename', true), '') <> 'on') then
      raise exception 'Una causa raíz no se puede modificar porque los casos ya la usan: crea una nueva y desactiva esta.';
    end if;
  end if;
  return new;
end $$;
create trigger helpeople_statuses_protect before update on public.helpeople_statuses for each row execute function public.protect_catalog_keys();
create trigger root_cause_groups_protect before update on public.root_cause_groups for each row execute function public.protect_catalog_keys();

-- 6. Las funciones de gestión se apartan durante la propagación de un renombre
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
  -- Renombrar un valor de catálogo propaga el texto a los casos: no es una gestión del analista ni debe auditarse caso por caso.
  if current_setting('app.catalog_rename', true) = 'on' then return new; end if;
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

create or replace function public.trg_cases_after_update_fields() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare r record; v_old jsonb := to_jsonb(old); v_new jsonb := to_jsonb(new);
begin
  -- Renombrar un valor de catálogo propaga el texto a los casos: no es una gestión del analista ni debe auditarse caso por caso.
  if current_setting('app.catalog_rename', true) = 'on' then return new; end if;
  for r in select * from (values
    ('provider_service_number', 'Ticket del proveedor'),
    ('subject', 'Asunto del caso'),
    ('application', 'Aplicación')
  ) as t (col, label)
  loop
    if (v_old -> r.col) is distinct from (v_new -> r.col) then
      perform public.write_audit(new.id, 'FIELD_CHANGED', r.col, r.label, v_old ->> r.col, v_new ->> r.col, r.label || ' actualizado');
    end if;
  end loop;
  return new;
end $$;

-- 7. Tablero e importaciones: los grupos salen de la lista, no de textos fijos
create or replace function public.dashboard_metrics(
  p_from date default null, p_to date default null, p_application text default null, p_owner uuid default null
) returns jsonb
language sql stable set search_path = ''
as $$
  with b as (
    select c.id, c.application, c.owner_id, coalesce(o.full_name, 'Sin asignar') as owner_name, c.status, c.received_at,
      coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
      cm.closed_at, cm.customer_affected, cm.outage_minutes, cm.resolved_on_first_delivery, cm.root_cause_group, cm.root_cause_id, cm.root_cause
    from public.cases c
    left join public.case_management cm on cm.case_id = c.id
    left join public.profiles o on o.id = c.owner_id
    where c.voided_at is null
      and (p_from is null or (c.received_at at time zone 'America/Bogota')::date >= p_from)
      and (p_to is null or (c.received_at at time zone 'America/Bogota')::date <= p_to)
      and (p_application is null or c.application = p_application)
      and (p_owner is null or c.owner_id = p_owner)
  ), open_cases as (
    select * from b where status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado')
  ), closed as (
    select * from b where status = 'Cerrado'
  ), months as (
    select m, count(*) filter (where kind = 'r') as received, count(*) filter (where kind = 'c') as closed
    from (
      select date_trunc('month', received_at at time zone 'America/Bogota')::date as m, 'r' as kind from b where received_at is not null
      union all
      select date_trunc('month', closed_at at time zone 'America/Bogota')::date, 'c' from closed where closed_at is not null
    ) e group by m
  )
  select jsonb_build_object(
    'open', (select count(*) from open_cases),
    'due_soon', (select count(*) from open_cases where due_eff >= now()
      and (due_eff at time zone 'America/Bogota')::date <= (now() at time zone 'America/Bogota')::date + 1),
    'overdue', (select count(*) from open_cases where due_eff < now()),
    'closed', (select count(*) from closed),
    'closed_this_month', (select count(*) from closed
      where date_trunc('month', closed_at at time zone 'America/Bogota') = date_trunc('month', now() at time zone 'America/Bogota')),
    'sla_pct', (select round(100.0 * count(*) filter (where closed_at <= due_eff) / nullif(count(*) filter (where due_eff is not null), 0), 1) from closed),
    'first_delivery_pct', (select round(100.0 * count(*) filter (where resolved_on_first_delivery) / nullif(count(*) filter (where resolved_on_first_delivery is not null), 0), 1) from closed),
    'technological_pct', (select round(100.0 * count(*) filter (where exists (select 1 from public.root_cause_groups g where g.name = k.root_cause_group and g.bucket = 'tecnologico')) / nullif(count(*) filter (where k.root_cause_group is not null), 0), 1) from closed k),
    'non_technological_pct', (select round(100.0 * count(*) filter (where exists (select 1 from public.root_cause_groups g where g.name = k.root_cause_group and g.bucket = 'no_tecnologico')) / nullif(count(*) filter (where k.root_cause_group is not null), 0), 1) from closed k),
    'without_root_cause_pct', (select round(100.0 * count(*) filter (where root_cause_id is null and root_cause is null) / nullif(count(*), 0), 1) from closed),
    'customer_affected', (select count(*) from b where customer_affected),
    'outage_minutes', (select coalesce(sum(outage_minutes), 0) from b),
    'load_by_analyst', (select coalesce(jsonb_agg(jsonb_build_object('name', owner_name, 'count', n) order by n desc, owner_name), '[]'::jsonb)
      from (select owner_name, count(*) n from open_cases group by owner_name) s),
    'by_application', (select coalesce(jsonb_agg(jsonb_build_object('name', application, 'count', n) order by n desc, application), '[]'::jsonb)
      from (select coalesce(application, 'Sin aplicación') as application, count(*) n from b group by 1 order by n desc, 1 limit 15) s),
    'top_root_causes', (select coalesce(jsonb_agg(jsonb_build_object('name', root_cause, 'count', n) order by n desc, root_cause), '[]'::jsonb)
      from (select root_cause, count(*) n from closed where root_cause is not null group by root_cause order by n desc, root_cause limit 10) s),
    'monthly_trend', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'), 'received', received, 'closed', closed) order by m), '[]'::jsonb)
      from (select * from months order by m desc limit 12) s)
  )
$$;

create or replace function public.import_root_causes_batch(p_import_id uuid, p_rows jsonb) returns jsonb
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
    v_group := public.resolve_root_cause_group(r ->> 'group_name');
    v_final := coalesce(nullif(trim(r ->> 'final_cause'), ''), nullif(trim(r ->> 'detail2'), ''), nullif(trim(r ->> 'detail'), ''));
    if v_app is null then
      n_rejected := n_rejected + 1;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', i, 'code', v_code, 'reason', 'La aplicación "' || coalesce(r ->> 'application', '') || '" no existe: créala o agrega su equivalencia.'));
    elsif v_code is null or v_group is null or v_final is null then
      n_rejected := n_rejected + 1;
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('row', i, 'code', v_code, 'reason',
        case when v_code is null then 'Falta el código.' when v_group is null then 'El grupo no existe en la lista de grupos de causa raíz.' else 'No tiene causa final ni detalle.' end));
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

create or replace function public.migrate_historic_case(p jsonb) returns text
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
  v_group := public.resolve_root_cause_group(p ->> 'root_cause_group');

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
