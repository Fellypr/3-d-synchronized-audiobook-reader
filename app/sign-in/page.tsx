import { Baskervville } from 'next/font/google'
import { AuthForm } from '@/components/auth-form'

const baskervville = Baskervville({
  weight: '400',
  style: ['normal', 'italic'],
  subsets: ['latin'],
  display: 'swap',
})

export default function SignInPage() {
  return <AuthForm desktopFontClassName={baskervville.className} />
}
