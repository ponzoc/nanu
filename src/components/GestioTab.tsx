import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  JornadaGestio,
  PartitGestio,
  RespostaLlistaJornades,
  RespostaLlistaTemporades,
  ResultatPartitGestio,
  ResultatsJornadaGestio,
  TemporadaGestio,
} from '../auth';

interface GestioTabProps {
  llistarTemporades: () => Promise<RespostaLlistaTemporades>;
  crearTemporada: (nom: string, ranquingHistoric: unknown) => Promise<{ temporada: TemporadaGestio }>;
  canviarNomTemporada: (temporadaId: number, nom: string) => Promise<void>;
  llistarJornades: () => Promise<RespostaLlistaJornades>;
  crearJornada: (dades: {
    temporada_id: number;
    data_jornada: string;
    data_limit_apostes: string;
    lligues: number[];
    partits: PartitGestio[];
  }) => Promise<{ jornada: JornadaGestio }>;
  editarJornada: (id: number, dades: { data_jornada: string; data_limit_apostes: string; lligues: number[]; partits: PartitGestio[] }) => Promise<{ jornada_actualitzada: true; apostes_afectades: number }>;
  eliminarJornada: (id: number, codi: string) => Promise<{ jornada_eliminada: true }>;
  llistarResultatsJornada: (id: number) => Promise<{ resultats: ResultatsJornadaGestio }>;
  desarResultatsJornada: (id: number, resultats: ResultatsJornadaGestio) => Promise<{ resultats_desar: true; sincronitzacio_fitxer: boolean; avis_sincronitzacio: string | null; dataActualitzacio: string }>;
}

interface Lliga {
  idLeague: string;
  strLeague: string;
  teamsList?: (string | number)[];
}

interface Equip {
  idTeam: string;
  strTeam: string;
}

interface PartitEsborrany {
  idLeague: string;
  local: string;
  visitant: string;
}

function formatDataHoraLocal(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function terminiPredeterminat(): string {
  const ara = new Date();
  const dia = ara.getDay();
  const diesFinsDivendres = (5 - dia + 7) % 7;
  const divendres = new Date(ara);
  divendres.setDate(ara.getDate() + diesFinsDivendres);
  const zona = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', timeZoneName: 'longOffset' })
    .formatToParts(divendres).find(p => p.type === 'timeZoneName')?.value ?? '';
  divendres.setHours(zona.includes('+02:00') ? 9 : 8, 0, 0, 0);
  if (divendres.getTime() <= ara.getTime()) divendres.setDate(divendres.getDate() + 7);
  return formatDataHoraLocal(divendres);
}

function dataDDMMYYYY(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function GestioTab({
  llistarTemporades,
  crearTemporada,
  canviarNomTemporada,
  llistarJornades,
  crearJornada,
  editarJornada,
  eliminarJornada,
  llistarResultatsJornada,
  desarResultatsJornada,
}: GestioTabProps) {
  const [temporades, setTemporades] = useState<TemporadaGestio[]>([]);
  const [jornades, setJornades] = useState<JornadaGestio[]>([]);
  const [lliguesDisponibles, setLliguesDisponibles] = useState<Lliga[]>([]);
  const [equips, setEquips] = useState<Equip[]>([]);
  const [ranquingActual, setRanquingActual] = useState<unknown | null>(null);
  const [nomTemporada, setNomTemporada] = useState('');
  const [temporadaSeleccionada, setTemporadaSeleccionada] = useState('');
  const [nomEdicio, setNomEdicio] = useState('');
  const [edicioTemporadaId, setEdicioTemporadaId] = useState<number | null>(null);
  const [edicioJornadaId, setEdicioJornadaId] = useState<number | null>(null);
  const [dataJornada, setDataJornada] = useState('');
  const [dataLimit, setDataLimit] = useState(terminiPredeterminat);
  const [lliguesSeleccionades, setLliguesSeleccionades] = useState<number[]>([]);
  const [partits, setPartits] = useState<PartitEsborrany[]>(() =>
    Array.from({ length: 15 }, () => ({ idLeague: '', local: '', visitant: '' }))
  );
  const [carregant, setCarregant] = useState(true);
  const [desant, setDesant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missatge, setMissatge] = useState<string | null>(null);
  const [jornadaResultatsId, setJornadaResultatsId] = useState<number | null>(null);
  const [resultatsEdicio, setResultatsEdicio] = useState<ResultatsJornadaGestio | null>(null);
  const [carregantResultats, setCarregantResultats] = useState(false);
  const [desantResultats, setDesantResultats] = useState(false);


  async function obrirRevisioResultats(jornada: JornadaGestio) {
    setError(null);
    setMissatge(null);
    setJornadaResultatsId(jornada.id);
    setResultatsEdicio(null);
    setCarregantResultats(true);
    try {
      const resposta = await llistarResultatsJornada(jornada.id);
      setResultatsEdicio({
        ...resposta.resultats,
        partits: resposta.resultats.partits.map(p => ({
          ...p,
          strStatus: p.strStatus ?? 'NS',
          intHomeScore: typeof p.intHomeScore === 'number' ? p.intHomeScore : null,
          intAwayScore: typeof p.intAwayScore === 'number' ? p.intAwayScore : null,
        })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’han pogut carregar els resultats de la jornada.');
      setJornadaResultatsId(null);
    } finally {
      setCarregantResultats(false);
    }
  }

  function actualitzarResultatPartit(numero: number, canvi: Partial<ResultatPartitGestio>) {
    setResultatsEdicio(actual => actual ? ({
      ...actual,
      partits: actual.partits.map(p => p.numero === numero ? { ...p, ...canvi } : p),
    }) : actual);
  }

  async function desarResultats() {
    if (jornadaResultatsId === null || !resultatsEdicio) return;
    setError(null);
    setMissatge(null);
    setDesantResultats(true);
    try {
      const resposta = await desarResultatsJornada(jornadaResultatsId, resultatsEdicio);
      setJornadaResultatsId(null);
      setResultatsEdicio(null);
      setMissatge(resposta.sincronitzacio_fitxer
        ? 'Els resultats s’han desat correctament a D1. La sincronització del fitxer JSON s’ha enviat a GitHub Actions.'
        : resposta.avis_sincronitzacio || 'Els resultats s’han desat correctament a D1.');
      await carregarDades();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’han pogut desar els resultats.');
    } finally {
      setDesantResultats(false);
    }
  }

  async function carregarDades() {
    setCarregant(true);
    setError(null);
    try {
      const [temporadesRes, jornadesRes, lliguesRes, equipsRes, ranquingRes] = await Promise.all([
        llistarTemporades(),
        llistarJornades(),
        fetch(`${import.meta.env.BASE_URL}data/dbLeagues.json`, { cache: 'no-store' }).then(r => {
          if (!r.ok) throw new Error('No s’ha pogut carregar dbLeagues.json.');
          return r.json();
        }),
        fetch(`${import.meta.env.BASE_URL}data/dbTeams.json`, { cache: 'no-store' }).then(r => {
          if (!r.ok) throw new Error('No s’ha pogut carregar dbTeams.json.');
          return r.json();
        }),
        fetch(`${import.meta.env.BASE_URL}data/ranquing.json`, { cache: 'no-store' }).then(r => {
          if (!r.ok) throw new Error('No s’ha pogut carregar el rànquing anterior per conservar-lo.');
          return r.json();
        }),
      ]);
      setTemporades(temporadesRes.temporades);
      setJornades(jornadesRes.jornades);
      setLliguesDisponibles(Array.isArray(lliguesRes?.leagues) ? lliguesRes.leagues : []);
      setEquips(Array.isArray(equipsRes?.teams) ? equipsRes.teams : []);
      if (!ranquingRes || !Array.isArray(ranquingRes.participants) || typeof ranquingRes.nom_temporada !== 'string' || !ranquingRes.nom_temporada.trim()) throw new Error('El fitxer ranquing.json ha d’incloure participants i el nom_temporada de la temporada que s’arxivarà.');
      setRanquingActual(ranquingRes);
      const activa = temporadesRes.temporades.find(t => t.activa === 1);
      if (activa) setTemporadaSeleccionada(String(activa.id));
      else if (temporadesRes.temporades[0]) setTemporadaSeleccionada(String(temporadesRes.temporades[0].id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’han pogut carregar les dades de gestió.');
    } finally {
      setCarregant(false);
    }
  }

  useEffect(() => { void carregarDades(); }, []);

  const temporadaActiva = temporades.find(t => t.activa === 1) ?? null;
  const nomTemporadaAlRanquing = (ranquingActual as { nom_temporada?: string } | null)?.nom_temporada?.trim() ?? '';
  const equipsPerLliga = useMemo(() => {
    const mapa = new Map<number, Equip[]>();
    for (const id of lliguesSeleccionades) {
      const lliga = lliguesDisponibles.find(l => Number(l.idLeague) === id);
      const ids = new Set((lliga?.teamsList ?? []).map(String));
      mapa.set(id, equips.filter(e => ids.has(String(e.idTeam))).sort((a,b) => a.strTeam.localeCompare(b.strTeam, 'ca')));
    }
    return mapa;
  }, [lliguesSeleccionades, lliguesDisponibles, equips]);

  async function desarTemporada(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMissatge(null);
    setDesant(true);
    try {
      if (!ranquingActual || !nomTemporadaAlRanquing) throw new Error('No s’ha pogut recuperar el nom de la temporada anterior de ranquing.json. Actualitza les dades abans de crear la temporada.');
      const resultat = await crearTemporada(nomTemporada.trim(), ranquingActual);
      setNomTemporada('');
      setMissatge(`La temporada «${resultat.temporada.nom}» s’ha creat i ja és l’actual. El rànquing de la temporada anterior s’ha conservat com «${resultat.temporada.historic_nom}».`);
      await carregarDades();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’ha pogut crear la temporada.');
    } finally {
      setDesant(false);
    }
  }

  async function desarNomTemporada(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (edicioTemporadaId === null) return;
    setError(null);
    setMissatge(null);
    setDesant(true);
    try {
      await canviarNomTemporada(edicioTemporadaId, nomEdicio.trim());
      setEdicioTemporadaId(null);
      setMissatge('El nom de la temporada s’ha actualitzat.');
      await carregarDades();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’ha pogut canviar el nom.');
    } finally {
      setDesant(false);
    }
  }

  function iniciarEdicioJornada(j: JornadaGestio) {
    try {
      const partitsGuardats = JSON.parse(j.partits_json ?? '[]') as PartitEsborrany[];
      const lliguesGuardades = JSON.parse(j.lligues_json ?? '[]') as number[];
      if (partitsGuardats.length !== 15 || lliguesGuardades.length === 0) throw new Error();
      const [dia, mes, any] = j.data_jornada.split('/');
      setDataJornada(any ? `${any}-${mes.padStart(2,'0')}-${dia.padStart(2,'0')}` : j.data_jornada);
      const dataLimit = new Date(j.data_limit_apostes);
      setDataLimit(formatDataHoraLocal(dataLimit));
      setLliguesSeleccionades(lliguesGuardades.map(Number));
      setPartits(partitsGuardats.map(p => ({ idLeague: String(p.idLeague), local: p.local, visitant: p.visitant })));
      setEdicioJornadaId(j.id);
      setMissatge(`Editant la jornada ${j.numero_jornada}. Els canvis no s'han desat encara.`);
      setError(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('No s’han pogut recuperar les dades de la jornada per editar-la. Actualitza la llista i torna-ho a provar.');
    }
  }

  function cancel·larEdicioJornada() {
    setEdicioJornadaId(null);
    setPartits(Array.from({ length: 15 }, () => ({ idLeague: '', local: '', visitant: '' })));
    setLliguesSeleccionades([]);
    setDataJornada('');
    setDataLimit(terminiPredeterminat());
  }

  async function esborrarJornada(j: JornadaGestio) {
    const confirmacio = window.confirm(`Vols eliminar definitivament la jornada ${j.numero_jornada} de «${j.temporada}» i totes les apostes associades? Aquesta acció és irreversible.`);
    if (!confirmacio) return;
    const codi = window.prompt('Introdueix el codi TOTP de 6 xifres per autoritzar l’eliminació:');
    if (codi === null) return;
    if (!/^\d{6}$/.test(codi.trim())) { setError('El codi TOTP ha de tenir exactament 6 xifres.'); return; }
    setDesant(true); setError(null); setMissatge(null);
    try {
      await eliminarJornada(j.id, codi.trim());
      setMissatge(`La jornada ${j.numero_jornada} i les seves apostes s’han eliminat.`);
      if (edicioJornadaId === j.id) cancel·larEdicioJornada();
      await carregarDades();
    } catch (err) { setError(err instanceof Error ? err.message : 'No s’ha pogut eliminar la jornada.'); }
    finally { setDesant(false); }
  }

  function canviarLligaPartit(index: number, value: string) {
    setPartits(actuals => actuals.map((p,i) => i === index ? { idLeague: value, local: '', visitant: '' } : p));
  }

  function canviarEquip(index: number, camp: 'local' | 'visitant', value: string) {
    setPartits(actuals => actuals.map((p,i) => i === index ? { ...p, [camp]: value } : p));
  }

  function canviarLligaSeleccionada(id: number, checked: boolean) {
    setLliguesSeleccionades(actuals => checked ? [...actuals, id] : actuals.filter(x => x !== id));
    if (!checked) {
      setPartits(actuals => actuals.map(p => Number(p.idLeague) === id ? { idLeague: '', local: '', visitant: '' } : p));
    }
  }

  async function desarJornada(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMissatge(null);
    const idTemporada = Number(temporadaSeleccionada);
    if (!idTemporada || !dataJornada || !dataLimit || lliguesSeleccionades.length === 0) {
      setError('Completa la temporada, la data, el termini i selecciona almenys una lliga.');
      return;
    }
    if (partits.some(p => !p.idLeague || !p.local || !p.visitant)) {
      setError('Cal completar els tres selectors de cadascun dels 15 partits.');
      return;
    }
    if (edicioJornadaId !== null) {
      const jornadaEditada = jornades.find(j => j.id === edicioJornadaId);
      if (!jornadaEditada) { setError('No s’ha trobat la jornada que vols editar. Actualitza la llista.'); return; }
      if ((jornadaEditada.total_apostes ?? 0) > 0 && !window.confirm(`ATENCIÓ: aquesta jornada té ${jornadaEditada.total_apostes} apostes. En desar els canvis, les apostes dels participants NO es modificaran. Has de comunicar el canvi als participants afectats. Vols continuar?`)) return;
    }
    setDesant(true);
    try {
      const dades = {
        data_jornada: dataDDMMYYYY(dataJornada),
        data_limit_apostes: new Date(dataLimit).toISOString(),
        lligues: lliguesSeleccionades,
        partits: partits.map((p,i) => ({ numero: i+1, idLeague: Number(p.idLeague), local: p.local, visitant: p.visitant })),
      };
      if (edicioJornadaId !== null) {
        const idEditat = edicioJornadaId;
        const resultat = await editarJornada(idEditat, dades);
        setMissatge(`La jornada s’ha actualitzat. Apostes afectades: ${resultat.apostes_afectades}. Recorda comunicar els canvis als participants afectats si tenen apostes.`);
        setEdicioJornadaId(null);
      } else {
        const resposta = await crearJornada({ temporada_id: idTemporada, ...dades });
        setMissatge(`S’ha creat la jornada ${resposta.jornada.numero_jornada} de «${resposta.jornada.temporada}» i ja accepta apostes fins al termini indicat.`);
      }
      setPartits(Array.from({ length: 15 }, () => ({ idLeague: '', local: '', visitant: '' })));
      setLliguesSeleccionades([]);
      setDataJornada('');
      setDataLimit(terminiPredeterminat());
      await carregarDades();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No s’ha pogut crear la jornada.');
    } finally {
      setDesant(false);
    }
  }

  return (
    <section className="quiniela-sheet private-quiniela-sheet">
      <div className="quiniela-banner" aria-label="Àrea privada">
        <span className="quiniela-brand">Àrea privada</span>
        <div className="quiniela-banner-right">
          <span>Gestió de temporades i jornades</span>
        </div>
      </div>
      <section className="private-area" aria-labelledby="gestio-title">
      <div className="private-area-heading">
        <div>
          <p className="private-eyebrow">ADMINISTRACIÓ</p>
          <h2 id="gestio-title">Gestió de temporades i jornades</h2>
          <p className="private-user-email">Crea temporades i prepara les jornades amb el seu termini d’apostes.</p>
        </div>
        <button type="button" className="auth-secondary-button" onClick={() => void carregarDades()} disabled={carregant || desant}>Actualitzar</button>
      </div>

      {carregant && <p className="status-msg">Carregant dades de gestió…</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {missatge && <p className="invite-list-success" role="status">{missatge}</p>}

      <section className="private-area-section">
        <h3>Temporada</h3>
        <p>La nova temporada passarà a ser l'actual i es guardarà el rànquing de les temporades anteriors com a històrics.</p>
        {temporadaActiva && <p><strong>Temporada actual:</strong> {temporadaActiva.nom}</p>}
        <form className="auth-form invite-form" onSubmit={desarTemporada}>
          <label htmlFor="nova-temporada-nom">Nom de la nova temporada</label>
          <input id="nova-temporada-nom" value={nomTemporada} onChange={e => setNomTemporada(e.target.value)} maxLength={80} placeholder="Ex. 1a volta 26/27" required disabled={desant} />
          <button type="submit" className="auth-primary-button" disabled={desant || !nomTemporada.trim() || !nomTemporadaAlRanquing}>Crear temporada</button>
        </form>
        {temporades.length > 0 && (
          <ul className="gestio-temporades-list">
            {temporades.map(t => (
              <li key={t.id}>
                <div>
                  <strong>{t.nom}</strong> {t.activa === 1 && <span className="auth-status-pill">Actual</span>}
                  <small>{t.participants_actius ?? 0} participants · {t.total_jornades ?? 0} jornades</small>
                  {t.historic_nom && <small>Rànquing anterior: {t.historic_nom}</small>}
                </div>
                {edicioTemporadaId === t.id ? (
                  <form className="gestio-rename-form" onSubmit={desarNomTemporada}>
                    <input aria-label="Nou nom de la temporada" value={nomEdicio} onChange={e => setNomEdicio(e.target.value)} maxLength={80} required />
                    <button type="submit" className="auth-secondary-button" disabled={desant}>Desar</button>
                    <button type="button" className="auth-secondary-button" onClick={() => setEdicioTemporadaId(null)}>Cancel·lar</button>
                  </form>
                ) : (
                  <button type="button" className="auth-secondary-button" onClick={() => { setEdicioTemporadaId(t.id); setNomEdicio(t.nom); }}>Canviar nom</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <form className="auth-form gestio-jornada-form" onSubmit={desarJornada}>
        <section className="private-area-section">
          <h3>{edicioJornadaId !== null ? 'Editar jornada' : 'Jornada'}</h3>
          <p>{edicioJornadaId !== null ? 'Modifica les dades de la jornada seleccionada.' : 'Selecciona la temporada, la data de referència, el termini límit per apostar i les lligues.'}</p>
          {edicioJornadaId === null && <>
            <label htmlFor="jornada-temporada">Temporada</label>
            <select id="jornada-temporada" value={temporadaSeleccionada} onChange={e => setTemporadaSeleccionada(e.target.value)} required disabled={desant || !temporadaActiva}>
              {temporades.filter(t => t.activa === 1).map(t => <option key={t.id} value={t.id}>{t.nom}</option>)}
            </select>
          </>}
          <label htmlFor="jornada-data">Data de la jornada</label>
          <input id="jornada-data" type="date" value={dataJornada} onChange={e => setDataJornada(e.target.value)} required disabled={desant} />
          <label htmlFor="jornada-limit">Data i hora límit per fer apostes</label>
          <input id="jornada-limit" type="datetime-local" value={dataLimit} onChange={e => setDataLimit(e.target.value)} required disabled={desant} />
          <small>Valor inicial: divendres a les 08:00 (hivern) / 09:00 (estiu), hora peninsular. Pots modificar-lo per a cada jornada.</small>

          <fieldset className="gestio-leagues">
            <legend>Lligues disponibles per a aquesta jornada</legend>
            <div className="gestio-leagues-grid">
              {lliguesDisponibles.map(l => (
                <label key={l.idLeague}>
                  <input type="checkbox" checked={lliguesSeleccionades.includes(Number(l.idLeague))} onChange={e => canviarLligaSeleccionada(Number(l.idLeague), e.target.checked)} disabled={desant} />
                  <span>{l.strLeague}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <h3>Quiniela</h3>
          <p>Defineix els 15 enfrontaments. Els equips disponibles depenen de la lliga seleccionada per a cada partit.</p>
          <div className="gestio-fixtures">
            {partits.map((p,index) => {
              const equipsLliga = equipsPerLliga.get(Number(p.idLeague)) ?? [];
              return (
                <div className="gestio-fixture-row" key={index}>
                  <strong>{index+1}.</strong>
                  <select aria-label={`Lliga del partit ${index+1}`} value={p.idLeague} onChange={e => canviarLligaPartit(index,e.target.value)} disabled={desant || lliguesSeleccionades.length===0} required>
                    <option value="">Lliga…</option>
                    {lliguesDisponibles.filter(l => lliguesSeleccionades.includes(Number(l.idLeague))).map(l => <option key={l.idLeague} value={l.idLeague}>{l.strLeague}</option>)}
                  </select>
                  <select aria-label={`Equip local del partit ${index+1}`} value={p.local} onChange={e => canviarEquip(index,'local',e.target.value)} disabled={desant || !p.idLeague} required>
                    <option value="">Equip local…</option>
                    {equipsLliga.map(e => <option key={e.idTeam} value={e.strTeam}>{e.strTeam}</option>)}
                  </select>
                  <select aria-label={`Equip visitant del partit ${index+1}`} value={p.visitant} onChange={e => canviarEquip(index,'visitant',e.target.value)} disabled={desant || !p.idLeague} required>
                    <option value="">Equip visitant…</option>
                    {equipsLliga.map(e => <option key={e.idTeam} value={e.strTeam}>{e.strTeam}</option>)}
                  </select>
                </div>
              );
            })}
          </div>
          <div className="gestio-jornada-actions">
            <button type="submit" className="auth-primary-button" disabled={desant || carregant || (edicioJornadaId === null && !temporadaActiva)}>{desant ? 'Desant…' : edicioJornadaId !== null ? 'Desar canvis' : 'Crear jornada'}</button>
            {edicioJornadaId !== null && <button type="button" className="auth-secondary-button" onClick={cancel·larEdicioJornada} disabled={desant}>Cancel·lar edició</button>}
          </div>
        </section>
      </form>

      <section className="private-area-section">
        <h3>Jornades creades</h3>
        {jornades.length === 0 ? <p>Encara no hi ha cap jornada creada.</p> : (
          <div className="gestio-jornades-list">
            {jornades.map(j => (
              <div className="gestio-jornada-item" key={j.id}>
                <div>
                  <strong>{j.temporada} · Jornada {j.numero_jornada}</strong>
                  <small>{j.data_jornada} · Límit: {new Date(j.data_limit_apostes).toLocaleString('ca-ES')}</small>
                </div>
                <div className="gestio-jornada-controls">
                  <span className={`gestio-jornada-status ${j.estat}`}>{({ creada: 'Creada', publicada: 'Publicada', en_joc: 'En joc', finalitzada: 'Finalitzada' } as Record<string,string>)[j.estat] ?? j.estat} · {j.total_apostes ?? 0} apostes</span>
                  <div className="gestio-jornada-actions">
                    {(j.estat === 'en_joc' || j.estat === 'finalitzada') && <button type="button" className="auth-primary-button" onClick={() => void obrirRevisioResultats(j)} disabled={desant || desantResultats || carregantResultats}>Revisar resultats</button>}
                    {(j.estat === 'creada' || j.estat === 'publicada') && <button type="button" className="auth-secondary-button" onClick={() => iniciarEdicioJornada(j)} disabled={desant}>Editar</button>}
                    {j.estat !== 'finalitzada' && <button type="button" className="auth-secondary-button gestio-delete-button" onClick={() => void esborrarJornada(j)} disabled={desant}>Eliminar</button>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {jornadaResultatsId !== null && (
        <section className="private-area-section gestio-resultats-editor" aria-label="Revisió de resultats">
          <div className="private-area-heading">
            <div>
              <h3>Revisar resultats · Jornada {jornades.find(j => j.id === jornadaResultatsId)?.numero_jornada}</h3>
              <p>Edita el marcador i l’estat dels partits. Els resultats d’una jornada finalitzada també queden consolidats a D1.</p>
              <p>Per comptabilitzar un partit reserva, introdueix-ne el marcador i selecciona un estat final (FT, AET, PEN, AP, AWD o WO).</p>
            </div>
            <button type="button" className="auth-secondary-button" onClick={() => { setJornadaResultatsId(null); setResultatsEdicio(null); }} disabled={desantResultats}>Tancar</button>
          </div>
          {carregantResultats && <p className="status-msg">Carregant resultats…</p>}
          {resultatsEdicio && (
            <>
              <div className="gestio-resultats-list">
                {resultatsEdicio.partits.map(p => (
                  <div className="gestio-resultat-item" key={p.numero}>
                    <strong>{p.numero}. {p.local} – {p.visitant}</strong>
                    <label>
                      Estat
                      <select value={p.strStatus ?? 'NS'} onChange={e => actualitzarResultatPartit(p.numero, { strStatus: e.target.value })} disabled={desantResultats}>
                        {['NS','TBD','1H','HT','2H','ET','AET','PEN','FT','AP','AWD','WO','PST','POSTP','POSTPONED','SUSP','CANC','CANCELED','CANCELLED','ABD'].map(estat => <option key={estat} value={estat}>{estat}</option>)}
                      </select>
                    </label>
                    <label>
                      Gols local
                      <input type="number" min="0" max="99" value={p.intHomeScore ?? ''} onChange={e => actualitzarResultatPartit(p.numero, { intHomeScore: e.target.value === '' ? null : Number(e.target.value) })} disabled={desantResultats} />
                    </label>
                    <label>
                      Gols visitant
                      <input type="number" min="0" max="99" value={p.intAwayScore ?? ''} onChange={e => actualitzarResultatPartit(p.numero, { intAwayScore: e.target.value === '' ? null : Number(e.target.value) })} disabled={desantResultats} />
                    </label>
                  </div>
                ))}
              </div>
              <div className="gestio-jornada-actions">
                <button type="button" className="auth-primary-button" onClick={() => void desarResultats()} disabled={desantResultats || carregantResultats}>{desantResultats ? 'Desant…' : 'Desar'}</button>
                <button type="button" className="auth-secondary-button" onClick={() => {
                  const jornada = jornades.find(j => j.id === jornadaResultatsId);
                  if (jornada) void obrirRevisioResultats(jornada);
                }} disabled={desantResultats || carregantResultats}>Desfer canvis</button>
                <button type="button" className="auth-secondary-button" onClick={() => { setJornadaResultatsId(null); setResultatsEdicio(null); }} disabled={desantResultats}>Tancar</button>
              </div>
            </>
          )}
        </section>
      )}
      </section>
    </section>
  );
}
