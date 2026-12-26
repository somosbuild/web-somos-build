import type { ReactNode } from 'react';
import Link from 'next/link';
import { ButtonLink, Logo } from '@/components/ds';
import { asset } from '@/lib/asset';
import s from './blog.module.css';

/** Header and footer shared by the blog pages. */
export function Marco({ children }: { children: ReactNode }) {
  return <div className={s.page}>
    <header className={s.header}>
      <div className={s.headerRow}>
        <Link href="/" aria-label="Build, inicio" className={s.headerLogo}><Logo width={118} /></Link>
        <Link href="/blog/" className={s.headerLink}>Blog</Link>
        <ButtonLink size="sm" href={asset('/camp/')} className={s.headerCta}>Ver el camp</ButtonLink>
      </div>
    </header>
    <main className={s.main}>{children}</main>
    <footer className={s.footer}>City Place, Santa Ana · <Link href="/">somosbuild.com</Link></footer>
  </div>;
}
