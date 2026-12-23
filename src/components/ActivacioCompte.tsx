import { useState, type FormEvent } from 'react';
import type {
  RespostaIniciActivacio,
  RespostaVerificacioActivacio,
} from '../auth';

interface ActivacioCompteProps {
  codiInvitacio: string;
  correu: string;
  iniciarActivacio: (codi: string, correu: string, contrasenya: string) => Promise<RespostaIniciActivacio>;
  verificarActivacio: (token: string, codi: string) => Promise<RespostaVerificacioActivacio>;
  anarALogin: () => void;
}

export function ActivacioCompte({
  codiInvitacio,
  correu,
  iniciarActivacio,
  verificarActivacio,
  anarALogin,
}: ActivacioCompteProps) {
  const [contrasenya, setContrasenya] = useState('');
  const [repeticio, setRepeticio] = useState('');
  const [repte, setRepte] = useState<RespostaIniciActivacio | null>(null);
  const [codi, setCodi] = useState('');
  const [resultat, setResultat] = useState<RespostaVerificacioActivacio | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiat, setCopiat] = useState(false);

  async function prepararCompte(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (contrasenya.length < 12 || contrasenya.length > 256) {
      setError('La contrasenya ha de tenir entre 12 i 256 caràcters.');
      return;
    }
    if (contrasenya !== repeticio) {
      setError('Les contrasenyes no coincideixen.');
      return;
    }
    setCarregant(true);
    try {
      const resposta = await iniciarActivacio(codiInvitacio, correu, contrasenya);
      setRepte(resposta);
      setContrasenya('');
      setRepeticio('');
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut iniciar l'activació.");
    } finally {
      setCarregant(false);
    }
  }

  async function validarCodi(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!repte) return;
    setError(null);
    setCarregant(true);
    try {
      const resposta = await verificarActivacio(repte.activation_token, codi);
      setResultat(resposta);
      setRepte(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut completar l'activació.");
    } finally {
      setCarregant(false);
    }
  }

  async function copiar(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiat(true);
    } catch {
      setError("No s'ha pogut copiar. Selecciona el text i copia'l manualment.");
    }
  }

  return (
    <main className="auth-view">
      <section className="auth-card activation-card" aria-labelledby="activation-title">
        <div className="auth-card-heading">
          <div>
            <p className="private-eyebrow">NANU · ACTIVACIÓ</p>
            <h2 id="activation-title">Activar el meu compte</h2>
          </div>
        </div>
        <p className="auth-intro">Compte associat a <strong>{correu}</strong>.</p>

        {!repte && !resultat && (
          <form className="auth-form" onSubmit={prepararCompte}>
            <label htmlFor="activacio-contrasenya">Crea una contrasenya</label>
            <input
              id="activacio-contrasenya"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              value={contrasenya}
              onChange={(event) => setContrasenya(event.target.value)}
              required
              disabled={carregant}
            />
            <label htmlFor="activacio-repeticio">Repeteix la contrasenya</label>
            <input
              id="activacio-repeticio"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              value={repeticio}
              onChange={(event) => setRepeticio(event.target.value)}
              required
              disabled={carregant}
            />
            <p className="activation-hint">Utilitza com a mínim 12 caràcters. Aquesta contrasenya serà pròpia del teu compte NANU.</p>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="auth-primary-button" type="submit" disabled={carregant}>
              {carregant ? 'Preparant activació...' : 'Continuar'}
            </button>
          </form>
        )}

        {repte && !resultat && (
          <div className="activation-setup">
            <h3>Configura l'aplicació autenticadora</h3>
            <p>Obre una aplicació compatible amb TOTP (per exemple, Google Authenticator, Microsoft Authenticator o Aegis) i afegeix un compte manualment amb aquestes dades:</p>
            <p><strong>Compte:</strong> {correu}</p>
            <p><strong>Clau secreta TOTP:</strong></p>
            <code className="invite-code activation-secret">{repte.secret_totp}</code>
            <button type="button" className="auth-secondary-button" onClick={() => void copiar(repte.secret_totp)}>
              {copiat ? 'Clau copiada' : 'Copiar clau TOTP'}
            </button>
            <p className="activation-hint">Tipus: basat en temps (TOTP) · Algorisme: SHA-1 · 6 dígits · interval: 30 segons.</p>
            <p className="invite-warning">La clau secreta permet generar codis d'accés. No la comparteixis ni la introdueixis en pàgines web de tercers. Aquesta pantalla no envia la clau a cap servei extern.</p>
            <form className="auth-form" onSubmit={validarCodi}>
              <label htmlFor="activacio-totp">Introdueix el codi de 6 dígits de l'aplicació</label>
              <input
                id="activacio-totp"
                className="auth-totp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={codi}
                onChange={(event) => setCodi(event.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                disabled={carregant}
              />
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button className="auth-primary-button" type="submit" disabled={carregant || codi.length !== 6}>
                {carregant ? 'Verificant...' : 'Completar activació'}
              </button>
            </form>
            <p className="activation-hint">Aquest pas caduca al cap de 15 minuts. Si caduca, caldrà tornar a obrir l'enllaç d'invitació.</p>
          </div>
        )}

        {resultat && (
          <div className="activation-complete">
            <h3>Compte activat correctament</h3>
            <p>El segon factor també està activat. Desa ara aquests deu codis de recuperació en un lloc segur.</p>
            <p className="invite-warning">Cada codi només es pot utilitzar una vegada. No es tornaran a mostrar i permeten recuperar l'accés al compte.</p>
            <ol className="recovery-code-list">
              {resultat.codis_recuperacio.map((valor) => <li key={valor}><code>{valor}</code></li>)}
            </ol>
            <button type="button" className="auth-secondary-button" onClick={() => void copiar(resultat.codis_recuperacio.join('\n'))}>
              {copiat ? 'Codis copiats' : 'Copiar els 10 codis'}
            </button>
            <button type="button" className="auth-primary-button activation-login-button" onClick={anarALogin}>
              Anar a iniciar sessió
            </button>
          </div>
        )}

        {error && (repte || resultat) && <p className="auth-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
