import RefreshIcon from '@mui/icons-material/Refresh'
import SearchIcon from '@mui/icons-material/Search'
import { DUE_LABELS } from '../data/caseRules'
import { Box, Button, FormControl, IconButton, InputAdornment, InputLabel, MenuItem, Select, TextField, Tooltip } from '@mui/material'

type Option = { value: string; label: string }

type AssignedCasesFiltersProps = {
  search: string
  status: string
  priority: string
  application: string
  due: string
  statuses: string[]
  priorities: string[]
  applications: string[]
  hasFilters: boolean
  onChange: (key: 'q' | 'status' | 'priority' | 'application' | 'due', value: string) => void
  onClear: () => void
  onRefresh: () => void
}

function FilterSelect({ id, label, value, options, allLabel, onChange }: {
  id: string; label: string; value: string; options: Option[]; allLabel: string; onChange: (value: string) => void
}) {
  return (
    <FormControl size="small" fullWidth>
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
    <Box className="@container"><Box className="grid grid-cols-1 gap-3 @[30rem]:grid-cols-3 @[64rem]:grid-cols-[minmax(220px,1.4fr)_repeat(4,minmax(130px,1fr))_auto] @[64rem]:items-center">
      <TextField
        label="Buscar casos"
        placeholder="Número, aplicación, usuario o asunto..."
        value={props.search}
        onChange={(event) => props.onChange('q', event.target.value)}
        size="small"
        fullWidth
        className="@[30rem]:col-span-3 @[64rem]:col-span-1"
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> } }}
      />
      <FilterSelect id="f-status" label="Estado de gestión" allLabel="Todos" value={props.status} options={toOptions(props.statuses)} onChange={(v) => props.onChange('status', v)} />
      <FilterSelect id="f-priority" label="Prioridad" allLabel="Todas" value={props.priority} options={toOptions(props.priorities)} onChange={(v) => props.onChange('priority', v)} />
      <FilterSelect id="f-app" label="Aplicación" allLabel="Todas" value={props.application} options={toOptions(props.applications)} onChange={(v) => props.onChange('application', v)} />
      <FilterSelect id="f-due" label="Plazo" allLabel="Todos" value={props.due} options={(['vencido', 'hoy', 'dos_dias', 'al_dia'] as const).map((value) => ({ value, label: DUE_LABELS[value] }))} onChange={(v) => props.onChange('due', v)} />
      <Box className="flex items-center gap-1 @[30rem]:col-span-3 @[64rem]:col-span-1">
        <Button onClick={props.onClear} color="inherit" disabled={!props.hasFilters} className="whitespace-nowrap">Limpiar filtros</Button>
        <Tooltip title="Actualizar bandeja">
          <IconButton onClick={props.onRefresh} aria-label="Actualizar bandeja" size="small"><RefreshIcon /></IconButton>
        </Tooltip>
      </Box>
    </Box></Box>
  )
}

export default AssignedCasesFilters
