import { useState, type FormEvent } from 'react';
import type { RespostaInvitacio, UsuariAutenticat } from '../auth';

interface AreaPrivadaProps {
  usuari: UsuariAutenticat;
  crearInvitacio: (correu: string, codiParticipant: string) => Promise<RespostaInvitacio>;
}

export function AreaPrivada({ usuari, crearInvitacio }: AreaPrivadaProps) {
  const [correu, setCorreu] = useState('');
  const [codiParticipant, setCodiParticipant] = useState('');
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitacio, setInvitacio] = useState<RespostaInvitacio | null>(null);
  const [copiat, setCopiat] = useState(false);
  const esAdministrador = usuari.rols.includes('administrador');

  async function enviarInvitacio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInvitacio(null);
    setCopiat(false);
    setCarregant(true);
    try {
      const resultat = await crearInvitacio(correu, codiParticipant);
      setInvitacio(resultat);
      setCorreu('');
      setCodiParticipant('');
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut crear la invitació.");
    } finally {
      setCarregant(false);
    }
  }

  function crearMissatge(): string {
    if (!invitacio) return '';
    const enllac = new URL(import.meta.env.BASE_URL, window.location.origin);
    enllac.hash = `activar?codi=${encodeURIComponent(invitacio.codi_invitacio)}&correu=${encodeURIComponent(invitacio.correu_electronic)}`;
    return [
      `Per a: ${invitacio.correu_electronic}`,
      'Assumpte: Invitació per activar el teu compte de NANU',
      '',
      `Hola ${invitacio.codi_participant}!`,
      '',
      "T'hem convidat a participar a NANU.",
      '',
      'Per activar el teu compte, accedeix al següent enllaç:',
      enllac.toString(),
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
    <section className="private-area" aria-labelledby="private-area-title">
      <div className="private-area-heading">
        <div>
          <p className="private-eyebrow">ÀREA PRIVADA</p>
          <h2 id="private-area-title">Participant {usuari.codi_participant ?? ''}</h2>
          <p className="private-user-email">{usuari.correu_electronic}</p>
        </div>
        <span className="auth-status-pill">Sessió activa</span>
      </div>

      <section className="private-area-section" aria-labelledby="participant-section-title">
        <h3 id="participant-section-title">La meva quiniela</h3>
        <p>
          Aquesta és la teva àrea personal. La consulta i l'edició de les combinacions
          s'hi incorporaran quan estigui disponible la corresponent API de quinieles.
        </p>
      </section>

      {esAdministrador && (
        <section className="private-area-section" aria-labelledby="admin-section-title">
          <h3 id="admin-section-title">Gestió de participants</h3>
          <p>
            Crea una invitació i assigna el codi de tres lletres que identificarà el nou participant.
            Després podràs copiar el correu complet i enviar-lo des del teu gestor habitual.
          </p>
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
                <code className="invite-code">{new URL(import.meta.env.BASE_URL, window.location.origin).toString()}#activar?codi=[codi d'invitació]&correu={encodeURIComponent(invitacio.correu_electronic)}</code>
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
  );
}
