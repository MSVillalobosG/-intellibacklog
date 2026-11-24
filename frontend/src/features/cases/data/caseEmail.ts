import { requireSupabase } from '../../../lib/supabase'

/**
 * Descarga el correo original (.msg) del caso con un enlace temporal (2 minutos). El navegador lo descarga y Windows lo abre en Outlook
 * clásico, con el hilo, las imágenes y los adjuntos. Solo funciona si quien lo pide puede ver el caso (lo valida el almacenamiento).
 */
export async function openCaseEmail(path: string, requestId?: string): Promise<void> {
  const nombre = `Correo caso ${requestId ?? ''}`.trim().replace(/[^\w .-]/g, '') + '.msg'
  const { data, error } = await requireSupabase().storage.from('correos').createSignedUrl(path, 120, { download: nombre })
  if (error || !data?.signedUrl) throw new Error('No se pudo abrir el correo original. Inténtalo de nuevo.')
  window.location.assign(data.signedUrl)
}
