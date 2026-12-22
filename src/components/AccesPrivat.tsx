import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { UsuariAutenticat } from '../auth';

interface AccesPrivatProps {
  usuari: UsuariAutenticat | null;
  iniciarLogin: (correu: string, contrasenya: string) => Promise<{
    requereix_totp: true;
    challenge_token: string;
    expires_in: number;
  }>;
  verificarTOTP: (repte: string, codi: string) => Promise<void>;
  enrere: () => void;
  sortir: () => void;
}

export function AccesPrivat({
  usuari,
  iniciarLogin,
  verificarTOTP,
  enrere,
  sortir,
}: AccesPrivatProps) {
  const [pas, setPas] = useState<'credencials' | 'totp'>('credencials');
  const [correu, setCorreu] = useState('');
  const [contrasenya, setContrasenya] = useState('');
  const [codi, setCodi] = useState('');
  const [repte, setRepte] = useState('');
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviarCredencials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCarregant(true);

    try {
      const resposta = await iniciarLogin(correu, contrasenya);
      setRepte(resposta.challenge_token);
      setContrasenya('');
      setPas('totp');
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut iniciar la sessió.");
    } finally {
      setCarregant(false);
    }
  }

  async function enviarCodi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setCarregant(true);

    try {
      await verificarTOTP(repte, codi);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut verificar el codi.");
      setCodi('');
    } finally {
      setCarregant(false);
    }
  }

  if (usuari) {
    return (
      <section className="private-card" aria-labelledby="private-title">
        <div className="private-card-heading">
          <div>
            <p className="private-eyebrow">ÀREA PRIVADA</p>
            <h2 id="private-title">Sessió iniciada</h2>
          </div>
          <span className="auth-status-pill">Autenticat</span>
        </div>
        <p className="private-user-email">{usuari.correu_electronic}</p>
        <p className="private-placeholder">
          L'accés privat ja està protegit i la sessió està validada. En la següent etapa hi incorporarem les funcions de cada participant i les eines de gestió de l'administrador.
        </p>
        <div className="private-actions">
          <button type="button" className="auth-secondary-button" onClick={enrere}>Tornar a la part pública</button>
          <button type="button" className="auth-primary-button" onClick={sortir}>Tancar sessió</button>
        </div>
      </section>
    );
  }

  return (
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="auth-card-heading">
        <div>
          <p className="private-eyebrow">PENYA NANU</p>
          <h2 id="auth-title">{pas === 'credencials' ? 'Accés privat' : 'Verificació en dos passos'}</h2>
        </div>
        <span className="auth-lock-icon" aria-hidden="true">●</span>
      </div>

      {pas === 'credencials' ? (
        <>
          <p className="auth-intro">Introdueix les teves credencials per accedir a l'espai privat.</p>
          <form className="auth-form" onSubmit={enviarCredencials}>
            <label htmlFor="nanu-correu">Correu electrònic</label>
            <input
              id="nanu-correu"
              type="email"
              autoComplete="username"
              value={correu}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setCorreu(event.target.value)}
              maxLength={254}
              required
              disabled={carregant}
            />

            <label htmlFor="nanu-contrasenya">Contrasenya</label>
            <input
              id="nanu-contrasenya"
              type="password"
              autoComplete="current-password"
              value={contrasenya}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setContrasenya(event.target.value)}
              maxLength={256}
              required
              disabled={carregant}
            />

            {error && <p className="auth-error" role="alert">{error}</p>}

            <button type="submit" className="auth-primary-button" disabled={carregant}>
              {carregant ? 'Comprovant...' : 'Continuar'}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="auth-intro">Escriu el codi de sis xifres que genera la teva aplicació d'autenticació.</p>
          <form className="auth-form" onSubmit={enviarCodi}>
            <label htmlFor="nanu-totp">Codi de verificació</label>
            <input
              id="nanu-totp"
              className="auth-totp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              minLength={6}
              maxLength={6}
              value={codi}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setCodi(event.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              disabled={carregant}
              autoFocus
            />

            {error && <p className="auth-error" role="alert">{error}</p>}

            <button type="submit" className="auth-primary-button" disabled={carregant || codi.length !== 6}>
              {carregant ? 'Verificant...' : 'Verificar i entrar'}
            </button>
            <button
              type="button"
              className="auth-text-button"
              disabled={carregant}
              onClick={() => {
                setPas('credencials');
                setRepte('');
                setCodi('');
                setError(null);
              }}
            >
              Tornar a les credencials
            </button>
          </form>
        </>
      )}

      <div className="auth-card-footer">
        <button type="button" className="auth-text-button" onClick={enrere} disabled={carregant}>
          Tornar a Jornada, Rànquing i Progrés
        </button>
      </div>
    </section>
  );
}
