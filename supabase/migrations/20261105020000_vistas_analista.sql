-- INTELLIBACKLOG · Fase 4: vista plana para las bandejas (filtros, orden, paginación y conteos en el servidor).
-- security_invoker: la vista respeta la RLS de quien consulta (el analista solo ve lo suyo; el líder, su área).

create view public.case_list with (security_invoker = true) as
select
  s.*,
  -- Semáforo de plazo (regla 10), en hora de Bogotá. Los casos cerrados o anulados no tienen plazo.
  case
    when s.status in ('Cerrado', 'Anulado') or s.due_eff is null then 'sin_fecha'
    when s.due_eff < now() then 'vencido'
    when (s.due_eff at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date then 'hoy'
    when (s.due_eff at time zone 'America/Bogota')::date <= (now() at time zone 'America/Bogota')::date + 2 then 'dos_dias'
    else 'al_dia'
  end as due_status
from (
  select
    c.id, c.area_id, c.request_id, c.subject, c.application, c.application_id, c.status, c.owner_id,
    p.full_name as owner_name, c.affected_user, c.provider_service_number, c.origin, c.received_at, c.voided_at,
    -- Fecha de vencimiento efectiva: la de Helpeople con hora o, si solo hay fecha, el final de ese día.
    coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
    cm.priority,
    case cm.priority when 'Alta' then 3 when 'Media' then 2 when 'Baja' then 1 else 0 end as priority_rank,
    cm.current_management_status as management_status,
    cm.case_status as helpeople_status,
    cm.last_managed_at, cm.closed_at, cm.escalated_to_n3, cm.provider_name
  from public.cases c
  left join public.case_management cm on cm.case_id = c.id
  left join public.profiles p on p.id = c.owner_id
) s;

revoke all on public.case_list from anon, authenticated;
grant select on public.case_list to authenticated;

create index case_management_last_managed_idx on public.case_management (last_managed_at desc nulls last);
create index cases_owner_status_idx on public.cases (owner_id, status);
create index case_audit_log_created_idx on public.case_audit_log (created_at desc);
