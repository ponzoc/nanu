import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { RespostaInvitacio, UsuariAdministrable, UsuariAutenticat } from '../auth';

interface GestioUsuarisProps {
  usuariActual: UsuariAutenticat;
  llistarUsuaris: () => Promise<{ usuaris: UsuariAdministrable[] }>;
  canviarEstatUsuari: (id: number, estat: 'actiu' | 'desactivat') => Promise<void>;
  canviarCodiParticipant: (id: number, codi: string) => Promise<void>;
  canviarCorreuUsuari: (id: number, correu: string) => Promise<void>;
  restablirAccesUsuari: (id: number) => Promise<RespostaInvitacio>;
  eliminarCompteUsuari: (id: number, codi: string) => Promise<void>;
}

export function GestioUsuaris({
  usuariActual,
  llistarUsuaris,
  canviarEstatUsuari,
  canviarCodiParticipant,
  canviarCorreuUsuari,
  restablirAccesUsuari,
  eliminarCompteUsuari,
}: GestioUsuarisProps) {
  const [usuaris, setUsuaris] = useState<UsuariAdministrable[]>([]);
  const [carregant, setCarregant] = useState(true);
  const [accioId, setAccioId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missatge, setMissatge] = useState<string | null>(null);
  const [edicioCodiId, setEdicioCodiId] = useState<number | null>(null);
  const [nouCodi, setNouCodi] = useState('');
  const [edicioCorreuId, setEdicioCorreuId] = useState<number | null>(null);
  const [nouCorreu, setNouCorreu] = useState('');
  const [eliminacioId, setEliminacioId] = useState<number | null>(null);
  const [codiTOTP, setCodiTOTP] = useState('');
  const [invitacioRestabliment, setInvitacioRestabliment] = useState<RespostaInvitacio | null>(null);
  const [missatgeCopiat, setMissatgeCopiat] = useState(false);

  const carregar = useCallback(async () => {
    setError(null);
    setCarregant(true);
    try {
      const resposta = await llistarUsuaris();
      setUsuaris(resposta.usuaris);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'han pogut carregar els comptes.");
    } finally {
      setCarregant(false);
    }
  }, [llistarUsuaris]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function canviarEstat(item: UsuariAdministrable) {
    const nouEstat = item.estat === 'actiu' ? 'desactivat' : 'actiu';
    if (nouEstat === 'desactivat' && !window.confirm(
      'Vols desactivar el compte ' + item.codi_participant + '? El participant no podrà iniciar sessió, però el seu codi continuarà reservat.'
    )) return;
    setAccioId(item.id);
    setError(null);
    setMissatge(null);
    try {
      await canviarEstatUsuari(item.id, nouEstat);
      setMissatge(nouEstat === 'actiu'
        ? 'El compte ' + item.codi_participant + ' s’ha activat.'
        : 'El compte ' + item.codi_participant + ' s’ha desactivat. El codi continua reservat.');
      await carregar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut canviar l'estat del compte.");
    } finally {
      setAccioId(null);
    }
  }

  async function desarCodi(event: FormEvent<HTMLFormElement>, item: UsuariAdministrable) {
    event.preventDefault();
    setAccioId(item.id);
    setError(null);
    setMissatge(null);
    try {
      await canviarCodiParticipant(item.id, nouCodi);
      setMissatge('El codi de ' + item.correu_electronic + ' s’ha actualitzat a ' + nouCodi + '.');
      setEdicioCodiId(null);
      setNouCodi('');
      await carregar();
      if (item.id === usuariActual.id) window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut canviar el codi.");
    } finally {
      setAccioId(null);
    }
  }

  async function desarCorreu(event: FormEvent<HTMLFormElement>, item: UsuariAdministrable) {
    event.preventDefault();
    setAccioId(item.id);
    setError(null);
    setMissatge(null);
    try {
      await canviarCorreuUsuari(item.id, nouCorreu);
      setMissatge('El correu d’accés de ' + item.codi_participant + ' s’ha actualitzat. Les sessions anteriors han quedat revocades.');
      setEdicioCorreuId(null);
      setNouCorreu('');
      await carregar();
      if (item.id === usuariActual.id) window.location.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut canviar el correu.");
    } finally {
      setAccioId(null);
    }
  }

  async function prepararRestabliment(item: UsuariAdministrable) {
    if (!window.confirm(
      'Vols restablir l’accés de ' + item.codi_participant + '? S’invalidaran la contrasenya, el segon factor i els codis de recuperació actuals.'
    )) return;
    setAccioId(item.id);
    setError(null);
    setMissatge(null);
    setInvitacioRestabliment(null);
    try {
      const resposta = await restablirAccesUsuari(item.id);
      setInvitacioRestabliment(resposta);
      setMissatgeCopiat(false);
      setMissatge('S’ha preparat el restabliment de ' + item.codi_participant + '. Copia i envia el missatge al participant.');
      await carregar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut preparar el restabliment.");
    } finally {
      setAccioId(null);
    }
  }

  async function eliminarDefinitivament(event: FormEvent<HTMLFormElement>, item: UsuariAdministrable) {
    event.preventDefault();
    if (!window.confirm(
      'ATENCIÓ: vols eliminar definitivament el compte ' + item.codi_participant + ' (' + item.correu_electronic + ')? Aquesta acció no es pot desfer i eliminarà les dades associades al participant.'
    )) return;
    setAccioId(item.id);
    setError(null);
    setMissatge(null);
    try {
      await eliminarCompteUsuari(item.id, codiTOTP);
      setMissatge('El compte ' + item.codi_participant + ' s’ha eliminat definitivament i el codi ha quedat alliberat.');
      setEliminacioId(null);
      setCodiTOTP('');
      await carregar();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut eliminar el compte.");
    } finally {
      setAccioId(null);
    }
  }

  function crearEnllacActivacio(): string {
    if (!invitacioRestabliment) return '';
    const enllac = new URL(import.meta.env.BASE_URL, window.location.origin);
    enllac.hash = 'activar?codi=' + encodeURIComponent(invitacioRestabliment.codi_invitacio)
      + '&correu=' + encodeURIComponent(invitacioRestabliment.correu_electronic);
    return enllac.toString();
  }

  function crearMissatgeRestabliment(): string {
    if (!invitacioRestabliment) return '';
    return [
      'Per a: ' + invitacioRestabliment.correu_electronic,
      'Assumpte: Restabliment del teu compte NANU',
      '',
      'Hola ' + invitacioRestabliment.codi_participant + '!',
      '',
      'L’administrador de NANU ha iniciat un restabliment del teu accés.',
      '',
      'Per recuperar el compte, accedeix al següent enllaç:',
      crearEnllacActivacio(),
      '',
      'Segueix les instruccions per establir una contrasenya nova i configurar de nou la teva aplicació autenticadora.',
      '',
      'Gràcies.'
    ].join('\n');
  }

  async function copiarMissatgeRestabliment() {
    try {
      await navigator.clipboard.writeText(crearMissatgeRestabliment());
      setMissatgeCopiat(true);
    } catch {
      setError("No s'ha pogut copiar el missatge. Comprova els permisos del porta-retalls del navegador.");
    }
  }

  function etiquetaEstat(estat: UsuariAdministrable['estat']): string {
    if (estat === 'actiu') return 'Actiu';
    if (estat === 'desactivat') return 'Desactivat';
    if (estat === 'pendent') return 'Activació pendent';
    return 'Bloquejat';
  }

  return (
    <div className="admin-users-management">
      <div className="pending-invitations-heading">
        <h4>Comptes de participants</h4>
        <button type="button" className="auth-secondary-button" onClick={() => void carregar()} disabled={carregant || accioId !== null}>
          Actualitzar
        </button>
      </div>
      <p>Els comptes desactivats conserven el seu codi. El codi només queda lliure quan s’elimina definitivament el compte.</p>
      {carregant && <p>Carregant comptes...</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {missatge && <p className="invite-list-success" role="status">{missatge}</p>}
      {!carregant && usuaris.length === 0 && !error && <p>No hi ha comptes de participants.</p>}
      <ul className="admin-user-list">
        {usuaris.map((item) => {
          const esPropi = item.id === usuariActual.id;
          const esAdmin = item.rols.split(',').includes('administrador');
          return (
            <li key={item.id} className="admin-user-item">
              <div className="admin-user-summary">
                <div><strong>{item.codi_participant}</strong> <span>{item.correu_electronic}</span></div>
                <small>Estat: {etiquetaEstat(item.estat)} · Segon factor: {item.estat_totp === 'actiu' ? 'Configurat' : 'Pendent'} · {esAdmin ? 'Administrador' : 'Participant'}</small>
              </div>
              <div className="admin-user-actions">
                {item.estat !== 'pendent' && (
                  <button type="button" className="auth-secondary-button" onClick={() => void canviarEstat(item)} disabled={accioId !== null || (esPropi && item.estat === 'actiu')}>
                    {item.estat === 'actiu' ? 'Desactivar' : 'Activar'}
                  </button>
                )}
                <button type="button" className="auth-secondary-button" onClick={() => { setEdicioCodiId(edicioCodiId === item.id ? null : item.id); setNouCodi(item.codi_participant); setEdicioCorreuId(null); }} disabled={accioId !== null}>
                  Canviar codi
                </button>
                <button type="button" className="auth-secondary-button" onClick={() => { setEdicioCorreuId(edicioCorreuId === item.id ? null : item.id); setNouCorreu(item.correu_electronic); setEdicioCodiId(null); }} disabled={accioId !== null || item.estat === 'pendent'}>
                  Canviar correu
                </button>
                <button type="button" className="auth-secondary-button" onClick={() => void prepararRestabliment(item)} disabled={accioId !== null || item.estat === 'pendent' || esPropi}>
                  Restablir accés
                </button>
                <button type="button" className="auth-secondary-button admin-delete-button" onClick={() => { setEliminacioId(eliminacioId === item.id ? null : item.id); setCodiTOTP(''); }} disabled={accioId !== null || esPropi}>
                  Eliminar definitivament
                </button>
              </div>
              {edicioCodiId === item.id && (
                <form className="admin-inline-form" onSubmit={(event) => void desarCodi(event, item)}>
                  <label htmlFor={'admin-code-' + item.id}>Nou codi de participant</label>
                  <input id={'admin-code-' + item.id} type="text" value={nouCodi} onChange={(event) => setNouCodi(event.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3))} pattern="[A-Z]{3}" minLength={3} maxLength={3} required />
                  <button type="submit" className="auth-primary-button" disabled={accioId !== null || !/^[A-Z]{3}$/.test(nouCodi)}>Desar codi</button>
                </form>
              )}
              {edicioCorreuId === item.id && (
                <form className="admin-inline-form" onSubmit={(event) => void desarCorreu(event, item)}>
                  <label htmlFor={'admin-email-' + item.id}>Nou correu d’accés</label>
                  <input id={'admin-email-' + item.id} type="email" value={nouCorreu} onChange={(event) => setNouCorreu(event.target.value)} maxLength={254} required />
                  <p>El canvi és directe, sense confirmació a l’adreça anterior. Les sessions obertes del compte quedaran revocades.</p>
                  <button type="submit" className="auth-primary-button" disabled={accioId !== null || !nouCorreu.includes('@')}>Desar correu</button>
                </form>
              )}
              {eliminacioId === item.id && (
                <form className="admin-inline-form" onSubmit={(event) => void eliminarDefinitivament(event, item)}>
                  <p className="invite-warning">Aquesta acció és irreversible. També s’eliminaran les dades del compte i les dades associades al participant. Cal confirmar-la amb el teu codi TOTP d’administrador.</p>
                  <label htmlFor={'admin-delete-totp-' + item.id}>Codi de sis dígits de la teva aplicació autenticadora</label>
                  <input id={'admin-delete-totp-' + item.id} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={codiTOTP} onChange={(event) => setCodiTOTP(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))} required />
                  <button type="submit" className="auth-primary-button admin-delete-button" disabled={accioId !== null || codiTOTP.length !== 6}>Confirmar eliminació definitiva</button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      {invitacioRestabliment && (
        <div className="invite-result" role="status">
          <h4>Restabliment preparat correctament</h4>
          <p>Participant: <strong>{invitacioRestabliment.codi_participant}</strong></p>
          <p>Destinatari: <strong>{invitacioRestabliment.correu_electronic}</strong></p>
          <div className="invite-email">
            <p><strong>Assumpte:</strong> Restabliment del teu compte NANU</p>
            <p>Hola {invitacioRestabliment.codi_participant}!</p>
            <p>L’administrador de NANU ha iniciat un restabliment del teu accés.</p>
            <p>Per recuperar el compte, accedeix al següent enllaç:</p>
            <code className="invite-code">{crearEnllacActivacio()}</code>
            <p>Segueix les instruccions per establir una contrasenya nova i configurar de nou la teva aplicació autenticadora.</p>
            <p>Gràcies.</p>
          </div>
          <button type="button" className="auth-primary-button" onClick={() => void copiarMissatgeRestabliment()}>
            {missatgeCopiat ? 'Missatge copiat!' : 'Copiar missatge'}
          </button>
          <p className="invite-expiry">La invitació caduca: {new Date(invitacioRestabliment.caduca).toLocaleString('ca-ES')}</p>
          <p className="invite-warning">El compte no podrà iniciar sessió fins que el participant completi el restabliment.</p>
        </div>
      )}
    </div>
  );
}
