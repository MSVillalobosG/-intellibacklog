-- INTELLIBACKLOG · Asignación automática del caso por el NOMBRE COMPLETO del analista que aparece en el saludo del correo.
-- Por qué una migración nueva: la lógica vive en la función de base de datos ingest_assignment_email, ya aplicada en el proyecto
-- (20261111000000); las migraciones aplicadas no se editan. La firma NO cambia, así que `create or replace` basta y la función de borde
-- ingest-email sigue funcionando igual.
-- Cambios respecto de la versión anterior:
--   1. Una sola fuente de resolución: public.resolve_analyst_by_name(nombre, área). Compara el nombre normalizado completo (sin
--      distinguir mayúsculas, tildes ni espacios; normalize_text) contra profiles.full_name de perfiles ACTIVOS con rol ANALYST_N2 del
--      área. Sin coincidencias parciales: «Johann» no coincide con «Johann Fernando Pitto Giraldo». Si hay 0 o más de 1 perfil, NO se
--      asigna (la versión anterior tomaba uno de dos arbitrariamente).
--   2. El usuario sacado del destinatario ya no asigna ni sustituye al analista del saludo. El usuario enviado (p_owner_username) solo
--      se usa si el correo no trae nombre (pruebas con --dueno-fijo).
--   3. Sin asignación el caso igualmente se crea, con la marca «analista_sin_identificar», el nombre del saludo en legacy_owner y el
--      motivo (sin_coincidencia | ambiguo | sin_nombre) en processed_emails.payload.owner_resolution y en la respuesta.
--   4. Al asignar el caso a alguien (reasignación del líder), la marca «analista_sin_identificar» se retira sola.

create function public.resolve_analyst_by_name(p_name text, p_area uuid default public.default_area_id())
returns table (owner_id uuid, result text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_key text := public.normalize_text(p_name);
  v_n integer;
  v_id uuid;
begin
  if v_key is null then
    return query select null::uuid, 'sin_nombre'::text; return;
  end if;
  select count(*), min(p.id::text)::uuid into v_n, v_id
    from public.profiles p
    where p.is_active and p.area_id = p_area and public.normalize_text(p.full_name) = v_key
      and exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = p.id and r.code = 'ANALYST_N2');
  if v_n = 1 then return query select v_id, 'asignado'::text;
  elsif v_n = 0 then return query select null::uuid, 'sin_coincidencia'::text;
  else return query select null::uuid, 'ambiguo'::text;
  end if;
end $$;
revoke all on function public.resolve_analyst_by_name(text, uuid) from public, anon, authenticated;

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
            owner_id, legacy_owner, origin, received_at, application_id, due_at, migration_flags)
          values (v_rid, coalesce(v_order, nullif(trim(v_sn1.order_number), '')),
            left(coalesce(nullif(trim(p_case_subject), ''), nullif(trim(p_subject), ''), v_rid), 300),
            left(p_subject, 500), nullif(trim(p_recipient), ''), nullif(trim(p_affected_user), ''), nullif(trim(p_phone), ''), nullif(trim(p_location), ''),
            nullif(trim(p_description), ''), v_owner,
            case when v_owner is null then left(v_owner_name, 200) end, 'correo', coalesce(p_received_at, now()),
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

create function public.trg_cases_clear_unidentified_analyst() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.owner_id is not null and 'analista_sin_identificar' = any (new.migration_flags) then
    new.migration_flags := array_remove(new.migration_flags, 'analista_sin_identificar');
  end if;
  return new;
end $$;
create trigger cases_clear_unidentified_analyst before update of owner_id on public.cases
  for each row when (new.owner_id is distinct from old.owner_id) execute function public.trg_cases_clear_unidentified_analyst();
