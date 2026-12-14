'use client'

import React from 'react'
import { X } from 'lucide-react'

export type ErrorCardProps = {
  message?: string | null
  title?: string
  onClose?: () => void
  className?: string
  children?: React.ReactNode
}

/**
 * Card editorial de erro inspirado em página de livro aberta com fita de alerta.
 */
export function ErrorCard({
  message,
  title = 'Não foi possível abrir o livro',
  onClose,
  className = '',
  children,
}: ErrorCardProps) {
  if (!message) {
    return null
  }

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`relative w-full max-w-[340px] pb-[6px] ${className}`.trim()}
    >
      {/* Capa · borda inferior */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 top-[4px] rounded-[8px] bg-[#762633] shadow-[0_5px_14px_0_rgba(73,48,39,0.19)]"
      />

      {/* Folhas · segunda camada */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[3px] bottom-[3px] top-[3px] rounded-[6px] border border-[#b79972] bg-[#d7bc95]"
      />

      {/* Folha de papel */}
      <div className="relative min-h-[108px] w-full rounded-[7px] border border-[#b79972] bg-[#fbf0db] pb-4 pl-[60px] pr-4 pt-4">
        {/* Filete interno da página */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[7px] rounded-[3px] border border-[#a47546]/45"
        />

        {/* Marcador de fita · alerta */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[15px] -top-[2px]"
        >
          <img
            src="/icons/error-ribbon.svg"
            alt=""
            aria-hidden="true"
            width={32}
            height={52}
            className="block max-w-none"
          />
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar aviso"
            className="absolute right-3 top-3 rounded-md p-1 text-[#5e4a3a]/70 transition-colors hover:bg-[#a47546]/15 hover:text-[#32241b]"
          >
            <X className="size-3.5" />
          </button>
        )}

        <h2
          className={`font-brand text-[17px] font-semibold leading-[22px] text-[#32241b] sm:text-[18px] sm:leading-[24px] ${
            onClose ? 'pr-6' : ''
          }`.trim()}
        >
          {title}
        </h2>

        <p className="mt-1 text-[13px] font-normal leading-[18px] text-[#5e4a3a]">
          {message}
        </p>

        {/* Divisória editorial */}
        <div
          aria-hidden="true"
          className="mt-2.5 h-px w-full bg-[#d6bb97]"
        />

        {children && <div className="mt-2">{children}</div>}
      </div>
    </div>
  )
}
