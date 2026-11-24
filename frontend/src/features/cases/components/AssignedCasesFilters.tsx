import RefreshIcon from '@mui/icons-material/Refresh'
import SearchIcon from '@mui/icons-material/Search'
import { SLA_LABELS } from '../data/caseRules'
import { Box, Button, FormControl, IconButton, InputAdornment, InputLabel, MenuItem, Select, TextField, Tooltip } from '@mui/material'

type Option = { value: string; label: string }
export type FilterKey = 'q' | 'status' | 'priority' | 'application' | 'due' | 'provider' | 'follow'

type AssignedCasesFiltersProps = {
  search: string
  status: string
  priority: string
  application: string
  due: string
  provider: string
  follow: string
  statuses: string[]
  priorities: string[]
  applications: string[]
  /** Providers of the catalog; the filter is hidden when there are none. */
  providers: string[]
  /** Extra "seguimiento" options of the current inbox; the filter is hidden when empty. */
  followOptions: Option[]
  /** Hides the due filter for closed cases, which have no deadline. */
  showDue: boolean
  hasFilters: boolean
  onChange: (key: FilterKey, value: string) => void
  onClear: () => void
  onRefresh: () => void
}

function FilterSelect({ id, label, value, options, allLabel, onChange }: {
  id: string; label: string; value: string; options: Option[]; allLabel: string; onChange: (value: string) => void
}) {
  return (
    <FormControl size="small" className="min-w-[150px] flex-1">
      <InputLabel id={id}>{label}</InputLabel>
      <Select labelId={id} value={value} label={label} onChange={(event) => onChange(event.target.value)}>
        <MenuItem value="">{allLabel}</MenuItem>
        {options.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
      </Select>
    </FormControl>
  )
}

function AssignedCasesFilters(props: AssignedCasesFiltersProps) {
  const toOptions = (values: string[]): Option[] => values.map((value) => ({ value, label: value }))
  return (
    <Box className="flex flex-wrap items-center gap-3">
      <TextField
        label="Buscar casos"
        placeholder="Número, aplicación, usuario o asunto..."
        value={props.search}
        onChange={(event) => props.onChange('q', event.target.value)}
        size="small"
        className="min-w-[240px] flex-[2]"
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
      />
      <FilterSelect id="f-status" label="Estado de gestión" allLabel="Todos" value={props.status} options={toOptions(props.statuses)} onChange={(v) => props.onChange('status', v)} />
      <FilterSelect id="f-priority" label="Prioridad" allLabel="Todas" value={props.priority} options={toOptions(props.priorities)} onChange={(v) => props.onChange('priority', v)} />
      <FilterSelect id="f-app" label="Aplicación" allLabel="Todas" value={props.application} options={toOptions(props.applications)} onChange={(v) => props.onChange('application', v)} />
      {props.providers.length > 0 && (
        <FilterSelect id="f-provider" label="Proveedor" allLabel="Todos" value={props.provider} options={toOptions(props.providers)} onChange={(v) => props.onChange('provider', v)} />
      )}
      {props.showDue && (
        <FilterSelect id="f-due" label="Cumplimiento SLA" allLabel="Todos" value={props.due} options={(['cumple', 'no_cumple', 'sin_dato'] as const).map((value) => ({ value, label: SLA_LABELS[value] }))} onChange={(v) => props.onChange('due', v)} />
      )}
      {props.followOptions.length > 0 && (
        <FilterSelect id="f-follow" label="Seguimiento" allLabel="Todos" value={props.follow} options={props.followOptions} onChange={(v) => props.onChange('follow', v)} />
      )}
      <Box className="flex items-center gap-1">
        <Button onClick={props.onClear} color="inherit" disabled={!props.hasFilters} className="whitespace-nowrap">Limpiar filtros</Button>
        <Tooltip title="Actualizar bandeja">
          <IconButton onClick={props.onRefresh} aria-label="Actualizar bandeja" size="small"><RefreshIcon /></IconButton>
        </Tooltip>
      </Box>
    </Box>
  )
}

export default AssignedCasesFilters
