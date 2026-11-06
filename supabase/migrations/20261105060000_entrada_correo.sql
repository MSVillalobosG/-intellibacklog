-- INTELLIBACKLOG · Diseño sin construir (C.11): punto de entrada para crear casos desde el correo de asignación de Helpeople.
-- La lectura de Outlook (Microsoft Graph) NO está construida. Cuando exista, un servicio autorizado llamará a esta función con los
-- datos ya extraídos del mensaje. Evita duplicados por el id del mensaje y por el número de solicitud, y registra cada intento.
-- Solo la ejecuta el rol del servidor (no es ejecutable por usuarios de la plataforma).

create function public.ingest_assignment_email(
  p_message_id text, p_received_at timestamptz, p_subject text, p_request_id text, p_application text,
  p_owner_username text, p_affected_user text default null, p_description text default null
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
      select p.id into v_owner from public.profiles p join public.user_roles ur on ur.user_id = p.id
        join public.roles r on r.id = ur.role_id and r.code = 'ANALYST_N2'
        where p.is_active and p.area_id = v_area and lower(p.username) = lower(trim(coalesce(p_owner_username, '')));
      insert into public.cases (request_id, application, subject, affected_user, description, owner_id, origin, received_at)
        values (v_rid, nullif(trim(p_application), ''), left(coalesce(nullif(trim(p_subject), ''), v_rid), 300), nullif(trim(p_affected_user), ''),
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
revoke all on function public.ingest_assignment_email(text, timestamptz, text, text, text, text, text, text) from public, anon, authenticated;
