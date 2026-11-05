import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Box, Button, Chip, CircularProgress, Drawer, Paper, Typography, useMediaQuery } from '@mui/material'
import ExportButton from '../../export/ExportButton'
import ReassignDialog from '../../leader/ReassignDialog'
import AssignedCasesFilters from '../components/AssignedCasesFilters'
import AssignedCasesTable from '../components/AssignedCasesTable'
import CaseContextPanel from '../components/CaseContextPanel'
import CaseKpis from '../components/CaseKpis'
import type { SortKey, SortState } from '../data/caseDisplay'
import { getView, parseView } from '../data/caseViews'
import type { CaseQuery } from '../data/repositoryTypes'
import { useAuth } from '../../auth/authContext'
import { casesRepository } from '../data/casesRepository'
import { useAsyncData } from '../../../lib/useAsyncData'

const PANEL_WIDTH = 340
const PRIORITIES = ['Alta', 'Media', 'Baja']
const DUE_VALUES = ['vencido', 'hoy', 'dos_dias', 'al_dia']

function AssignedCasesPage() {
  const { mode, can } = useAuth()
  const scope = can('cases.read.team') ? 'team' : 'mine'
  const [searchParams, setSearchParams] = useSearchParams()
  const [sort, setSort] = useState<SortState>({ key: 'lastManagedAt', direction: 'desc' })
  const [page, setPage] = useState(0)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [reassignOpen, setReassignOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const wideScreen = useMediaQuery('(min-width:1280px)')

  const view = getView(parseView(searchParams.get('view')))
  const search = searchParams.get('q') ?? ''
  const status = searchParams.get('status') ?? ''
  const priority = PRIORITIES.includes(searchParams.get('priority') ?? '') ? searchParams.get('priority') ?? '' : ''
  const application = searchParams.get('application') ?? ''
  const dueParam = searchParams.get('due') ?? ''
  const due = (DUE_VALUES.includes(dueParam) ? dueParam : '') as CaseQuery['due']
  const activeId = searchParams.get('case') ?? undefined

  // The text box keeps its own value and updates the URL (and the query) after a short pause.
  const [searchText, setSearchText] = useState(search)
  useEffect(() => {
    if (searchText === search) return
    const timer = window.setTimeout(() => {
      setPage(0)
      const next = new URLSearchParams(searchParams)
      if (searchText) next.set('q', searchText)
      else next.delete('q')
      setSearchParams(next, { replace: true })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchText, search, searchParams, setSearchParams])

  const query = useMemo<CaseQuery>(
    () => ({ scope, view: view.id, search, status, priority, application, due, sort, page, pageSize: rowsPerPage }),
    [scope, view.id, search, status, priority, application, due, sort, page, rowsPerPage],
  )
  const fetchPage = useCallback(() => casesRepository.queryCases(query), [query])
  const { data: result, loading, error: loadError, reload } = useAsyncData(fetchPage)
  const fetchSummary = useCallback(() => casesRepository.getSummary(scope), [scope])
  const { data: summary, reload: reloadSummary } = useAsyncData(fetchSummary)
  const fetchCatalogs = useCallback(() => casesRepository.getCatalogs(), [])
  const { data: catalogs } = useAsyncData(fetchCatalogs)
  const fetchApplications = useCallback(() => casesRepository.getApplications(), [])
  const { data: applications } = useAsyncData(fetchApplications)

  const pageCases = result?.rows ?? []
  const total = result?.total ?? 0
  const statuses = (catalogs?.managementStatuses ?? []).map((option) => option.name)
  const activeCase = activeId ? pageCases.find((c) => c.id === activeId) : undefined
  const hasFilters = Boolean(search || status || priority || application || due)

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(key, value)
    else next.delete(key)
    setSearchParams(next, { replace: true })
  }

  function updateFilter(key: string, value: string) {
    if (key === 'q') {
      setSearchText(value)
      return
    }
    setPage(0)
    setParam(key, value)
  }

  function clearFilters() {
    setPage(0)
    setSearchText('')
    const next = new URLSearchParams()
    if (view.id !== 'todos') next.set('view', view.id)
    setSearchParams(next, { replace: true })
  }

  function handleSort(key: SortKey) {
    setPage(0)
    setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }))
  }

  function toggleSelected(ids: string[], checked: boolean) {
    setSelectedIds((current) => checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)))
  }

  function refresh() {
    reload()
    reloadSummary(true)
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

        {view.id === 'todos' && scope === 'mine' && summary && <CaseKpis summary={summary} />}

        <Paper variant="outlined" className="space-y-3 rounded-xl p-4 shadow-card">
          <AssignedCasesFilters
            search={searchText} status={status} priority={priority} application={application} due={due}
            statuses={statuses} priorities={PRIORITIES} applications={applications ?? []}
            hasFilters={hasFilters}
            onChange={updateFilter}
            onClear={clearFilters}
            onRefresh={refresh}
          />
          <Box className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm text-muted" aria-live="polite">
            <span>{total} {total === 1 ? 'caso encontrado' : 'casos encontrados'}</span>
            {mode === 'supabase' && (can('cases.export.own') || can('cases.export.all')) && <ExportButton source={{ kind: 'inbox', query }} label={scope === 'team' ? 'Exportar casos' : 'Exportar mis casos'} />}
            {selectedIds.length > 0 && (
              <span className="flex items-center gap-2">
                {selectedIds.length} {selectedIds.length === 1 ? 'seleccionado' : 'seleccionados'}
                {can('cases.assign') && <Button size="small" variant="outlined" onClick={() => setReassignOpen(true)}>Reasignar</Button>}
                <Button size="small" onClick={() => setSelectedIds([])}>Quitar selección</Button>
              </span>
            )}
          </Box>
        </Paper>

        {notice && <Alert severity="success" role="status" onClose={() => setNotice(null)}>{notice}</Alert>}

        {loading ? (
          <Paper variant="outlined" className="flex items-center justify-center gap-3 rounded-xl px-5 py-12 text-muted" role="status"><CircularProgress size={22} />Cargando casos…</Paper>
        ) : loadError ? (
          <Alert severity="error" action={<Button color="inherit" size="small" onClick={refresh}>Reintentar</Button>}>{loadError}</Alert>
        ) : total > 0 ? (
          <AssignedCasesTable
            cases={pageCases}
            total={total}
            page={page}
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
              {hasFilters ? 'No hay casos que coincidan con la búsqueda.' : 'No hay casos en esta vista.'}
            </Typography>
            <Typography component="p" className="text-sm text-muted">
              {hasFilters ? 'Prueba con otros términos o limpia los filtros.' : 'Cuando haya casos que cumplan esta condición, aparecerán aquí.'}
            </Typography>
            {hasFilters && <Button onClick={clearFilters}>Limpiar búsqueda y filtros</Button>}
          </Paper>
        )}
      </Box>

      {reassignOpen && <ReassignDialog open caseIds={selectedIds} onClose={() => setReassignOpen(false)} onDone={(message) => { setNotice(message); setSelectedIds([]); refresh() }} />}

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
