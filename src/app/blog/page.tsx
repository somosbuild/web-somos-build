import type { Metadata } from 'next';
import { Marco } from '@/components/blog/Marco';
import { Tarjeta } from '@/components/blog/Tarjeta';
import s from '@/components/blog/blog.module.css';
import { ENTRADAS } from '@/lib/blog';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Lo que vamos construyendo en Build, el family hub de City Place, Santa Ana.',
  alternates: { canonical: '/blog/' },
};

export default function Page() {
  return <Marco>
    <h1 className={s.h1}>Lo que vamos <strong>construyendo</strong></h1>
    {ENTRADAS.map(e => <Tarjeta key={e.slug} entrada={e} />)}
  </Marco>;
}
