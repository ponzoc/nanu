import { useEffect, useState, type FormEvent } from 'react';
import type {
  RespostaIniciActivacio,
  RespostaVerificacioActivacio,
} from '../auth';

const CLAU_REPTE_ACTIVACIO = 'nanu_activation_challenge_v1';
const CLAU_CODIS_ACTIVACIO = 'nanu_activation_recovery_codes_v1';

interface ActivacioCompteProps {
  codiInvitacio: string;
  correu: string;
  iniciarActivacio: (codi: string, correu: string, contrasenya: string) => Promise<RespostaIniciActivacio>;
  verificarActivacio: (token: string, codi: string) => Promise<RespostaVerificacioActivacio>;
  anarALogin: () => void;
}

interface RepteDesat {
  codiInvitacio: string;
  correu: string;
  repte: RespostaIniciActivacio;
  caduca: number;
}

interface ResultatDesat {
  codiInvitacio: string;
  correu: string;
  resultat: RespostaVerificacioActivacio;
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
  const [missatge, setMissatge] = useState<string | null>(null);
  const [copiat, setCopiat] = useState(false);
  const [confirmacioCodis, setConfirmacioCodis] = useState(false);

  useEffect(() => {
    try {
      const resultatGuardat = sessionStorage.getItem(CLAU_CODIS_ACTIVACIO);
      if (resultatGuardat) {
        const desat = JSON.parse(resultatGuardat) as ResultatDesat;
        if (desat.codiInvitacio === codiInvitacio && desat.correu === correu) {
          setResultat(desat.resultat);
          return;
        }
        sessionStorage.removeItem(CLAU_CODIS_ACTIVACIO);
      }

      const repteGuardat = sessionStorage.getItem(CLAU_REPTE_ACTIVACIO);
      if (repteGuardat) {
        const desat = JSON.parse(repteGuardat) as RepteDesat;
        if (desat.codiInvitacio === codiInvitacio && desat.correu === correu && desat.caduca > Date.now()) {
          setRepte(desat.repte);
          setMissatge("Hem recuperat el pas de configuració. Continua amb la mateixa clau secreta a l'aplicació autenticadora.");
          return;
        }
        sessionStorage.removeItem(CLAU_REPTE_ACTIVACIO);
        if (desat.codiInvitacio === codiInvitacio && desat.correu === correu) {
          setMissatge("El pas de configuració anterior ha caducat. Torna a introduir la contrasenya per generar una clau TOTP nova.");
        }
      }
    } catch {
      sessionStorage.removeItem(CLAU_REPTE_ACTIVACIO);
      sessionStorage.removeItem(CLAU_CODIS_ACTIVACIO);
    }
  }, [codiInvitacio, correu]);

  async function prepararCompte(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMissatge(null);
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
      setCodi('');
      setCopiat(false);
      try {
        const desat: RepteDesat = {
          codiInvitacio,
          correu,
          repte: resposta,
          caduca: Date.now() + resposta.expires_in * 1000,
        };
        sessionStorage.setItem(CLAU_REPTE_ACTIVACIO, JSON.stringify(desat));
        sessionStorage.removeItem(CLAU_CODIS_ACTIVACIO);
      } catch {
        setMissatge("No s'ha pogut desar temporalment el progrés. Mantén aquesta pestanya oberta fins a completar l'activació.");
      }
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
      setConfirmacioCodis(false);
      try {
        const desat: ResultatDesat = { codiInvitacio, correu, resultat: resposta };
        sessionStorage.setItem(CLAU_CODIS_ACTIVACIO, JSON.stringify(desat));
        sessionStorage.removeItem(CLAU_REPTE_ACTIVACIO);
      } catch {
        setMissatge("No s'han pogut desar temporalment els codis. Copia'ls o apunta'ls abans de continuar.");
      }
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

        {missatge && <p className="activation-hint" role="status">{missatge}</p>}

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
            <p className="activation-hint">Aquest pas caduca al cap de 15 minuts. Si caduca, podràs tornar a introduir la contrasenya i configurar una clau TOTP nova, sempre que la invitació continuï vigent.</p>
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
            <label className="recovery-acknowledgement">
              <input
                type="checkbox"
                checked={confirmacioCodis}
                onChange={(event) => setConfirmacioCodis(event.target.checked)}
              />
              Confirmo que he desat els deu codis de recuperació en un lloc segur.
            </label>
            <button type="button" className="auth-primary-button activation-login-button" onClick={anarALogin} disabled={!confirmacioCodis}>
              He desat els codis — anar a iniciar sessió
            </button>
          </div>
        )}

        {error && (repte || resultat) && <p className="auth-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
