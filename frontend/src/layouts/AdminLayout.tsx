import { useEffect, useState, type ReactNode } from 'react'
import {
  Avatar,
  Box,
  Chip,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography,
} from '@mui/material'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../features/auth/authContext'
import { roleLabels, type Permission, type RoleCode } from '../features/auth/roles'
import DashboardOutlinedIcon from '@mui/icons-material/DashboardOutlined'
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined'
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined'
import DoNotDisturbOnOutlinedIcon from '@mui/icons-material/DoNotDisturbOnOutlined'
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined'
import PersonOutlineIcon from '@mui/icons-material/PersonOutlineOutlined'
import MenuIcon from '@mui/icons-material/Menu'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import HourglassEmptyOutlinedIcon from '@mui/icons-material/HourglassEmptyOutlined'
import TrendingUpOutlinedIcon from '@mui/icons-material/TrendingUpOutlined'
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined'
import { caseViews, getView, parseView, type CaseViewId } from '../features/cases/data/caseViews'
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'
import QueryStatsOutlinedIcon from '@mui/icons-material/QueryStatsOutlined'
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined'
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined'
import TuneOutlinedIcon from '@mui/icons-material/TuneOutlined'
import UploadFileOutlinedIcon from '@mui/icons-material/UploadFileOutlined'
import CloudUploadOutlinedIcon from '@mui/icons-material/CloudUploadOutlined'
import TableChartOutlinedIcon from '@mui/icons-material/TableChartOutlined'
import { casesRepository } from '../features/cases/data/casesRepository'

const drawerWidth = 272
const collapsedWidth = 76
const COLLAPSE_KEY = 'intellibacklog.sidebar.collapsed'

type NavItem = { label: string; icon: ReactNode; to: string; viewId?: CaseViewId; permissions: Permission[] }
type NavGroup = { title: string; items: NavItem[] }

const viewIcons: Record<CaseViewId, ReactNode> = {
  todos: <DashboardOutlinedIcon />,
  pendientes: <HourglassEmptyOutlinedIcon />,
  escalados: <TrendingUpOutlinedIcon />,
  cerrados: <TaskAltOutlinedIcon />,
}

const casePermissions: Permission[] = ['cases.read.own', 'cases.read.team']
const auditPermissions: Permission[] = ['audit.read.own', 'audit.read.team']

/** Menu entries are shown from the user's permissions. This is a UI convenience: RLS and the Edge Function enforce access. */
function buildNavigation(isTeam: boolean): NavGroup[] {
  return [
    {
      title: 'Gestión de casos',
      items: [
        ...caseViews.map((view) => ({
          label: view.id === 'todos' && isTeam ? 'Bandeja del equipo' : view.label,
          icon: viewIcons[view.id],
          viewId: view.id,
          to: view.id === 'todos' ? '/' : `/?view=${view.id}`,
          permissions: casePermissions,
        })),
        // Analista: casos que rechazó porque no eran suyos (solo él los ve; nadie más ni ninguna métrica).
        ...(isTeam ? [] : [{ label: 'Casos rechazados', icon: <DoNotDisturbOnOutlinedIcon />, to: '/rejected', permissions: ['cases.read.own'] as Permission[] }]),
      ],
    },
    {
      title: 'Seguimiento',
      items: [
        { label: isTeam ? 'Trazabilidad del equipo' : 'Trazabilidad de mis casos', icon: <HistoryOutlinedIcon />, to: '/activity', permissions: auditPermissions },
        // Analyst only: leaders and administrators keep their own menu (the leader has the team dashboard).
        ...(isTeam ? [] : [{ label: 'Indicadores de gestión N2', icon: <QueryStatsOutlinedIcon />, to: '/my-indicators', permissions: ['cases.read.own'] as Permission[] }]),
      ],
    },
    {
      title: 'Líder',
      items: [
        { label: 'Tablero', icon: <InsightsOutlinedIcon />, to: '/dashboard', permissions: ['cases.read.team'] },
        { label: 'Vista completa', icon: <TableChartOutlinedIcon />, to: '/full', permissions: ['cases.read.team'] },
        { label: 'Inconsistencias', icon: <ReportProblemOutlinedIcon />, to: '/inconsistencies', permissions: ['cases.read.team'] },
        { label: 'Causas raíz', icon: <AccountTreeOutlinedIcon />, to: '/root-causes', permissions: ['root_causes.create'] },
        { label: 'Cargar Base SN1', icon: <CloudUploadOutlinedIcon />, to: '/imports/sn1', permissions: ['cases.import'] },
        { label: 'Importaciones', icon: <UploadFileOutlinedIcon />, to: '/imports', permissions: ['cases.import'] },
      ],
    },
    {
      title: 'Administración',
      items: [
        { label: 'Gestión de usuarios', icon: <GroupOutlinedIcon />, to: '/admin/users', permissions: ['users.manage'] },
        { label: 'Catálogos', icon: <CategoryOutlinedIcon />, to: '/admin/catalogs', permissions: ['catalogs.manage'] },
        { label: 'Parámetros', icon: <TuneOutlinedIcon />, to: '/admin/parameters', permissions: ['parameters.manage'] },
      ],
    },
    {
      title: 'Cuenta',
      items: [{ label: 'Perfil', icon: <PersonOutlineIcon />, to: '/profile', permissions: [] }],
    },
  ]
}

/** Header text per module; only routes that exist are described. */
function getModuleHeading(pathname: string, viewParam: string | null, isTeam: boolean) {
  if (pathname.startsWith('/cases/')) {
    return { title: 'Gestión del caso', description: 'Actualiza la gestión y consulta la trazabilidad del caso' }
  }
  if (pathname === '/activity') return { title: 'Trazabilidad', description: 'Eventos registrados en la base de datos para los casos que puedes consultar' }
  if (pathname === '/root-causes') return { title: 'Causas raíz', description: 'Crea causas raíz nuevas; los analistas eligen entre todas las activas' }
  if (pathname === '/rejected') return { title: 'Casos rechazados', description: 'Casos que rechazaste porque no eran tuyos; solo tú los ves' }
  if (pathname === '/my-indicators') return { title: 'Indicadores de gestión N2', description: 'Cálculos sobre tus casos; solo aparece lo que los datos permiten calcular' }
  if (pathname === '/admin/catalogs') return { title: 'Catálogos', description: 'Causas raíz por aplicación: las demás listas están en Parámetros' }
  if (pathname === '/admin/parameters') return { title: 'Parámetros', description: 'Las listas del Excel (estados, aplicaciones, tipos de error, grupos), editables, más las reglas del sistema' }
  if (pathname === '/admin/users') return { title: 'Gestión de usuarios', description: 'Crea cuentas, asigna roles y activa o desactiva usuarios' }
  if (pathname === '/dashboard') return { title: 'Tablero', description: 'Indicadores de la operación del equipo, calculados en la base de datos' }
  if (pathname === '/full') return { title: 'Vista completa', description: 'Todos los casos con las columnas del Excel original' }
  if (pathname === '/imports/sn1') return { title: 'Cargar Base SN1', description: 'Sube la hoja Base SN1 y cruza sus estados con los casos de los analistas' }
  if (pathname === '/imports') return { title: 'Importaciones', description: 'Catálogo de causa raíz e historial de todas las cargas' }
  if (pathname === '/inconsistencies') return { title: 'Inconsistencias', description: 'Casos que necesitan revisión del líder' }
  if (pathname === '/profile') return { title: 'Perfil', description: 'Datos de tu cuenta y tus permisos' }
  const view = getView(parseView(viewParam))
  return { title: view.id === 'todos' && isTeam ? 'Bandeja del equipo' : view.title, description: view.description }
}

function BrandMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" className="shrink-0">
      <rect width="40" height="40" rx="11" fill="rgba(255,255,255,0.16)" />
      <path d="M12 13h16M12 20h10M12 27h16" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="29" cy="20" r="3.4" fill="#93c5fd" stroke="#fff" strokeWidth="1.6" />
    </svg>
  )
}

type SidebarProps = {
  groups: NavGroup[]
  counts: Record<string, number>
  collapsed?: boolean
  onNavigate?: () => void
  onToggleCollapse?: () => void
}

function Sidebar({ groups, counts, collapsed = false, onNavigate, onToggleCollapse }: SidebarProps) {
  const { user, mode, signOut } = useAuth()
  const role: RoleCode | undefined = user?.roles[0]
  const { pathname, search } = useLocation()
  const currentView = parseView(new URLSearchParams(search).get('view'))

  return (
    <Box className="relative flex h-full flex-col overflow-hidden bg-gradient-to-b from-[#1e3a8a] via-[#1d4ed8] to-[#2563eb] text-white">
      <svg aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-72 w-full opacity-25" viewBox="0 0 300 280" preserveAspectRatio="none">
        <path d="M0 120 C 80 60, 160 180, 300 100 L300 280 L0 280 Z" fill="#3b82f6" />
        <path d="M0 190 C 90 140, 190 240, 300 170 L300 280 L0 280 Z" fill="#60a5fa" opacity="0.6" />
      </svg>
      <Box className={`relative border-b border-white/10 py-5 text-white ${collapsed ? 'px-3' : 'px-5'}`}>
        <Box className={`flex items-center gap-3 ${collapsed ? 'justify-center' : ''}`}>
          <BrandMark />
          {!collapsed && (
            <Box className="min-w-0">
              <Typography component="p" className="text-lg font-bold leading-tight tracking-tight">Intellibacklog</Typography>
              <Typography component="p" className="text-xs text-blue-100">Gestión inteligente de casos N2</Typography>
            </Box>
          )}
        </Box>
        {!collapsed && <Typography component="p" className="mt-4 text-[11px] text-blue-200">Complementa a Helpeople</Typography>}
      </Box>

      <Box component="nav" aria-label="Navegación principal" className="relative flex-1 overflow-y-auto px-3 pb-2">
        {groups.map((group) => (
          <Box key={group.title}>
            {collapsed
              ? <Box className="mx-3 my-3 border-t border-white/15" />
              : <Typography component="p" className="px-3 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-blue-200/80">{group.title}</Typography>}
            <List disablePadding>
              {group.items.map(({ label, icon, to, viewId }) => {
                const enabled = true
                const active = viewId
                  ? viewId === currentView && pathname === '/' || (viewId === 'todos' && pathname.startsWith('/cases/'))
                  : pathname === to
                const count = viewId ? counts[viewId] : undefined
                const button = (
                  <ListItemButton
                    key={label}
                    component={enabled ? Link : 'div'}
                    {...(enabled ? { to } : {})}
                    selected={active}
                    disabled={!enabled}
                    onClick={enabled ? onNavigate : undefined}
                    aria-current={active ? 'page' : undefined}
                    aria-label={collapsed ? label : undefined}
                    sx={{
                      position: 'relative', minHeight: 44, mb: 0.5, borderRadius: '10px', color: '#dbeafe',
                      justifyContent: collapsed ? 'center' : 'flex-start', px: collapsed ? 1 : 1.5,
                      transition: 'background-color 150ms ease, color 150ms ease',
                      '& .MuiListItemIcon-root': { color: 'inherit', minWidth: collapsed ? 0 : 38 },
                      '&:hover': { backgroundColor: 'rgba(255,255,255,0.08)', color: '#ffffff' },
                      '&.Mui-selected': { backgroundColor: '#3b82f6', color: '#ffffff', boxShadow: '0 4px 12px rgba(15,23,42,0.25)' },
                      '&.Mui-selected:hover': { backgroundColor: '#60a5fa' },
                      '&.Mui-selected::before': { content: '""', position: 'absolute', left: -12, top: 9, bottom: 9, width: 4, borderRadius: '0 4px 4px 0', backgroundColor: '#93c5fd' },
                      '&.Mui-disabled': { opacity: 0.6 },
                    }}
                  >
                    <ListItemIcon>{icon}</ListItemIcon>
                    {!collapsed && <ListItemText primary={<Typography className={`text-sm ${active ? 'font-semibold' : 'font-medium'}`}>{label}</Typography>} />}
                    {!collapsed && count !== undefined && (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${active ? 'bg-white text-brand' : 'bg-white/20 text-white'}`}>{count}</span>
                    )}
                  </ListItemButton>
                )
                return collapsed
                  ? <Tooltip key={label} title={count !== undefined ? `${label} (${count})` : label} placement="right">{button}</Tooltip>
                  : button
              })}
            </List>
          </Box>
        ))}
      </Box>

      <Box className={`relative space-y-3 border-t border-white/10 p-4 ${collapsed ? 'flex flex-col items-center' : ''}`}>
        {!collapsed && (
          <Chip
            label={mode === 'demo' ? 'Entorno de demostración' : 'Conectado a Supabase'}
            size="small" variant="outlined" color={mode === 'demo' ? 'info' : 'success'} sx={{ fontWeight: 600, bgcolor: '#ffffff' }}
          />
        )}
        <Box className="flex items-center gap-3">
          <Tooltip title={collapsed ? `${user?.fullName ?? ''} · ${role ? roleLabels[role] : ''}` : ''} placement="right">
            <Avatar sx={{ width: 36, height: 36, bgcolor: '#ffffff', color: '#1d4ed8', fontSize: 14, fontWeight: 700 }}>{user?.fullName[0]}</Avatar>
          </Tooltip>
          {!collapsed && (
            <Box className="min-w-0">
              <Typography component="p" className="truncate text-sm font-semibold text-white">{user?.fullName}</Typography>
              <Typography component="p" className="text-xs text-blue-200">{role ? roleLabels[role] : ''}</Typography>
            </Box>
          )}
        </Box>
        {mode === 'supabase' && (
          <Tooltip title="Cerrar sesión" placement="right">
            <IconButton onClick={() => void signOut()} size="small" aria-label="Cerrar sesión" sx={{ color: '#dbeafe' }}><LogoutOutlinedIcon /></IconButton>
          </Tooltip>
        )}
        {onToggleCollapse && (
          <Tooltip title={collapsed ? 'Expandir menú' : 'Contraer menú'} placement="right">
            <IconButton onClick={onToggleCollapse} size="small" aria-label={collapsed ? 'Expandir menú' : 'Contraer menú'} aria-expanded={!collapsed} sx={{ color: '#dbeafe' }}>
              {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
            </IconButton>
          </Tooltip>
        )}
      </Box>
    </Box>
  )
}

function AdminHeader({ onMenuClick }: { onMenuClick: () => void }) {
  const { pathname, search } = useLocation()
  const { user, mode, can } = useAuth()
  const role: RoleCode | undefined = user?.roles[0]
  const { title, description } = getModuleHeading(pathname, new URLSearchParams(search).get('view'), can('cases.read.team'))

  return (
    <Box component="header" className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-4 border-b border-line bg-white px-4 sm:px-8">
      <Box className="flex min-w-0 items-center gap-3">
        <Tooltip title="Abrir menú de navegación">
          <IconButton onClick={onMenuClick} aria-label="Abrir menú de navegación" className="md:hidden" size="small">
            <MenuIcon />
          </IconButton>
        </Tooltip>
        <Box className="min-w-0">
          <Typography component="h1" className="truncate text-xl font-bold leading-tight text-brand-dark">{title}</Typography>
          <Typography component="p" className="hidden text-xs text-muted sm:block">{description}</Typography>
        </Box>
      </Box>
      <Box className="flex shrink-0 items-center gap-3 sm:gap-4">
        {mode === 'demo' && <Chip label="Demostración" size="small" variant="outlined" color="info" />}
        <Box className="flex items-center gap-2.5">
          <Avatar sx={{ width: 34, height: 34, bgcolor: '#eaf1ff', color: '#1d4ed8', fontSize: 14, fontWeight: 700 }}>{user?.fullName[0]}</Avatar>
          <Box className="hidden leading-tight sm:block">
            <Typography component="p" className="text-sm font-semibold text-ink">{user?.fullName}</Typography>
            <Typography component="p" className="text-xs text-muted">{role ? roleLabels[role] : ''}</Typography>
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

/** Counts per inbox view for the sidebar badges; empty when the data is unavailable. */
function useViewCounts(enabled: boolean, scope: 'mine' | 'team', refreshKey: string) {
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!enabled) return
    let active = true
    casesRepository.getSummary(scope)
      .then((summary) => { if (active) setCounts(summary.views) })
      .catch(() => { if (active) setCounts({}) })
    return () => { active = false }
  }, [enabled, scope, refreshKey])
  return counts
}

function AdminLayout() {
  const { can } = useAuth()
  const isTeam = can('cases.read.team')
  const groups = buildNavigation(isTeam)
    .map((group) => ({ ...group, items: group.items.filter((item) => item.permissions.length === 0 || item.permissions.some(can)) }))
    .filter((group) => group.items.length > 0)
  const counts = useViewCounts(can('cases.read.own') || isTeam, isTeam ? 'team' : 'mine', useLocation().pathname)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
  })

  function toggleCollapsed() {
    setCollapsed((current) => {
      try { localStorage.setItem(COLLAPSE_KEY, current ? '0' : '1') } catch { /* preference only */ }
      return !current
    })
  }

  return (
    <Box className="flex min-h-screen bg-canvas text-ink">
      <Box component="aside" className="hidden shrink-0 transition-[width] duration-200 md:block" sx={{ width: collapsed ? collapsedWidth : drawerWidth }}>
        <Box className="sticky top-0 h-screen"><Sidebar groups={groups} counts={counts} collapsed={collapsed} onToggleCollapse={toggleCollapsed} /></Box>
      </Box>
      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        sx={{ '& .MuiDrawer-paper': { width: drawerWidth, border: 0 } }}
      >
        <Sidebar groups={groups} counts={counts} onNavigate={() => setMobileMenuOpen(false)} />
      </Drawer>
      <Box className="flex min-w-0 flex-1 flex-col">
        <AdminHeader onMenuClick={() => setMobileMenuOpen(true)} />
        <Box component="main" className="flex-1 p-4 sm:p-6 xl:p-8">
          <Box className="mx-auto w-full max-w-[1800px]">
            <Outlet />
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

export default AdminLayout
