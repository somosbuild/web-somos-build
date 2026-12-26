// Blog entries live in src/content/blog.json. Edit content there, not in components.
import raw from '@/content/blog.json';

export interface Foto { src: string; alt: string; ancho: number; alto: number; pie?: string }
export type Bloque = { p: string } | { h2: string } | { fotos: Foto[] };
export interface Entrada {
  slug: string; titulo_a: string; titulo_b: string; fecha: string; resumen: string; portada: Foto; bloques: Bloque[];
  cierre?: { texto: string; boton: string; href: string };
}

export const ENTRADAS = raw.entradas as unknown as Entrada[];

export const titulo = (e: Entrada) => `${e.titulo_a} ${e.titulo_b}`;

const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** "25 de diciembre de 2026". */
export const fechaLarga = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return `${d} de ${MES[m - 1]} de ${y}`; };
