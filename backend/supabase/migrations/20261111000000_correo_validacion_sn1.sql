-- INTELLIBACKLOG · Correo de asignación: validación de identificadores contra Base SN1 y conservación del mensaje original.
-- Reemplaza ingest_assignment_email (misma lógica de duplicados y de dueño) y agrega:
--   1. El mensaje extraído y sus metadatos (buzón, carpeta, EntryID, StoreID, Internet Message ID, remitente, número de asignación,
--      referencias de negocio…) se guardan en processed_emails.payload. La tabla no tiene políticas de lectura: solo el servidor la ve.
--   2. Validación contra la copia de Base SN1 (helpeople_requests):
--      · la solicitud existe y su orden coincide (o falta una de las dos) → se crea el caso y se completa con Base SN1;
--      · la solicitud existe pero su orden es otra, o los números aparecen intercambiados (el del asunto es una orden o el del cuerpo
--        es una solicitud) → estado «revision»: NO se crea el caso y el motivo queda registrado;
--      · Base SN1 aún no tiene la solicitud → se crea el caso con la marca «pendiente_validacion_sn1» (el reporte de Helpeople la
--        completa después). Nunca se inventa una relación con otra orden.
--   3. Un mensaje en «revision» o «rechazado» se puede reenviar y se vuelve a evaluar; uno «creado» o «duplicado» no.

alter table public.processed_emails drop constraint processed_emails_status_check;
alter table public.processed_emails add constraint processed_emails_status_check
  check (status in ('pendiente', 'creado', 'duplicado', 'rechazado', 'revision'));
alter table public.processed_emails add column payload jsonb not null default '{}'::jsonb;
alter table public.processed_emails add column updated_at timestamptz;

drop function public.ingest_assignment_email(text, timestamptz, text, text, text, text, text, text, text, text, text, text, text);

create function public.ingest_assignment_email(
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
        -- Los datos del correo se conservan tal cual; Base SN1 solo completa lo que el correo no trae (aplicación, vencimiento,
        -- orden si faltaba y estado de Helpeople). La aplicación se toma solo si está en el catálogo: no se inventa.
        insert into public.cases (request_id, order_number, subject, email_subject, assigned_recipient, affected_user, phone, location, description,
            owner_id, origin, received_at, application_id, due_at, migration_flags)
          values (v_rid, coalesce(v_order, nullif(trim(v_sn1.order_number), '')),
            left(coalesce(nullif(trim(p_case_subject), ''), nullif(trim(p_subject), ''), v_rid), 300),
            left(p_subject, 500), nullif(trim(p_recipient), ''), nullif(trim(p_affected_user), ''), nullif(trim(p_phone), ''), nullif(trim(p_location), ''),
            nullif(trim(p_description), ''), v_owner, 'correo', coalesce(p_received_at, now()),
            case when v_sn1_found then public.resolve_application(v_sn1.application) end,
            case when v_sn1_found then v_sn1.due_at end,
            case when v_sn1_found then '{}'::text[] else array['pendiente_validacion_sn1'] end)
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
    payload = payload || jsonb_build_object('sn1', v_sn1_result), updated_at = now() where id = v_mail;
  return jsonb_build_object('status', v_status, 'case_id', v_case, 'reason', v_error, 'assigned', v_owner is not null, 'sn1', v_sn1_result);
end $$;
revoke all on function public.ingest_assignment_email(text, timestamptz, text, text, text, text, text, text, text, text, text, text, text, jsonb)
  from public, anon, authenticated;

-- Cuando Base SN1 (reporte de Helpeople) trae después la solicitud de un caso creado por correo, la marca «pendiente_validacion_sn1»
-- se quita. Si la orden de Base SN1 es distinta de la del correo, el caso queda marcado «orden_distinta_sn1» (no se sobrescribe ninguna).
create function public.trg_helpeople_requests_validate_email_cases() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.cases c set migration_flags = (
      select coalesce(array_agg(distinct f), '{}'::text[]) from unnest(
        array_remove(c.migration_flags, 'pendiente_validacion_sn1')
        || case when nullif(trim(new.order_number), '') is not null and nullif(trim(c.order_number), '') is not null
                  and trim(new.order_number) <> trim(c.order_number) then array['orden_distinta_sn1'] else '{}'::text[] end) f)
    where c.area_id = new.area_id and c.request_id = new.request_id and c.origin = 'correo'
      and ('pendiente_validacion_sn1' = any(c.migration_flags)
        or (nullif(trim(new.order_number), '') is not null and nullif(trim(c.order_number), '') is not null and trim(new.order_number) <> trim(c.order_number)
            and not ('orden_distinta_sn1' = any(c.migration_flags))));
  return new;
end $$;
revoke all on function public.trg_helpeople_requests_validate_email_cases() from public, anon, authenticated;
create trigger helpeople_requests_validate_email_cases after insert or update on public.helpeople_requests
  for each row execute function public.trg_helpeople_requests_validate_email_cases();
