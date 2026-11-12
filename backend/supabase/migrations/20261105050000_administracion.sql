-- INTELLIBACKLOG · Fase 8: administración de catálogos y parámetros con reglas que protegen la integridad.
-- Los catálogos se activan y desactivan, nunca se borran (no hay permiso de borrado). Los datos que otros registros copian o usan
-- por nombre (estados, tipos de error, aplicaciones, causas raíz) no se renombran: se crea uno nuevo y se desactiva el anterior.

create function public.validate_app_parameter() returns trigger
language plpgsql set search_path = ''
as $$
begin
  case new.key
    when 'days_without_management', 'days_without_provider_response' then
      if new.value !~ '^[1-9][0-9]{0,2}$' or new.value::int > 365 then
        raise exception 'El valor debe ser un número entero de días entre 1 y 365.';
      end if;
    when 'hours_due_soon' then
      if new.value !~ '^[1-9][0-9]{0,3}$' or new.value::int > 720 then
        raise exception 'El valor debe ser un número entero de horas entre 1 y 720.';
      end if;
    when 'solution_time_mode' then
      if new.value <> 'calendario' then raise exception 'Por ahora el tiempo de solución solo se calcula en minutos calendario.'; end if;
    when 'first_response_rule' then
      if new.value <> 'primer_evento' then raise exception 'Por ahora la primera respuesta es el primer evento hecho por un usuario.'; end if;
    when 'priority_source' then
      if new.value <> 'analista' then raise exception 'Por ahora la prioridad la define el analista.'; end if;
    when 'helpeople_owner_column' then
      if new.value not in ('USUARIO RADICA', 'USUARIO RESPONSABLE OT') then raise exception 'La columna debe ser USUARIO RADICA o USUARIO RESPONSABLE OT.'; end if;
    when 'helpeople_unregistered_mode' then
      if new.value not in ('sin_registrar', 'crear') then raise exception 'El valor debe ser sin_registrar o crear.'; end if;
    else
      raise exception 'Parámetro desconocido.';
  end case;
  new.updated_at := now();
  return new;
end $$;
create trigger app_parameters_validate before update on public.app_parameters
  for each row execute function public.validate_app_parameter();

create function public.protect_catalog_keys() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_table_name = 'management_statuses' then
    if new.name is distinct from old.name or new.category is distinct from old.category or new.is_closing is distinct from old.is_closing then
      raise exception 'El nombre y la categoría de un estado de gestión no se pueden cambiar: crea uno nuevo y desactiva este.';
    end if;
    if old.is_active and not new.is_active and (old.is_closing or public.normalize_text(old.name) in ('escaladoalproveedor', 'diagnosticosn2')) then
      raise exception 'Este estado lo usan las reglas del sistema y no se puede desactivar.';
    end if;
  elsif tg_table_name = 'error_types' then
    if new.name is distinct from old.name then raise exception 'El nombre de un tipo de error no se puede cambiar: crea uno nuevo y desactiva este.'; end if;
  elsif tg_table_name = 'applications' then
    if new.name is distinct from old.name then raise exception 'El nombre de una aplicación no se puede cambiar: agrega una equivalencia de nombre.'; end if;
  elsif tg_table_name = 'root_cause_catalog' then
    if new.application_id is distinct from old.application_id or new.code is distinct from old.code
      or new.final_cause is distinct from old.final_cause or new.group_name is distinct from old.group_name then
      raise exception 'Una causa raíz no se puede modificar porque los casos ya la usan: crea una nueva y desactiva esta.';
    end if;
  end if;
  return new;
end $$;
create trigger management_statuses_protect before update on public.management_statuses for each row execute function public.protect_catalog_keys();
create trigger error_types_protect before update on public.error_types for each row execute function public.protect_catalog_keys();
create trigger applications_protect before update on public.applications for each row execute function public.protect_catalog_keys();
create trigger root_cause_catalog_protect before update on public.root_cause_catalog for each row execute function public.protect_catalog_keys();

create index root_cause_catalog_search_idx on public.root_cause_catalog (application_id, code);
