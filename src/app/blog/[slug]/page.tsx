import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Marco } from '@/components/blog/Marco';
import s from '@/components/blog/blog.module.css';
import { ButtonLink } from '@/components/ds';
import { asset } from '@/lib/asset';
import { ENTRADAS, fechaLarga, titulo, type Foto } from '@/lib/blog';

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => ENTRADAS.map(e => ({ slug: e.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const e = ENTRADAS.find(x => x.slug === slug);
  if (!e) return {};
  return {
    title: titulo(e),
    description: e.resumen,
    alternates: { canonical: `/blog/${e.slug}/` },
    openGraph: { title: titulo(e), description: e.resumen, images: [e.portada.src], url: `/blog/${e.slug}/`, locale: 'es_CR', type: 'article', publishedTime: e.fecha },
  };
}

// eslint-disable-next-line @next/next/no-img-element
const Img = ({ f }: { f: Foto }) => <img src={asset(f.src)} alt={f.alt} width={f.ancho} height={f.alto} loading="lazy" />;

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const e = ENTRADAS.find(x => x.slug === slug);
  if (!e) notFound();
  return <Marco>
    <span className={s.eyebrow}>{fechaLarga(e.fecha)}</span>
    <h1 className={s.h1}>{e.titulo_a} <strong>{e.titulo_b}</strong></h1>
    <figure className={s.portada}><Img f={e.portada} /></figure>
    {e.bloques.map((b, i) => {
      if ('p' in b) return <p key={i} className={s.p}>{b.p}</p>;
      if ('h2' in b) return <h2 key={i} className={s.h2}>{b.h2}</h2>;
      return <div key={i} className={b.fotos.length === 1 ? `${s.fotos} ${s.sola}` : s.fotos}>
        {b.fotos.map(f => <figure key={f.src} className={s.foto}><Img f={f} />{f.pie && <figcaption>{f.pie}</figcaption>}</figure>)}
      </div>;
    })}
    {e.cierre && <div className={s.cierre}>
      <p className={s.cierreTexto}>{e.cierre.texto}</p>
      <ButtonLink size="lg" href={asset(e.cierre.href)}>{e.cierre.boton}</ButtonLink>
    </div>}
  </Marco>;
}
