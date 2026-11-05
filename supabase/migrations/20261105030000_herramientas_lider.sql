-- INTELLIBACKLOG · Fase 5: herramientas del líder (inconsistencias, tablero, vista completa y reasignación).
-- Todo es security invoker: respeta la RLS de quien consulta (el líder ve su área; el analista solo lo suyo; el administrador nada).

-- ---------------------------------------------------------------------------
-- Vista completa tipo Excel: las 26 columnas originales y las nuevas, planas, para filtrar/ordenar/paginar en el servidor.
-- ---------------------------------------------------------------------------
create view public.case_full with (security_invoker = true) as
select
  c.id, c.area_id, c.status, c.origin, c.voided_at,
  c.request_id,                                   -- IDSOLICITUD
  c.provider_service_number,                      -- HELPDESK PROVEEDOR
  c.application,                                  -- APLICACIÓN
  o.full_name as owner_name,                      -- DUEÑO DEL CASO
  c.owner_id,
  c.subject,                                      -- ASUNTO DEL CASO
  cm.last_managed_at,                             -- FECHA DE ULTIMA GESTIÓN
  cm.last_provider_response_at,                   -- FECHA ULTIMA RESPUESTA DEL PROVEEDOR
  cm.provider_name,                               -- NOMBRE PROVEEDOR
  cm.current_management_status as management_status, -- ESTADO ACTUAL GESTIÓN
  cm.observations,                                -- OBSERVACIONES (última novedad; el historial completo está en el caso)
  cm.error_type,                                  -- TIPO ERROR
  cm.case_status as helpeople_status,             -- ESTADO CASO
  coalesce(h.order_status, cm.case_status) as helpeople_order_status, -- ESTADO (se unifica con ESTADO CASO; conserva el original si se importó)
  cm.customer_affected,                           -- Afecto al cliente(S/N)
  cm.escalated_to_n3,                             -- ¿Se escalo a N3?(S/N)
  cm.escalated_to_n3_at,                          -- Fecha en que se escalo a SN3
  cm.solution_minutes,                            -- TIEMPO SOLUCION (MINUTOS)
  cm.received_by_n2_at,                           -- FECHA RECEPCION SN2
  cm.first_response_by_n2_at,                     -- FECHA PRIMERA RESPUESTA SN2
  cm.closed_at,                                   -- FECHA CIERRE
  cm.resolved_on_first_delivery,                  -- RESULTO EN PRIMERA ENTREGA
  cm.caused_outage,                               -- CAUSÓ INDISPONIBILIDAD (S/N)
  cm.outage_minutes,                              -- TIEMPO INDISPONIBILIDAD (MINUTOS)
  cm.correction_applied,                          -- CORRECCION (S/N)
  cm.root_cause_group,                            -- CAUSA RAIZ GRUPO
  cm.root_cause,                                  -- CAUSA RAIZ
  -- Campos nuevos
  cm.priority, c.affected_user, c.description,
  coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
  c.sla_met,
  cm.root_cause_unmapped, c.migration_flags
from public.cases c
left join public.case_management cm on cm.case_id = c.id
left join public.profiles o on o.id = c.owner_id
left join public.helpeople_requests h on h.area_id = c.area_id and h.request_id = c.request_id;

revoke all on public.case_full from anon, authenticated;
grant select on public.case_full to authenticated;

-- ---------------------------------------------------------------------------
-- Inconsistencias (regla 9): una fila por caso y motivo. Los umbrales salen de app_parameters.
-- ---------------------------------------------------------------------------
create view public.case_inconsistencies with (security_invoker = true) as
with thresholds as (
  select area_id,
    max(value::int) filter (where key = 'days_without_management') as days_management,
    max(value::int) filter (where key = 'days_without_provider_response') as days_provider
  from public.app_parameters group by area_id
), base as (
  select
    c.id, c.area_id, c.request_id, c.subject, c.application, c.status, c.owner_id, o.full_name as owner_name, c.received_at,
    c.migration_flags,
    coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
    cm.current_management_status as management_status, cm.case_status as helpeople_status, cm.last_managed_at,
    cm.last_provider_response_at, cm.error_type_id, cm.root_cause_id, cm.root_cause, cm.root_cause_unmapped,
    cm.customer_affected, cm.caused_outage, cm.outage_minutes, cm.correction_applied, cm.resolved_on_first_delivery,
    (select max(l.created_at) from public.case_audit_log l where l.case_id = c.id and l.event_type = 'PROVIDER_ESCALATED') as provider_escalated_at,
    coalesce(t.days_management, 5) as days_management, coalesce(t.days_provider, 5) as days_provider,
    c.status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado') as is_open
  from public.cases c
  left join public.case_management cm on cm.case_id = c.id
  left join public.profiles o on o.id = c.owner_id
  left join thresholds t on t.area_id = c.area_id
  where c.voided_at is null
), reasons as (
  select b.*, 'cerrado_helpeople_abierto' as reason_code, 'Cerrado en la plataforma pero abierto, aceptado o suspendido en Helpeople' as reason
    from base b where b.status = 'Cerrado' and b.helpeople_status in ('Abierta', 'Aceptada', 'Suspendida', 'Pendiente por Aceptación')
  union all
  select b.*, 'abierto_helpeople_cerrado', 'Abierto en la plataforma pero cerrado o anulado en Helpeople'
    from base b where b.is_open and b.helpeople_status in ('Cerrada', 'Anulada')
  union all
  select b.*, 'cerrado_sin_causa_raiz', 'Cerrado sin causa raíz'
    from base b where b.status = 'Cerrado' and b.root_cause_id is null and b.root_cause is null
  union all
  select b.*, 'cierre_incompleto', 'Cerrado sin todos los datos de cierre (tipo de error, impacto, indisponibilidad, corrección o primera entrega)'
    from base b where b.status = 'Cerrado' and (b.error_type_id is null or b.customer_affected is null or b.caused_outage is null
      or b.correction_applied is null or b.resolved_on_first_delivery is null or (b.caused_outage and b.outage_minutes is null))
  union all
  select b.*, 'causa_sin_mapear', 'Causa raíz del histórico sin enlazar al catálogo (pendiente de revisión del líder)'
    from base b where b.root_cause_unmapped
  union all
  select b.*, 'estado_inferido_migracion', 'Estado de gestión inferido en la migración'
    from base b where 'estado_inferido_migracion' = any (b.migration_flags)
  union all
  select b.*, 'sin_gestion', 'Abierto sin gestión hace más de ' || b.days_management || ' días'
    from base b where b.is_open and coalesce(b.last_managed_at, b.received_at) < now() - (b.days_management || ' days')::interval
  union all
  select b.*, 'proveedor_sin_respuesta', 'Escalado al proveedor sin respuesta hace más de ' || b.days_provider || ' días'
    from base b where b.is_open and b.management_status = 'Escalado Al Proveedor'
      and coalesce(b.last_provider_response_at, b.provider_escalated_at, b.last_managed_at, b.received_at) < now() - (b.days_provider || ' days')::interval
  union all
  select b.*, 'vencido_abierto', 'Vencido según Helpeople y aún abierto'
    from base b where b.is_open and b.due_eff < now()
  union all
  select b.*, 'sin_dueno', 'Sin responsable asignado'
    from base b where b.owner_id is null
)
select id, area_id, request_id, subject, application, status, owner_id, owner_name, management_status, helpeople_status,
  due_eff, last_managed_at, reason_code, reason
from reasons;

revoke all on public.case_inconsistencies from anon, authenticated;
grant select on public.case_inconsistencies to authenticated;

-- ---------------------------------------------------------------------------
-- Tablero: todas las agregaciones en la base. Los filtros se aplican a la fecha de recepción del caso.
-- ---------------------------------------------------------------------------
create function public.dashboard_metrics(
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
    'technological_pct', (select round(100.0 * count(*) filter (where root_cause_group = 'Tecnológico') / nullif(count(*) filter (where root_cause_group is not null), 0), 1) from closed),
    'non_technological_pct', (select round(100.0 * count(*) filter (where root_cause_group = 'No tecnológico') / nullif(count(*) filter (where root_cause_group is not null), 0), 1) from closed),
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
revoke all on function public.dashboard_metrics(date, date, text, uuid) from public, anon;
grant execute on function public.dashboard_metrics(date, date, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Analistas a quienes se puede reasignar (solo para quien tiene permiso de asignar).
-- ---------------------------------------------------------------------------
create function public.list_assignable_analysts() returns table (id uuid, full_name text)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.full_name
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id
  join public.roles r on r.id = ur.role_id and r.code = 'ANALYST_N2'
  where p.is_active and public.current_user_has_permission('cases.assign')
    and p.area_id = public.current_user_area_id()
  order by p.full_name
$$;
revoke all on function public.list_assignable_analysts() from public, anon;
grant execute on function public.list_assignable_analysts() to authenticated;

create index case_audit_log_case_event_idx on public.case_audit_log (case_id, event_type, created_at desc);
