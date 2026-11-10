-- INTELLIBACKLOG · Correo de asignación real de Helpeople: asunto «Asignación de Servicio No. <solicitud>» y cuerpo con
-- «orden de servicio No.<orden>», Usuario, Teléfono, Ubicación y Descripción. La aplicación NO viene en el correo.
-- Se reemplaza la entrada de correo de la migración anterior (no se había usado) por una con los datos reales.

alter table public.cases add column order_number text;

drop function public.ingest_assignment_email(text, timestamptz, text, text, text, text, text, text);

create function public.ingest_assignment_email(
  p_message_id text, p_received_at timestamptz, p_subject text, p_request_id text, p_order_number text,
  p_owner_username text, p_owner_name text, p_recipient text, p_affected_user text, p_phone text, p_location text,
  p_description text, p_case_subject text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_area uuid := public.default_area_id();
  v_mail uuid; v_status text; v_error text; v_case uuid; v_owner uuid;
  v_rid text := nullif(trim(p_request_id), '');
begin
  if nullif(trim(p_message_id), '') is null then raise exception 'Falta el id del mensaje.'; end if;
  -- El mismo mensaje no se procesa dos veces.
  insert into public.processed_emails (area_id, message_id, received_at, subject, request_id)
    values (v_area, trim(p_message_id), p_received_at, left(p_subject, 500), v_rid)
    on conflict (area_id, message_id) do nothing returning id into v_mail;
  if v_mail is null then return jsonb_build_object('status', 'duplicado', 'reason', 'El mensaje ya se había procesado.'); end if;

  begin
    if v_rid is null then raise exception 'El mensaje no trae el número de solicitud.'; end if;
    select id into v_case from public.cases where area_id = v_area and request_id = v_rid;
    if v_case is not null then
      v_status := 'duplicado'; v_error := 'La solicitud ' || v_rid || ' ya existe.';
    else
      -- Dueño: el destinatario del correo (usuario de su correo); si no coincide, el nombre del saludo contra el nombre del perfil.
      select p.id into v_owner from public.profiles p join public.user_roles ur on ur.user_id = p.id
        join public.roles r on r.id = ur.role_id and r.code = 'ANALYST_N2'
        where p.is_active and p.area_id = v_area and lower(p.username) = lower(trim(coalesce(p_owner_username, '')));
      if v_owner is null and public.normalize_text(p_owner_name) is not null then
        select p.id into v_owner from public.profiles p join public.user_roles ur on ur.user_id = p.id
          join public.roles r on r.id = ur.role_id and r.code = 'ANALYST_N2'
          where p.is_active and p.area_id = v_area and public.normalize_text(p.full_name) = public.normalize_text(p_owner_name)
          limit 2;
      end if;
      insert into public.cases (request_id, order_number, subject, email_subject, assigned_recipient, affected_user, phone, location, description,
          owner_id, origin, received_at)
        values (v_rid, nullif(trim(p_order_number), ''), left(coalesce(nullif(trim(p_case_subject), ''), nullif(trim(p_subject), ''), v_rid), 300),
          left(p_subject, 500), nullif(trim(p_recipient), ''), nullif(trim(p_affected_user), ''), nullif(trim(p_phone), ''), nullif(trim(p_location), ''),
          nullif(trim(p_description), ''), v_owner, 'correo', coalesce(p_received_at, now()))
        returning id into v_case;
      v_status := 'creado';
    end if;
  exception when others then
    v_status := 'rechazado'; v_error := sqlerrm; v_case := null;
  end;

  update public.processed_emails set status = v_status, error = v_error, case_id = v_case where id = v_mail;
  return jsonb_build_object('status', v_status, 'case_id', v_case, 'reason', v_error, 'assigned', v_owner is not null);
end $$;
revoke all on function public.ingest_assignment_email(text, timestamptz, text, text, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;

-- Reporte de Helpeople: además completa la aplicación y el número de orden de los casos que llegaron por correo.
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
