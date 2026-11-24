-- INTELLIBACKLOG · El «plazo» pasa a ser el Cumplimiento SLA de Helpeople.
--
-- Decisión del líder (24/11/2026): ya no se usan tiempos de vencimiento. El dato es la columna «Cumplimiento SLA» de Base SN1
-- («Cumple» / «No Cumple»), que la importación guarda en cases.sla_met.
--  1. case_list agrega al final sla_status ('cumple' | 'no_cumple' | 'sin_dato') para la columna, el filtro y los indicadores de las
--     bandejas. due_status se conserva (no se borra ninguna columna) pero la interfaz ya no lo usa.
--  2. case_inconsistencies: el motivo «Vencido según Helpeople y aún abierto» se reemplaza por «No cumple SLA según Helpeople y
--     sigue abierto» (sla_no_cumple). Se agrega sla_met al final. Las demás reglas no cambian.
--  3. dashboard_metrics: agrega sla_cumple_open, sla_no_cumple_open y sla_sin_dato_open; sla_pct pasa a ser el % de casos que cumplen
--     entre los que traen el dato. due_soon y overdue se conservan por compatibilidad.

-- 1.
create or replace view public.case_list with (security_invoker = true) as
select
  s.*,
  case
    when s.status in ('Cerrado', 'Anulado') or s.due_eff is null then 'sin_fecha'
    when s.due_eff < now() then 'vencido'
    when (s.due_eff at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date then 'hoy'
    when (s.due_eff at time zone 'America/Bogota')::date <= (now() at time zone 'America/Bogota')::date + 2 then 'dos_dias'
    else 'al_dia'
  end as due_status,
  h.order_status as sn1_status,
  -- Cumplimiento SLA de Base SN1 (cases.sla_met, columna «Cumplimiento SLA»): reemplaza al plazo calculado con el vencimiento.
  case sc.sla_met when true then 'cumple' when false then 'no_cumple' else 'sin_dato' end as sla_status
from (
  select
    c.id, c.area_id, c.request_id, c.subject, c.application, c.application_id, c.status, c.owner_id,
    p.full_name as owner_name, c.affected_user, c.provider_service_number, c.origin, c.received_at, c.voided_at,
    coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
    cm.priority,
    case cm.priority when 'Alta' then 3 when 'Media' then 2 when 'Baja' then 1 else 0 end as priority_rank,
    cm.current_management_status as management_status,
    cm.case_status as helpeople_status,
    cm.last_managed_at, cm.closed_at, cm.escalated_to_n3, cm.provider_name
  from public.cases c
  left join public.case_management cm on cm.case_id = c.id
  left join public.profiles p on p.id = c.owner_id
) s
left join public.helpeople_requests h on h.area_id = s.area_id and h.request_id = s.request_id
left join public.cases sc on sc.id = s.id;

-- 2.
create or replace view public.case_inconsistencies with (security_invoker = true) as
with thresholds as (
  select area_id,
    max(value::int) filter (where key = 'days_without_management') as days_management,
    max(value::int) filter (where key = 'days_without_provider_response') as days_provider
  from public.app_parameters group by area_id
), base as (
  select
    c.id, c.area_id, c.request_id, c.subject, c.application, c.status, c.owner_id, o.full_name as owner_name, c.received_at,
    c.migration_flags, c.sla_met,
    coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
    cm.current_management_status as management_status, coalesce(h.order_status, cm.case_status) as helpeople_status, cm.last_managed_at,
    cm.last_provider_response_at, cm.error_type_id, cm.root_cause_id, cm.root_cause, cm.root_cause_unmapped,
    cm.customer_affected, cm.caused_outage, cm.outage_minutes, cm.correction_applied, cm.resolved_on_first_delivery,
    (select max(l.created_at) from public.case_audit_log l where l.case_id = c.id and l.event_type = 'PROVIDER_ESCALATED') as provider_escalated_at,
    coalesce(t.days_management, 5) as days_management, coalesce(t.days_provider, 5) as days_provider,
    c.status in ('Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado') as is_open
  from public.cases c
  left join public.case_management cm on cm.case_id = c.id
  left join public.helpeople_requests h on h.area_id = c.area_id and h.request_id = c.request_id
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
  select b.*, 'sla_no_cumple', 'No cumple SLA según Helpeople y sigue abierto'
    from base b where b.is_open and b.sla_met = false
  union all
  select b.*, 'sin_dueno', 'Sin responsable asignado'
    from base b where b.owner_id is null
)
select id, area_id, request_id, subject, application, status, owner_id, owner_name, management_status, helpeople_status,
  due_eff, last_managed_at, reason_code, reason, sla_met
from reasons;

-- 3.
create or replace function public.dashboard_metrics(
  p_from date default null, p_to date default null, p_application text default null, p_owner uuid default null
) returns jsonb
language sql stable set search_path = ''
as $$
  with b as (
    select c.id, c.application, c.owner_id, coalesce(o.full_name, 'Sin asignar') as owner_name, c.status, c.received_at,
      coalesce(c.due_at, ((c.due_date + 1)::timestamp at time zone 'America/Bogota') - interval '1 second') as due_eff,
      c.sla_met, cm.closed_at, cm.customer_affected, cm.outage_minutes, cm.resolved_on_first_delivery, cm.root_cause_group, cm.root_cause_id, cm.root_cause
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
    -- Cumplimiento SLA de Helpeople (Base SN1, columna «Cumplimiento SLA»): abiertos que cumplen / no cumplen y % sobre los que lo traen.
    'sla_cumple_open', (select count(*) from open_cases where sla_met = true),
    'sla_no_cumple_open', (select count(*) from open_cases where sla_met = false),
    'sla_sin_dato_open', (select count(*) from open_cases where sla_met is null),
    'closed', (select count(*) from closed),
    'closed_this_month', (select count(*) from closed
      where date_trunc('month', closed_at at time zone 'America/Bogota') = date_trunc('month', now() at time zone 'America/Bogota')),
    'sla_pct', (select round(100.0 * count(*) filter (where sla_met) / nullif(count(*) filter (where sla_met is not null), 0), 1) from b),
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
