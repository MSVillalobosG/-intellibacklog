import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Box, Button, Chip, CircularProgress, Drawer, Paper, Typography, useMediaQuery } from '@mui/material'
import AssignedCasesFilters from '../components/AssignedCasesFilters'
import AssignedCasesTable from '../components/AssignedCasesTable'
import CaseContextPanel from '../components/CaseContextPanel'
import CaseKpis from '../components/CaseKpis'
import { managementStatusOf, sortValue, type SortKey, type SortState } from '../data/caseDisplay'
import { getView, parseView } from '../data/caseViews'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
import { useAsyncData } from '../../../lib/useAsyncData'

const PANEL_WIDTH = 340

function AssignedCasesPage() {
  const { mode, can } = useAuth()
  const scope = can('cases.read.team') ? 'team' : 'mine'
  const fetchCases = useCallback(() => casesRepository.getCases(scope), [scope])
  const { data, loading, error: loadError, reload } = useAsyncData(fetchCases)
  const assignedCases = useMemo(() => data ?? [], [data])
  const [searchParams, setSearchParams] = useSearchParams()
  const [sort, setSort] = useState<SortState>({ key: 'lastManagedAt', direction: 'desc' })
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const wideScreen = useMediaQuery('(min-width:1280px)')

  const view = getView(parseView(searchParams.get('view')))
  const search = searchParams.get('q') ?? ''
  const status = searchParams.get('status') ?? ''
  const priority = searchParams.get('priority') ?? ''
  const application = searchParams.get('application') ?? ''
  const activeId = searchParams.get('case') ?? undefined

  const inView = useMemo(() => assignedCases.filter(view.matches), [assignedCases, view])
  const statuses = [...new Set(inView.map(managementStatusOf))].sort()
  const priorities = [...new Set(inView.flatMap((c) => c.operations?.priority ? [c.operations.priority] : []))]
  const applications = [...new Set(inView.flatMap((c) => c.application ? [c.application] : []))].sort()

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  function updateFilter(key: string, value: string) {
    setPage(0)
    setParam(key, value)
  }

  function clearFilters() {
    setPage(0)
    const next = new URLSearchParams()
    if (view.id !== 'todos') next.set('view', view.id)
    setSearchParams(next, { replace: true })
  }

  const normalizedSearch = search.trim().toLocaleLowerCase()
  const filteredCases = useMemo(() => {
    const matching = inView.filter((c) => {
      const matchesSearch = [c.identifiers?.requestId, c.application, c.subject, c.originalRequest?.affectedUser]
        .some((value) => value?.toLocaleLowerCase().includes(normalizedSearch) ?? false)
      return matchesSearch
        && (!status || managementStatusOf(c) === status)
        && (!priority || c.operations?.priority === priority)
        && (!application || c.application === application)
    })
    const factor = sort.direction === 'asc' ? 1 : -1
    return [...matching].sort((a, b) => {
      const left = sortValue(a, sort.key)
      const right = sortValue(b, sort.key)
      return (typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right), 'es', { numeric: true })) * factor
    })
  }, [inView, normalizedSearch, status, priority, application, sort])

  const lastPage = Math.max(0, Math.ceil(filteredCases.length / rowsPerPage) - 1)
  const safePage = Math.min(page, lastPage)
  const pageCases = filteredCases.slice(safePage * rowsPerPage, (safePage + 1) * rowsPerPage)
  const activeCase = activeId ? assignedCases.find((c) => c.id === activeId) : undefined
  const hasFilters = Boolean(search || status || priority || application)

  function handleSort(key: SortKey) {
    setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }))
  }

  function toggleSelected(ids: string[], checked: boolean) {
    setSelectedIds((current) => checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)))
  }

  const closePanel = () => setParam('case', '')
  const panel = activeCase && <CaseContextPanel supportCase={activeCase} onClose={closePanel} />

  return (
    <Box className="flex items-start gap-5">
      <Box className="min-w-0 flex-1 space-y-5">
        <Box className="flex flex-wrap items-start justify-between gap-3">
          <Typography component="p" className="max-w-3xl text-sm text-muted">
            Intellibacklog complementa a Helpeople: la creación, asignación y cierre de solicitudes se realiza allí.
          </Typography>
          {mode === 'demo' && <Chip label="Datos de demostración" size="small" variant="outlined" color="info" />}
        </Box>

        {view.id === 'todos' && scope === 'mine' && !loading && !loadError && <CaseKpis cases={assignedCases} />}

        <Paper variant="outlined" className="space-y-3 rounded-xl p-4 shadow-card">
          <AssignedCasesFilters
            search={search} status={status} priority={priority} application={application}
            statuses={statuses} priorities={priorities} applications={applications}
            hasFilters={hasFilters}
            onChange={updateFilter}
            onClear={clearFilters}
            onRefresh={() => reload()}
          />
          <Box className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm text-muted" aria-live="polite">
            <span>{filteredCases.length} {filteredCases.length === 1 ? 'caso encontrado' : 'casos encontrados'}</span>
            {selectedIds.length > 0 && (
              <span className="flex items-center gap-2">
                {selectedIds.length} {selectedIds.length === 1 ? 'seleccionado' : 'seleccionados'}
                <Button size="small" onClick={() => setSelectedIds([])}>Quitar selección</Button>
              </span>
            )}
          </Box>
        </Paper>

        {loading ? (
          <Paper variant="outlined" className="flex items-center justify-center gap-3 rounded-xl px-5 py-12 text-muted" role="status"><CircularProgress size={22} />Cargando casos…</Paper>
        ) : loadError ? (
          <Alert severity="error" action={<Button color="inherit" size="small" onClick={() => reload()}>Reintentar</Button>}>{loadError}</Alert>
        ) : filteredCases.length > 0 ? (
          <AssignedCasesTable
            cases={pageCases}
            total={filteredCases.length}
            page={safePage}
            rowsPerPage={rowsPerPage}
            sort={sort}
            selectedIds={selectedIds}
            activeId={activeId}
            onSort={handleSort}
            onPageChange={setPage}
            onRowsPerPageChange={(rows) => { setRowsPerPage(rows); setPage(0) }}
            onToggleSelected={toggleSelected}
            onActivate={(id) => setParam('case', id === activeId ? '' : id)}
          />
        ) : (
          <Paper variant="outlined" className="flex flex-col items-center gap-3 rounded-xl px-5 py-12 text-center">
            <Typography component="p" className="text-base font-medium text-ink">
              {inView.length === 0 ? 'No hay casos en esta vista.' : 'No hay casos que coincidan con la búsqueda.'}
            </Typography>
            <Typography component="p" className="text-sm text-muted">
              {inView.length === 0 ? 'Cuando haya casos que cumplan esta condición, aparecerán aquí.' : 'Prueba con otros términos o limpia los filtros.'}
            </Typography>
            {hasFilters && <Button onClick={clearFilters}>Limpiar búsqueda y filtros</Button>}
          </Paper>
        )}
      </Box>

      {wideScreen ? (
        activeCase && (
          <Box component="aside" aria-label="Detalle del caso seleccionado" className="sticky top-24 hidden max-h-[calc(100vh-7rem)] shrink-0 overflow-hidden rounded-xl border border-line shadow-card xl:block" sx={{ width: PANEL_WIDTH }}>
            {panel}
          </Box>
        )
      ) : (
        <Drawer anchor="right" open={Boolean(activeCase)} onClose={closePanel} sx={{ '& .MuiDrawer-paper': { width: 'min(100vw, 400px)' } }}>
          {panel}
        </Drawer>
      )}
    </Box>
  )
}

export default AssignedCasesPage
