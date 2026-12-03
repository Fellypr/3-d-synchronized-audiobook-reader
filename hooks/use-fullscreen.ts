'use client'

import { useCallback, useEffect, useState } from 'react'

type FsDocument = Document & {
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}

type FsElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void
}

const getFsElement = (): Element | null => {
  if (typeof document === 'undefined') return null
  const d = document as FsDocument
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null
}

/**
 * Thin wrapper around the browser Fullscreen API (with webkit fallback).
 * The whole document is put in fullscreen so portaled UI (modals, popovers) stays visible.
 */
export function useFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const sync = () => setIsFullscreen(!!getFsElement())
    sync()
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
    }
  }, [])

  /** Must be called synchronously inside a user gesture (e.g. click handler). */
  const enter = useCallback(async (): Promise<boolean> => {
    if (typeof document === 'undefined') return false
    if (getFsElement()) return true
    const el = document.documentElement as FsElement
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' })
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen()
      } else {
        return false
      }
      return true
    } catch {
      // Denied or unsupported (e.g. iPhone Safari) → caller falls back to CSS overlay
      return false
    }
  }, [])

  const exit = useCallback(async () => {
    if (!getFsElement()) return
    const d = document as FsDocument
    try {
      if (d.exitFullscreen) await d.exitFullscreen()
      else await d.webkitExitFullscreen?.()
    } catch {
      // already exited
    }
  }, [])

  return { isFullscreen, enter, exit }
}
