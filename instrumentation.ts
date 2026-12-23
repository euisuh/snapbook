// Reclaims uploads that never became tips, at startup and every 6 hours.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return
  const { sweepOrphans, removeFailedIngestFiles } = await import('@/lib/media/cleanup')
  const sweep = () => {
    try {
      removeFailedIngestFiles()
      const removed = sweepOrphans()
      if (removed.length) console.log(`Removed ${removed.length} orphaned upload file(s)`)
    } catch (error) {
      console.error('Orphan sweep failed', error)
    }
  }
  sweep()
  setInterval(sweep, 6 * 60 * 60 * 1000).unref()
}
