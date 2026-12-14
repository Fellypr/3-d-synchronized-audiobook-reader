'use client'

import { FormEvent, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BookOpen, Eye, EyeOff, Lock, LogIn, Mail, User } from 'lucide-react'
import { ErrorCard } from '@/components/error-card'
import { authClient } from '@/lib/auth-client'

type AuthFormProps = {
  desktopFontClassName?: string
}

export function AuthForm({ desktopFontClassName = '' }: AuthFormProps) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!error) return
    const timer = window.setTimeout(() => {
      setError('')
    }, 4000)
    return () => window.clearTimeout(timer)
  }, [error])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError('')

    try {
      const result =
        mode === 'sign-in'
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ email, password, name })

      if (result.error) {
        setError('Não foi possível concluir. Verifique seus dados e tente novamente.')
        return
      }

      window.location.assign('/')
    } catch (err) {
      console.error('[v0] Authentication request failed:', err)
      setError('Não foi possível conectar ao serviço de autenticação. Tente novamente.')
    } finally {
      setPending(false)
    }
  }

  function switchMode(next: 'sign-in' | 'sign-up') {
    setMode(next)
    setError('')
  }

  return (
    <>
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, x: -16, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{ opacity: 0, x: -12, y: 8, scale: 0.96 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none fixed bottom-5 left-5 right-5 z-50 flex justify-start sm:right-auto"
          >
            <ErrorCard
              title={
                mode === 'sign-in'
                  ? 'Não foi possível entrar'
                  : 'Não foi possível criar a conta'
              }
              message={error}
              onClose={() => setError('')}
              className="pointer-events-auto"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Mobile Layout (< lg): mantido intacto ─── */}
      <main className="flex min-h-screen items-center justify-center bg-[#e8e4db] p-5 lg:hidden overflow-hidden">
        <form
          onSubmit={submit}
          className="w-full max-w-md rounded-3xl bg-[#faf9f6] p-8 text-[#292723] shadow-xl"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#887f73]">
            Synchronized Reader
          </p>
          <h1 className="mt-3 font-serif text-3xl">
            {mode === 'sign-in' ? 'Entrar na sua biblioteca' : 'Criar sua conta'}
          </h1>
          <p className="mt-2 text-sm text-[#756e65]">
            Seu progresso fica sincronizado por livro em todos os seus acessos.
          </p>
          <div className="mt-6 grid gap-4">
            {mode === 'sign-up' && (
              <label htmlFor="mobile-name" className="grid gap-2 text-sm font-semibold text-[#403b35]">
                Nome
                <input
                  id="mobile-name"
                  name="name"
                  required
                  autoComplete="name"
                  placeholder="Digite seu nome"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded-xl border border-black/15 bg-white p-3 font-normal text-[#292723] outline-none placeholder:text-[#918a81] focus:border-[#635b51] focus:ring-2 focus:ring-[#635b51]/20"
                />
              </label>
            )}
            <label htmlFor="mobile-email" className="grid gap-2 text-sm font-semibold text-[#403b35]">
              E-mail
              <input
                id="mobile-email"
                name="email"
                required
                type="email"
                autoComplete="email"
                placeholder="voce@exemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl border border-black/15 bg-white p-3 font-normal text-[#292723] outline-none placeholder:text-[#918a81] focus:border-[#635b51] focus:ring-2 focus:ring-[#635b51]/20"
              />
            </label>
            <label htmlFor="mobile-password" className="grid gap-2 text-sm font-semibold text-[#403b35]">
              Senha
              <input
                id="mobile-password"
                name="password"
                required
                minLength={8}
                type="password"
                autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
                placeholder="Mínimo de 8 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-xl border border-black/15 bg-white p-3 font-normal text-[#292723] outline-none placeholder:text-[#918a81] focus:border-[#635b51] focus:ring-2 focus:ring-[#635b51]/20"
              />
            </label>
          </div>
          <button
            disabled={pending}
            className="mt-6 w-full rounded-xl bg-[#20201e] px-4 py-3 font-medium text-white disabled:opacity-50"
          >
            {pending ? 'Aguarde…' : mode === 'sign-in' ? 'Entrar' : 'Cadastrar'}
          </button>
          <button
            type="button"
            onClick={() => switchMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
            className="mt-4 w-full text-sm text-[#635b51] underline"
          >
            {mode === 'sign-in' ? 'Ainda não tenho uma conta' : 'Já tenho uma conta'}
          </button>
        </form>
      </main>

      {/* ─── Desktop Layout (lg+): Livro Aberto Figma 108:440 (Login) & 108:530 (Register) ─── */}
      <main
        className={`hidden min-h-screen w-full items-center justify-center bg-[#fbebd9] px-4 py-4 lg:flex ${desktopFontClassName}`}
      >
        <div className="relative w-full max-w-[1260px] aspect-[1298/731] select-none">
          {/* Imagem base do livro aberto */}
          <img
            src="/auth/open-book-bg.png"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full object-fill"
          />

          {/* Duas páginas internas do livro */}
          <div className="absolute inset-0 grid grid-cols-2 px-[12.5%] py-[9.5%] gap-[11%]">
            {/* ── Página Esquerda ── */}
            <div className="relative flex flex-col justify-center">
              <AnimatePresence mode="wait">
                {mode === 'sign-in' ? (
                  <motion.div
                    key="left-sign-in"
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="mx-auto flex w-full max-w-[395px] flex-col"
                  >
                    {/* Emblema superior */}
                    <div className="mb-3 flex items-center justify-center gap-3 text-[#7c5328]">
                      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#b89566]/70" />
                      <BookOpen className="size-5 shrink-0" strokeWidth={1.6} />
                      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#b89566]/70" />
                    </div>

                    <h1 className="text-center text-[30px] xl:text-[33px] font-semibold leading-tight text-[#21190f]">
                      Entrar na sua biblioteca
                    </h1>
                    <p className="mt-2 text-center text-[15px] xl:text-[16.5px] italic leading-snug text-[#21190f]">
                      Seu progresso fica sincronizado por livro em todos os seus acessos.
                    </p>

                    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
                      {/* E-mail */}
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="desktop-login-email"
                          className="flex items-center gap-2 text-[16px] font-semibold text-[#21190f]"
                        >
                          <Mail className="size-4 text-[#21190f]" />
                          <span>E-mail</span>
                        </label>
                        <input
                          id="desktop-login-email"
                          name="email"
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="voce@exemplo.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="h-[45px] w-full rounded-[18px] border-[1.5px] border-[#8a6031] bg-[#f7eedf] px-4 text-[16px] text-[#21190f] outline-none transition-shadow placeholder:text-[#695c4b] focus:ring-2 focus:ring-[#a8732d]/40"
                        />
                      </div>

                      {/* Senha */}
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="desktop-login-password"
                          className="flex items-center gap-2 text-[16px] font-semibold text-[#21190f]"
                        >
                          <Lock className="size-4 text-[#21190f]" />
                          <span>Senha</span>
                        </label>
                        <div className="relative">
                          <input
                            id="desktop-login-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="current-password"
                            placeholder="Mínimo de 8 caracteres"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="h-[45px] w-full rounded-[18px] border-[1.5px] border-[#8a6031] bg-[#f7eedf] pl-4 pr-11 text-[16px] text-[#21190f] outline-none transition-shadow placeholder:text-[#695c4b] focus:ring-2 focus:ring-[#a8732d]/40"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#4b3822] hover:text-[#21190f]"
                          >
                            {showPassword ? <Eye className="size-[18px]" /> : <EyeOff className="size-[18px]" />}
                          </button>
                        </div>
                      </div>

                      {/* Botão Entrar com filete dourado interno */}
                      <button
                        type="submit"
                        disabled={pending}
                        className="relative mt-2 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[20px] border-2 border-[#a8732d] bg-gradient-to-b from-[#30261a] to-[#18130d] text-[19px] font-semibold text-[#f4e8d5] shadow-[0_4px_5px_rgba(109,67,25,0.27)] transition-transform hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-[2px] rounded-[17px] border border-[#6e4e26]"
                        />
                        <LogIn className="relative z-10 size-[19px]" />
                        <span className="relative z-10">{pending ? 'Aguarde…' : 'Entrar'}</span>
                      </button>

                      {/* Link para Criar conta */}
                      <div className="mt-2 flex flex-col items-center gap-1 text-center">
                        <div className="flex w-full items-center gap-3">
                          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#b89566]/60" />
                          <span className="text-[14px] font-semibold text-[#553719]">
                            Ainda não tenho uma conta?
                          </span>
                          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#b89566]/60" />
                        </div>
                        <button
                          type="button"
                          onClick={() => switchMode('sign-up')}
                          className="text-[17px] font-semibold text-[#925419] underline decoration-solid underline-offset-2 transition-colors hover:text-[#6e3d0f]"
                        >
                          Criar conta
                        </button>
                      </div>
                    </form>
                  </motion.div>
                ) : (
                  <motion.div
                    key="left-sign-up"
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="mx-auto flex w-full max-w-[426px] flex-col items-center"
                  >
                    {/* Ilustração da página esquerda durante o cadastro (Figma 108:526) */}
                    <div className="relative w-full aspect-[426/350] overflow-hidden rounded-[22px]">
                      <img
                        src="/auth/register-illustration.png"
                        alt="Ilustração de um universo de histórias"
                        className="pointer-events-none absolute inset-0 size-full rounded-[22px] object-cover mix-blend-multiply"
                      />
                    </div>

                    {/* Citação itálica */}
                    <blockquote className="mt-4 text-center text-[21px] xl:text-[24px] italic leading-snug text-[#21190f]">
                      “Um universo de histórias
                      <br />
                      espera por você.”
                    </blockquote>

                    {/* Emblema inferior */}
                    <div className="mt-4 flex w-full max-w-[300px] items-center justify-center gap-3 text-[#7c5328]">
                      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#b89566]/70" />
                      <BookOpen className="size-5 shrink-0" strokeWidth={1.6} />
                      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#b89566]/70" />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* ── Página Direita ── */}
            <div className="relative flex flex-col justify-center">
              <AnimatePresence mode="wait">
                {mode === 'sign-in' ? (
                  <motion.div
                    key="right-sign-in"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 12 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="mx-auto flex w-full max-w-[426px] flex-col items-center"
                  >
                    {/* Ilustração do livro encantado (recorte exato do Figma 108:436) */}
                    <div className="relative w-full aspect-[426/350] overflow-hidden rounded-[22px]">
                      <img
                        src="/auth/book-illustration.png"
                        alt="Ilustração de livros empilhados, pena e xícara de café"
                        className="pointer-events-none absolute h-[182.54%] left-[-159.91%] top-[-19.54%] w-[300.38%] max-w-none mix-blend-multiply"
                      />
                    </div>

                    {/* Citação itálica */}
                    <blockquote className="mt-4 text-center text-[21px] xl:text-[24px] italic leading-snug text-[#21190f]">
                      “Grandes histórias começam
                      <br />
                      com um simples clique.”
                    </blockquote>

                    {/* Emblema inferior */}
                    <div className="mt-4 flex w-full max-w-[300px] items-center justify-center gap-3 text-[#7c5328]">
                      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#b89566]/70" />
                      <BookOpen className="size-5 shrink-0" strokeWidth={1.6} />
                      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#b89566]/70" />
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="right-sign-up"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 12 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="mx-auto flex w-full max-w-[395px] flex-col"
                  >
                    <p className="text-center text-[15px] xl:text-[16.5px] italic leading-snug text-[#21190f]">
                      Seu progresso fica sincronizado por livro em todos os seus acessos.
                    </p>

                    <form onSubmit={submit} className="mt-4 flex flex-col gap-3.5">
                      {/* Nome */}
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="desktop-register-name"
                          className="flex items-center gap-2 text-[16px] font-semibold text-[#21190f]"
                        >
                          <User className="size-4 text-[#21190f]" />
                          <span>Nome</span>
                        </label>
                        <input
                          id="desktop-register-name"
                          name="name"
                          type="text"
                          required
                          autoComplete="name"
                          placeholder="Digite seu nome"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="h-[45px] w-full rounded-[18px] border-[1.5px] border-[#8a6031] bg-[#f7eedf] px-4 text-[16px] text-[#21190f] outline-none transition-shadow placeholder:text-[#695c4b] focus:ring-2 focus:ring-[#a8732d]/40"
                        />
                      </div>

                      {/* E-mail */}
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="desktop-register-email"
                          className="flex items-center gap-2 text-[16px] font-semibold text-[#21190f]"
                        >
                          <Mail className="size-4 text-[#21190f]" />
                          <span>E-mail</span>
                        </label>
                        <input
                          id="desktop-register-email"
                          name="email"
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="voce@exemplo.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="h-[45px] w-full rounded-[18px] border-[1.5px] border-[#8a6031] bg-[#f7eedf] px-4 text-[16px] text-[#21190f] outline-none transition-shadow placeholder:text-[#695c4b] focus:ring-2 focus:ring-[#a8732d]/40"
                        />
                      </div>

                      {/* Senha */}
                      <div className="flex flex-col gap-1">
                        <label
                          htmlFor="desktop-register-password"
                          className="flex items-center gap-2 text-[16px] font-semibold text-[#21190f]"
                        >
                          <Lock className="size-4 text-[#21190f]" />
                          <span>Senha</span>
                        </label>
                        <div className="relative">
                          <input
                            id="desktop-register-password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            placeholder="Mínimo de 8 caracteres"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="h-[45px] w-full rounded-[18px] border-[1.5px] border-[#8a6031] bg-[#f7eedf] pl-4 pr-11 text-[16px] text-[#21190f] outline-none transition-shadow placeholder:text-[#695c4b] focus:ring-2 focus:ring-[#a8732d]/40"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#4b3822] hover:text-[#21190f]"
                          >
                            {showPassword ? <Eye className="size-[18px]" /> : <EyeOff className="size-[18px]" />}
                          </button>
                        </div>
                      </div>

                      {/* Botão Cadastrar com filete dourado interno */}
                      <button
                        type="submit"
                        disabled={pending}
                        className="relative mt-2 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-[20px] border-2 border-[#a8732d] bg-gradient-to-b from-[#30261a] to-[#18130d] text-[19px] font-semibold text-[#f4e8d5] shadow-[0_4px_5px_rgba(109,67,25,0.27)] transition-transform hover:brightness-110 active:scale-[0.99] disabled:opacity-50"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-[2px] rounded-[17px] border border-[#6e4e26]"
                        />
                        <LogIn className="relative z-10 size-[19px]" />
                        <span className="relative z-10">{pending ? 'Aguarde…' : 'Cadastrar'}</span>
                      </button>

                      {/* Link para voltar ao Login */}
                      <div className="mt-1.5 flex flex-col items-center gap-1 text-center">
                        <span className="text-[14px] font-semibold text-[#553719]">
                          Já tenho uma conta?
                        </span>
                        <button
                          type="button"
                          onClick={() => switchMode('sign-in')}
                          className="text-[17px] font-semibold text-[#925419] underline decoration-solid underline-offset-2 transition-colors hover:text-[#6e3d0f]"
                        >
                          Entrar
                        </button>
                      </div>
                    </form>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </main>
    </>
  )
}
