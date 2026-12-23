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
  const esAdministrador = usuari.rols.includes('administrador');

  async function enviarInvitacio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setInvitacio(null);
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
            El codi d'invitació només es mostrarà una vegada.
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
              <p>Participant: <strong>{invitacio.codi_participant}</strong> · {invitacio.correu_electronic}</p>
              <p>Comparteix aquest codi amb el participant. Només es mostra ara:</p>
              <code className="invite-code">{invitacio.codi_invitacio}</code>
              <p className="invite-expiry">
                Caduca: {new Date(invitacio.caduca).toLocaleString('ca-ES')}
              </p>
              <p className="invite-warning">
                Desa o comparteix el codi abans de sortir d'aquesta pantalla. No es podrà tornar a consultar.
              </p>
            </div>
          )}
        </section>
      )}
    </section>
  );
}
