import type { SupportCase } from '../types/SupportCase'

/**
 * Contract for the IntelliAssist AI assistant. No backend exists yet, so nothing is generated
 * locally: `isIntelliAssistAvailable` is false by default and the UI shows the feature as not connected.
 *
 * Endpoint needed from the backend (proposed):
 *   POST /api/intelliassist/drafts   { caseId, kind: 'summary' | 'novelty' | 'closing-message' | 'diagnostic-steps' }
 *   -> { draft: string }
 * The draft must only be inserted into an editable field; the analyst reviews and saves it explicitly.
 */
export type IntelliAssistDraftKind = 'summary' | 'novelty' | 'closing-message' | 'diagnostic-steps'

/** Configuration flag (VITE_INTELLIASSIST_ENABLED=true). Keep it off until the backend service exists. */
export const isIntelliAssistAvailable = import.meta.env.VITE_INTELLIASSIST_ENABLED === 'true'

export const INTELLIASSIST_ENDPOINT = 'POST /api/intelliassist/drafts'

export async function requestIntelliAssistDraft(supportCase: SupportCase, kind: IntelliAssistDraftKind): Promise<string> {
  throw new Error(`IntelliAssist no está conectado (caso ${supportCase.id}, borrador ${kind}): falta el servicio backend.`)
}
