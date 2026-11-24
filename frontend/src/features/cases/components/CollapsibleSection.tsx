import { useId, useState, type ReactNode } from 'react'
import { Collapse, Paper, Typography } from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'

type CollapsibleSectionProps = {
  title: string
  subtitle?: string
  icon: ReactNode
  /** When omitted the section is always open and has no toggle. */
  collapsible?: boolean
  defaultOpen?: boolean
  children: ReactNode
}

/** Card with an icon header; optionally collapsible. Children stay mounted so form state is kept. */
function CollapsibleSection({ title, subtitle, icon, collapsible = true, defaultOpen = true, children }: CollapsibleSectionProps) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const header = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 [&_svg]:text-[22px]">{icon}</span>
      <span className="min-w-0 flex-1 text-left">
        <Typography component="span" className="block text-[17px] font-bold leading-snug text-white">{title}</Typography>
        {subtitle && <Typography component="span" className="block text-xs leading-snug text-blue-100">{subtitle}</Typography>}
      </span>
    </>
  )

  const headerClass = 'bg-gradient-to-r from-[#1d4ed8] to-[#3b82f6] px-4 py-3'
  return (
    <Paper variant="outlined" component="section" className="overflow-hidden rounded-2xl border-line shadow-card">
      {collapsible ? (
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className={`flex w-full cursor-pointer items-center gap-3 border-0 text-left transition-colors hover:from-[#1e40af] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/40 ${headerClass}`}>
          {header}
          <ExpandMoreIcon className={`text-white transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <div className={`flex items-center gap-3 ${headerClass}`}>{header}</div>
      )}
      <Collapse in={open} id={id}>
        <div className="px-4 pb-4 pt-4">{children}</div>
      </Collapse>
    </Paper>
  )
}

export default CollapsibleSection
