import { useEffect, useState, type FormEvent } from 'react';
import type { InvitacioPendent, RespostaInvitacio, RespostaRegeneracioCodisRecuperacio, UsuariAutenticat } from '../auth';
import { GestioUsuaris } from './GestioUsuaris';

const CLAU_CODIS_REGENERATS = 'nanu_recovery_codes_pending_v1';

interface AreaPrivadaProps {
  usuari: UsuariAutenticat;
  crearInvitacio: (correu: string, codiParticipant: string) => Promise<RespostaInvitacio>;
  llistarInvitacions: () => Promise<{ invitacions: InvitacioPendent[] }>;
  eliminarInvitacio: (id: number) => Promise<void>;
  llistarUsuaris: () => Promise<{ usuaris: import('../auth').UsuariAdministrable[] }>;
  canviarEstatUsuari: (id: number, estat: 'actiu' | 'desactivat') => Promise<void>;
  canviarCodiParticipant: (id: number, codi: string) => Promise<void>;
  canviarCorreuUsuari: (id: number, correu: string) => Promise<void>;
  restablirAccesUsuari: (id: number) => Promise<RespostaInvitacio>;
  eliminarCompteUsuari: (id: number, codi: string) => Promise<void>;
  regenerarCodisRecuperacio: (codi: string) => Promise<RespostaRegeneracioCodisRecuperacio>;
  canviarContrasenya: (contrasenya: string, codi: string) => Promise<void>;
}

export function AreaPrivada({ usuari, crearInvitacio, llistarInvitacions, eliminarInvitacio, llistarUsuaris, canviarEstatUsuari, canviarCodiParticipant, canviarCorreuUsuari, restablirAccesUsuari, eliminarCompteUsuari, regenerarCodisRecuperacio, canviarContrasenya }: AreaPrivadaProps) {
  const [correu, setCorreu] = useState('');
  const [codiParticipant, setCodiParticipant] = useState('');
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitacio, setInvitacio] = useState<RespostaInvitacio | null>(null);
  const [copiat, setCopiat] = useState(false);
  const [invitacionsPendents, setInvitacionsPendents] = useState<InvitacioPendent[]>([]);
  const [carregantLlista, setCarregantLlista] = useState(false);
  const [eliminantId, setEliminantId] = useState<number | null>(null);
  const [errorLlista, setErrorLlista] = useState<string | null>(null);
  const [missatgeLlista, setMissatgeLlista] = useState<string | null>(null);
  const [codiTOTPRecuperacio, setCodiTOTPRecuperacio] = useState('');
  const [codisNous, setCodisNous] = useState<RespostaRegeneracioCodisRecuperacio | null>(null);
  const [regenerantCodis, setRegenerantCodis] = useState(false);
  const [errorCodis, setErrorCodis] = useState<string | null>(null);
  const [confirmacioCodis, setConfirmacioCodis] = useState(false);
  const [novaContrasenya, setNovaContrasenya] = useState('');
  const [confirmarContrasenya, setConfirmarContrasenya] = useState('');
  const [codiTOTPCanvi, setCodiTOTPCanvi] = useState('');
  const [canviantContrasenya, setCanviantContrasenya] = useState(false);
  const [errorContrasenya, setErrorContrasenya] = useState<string | null>(null);
  const [missatgeContrasenya, setMissatgeContrasenya] = useState<string | null>(null);
  const esAdministrador = usuari.rols.includes('administrador');

  useEffect(() => {
    try {
      const guardats = sessionStorage.getItem(CLAU_CODIS_REGENERATS);
      if (!guardats) return;
      const desat = JSON.parse(guardats) as { usuariId: number; resposta: RespostaRegeneracioCodisRecuperacio };
      if (desat.usuariId === usuari.id) setCodisNous(desat.resposta);
      else sessionStorage.removeItem(CLAU_CODIS_REGENERATS);
    } catch {
      sessionStorage.removeItem(CLAU_CODIS_REGENERATS);
    }
  }, [usuari.id]);

  useEffect(() => {
    if (!esAdministrador) return;
    let activa = true;
    setCarregantLlista(true);
    llistarInvitacions()
      .then((resposta) => { if (activa) setInvitacionsPendents(resposta.invitacions); })
      .catch((err) => { if (activa) setErrorLlista(err instanceof Error ? err.message : "No s'han pogut carregar les invitacions."); })
      .finally(() => { if (activa) setCarregantLlista(false); });
    return () => { activa = false; };
  }, [esAdministrador, llistarInvitacions]);

  async function actualitzarInvitacions() {
    setErrorLlista(null);
    setCarregantLlista(true);
    try {
      const resposta = await llistarInvitacions();
      setInvitacionsPendents(resposta.invitacions);
    } catch (err) {
      setErrorLlista(err instanceof Error ? err.message : "No s'han pogut carregar les invitacions.");
    } finally {
      setCarregantLlista(false);
    }
  }

  async function eliminarInvitacioPendent(invitacio: InvitacioPendent) {
    const confirmacio = window.confirm(`Vols eliminar la invitació pendent de ${invitacio.codi_participant} (${invitacio.correu_electronic})? L'enllaç d'activació deixarà de funcionar.`);
    if (!confirmacio) return;
    setEliminantId(invitacio.id);
    setErrorLlista(null);
    setMissatgeLlista(null);
    try {
      await eliminarInvitacio(invitacio.id);
      setInvitacionsPendents((actuals) => actuals.filter((item) => item.id !== invitacio.id));
      setMissatgeLlista(`La invitació de ${invitacio.codi_participant} s'ha eliminat.`);
    } catch (err) {
      setErrorLlista(err instanceof Error ? err.message : "No s'ha pogut eliminar la invitació.");
    } finally {
      setEliminantId(null);
    }
  }

  async function desarNovaContrasenya(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorContrasenya(null);
    setMissatgeContrasenya(null);
    if (novaContrasenya.length < 12 || novaContrasenya.length > 256) {
      setErrorContrasenya('La contrasenya ha de tenir entre 12 i 256 caràcters.');
      return;
    }
    if (novaContrasenya !== confirmarContrasenya) {
      setErrorContrasenya('Les dues contrasenyes no coincideixen.');
      return;
    }
    if (!/^[0-9]{6}$/.test(codiTOTPCanvi)) {
      setErrorContrasenya('Introdueix el codi de sis dígits de l’aplicació autenticadora.');
      return;
    }
    setCanviantContrasenya(true);
    try {
      await canviarContrasenya(novaContrasenya, codiTOTPCanvi);
      setMissatgeContrasenya('La contrasenya s’ha actualitzat. Per seguretat, s’han tancat totes les sessions.');
    } catch (err) {
      setErrorContrasenya(err instanceof Error ? err.message : 'No s’ha pogut canviar la contrasenya.');
      setCanviantContrasenya(false);
    }
  }

  async function regenerarCodis(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorCodis(null);
    setCodisNous(null);
    setConfirmacioCodis(false);
    setRegenerantCodis(true);
    try {
      const resposta = await regenerarCodisRecuperacio(codiTOTPRecuperacio);
      setCodisNous(resposta);
      setCodiTOTPRecuperacio('');
      try {
        sessionStorage.setItem(CLAU_CODIS_REGENERATS, JSON.stringify({ usuariId: usuari.id, resposta }));
      } catch {
        setErrorCodis("No s'han pogut desar temporalment els codis. Copia'ls o apunta'ls abans de continuar.");
      }
    } catch (err) {
      setErrorCodis(err instanceof Error ? err.message : "No s'han pogut regenerar els codis.");
    } finally {
      setRegenerantCodis(false);
    }
  }

  async function copiarCodisNous() {
    if (!codisNous) return;
    try {
      await navigator.clipboard.writeText(codisNous.codis_recuperacio.join('\n'));
      setMissatgeLlista('Codis de recuperació copiats.');
    } catch {
      setErrorCodis("No s'han pogut copiar. Selecciona els codis i copia'ls manualment.");
    }
  }

  function confirmarCodisDesats() {
    try { sessionStorage.removeItem(CLAU_CODIS_REGENERATS); } catch {}
    setCodisNous(null);
    setConfirmacioCodis(false);
    setErrorCodis(null);
  }

  async function enviarInvitacio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInvitacio(null);
    setCopiat(false);
    setCarregant(true);
    try {
      const resultat = await crearInvitacio(correu, codiParticipant);
      setInvitacio(resultat);
      void actualitzarInvitacions();
      setCorreu('');
      setCodiParticipant('');
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut crear la invitació.");
    } finally {
      setCarregant(false);
    }
  }

  function crearEnllacActivacio(): string {
    if (!invitacio) return '';
    const enllac = new URL(window.location.pathname, window.location.origin);
    enllac.hash = `activar?codi=${encodeURIComponent(invitacio.codi_invitacio)}&correu=${encodeURIComponent(invitacio.correu_electronic)}`;
    return enllac.toString();
  }

  function crearMissatge(): string {
    if (!invitacio) return '';
    return [
      `Per a: ${invitacio.correu_electronic}`,
      'Assumpte: Invitació per activar el teu compte de NANU',
      '',
      `Hola ${invitacio.codi_participant}!`,
      '',
      "T'hem convidat a participar a NANU.",
      '',
      'Per activar el teu compte, accedeix al següent enllaç:',
      crearEnllacActivacio(),
      '',
      'Un cop dins, podràs establir la teva contrasenya, configurar la teva aplicació autenticadora i completar l’activació.',
      '',
      'Benvingut/da a NANU!'
    ].join('\n');
  }

  async function copiarMissatge() {
    try {
      await navigator.clipboard.writeText(crearMissatge());
      setCopiat(true);
    } catch {
      setError("No s'ha pogut copiar el missatge. Comprova els permisos del porta-retalls del navegador.");
    }
  }

  return (
    <section className="quiniela-sheet private-quiniela-sheet">
      <div className="quiniela-banner" aria-label="Àrea privada">
        <span className="quiniela-brand">Àrea privada</span>
        <div className="quiniela-banner-right">
          <span>Gestió del compte</span>
        </div>
      </div>
      <section className="private-area" aria-labelledby="private-area-title">
      <div className="private-area-heading">
        <div>
          <p className="private-eyebrow">ÀREA PRIVADA</p>
          <h2 id="private-area-title">Participant {usuari.codi_participant ?? ''}</h2>
          <p className="private-user-email">{usuari.correu_electronic}</p>
        </div>
        <span className="auth-status-pill">Sessió activa</span>
      </div>

      <section className="private-area-section" aria-labelledby="account-data-title">
        <h3 id="account-data-title">Dades del compte</h3>
        <p><strong>Codi de participant:</strong> {usuari.codi_participant ?? '—'}</p>
        <p><strong>Correu d’accés:</strong> {usuari.correu_electronic}</p>
      </section>

      <section className="private-area-section" aria-labelledby="password-change-title">
        <h3 id="password-change-title">Canvi de contrasenya</h3>
        <p>La contrasenya ha de tenir entre 12 i 256 caràcters. Et recomanem una frase llarga i única, fàcil de recordar i difícil d’endevinar. Evita dades personals i contrasenyes reutilitzades.</p>
        <p>Per confirmar el canvi, hauràs d’introduir el codi actual de sis dígits de la teva aplicació autenticadora. En completar-lo, es tancaran totes les sessions obertes i hauràs de tornar a iniciar sessió.</p>
        <form className="auth-form recovery-regeneration-form" onSubmit={(event) => void desarNovaContrasenya(event)}>
          <label htmlFor="new-password">Nova contrasenya</label>
          <input id="new-password" type="password" autoComplete="new-password" minLength={12} maxLength={256} value={novaContrasenya} onChange={(event) => setNovaContrasenya(event.target.value)} required disabled={canviantContrasenya} />
          <label htmlFor="confirm-new-password">Repeteix la nova contrasenya</label>
          <input id="confirm-new-password" type="password" autoComplete="new-password" minLength={12} maxLength={256} value={confirmarContrasenya} onChange={(event) => setConfirmarContrasenya(event.target.value)} required disabled={canviantContrasenya} />
          <label htmlFor="password-change-totp">Codi de l’aplicació autenticadora</label>
          <input id="password-change-totp" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={codiTOTPCanvi} onChange={(event) => setCodiTOTPCanvi(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} required disabled={canviantContrasenya} />
          {errorContrasenya && <p className="auth-error" role="alert">{errorContrasenya}</p>}
          {missatgeContrasenya && <p className="invite-list-success" role="status">{missatgeContrasenya}</p>}
          <button type="submit" className="auth-primary-button" disabled={canviantContrasenya || novaContrasenya.length < 12 || confirmarContrasenya.length < 12 || codiTOTPCanvi.length !== 6}>{canviantContrasenya ? 'Actualitzant…' : 'Canviar contrasenya'}</button>
        </form>
      </section>

      <section className="private-area-section recovery-management" aria-labelledby="recovery-management-title">
        <h3 id="recovery-management-title">Seguretat del compte</h3>
        <p>Pots generar un nou conjunt de codis de recuperació quan ho necessitis. Per seguretat, cal validar un codi actual de la teva aplicació autenticadora. Els codis anteriors quedaran invalidats.</p>
        {!codisNous && (
          <form className="auth-form recovery-regeneration-form" onSubmit={(event) => void regenerarCodis(event)}>
            <label htmlFor="recovery-current-totp">Codi actual de l'aplicació autenticadora</label>
            <input
              id="recovery-current-totp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={codiTOTPRecuperacio}
              onChange={(event) => setCodiTOTPRecuperacio(event.target.value.replace(/\\D/g, '').slice(0, 6))}
              required
              disabled={regenerantCodis}
            />
            {errorCodis && <p className="auth-error" role="alert">{errorCodis}</p>}
            <button type="submit" className="auth-primary-button" disabled={regenerantCodis || codiTOTPRecuperacio.length !== 6}>
              {regenerantCodis ? 'Regenerant...' : 'Regenerar els 10 codis'}
            </button>
          </form>
        )}
        {codisNous && (
          <div className="activation-complete">
            <p className="invite-warning">Els codis anteriors ja no són vàlids. Desa aquests deu codis ara; només es mostraran aquesta vegada.</p>
            <ol className="recovery-code-list">
              {codisNous.codis_recuperacio.map((valor) => <li key={valor}><code>{valor}</code></li>)}
            </ol>
            <button type="button" className="auth-secondary-button" onClick={() => void copiarCodisNous()}>Copiar els 10 codis</button>
            <label className="recovery-acknowledgement">
              <input type="checkbox" checked={confirmacioCodis} onChange={(event) => setConfirmacioCodis(event.target.checked)} />
              Confirmo que he desat els deu codis de recuperació en un lloc segur.
            </label>
            <button type="button" className="auth-primary-button" onClick={confirmarCodisDesats} disabled={!confirmacioCodis}>He desat els codis</button>
          </div>
        )}
      </section>

      {esAdministrador && (
        <section className="private-area-section" aria-labelledby="admin-section-title">
          <h3 id="admin-section-title">Gestió de participants</h3>
          <p>
            Crea una invitació i assigna el codi de tres lletres que identificarà el nou participant.
            Després podràs copiar el correu complet i enviar-lo des del teu gestor habitual.
          </p>
          <div className="pending-invitations">
            <div className="pending-invitations-heading">
              <h4>Invitacions pendents d'acceptar</h4>
              <button type="button" className="auth-secondary-button" onClick={() => void actualitzarInvitacions()} disabled={carregantLlista || eliminantId !== null}>
                Actualitzar
              </button>
            </div>
            {carregantLlista && <p>Carregant invitacions...</p>}
            {errorLlista && <p className="auth-error" role="alert">{errorLlista}</p>}
            {missatgeLlista && <p className="invite-list-success" role="status">{missatgeLlista}</p>}
            {!carregantLlista && invitacionsPendents.length === 0 && !errorLlista && <p>No hi ha invitacions pendents.</p>}
            {invitacionsPendents.length > 0 && (
              <ul className="pending-invitation-list">
                {invitacionsPendents.map((item) => (
                  <li key={item.id} className="pending-invitation-item">
                    <div>
                      <strong>{item.codi_participant}</strong>
                      <span>{item.correu_electronic}</span>
                      <small>Caduca: {new Date(item.data_expiracio).toLocaleString('ca-ES')}</small>
                    </div>
                    <button type="button" className="auth-secondary-button invite-delete-button" onClick={() => void eliminarInvitacioPendent(item)} disabled={eliminantId !== null || carregantLlista}>
                      {eliminantId === item.id ? 'Eliminant...' : 'Eliminar'}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <GestioUsuaris
            usuariActual={usuari}
            llistarUsuaris={llistarUsuaris}
            canviarEstatUsuari={canviarEstatUsuari}
            canviarCodiParticipant={canviarCodiParticipant}
            canviarCorreuUsuari={canviarCorreuUsuari}
            restablirAccesUsuari={restablirAccesUsuari}
            eliminarCompteUsuari={eliminarCompteUsuari}
          />

          <form className="auth-form invite-form" onSubmit={enviarInvitacio}>
            <label htmlFor="invitacio-correu">Correu electrònic</label>
            <input
              id="invitacio-correu"
              type="email"
              autoComplete="email"
              value={correu}
              onChange={(event) => setCorreu(event.target.value)}
              maxLength={254}
              required
              disabled={carregant}
            />
            <label htmlFor="invitacio-codi">Codi de participant</label>
            <input
              id="invitacio-codi"
              type="text"
              value={codiParticipant}
              onChange={(event) => setCodiParticipant(event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))}
              pattern="[A-Z]{3}"
              minLength={3}
              maxLength={3}
              placeholder="ABC"
              required
              disabled={carregant}
            />
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button type="submit" className="auth-primary-button" disabled={carregant || codiParticipant.length !== 3}>
              {carregant ? 'Creant invitació...' : 'Crear invitació'}
            </button>
          </form>

          {invitacio && (
            <div className="invite-result" role="status">
              <h4>Invitació creada correctament</h4>
              <p>Participant: <strong>{invitacio.codi_participant}</strong></p>
              <p>Destinatari: <strong>{invitacio.correu_electronic}</strong></p>
              <div className="invite-email">
                <p><strong>Assumpte:</strong> Invitació per activar el teu compte de NANU</p>
                <p>Hola {invitacio.codi_participant}!</p>
                <p>T'hem convidat a participar a NANU.</p>
                <p>Per activar el teu compte, accedeix al següent enllaç:</p>
                <code className="invite-code">{crearEnllacActivacio()}</code>
                <p>Un cop dins, podràs establir la teva contrasenya, configurar la teva aplicació autenticadora i completar l’activació.</p>
                <p>Benvingut/da a NANU!</p>
              </div>
              <button type="button" className="auth-primary-button" onClick={() => void copiarMissatge()}>
                {copiat ? 'Missatge copiat!' : 'Copiar missatge'}
              </button>
              <p className="invite-expiry">
                La invitació caduca: {new Date(invitacio.caduca).toLocaleString('ca-ES')}
              </p>
              <p className="invite-warning">
                Envia el missatge al destinatari. L'enllaç és personal, d'un sol ús i no s'ha de compartir.
              </p>
            </div>
          )}
        </section>
      )}
      </section>
    </section>
  );
}
