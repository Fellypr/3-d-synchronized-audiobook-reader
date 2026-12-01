'use client'

import React from 'react'
import { motion } from 'framer-motion'
import { BookOpen, ChevronDown, Pause, Play, RotateCcw, RotateCw } from 'lucide-react'
import type { AudioPlayerActions, AudioPlayerState } from '@/types/audio-player'

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = safe % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${mins}:${String(secs).padStart(2, '0')}`
}

interface FocusPlayerProps {
  state: AudioPlayerState
  actions: AudioPlayerActions
  subtitle?: string | null
  onCollapse: () => void
}

export function FocusPlayer({ state, actions, subtitle, onCollapse }: FocusPlayerProps) {
  const { time, duration, playing, speed, title, coverUrl } = state
  const { togglePlayback, handleSeek, handleSkip, cycleSpeed } = actions

  const safeDuration = Math.max(0, duration)
  const progressPercent = safeDuration > 0 ? Math.min(100, Math.max(0, (time / safeDuration) * 100)) : 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-[#252d35] bg-[#10171f]/98 px-4 pb-4 pt-3 text-[#f4f1eb] shadow-2xl backdrop-blur-xl safe-area-bottom sm:px-8"
      role="region"
      aria-label="Controle de áudio no modo foco"
    >
      {/* Botão para recolher o player no canto superior direito */}
      <button
        type="button"
        onClick={onCollapse}
        aria-label="Ocultar reprodutor de áudio"
        title="Ocultar reprodutor"
        className="absolute right-3 top-2.5 flex size-7 items-center justify-center rounded-full text-[#9fa7b5] transition-colors hover:bg-white/10 hover:text-white"
      >
        <ChevronDown className="size-4" />
      </button>

      <div className="mx-auto flex w-full max-w-[920px] flex-col gap-3">
        {/* Linha 1: Capa + Título + Capítulo */}
        <div className="flex items-center gap-3 pr-8">
          <div className="flex h-[42px] w-[30px] shrink-0 items-center justify-center overflow-hidden rounded-[3px] border border-white/10 bg-[#161e28]">
            {coverUrl ? (
              <img src={coverUrl} alt={title} className="size-full object-cover" />
            ) : (
              <BookOpen className="size-4 text-[#e09f4c]" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-normal leading-[20px] text-[#f4f1eb]">{title}</p>
            <p className="truncate text-[12px] leading-[18px] text-[#f8f8f8]/75">
              {subtitle || 'Reprodução sincronizada'}
            </p>
          </div>
        </div>

        {/* Linha 2: Tempo atual + Barra de progresso + Duração total */}
        <div className="flex items-center gap-3">
          <span className="w-12 shrink-0 text-right text-[12px] tabular-nums text-[#f8f8f8]">
            {formatClock(time)}
          </span>
          <div className="relative flex flex-1 items-center">
            <div className="relative h-[4px] w-full overflow-hidden rounded-[2px] bg-[#252d35]">
              <div
                className="h-full rounded-[2px] bg-[#e09f4c] transition-all duration-150"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={safeDuration || 1}
              step={0.5}
              value={Math.min(time, safeDuration || 1)}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Progresso do áudio"
              className="absolute inset-0 h-5 w-full cursor-pointer opacity-0"
            />
          </div>
          <span className="w-14 shrink-0 text-[12px] tabular-nums text-[#f8f8f8]">
            {formatClock(safeDuration)}
          </span>
        </div>

        {/* Linha 3: Controles de reprodução centralizados */}
        <div className="flex items-center justify-center gap-8 sm:gap-10">
          <button
            type="button"
            onClick={() => handleSkip(-10)}
            aria-label="Voltar 10 segundos"
            title="Voltar 10 segundos"
            className="flex flex-col items-center justify-center text-[#f4f1eb] transition-colors hover:text-[#e09f4c]"
          >
            <RotateCcw className="size-[18px]" />
            <span className="mt-0.5 text-[9px] leading-none text-[#f8f8f8]">10</span>
          </button>

          <button
            type="button"
            onClick={() => void togglePlayback()}
            aria-label={playing ? 'Pausar' : 'Reproduzir'}
            title={playing ? 'Pausar' : 'Reproduzir'}
            className="flex size-[40px] items-center justify-center rounded-full bg-[#e09f4c] text-[#0b1015] shadow-md transition-transform hover:scale-105 active:scale-95"
          >
            {playing ? (
              <Pause className="size-5 fill-current" />
            ) : (
              <Play className="ml-0.5 size-5 fill-current" />
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSkip(15)}
            aria-label="Avançar 15 segundos"
            title="Avançar 15 segundos"
            className="flex flex-col items-center justify-center text-[#f4f1eb] transition-colors hover:text-[#e09f4c]"
          >
            <RotateCw className="size-[18px]" />
            <span className="mt-0.5 text-[9px] leading-none text-[#f8f8f8]">15</span>
          </button>

          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Velocidade de reprodução ${speed}x`}
            title="Alterar velocidade"
            className="min-w-[32px] text-[13px] font-medium text-[#f4f1eb] transition-colors hover:text-[#e09f4c]"
          >
            {speed}×
          </button>
        </div>
      </div>
    </motion.div>
  )
}
