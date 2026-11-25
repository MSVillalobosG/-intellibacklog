-- INTELLIBACKLOG · El analista rechaza un caso que no es suyo.
--
-- Al analista le llegan a veces casos que no le corresponden. Puede RECHAZARLOS con un motivo:
--  · El caso sale de sus bandejas y de todo lo demás: se marca como anulado (voided_at, status «Anulado»), que las bandejas, el tablero,
--    las inconsistencias y el cruce con SN1 ya excluyen, y además queda marcado como rechazado (rejected_at, rejected_by, reject_reason).
--  · Nadie más lo ve: la política de lectura de cases oculta los rechazados al líder (y por tanto a la vista completa, las exportaciones,
--    las métricas, el historial y la trazabilidad del equipo, que leen con la RLS de quien consulta). El administrador ya no ve casos.
--  · Solo el analista que lo rechazó lo ve, en su opción «Casos rechazados», y puede restaurarlo si se equivocó.
-- No se borra nada: el caso y su historial se conservan en la base (como cualquier anulación), solo dejan de mostrarse.

alter table public.cases add column if not exists rejected_at timestamptz;
alter table public.cases add column if not exists rejected_by uuid references public.profiles (id);
alter table public.cases add column if not exists reject_reason text;
create index if not exists cases_rejected_by_idx on public.cases (rejected_by) where rejected_at is not null;

-- Nuevos tipos de evento del historial.
alter table public.case_audit_log drop constraint case_audit_log_event_type_check;
alter table public.case_audit_log add constraint case_audit_log_event_type_check check (event_type in (
  'CASE_CREATED', 'ASSIGNED', 'REASSIGNED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'MANAGEMENT_UPDATED',
  'NOVELTY', 'ESCALATED', 'DATES_UPDATED', 'RESULT_UPDATED', 'ROOT_CAUSE_UPDATED', 'CASE_CLOSED', 'CASE_REOPENED',
  'PROVIDER_ESCALATED', 'PROVIDER_RESPONSE', 'CASE_VOIDED', 'IMPORTED', 'FIELD_CHANGED', 'CASE_REJECTED', 'CASE_RESTORED'
));

-- Lectura de casos: el dueño ve los suyos (también los que rechazó); el equipo (líder) ve los de su área SALVO los rechazados.
drop policy cases_select on public.cases;
create policy cases_select on public.cases for select to authenticated
  using ((owner_id = (select auth.uid()) and (select public.current_user_has_permission('cases.read.own')))
    or ((select public.current_user_has_permission('cases.read.team')) and area_id = (select public.current_user_area_id()) and rejected_at is null));

-- Rechazar: solo el analista dueño, con el caso abierto, y con un motivo.
create or replace function public.reject_case(p_case_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.current_user_has_permission('cases.manage.own') then raise exception 'Solo el analista dueño del caso puede rechazarlo.'; end if;
  if length(v_reason) < 5 then raise exception 'Indica por qué el caso no es tuyo (mínimo 5 caracteres).'; end if;
  update public.cases
    set rejected_at = now(), rejected_by = (select auth.uid()), reject_reason = left(v_reason, 500),
        voided_at = now(), voided_by = (select auth.uid()), void_reason = 'Rechazado por el analista: ' || left(v_reason, 480), status = 'Anulado'
    where id = p_case_id and owner_id = (select auth.uid()) and voided_at is null
      and status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado');
  if not found then raise exception 'No existe el caso, no es tuyo o ya no está abierto.'; end if;
  perform public.write_audit_ex(p_case_id, 'CASE_REJECTED', null, null, null, null, 'Caso rechazado: ' || v_reason, jsonb_build_object('reason', v_reason));
end $$;

-- Restaurar: solo quien lo rechazó, si sigue siendo el dueño. Vuelve al estado que le corresponde según su estado de gestión.
create or replace function public.restore_rejected_case(p_case_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_status text;
begin
  select case ms.category when 'en_gestion' then 'En gestión' when 'pendiente_tercero' then 'Pendiente de tercero' when 'escalado' then 'Escalado'
           else 'Asignado' end
    into v_status
    from public.cases c
    left join public.case_management cm on cm.case_id = c.id
    left join public.management_statuses ms on ms.name = cm.current_management_status
    where c.id = p_case_id and c.rejected_at is not null and c.rejected_by = (select auth.uid()) and c.owner_id = (select auth.uid());
  if v_status is null then raise exception 'No existe el caso rechazado o no puedes restaurarlo.'; end if;
  update public.cases
    set rejected_at = null, rejected_by = null, reject_reason = null, voided_at = null, voided_by = null, void_reason = null, status = v_status
    where id = p_case_id;
  perform public.write_audit_ex(p_case_id, 'CASE_RESTORED', null, null, null, null, 'Caso restaurado: vuelve a las bandejas del analista', '{}'::jsonb);
end $$;

revoke all on function public.reject_case(uuid, text), public.restore_rejected_case(uuid) from public, anon;
grant execute on function public.reject_case(uuid, text), public.restore_rejected_case(uuid) to authenticated;
