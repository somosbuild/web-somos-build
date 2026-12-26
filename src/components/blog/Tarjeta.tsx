import Link from 'next/link';
import { asset } from '@/lib/asset';
import { ENTRADAS, fechaLarga, type Entrada } from '@/lib/blog';
import s from './blog.module.css';

/** Card that leads to a blog entry (blog index and homepage). */
export function Tarjeta({ entrada: e, eyebrow }: { entrada: Entrada; eyebrow?: string }) {
  return <Link href={`/blog/${e.slug}/`} className={s.tarjeta}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img className={s.tarjetaFoto} src={asset(e.portada.src)} alt={e.portada.alt} width={e.portada.ancho} height={e.portada.alto} loading="lazy" />
    <span className={s.tarjetaTexto}>
      <span className={s.eyebrow}>{eyebrow ?? fechaLarga(e.fecha)}</span>
      <span className={s.tarjetaTitulo}>{e.titulo_a} <strong>{e.titulo_b}</strong></span>
      <span className={s.tarjetaResumen}>{e.resumen}</span>
      <span className={s.leer}>Leer la entrada →</span>
    </span>
  </Link>;
}

export function UltimaEntrada() {
  return ENTRADAS[0] ? <Tarjeta entrada={ENTRADAS[0]} eyebrow="Desde el camp" /> : null;
}
