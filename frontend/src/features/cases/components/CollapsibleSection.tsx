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
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-tint text-brand [&_svg]:text-[24px]">{icon}</span>
      <span className="min-w-0 flex-1 text-left">
        <Typography component="span" className="block text-[17px] font-bold leading-snug text-brand-dark">{title}</Typography>
        {subtitle && <Typography component="span" className="block text-xs text-slate-500">{subtitle}</Typography>}
      </span>
    </>
  )

  return (
    <Paper variant="outlined" component="section" className="rounded-xl border-line p-4 shadow-card">
      {collapsible ? (
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
          {header}
          <ExpandMoreIcon className={`text-brand transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      ) : (
        <div className="flex items-center gap-3">{header}</div>
      )}
      <Collapse in={open} id={id}>
        <div className="mt-3 border-t border-slate-100 pt-4">{children}</div>
      </Collapse>
    </Paper>
  )
}

export default CollapsibleSection
