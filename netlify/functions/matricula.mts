// Private API for the enrollment dashboard (/admin/matricula/). Not linked from the site.
//   GET  /api/matricula  -> every child registered through "camp-interes", read live from the Netlify Forms API,
//                           merged with the ficha de ingreso ("camp-ficha") and with the manual changes saved here.
//   POST /api/matricula  -> { accion: "ajustar", id, cambios } | { accion: "agregar", nino } | { accion: "ocultar", id, oculto }
// Every request needs the header "x-matricula-clave" equal to env MATRICULA_CLAVE (use 20+ random characters;
// requests are rate-limited per IP). The response includes parents' contact data and the ficha (health,
// emergency contact, pick-up list): it never goes anywhere but this private dashboard.
// Reading submissions needs env NETLIFY_FORMS_TOKEN: a Netlify personal access token of the Build team
// (User settings > Applications > Personal access tokens). Both live only in Netlify env vars: the repo is public.
// Manual changes are stored in Netlify Blobs (store "matricula"): "ajustes/<id>" and "manual/<id>".
// Relative JSON import on purpose: the Netlify bundler doesn't know the "@/" alias.
import { getStore } from '@netlify/blobs';
import { timingSafeEqual } from 'node:crypto';
import raw from '../../src/content/camp-data.json';

const CAMP = raw as unknown as {
  inscripciones: { abren: string };
  grupos: { id: string; nombre: string; edad: string; edad_min: number; edad_max: number; cupo: number; color: string }[];
  semanas: { n: number; fechas_corto: string; inicio: string; fin: string; tema: string }[];
};
const API = 'https://api.netlify.com/api/v1';
const FORM = 'camp-interes';
const FORM_FICHA = 'camp-ficha';
const PAGOS = ['sin', 'pendiente', 'iniciado', 'pagado'] as const;
const GRUPO_POR_TEXTO: Record<string, string> = { 'build mini': 'mini', mini: 'mini', exploradores: 'exploradores', constructores: 'constructores' };

type Data = Record<string, string | undefined>;
type Sub = { id: string; created_at: string; data: Data };
export interface Nino {
  /** 'interes': sent before registration opened ("Avisame"); not counted as enrolled. */
  id: string; origen: 'form' | 'manual' | 'interes'; recibido: string; resp: string; tel: string; email: string; nombre: string;
  grupo: string; edad: number | null; nac: string; sexo: '' | 'M' | 'F'; sexoInferido: boolean;
  semanas: number[]; dia: string; plan: string; pago: (typeof PAGOS)[number]; ficha: boolean; nota: string; oculto: boolean;
  /** How many times the family sent the registration for this child (duplicates are merged). */
  veces: number;
  /** From the ficha de ingreso (camp-ficha), when it was filled. */
  alergias: string; condiciones: string; fotos: string;
  emergencia: { nombre: string; tel: string; parentesco: string } | null;
  retiran: { nombre: string; cedula: string }[];
}
type Cambios = Partial<Pick<Nino, 'nombre' | 'grupo' | 'edad' | 'nac' | 'sexo' | 'semanas' | 'dia' | 'pago' | 'ficha' | 'nota' | 'oculto' | 'resp' | 'tel' | 'email'>>;
const VACIO = { alergias: '', condiciones: '', fotos: '', emergencia: null, retiran: [] as Nino['retiran'], veces: 1 };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
const t = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const digitos = (s: string) => s.replace(/\D/g, '');
/** Last 8 digits: the same phone typed as 8888-8888, +506 8888 8888… */
const telClave = (s: string) => { const d = digitos(s); return d.length >= 8 ? d.slice(-8) : ''; };
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function autorizado(req: Request) {
  const clave = process.env.MATRICULA_CLAVE ?? '', dada = req.headers.get('x-matricula-clave') ?? '';
  if (clave.length < 8) return false;
  const a = Buffer.from(clave), b = Buffer.from(dada);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ---------- Reading the forms ---------- */

async function netlify(path: string) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${process.env.NETLIFY_FORMS_TOKEN}` } });
  if (!res.ok) throw new Error(`Netlify API ${res.status} en ${path.split('?')[0]}`);
  return res.json();
}
async function envios(siteId: string, nombre: string): Promise<Sub[]> {
  const forms = (await netlify(`/sites/${siteId}/forms`)) as { id: string; name: string }[];
  const form = forms.find(f => f.name === nombre);
  if (!form) return [];
  const todos: Sub[] = [];
  for (let page = 1; page <= 20; page++) {
    const lote = (await netlify(`/forms/${form.id}/submissions?per_page=100&page=${page}`)) as Sub[];
    todos.push(...lote);
    if (lote.length < 100) break;
  }
  return todos;
}

/** Weeks from the form: "semanas" ("3, 4") when present; older plan texts ("Camp completo", "Diciembre: 2 semanas") otherwise. */
export function semanasDe(d: Data): number[] {
  const s = t(d.semanas).split(/[^\d]+/).map(Number).filter(n => n >= 1 && n <= CAMP.semanas.length);
  if (s.length) return [...new Set(s)].sort((a, b) => a - b);
  const plan = norm(t(d.plan));
  if (/completo|temporada|6 semanas/.test(plan)) return CAMP.semanas.map(w => w.n);
  if (plan.startsWith('diciembre')) return [1, 2];
  if (plan.startsWith('enero')) return [3, 4, 5, 6];
  return [];
}
export function pagoDe(texto: string): Nino['pago'] {
  const p = norm(texto);
  if (!p) return 'sin';
  if (p.includes('onvo iniciado')) return 'iniciado';
  if (p.includes('pagado') || p.includes('confirmado')) return 'pagado';
  return 'pendiente';
}
/** The form doesn't ask for sex: a first-name guess, always flagged so the team confirms it. */
export function sexoDe(nombre: string): '' | 'M' | 'F' {
  const n = norm(nombre).split(/\s+/)[0] ?? '';
  if (!n) return '';
  return /a$/.test(n) && !['luca', 'joshua', 'noa'].includes(n) ? 'F' : 'M';
}

export function ninosDeEnvio(sub: Sub): Nino[] {
  const d = sub.data ?? {};
  const interes = sub.created_at.slice(0, 10) < CAMP.inscripciones.abren;
  const semanas = semanasDe(d), dia = ISO.test(t(d.dia)) ? t(d.dia) : '';
  return [1, 2, 3].flatMap(i => {
    const nombre = t(d[`nino${i}_nombre`], 80);
    if (!nombre) return [];
    const edad = parseInt(t(d[`nino${i}_edad`], 3), 10);
    const sexo = sexoDe(nombre);
    return [{
      id: `${sub.id}-${i}`, origen: interes ? 'interes' as const : 'form' as const, recibido: sub.created_at,
      resp: t(d.nombre, 80), tel: t(d.whatsapp, 30), email: t(d.email, 120).toLowerCase(),
      nombre, grupo: GRUPO_POR_TEXTO[norm(t(d[`nino${i}_grupo`], 40))] ?? '', edad: Number.isFinite(edad) ? edad : null, nac: '',
      sexo, sexoInferido: !!sexo, semanas, dia, plan: t(d.plan, 160), pago: pagoDe(t(d.pago)), ficha: false, nota: '', oculto: false,
      ...VACIO, retiran: [],
    }];
  });
}

const PAGO_RANGO: Record<Nino['pago'], number> = { sin: 0, pendiente: 1, iniciado: 2, pagado: 3 };
const primerNombre = (s: string) => norm(s).split(/\s+/)[0] ?? '';
/** Same family (email or phone) + same child name = the same child. */
const mismaFamilia = (a: { email: string; tel: string }, b: { email: string; tel: string }) =>
  (!!a.email && a.email === b.email) || (!!telClave(a.tel) && telClave(a.tel) === telClave(b.tel));

/**
 * One row per child: families often send the form more than once (e.g. retrying after a failed payment).
 * The id is the first submission's (so saved adjustments keep applying); data comes from the latest one;
 * weeks are merged and the payment keeps its most advanced state. "Avisame" rows (before registration
 * opened) are absorbed by a later real registration of the same child.
 */
export function unirDuplicados(ninos: Nino[]): Nino[] {
  const out: Nino[] = [];
  for (const n of [...ninos].sort((a, b) => a.recibido.localeCompare(b.recibido))) {
    const k = out.find(o => o.origen !== 'manual' && n.origen !== 'manual' && norm(o.nombre) === norm(n.nombre) && mismaFamilia(o, n));
    if (!k) { out.push({ ...n }); continue; }
    const semanas = [...new Set([...k.semanas, ...n.semanas])].sort((a, b) => a - b);
    const pago = PAGO_RANGO[n.pago] >= PAGO_RANGO[k.pago] ? n.pago : k.pago;
    const origen = k.origen === 'form' || n.origen === 'form' ? 'form' : 'interes';
    Object.assign(k, {
      ...n, id: k.id, nombre: k.nombre, semanas, pago, origen, veces: k.veces + 1, grupo: n.grupo || k.grupo, edad: n.edad ?? k.edad,
      resp: n.resp || k.resp, tel: n.tel || k.tel, email: n.email || k.email,
    });
  }
  return out;
}

/** Ficha de ingreso: same family (email or phone) + same first name -> birth date, health, emergency, pick-up list. */
export function aplicarFichas(ninos: Nino[], fichas: Sub[]) {
  for (const f of [...fichas].sort((a, b) => a.created_at.localeCompare(b.created_at))) { // the latest ficha wins
    const d = f.data ?? {};
    const fam = { email: t(d.email, 120).toLowerCase(), tel: t(d.whatsapp, 30) };
    for (const i of [1, 2, 3]) {
      const nombre = primerNombre(t(d[`nino${i}_nombre`], 80));
      if (!nombre) continue;
      const k = ninos.find(n => primerNombre(n.nombre) === nombre && mismaFamilia(n, fam));
      if (!k) continue;
      k.ficha = true;
      const nac = t(d[`nino${i}_nacimiento`], 10);
      if (ISO.test(nac)) k.nac = nac;
      k.alergias = t(d[`nino${i}_alergias`], 600);
      k.condiciones = t(d[`nino${i}_condiciones`], 600);
      k.fotos = t(d.fotos, 5);
      k.emergencia = { nombre: t(d.emergencia_nombre, 80), tel: t(d.emergencia_telefono, 30), parentesco: t(d.emergencia_parentesco, 40) };
      k.retiran = [1, 2, 3].map(j => ({ nombre: t(d[`retira${j}_nombre`], 80), cedula: t(d[`retira${j}_cedula`], 30) })).filter(p => p.nombre);
      if (!k.tel) k.tel = fam.tel;
      if (!k.email) k.email = fam.email;
    }
  }
}

/** Only known fields, with their types checked: what the dashboard may change. */
export function limpiarCambios(c: Record<string, unknown>): Cambios {
  const out: Cambios = {};
  if (typeof c.nombre === 'string' && c.nombre.trim()) out.nombre = t(c.nombre, 80);
  if (typeof c.resp === 'string') out.resp = t(c.resp, 80);
  if (typeof c.tel === 'string') out.tel = t(c.tel, 30);
  if (typeof c.email === 'string' && (c.email === '' || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.email.trim()))) out.email = t(c.email, 120).toLowerCase();
  if (typeof c.grupo === 'string' && (c.grupo === '' || CAMP.grupos.some(g => g.id === c.grupo))) out.grupo = c.grupo;
  if (c.edad === null || (typeof c.edad === 'number' && c.edad >= 0 && c.edad <= 14)) out.edad = typeof c.edad === 'number' ? Math.round(c.edad) : null;
  if (typeof c.nac === 'string' && (c.nac === '' || ISO.test(c.nac))) out.nac = c.nac;
  if (c.sexo === '' || c.sexo === 'M' || c.sexo === 'F') out.sexo = c.sexo;
  if (Array.isArray(c.semanas)) out.semanas = [...new Set((c.semanas as unknown[]).map(n => Number(n)).filter(n => Number.isInteger(n) && n >= 1 && n <= CAMP.semanas.length))].sort((a, b) => a - b);
  if (typeof c.dia === 'string' && (c.dia === '' || ISO.test(c.dia))) out.dia = c.dia;
  if (typeof c.pago === 'string' && (PAGOS as readonly string[]).includes(c.pago)) out.pago = c.pago as Nino['pago'];
  if (typeof c.ficha === 'boolean') out.ficha = c.ficha;
  if (typeof c.nota === 'string') out.nota = t(c.nota, 400);
  if (typeof c.oculto === 'boolean') out.oculto = c.oculto;
  return out;
}

export function aplicarAjuste(n: Nino, c: Cambios): Nino {
  const r = { ...n, ...c };
  if (c.sexo !== undefined) r.sexoInferido = false;
  return r;
}

/* ---------- Handler ---------- */

export default async (req: Request, context: { site?: { id?: string } }) => {
  if (!autorizado(req)) return json(401, { error: 'Clave incorrecta' });
  const store = getStore({ name: 'matricula', consistency: 'strong' });

  if (req.method === 'POST') {
    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return json(400, { error: 'Datos inválidos' }); }
    const id = t(body.id, 80);
    if (body.accion === 'ajustar' || body.accion === 'ocultar') {
      if (!/^[\w-]+$/.test(id)) return json(400, { error: 'Falta el id' });
      const cambios = limpiarCambios(body.accion === 'ocultar' ? { oculto: body.oculto !== false } : (body.cambios as Record<string, unknown>) ?? {});
      const prev = ((await store.get(`ajustes/${id}`, { type: 'json' })) ?? {}) as Cambios;
      await store.setJSON(`ajustes/${id}`, { ...prev, ...cambios, actualizado: new Date().toISOString() });
      return json(200, { ok: true });
    }
    if (body.accion === 'agregar') {
      const c = limpiarCambios((body.nino as Record<string, unknown>) ?? {});
      if (!c.nombre) return json(400, { error: 'Falta el nombre' });
      const nuevo = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      await store.setJSON(`manual/${nuevo}`, { ...c, recibido: new Date().toISOString() });
      return json(200, { ok: true, id: nuevo });
    }
    return json(400, { error: 'Acción desconocida' });
  }
  if (req.method !== 'GET') return json(405, { error: 'Método no permitido' });

  const siteId = context.site?.id ?? process.env.SITE_ID;
  if (!process.env.NETLIFY_FORMS_TOKEN || !siteId) return json(500, { error: 'Falta NETLIFY_FORMS_TOKEN en las variables de entorno de Netlify' });
  try {
    const [reservas, fichas] = await Promise.all([envios(siteId, FORM), envios(siteId, FORM_FICHA)]);
    let ninos = unirDuplicados(reservas.flatMap(ninosDeEnvio));
    const { blobs } = await store.list();
    const leer = (key: string) => store.get(key, { type: 'json' }) as Promise<Record<string, unknown> | null>;
    const ajustes = new Map<string, Cambios>();
    for (const b of blobs.filter(b => b.key.startsWith('ajustes/'))) ajustes.set(b.key.slice(8), limpiarCambios((await leer(b.key)) ?? {}));
    for (const b of blobs.filter(b => b.key.startsWith('manual/'))) {
      const m = (await leer(b.key)) ?? {};
      ninos.push({
        id: b.key.slice(7), origen: 'manual', recibido: t(m.recibido, 40), resp: '', tel: '', email: '', nombre: '', ...VACIO, retiran: [], grupo: '', edad: null, nac: '',
        sexo: '', sexoInferido: false, semanas: [], dia: '', plan: '', pago: 'sin', ficha: false, nota: '', oculto: false, ...limpiarCambios(m),
      });
    }
    ninos = ninos.map(n => (ajustes.has(n.id) ? aplicarAjuste(n, ajustes.get(n.id)!) : n));
    // After the team's edits, so a corrected email or phone also finds the ficha.
    aplicarFichas(ninos, fichas);
    // Edits by the team win over the ficha (e.g. a corrected birth date).
    ninos = ninos.map(n => (ajustes.has(n.id) ? aplicarAjuste(n, ajustes.get(n.id)!) : n));
    // Contact and health data go to the dashboard (behind MATRICULA_CLAVE): the team needs them at the camp.
    return json(200, {
      actualizado: new Date().toISOString(), envios: reservas.length,
      grupos: CAMP.grupos.map(g => ({ id: g.id, nombre: g.nombre, edad: g.edad, min: g.edad_min, max: g.edad_max, cupo: g.cupo, color: g.color })),
      semanas: CAMP.semanas.map(w => ({ n: w.n, fechas: w.fechas_corto, inicio: w.inicio, fin: w.fin, tema: w.tema })),
      ninos,
    });
  } catch (err) {
    console.error('matricula:', err);
    return json(502, { error: 'No pude leer los formularios de Netlify. Revisá NETLIFY_FORMS_TOKEN.' });
  }
};

// Limits key guessing: at most 30 requests per minute per IP (the dashboard makes ~1 per minute).
export const config = { path: '/api/matricula', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
