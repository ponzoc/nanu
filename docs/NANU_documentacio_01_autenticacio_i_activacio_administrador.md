# NANU — Documentació de la fase 2: autenticació i activació del primer administrador

**Estat:** completada i provada  
**Data de tancament:** 21 de desembre de 2026

## 1. Objectiu de la fase

Completar el desplegament dels mecanismes d'autenticació de NANU, habilitar les invitacions administratives i activar el primer compte administrador.

## 2. Infraestructura i desplegament

- Aplicació web estàtica allotjada a GitHub Pages: `https://ponzoc.github.io/nanu/`.
- API desplegada com a Cloudflare Worker: `nanu-api`.
- Base de dades: Cloudflare D1 `d1-nanu`, vinculada al Worker mitjançant `NANU_DB`.
- El Worker revisat de la fase 2 s'ha desplegat correctament.
- Després del desplegament i de la retirada del secret de bootstrap, les comprovacions següents han estat correctes:
  - `/health`
  - `/health/db`
  - `/health/crypto`

## 3. Configuració inicial i invitació

- S'ha creat la invitació inicial per al compte administrador `ponzoc@gmail.com` mitjançant `POST /auth/bootstrap`.
- El codi d'invitació s'ha rebut i guardat de manera privada.
- Un cop creada la invitació, s'ha eliminat el secret `NANU_BOOTSTRAP_KEY` de la configuració del Worker i s'ha fet un nou desplegament.
- No s'ha publicat ni incorporat a aquesta documentació cap secret, codi d'invitació, contrasenya, token o clau TOTP.

## 4. Activació del primer administrador

S'ha completat el procés d'activació mitjançant els endpoints:

1. `POST /auth/activate/start`
   - Resposta HTTP `201`.
   - S'han rebut els camps `activation_token`, `secret_base32` i `otpauth_uri`.
2. Configuració de l'aplicació autenticadora amb el secret TOTP.
3. `POST /auth/activate/verify`
   - Resposta HTTP `200`.
   - Activació confirmada correctament.
   - S'han generat deu codis de recuperació, que l'administrador ha guardat en un lloc segur.

Paràmetres TOTP acordats:
- Algoritme: SHA-1.
- Longitud del codi: 6 dígits.
- Interval: 30 segons.
- Tolerància de validació: un pas anterior o posterior.
- Protecció contra la reutilització del mateix pas TOTP.

## 5. Prova completa d'inici de sessió

S'ha executat una prova completa des de Firefox, des de l'origen publicat de GitHub Pages.

| Comprovació | Resultat |
|---|---|
| `POST /auth/login` | HTTP 200 |
| `POST /auth/totp/verify` | HTTP 200 |
| `GET /auth/session` | HTTP 200 |
| Sessió autenticada | `true` |
| Compte | `ponzoc@gmail.com` |
| Rol retornat per l'API | `administrador` |
| Durada màxima de la sessió | 43.200 segons (12 hores) |

La sessió de prova s'ha tancat correctament mitjançant `POST /auth/logout`.

## 6. Decisions i polítiques d'autenticació confirmades

- Mètode d'accés: correu electrònic i contrasenya, seguits de TOTP.
- No hi ha registre públic; l'alta de comptes es fa mitjançant invitacions.
- La contrasenya ha de tenir entre 12 i 256 caràcters.
- El resum de contrasenya utilitza PBKDF2-HMAC-SHA256 amb 30.000 iteracions de manera provisional, d'acord amb la limitació de rendiment del pla gratuït de Cloudflare. Aquesta configuració és una concessió de seguretat i s'ha de revisar si canvien les capacitats o el pla d'allotjament.
- Les sessions tenen una caducitat absoluta de 12 hores, no basada en inactivitat.
- El token de sessió es retorna al client; a D1 només se'n desa el hash.
- La sessió de prova s'ha revocat en acabar la verificació.

## 7. Estat final de la fase

La fase d'autenticació i activació del primer administrador queda completada i provada:

- Worker desplegat i comprovacions de salut correctes.
- Invitació inicial creada.
- Secret de bootstrap retirat.
- Primer administrador activat.
- TOTP configurat i verificat.
- Deu codis de recuperació guardats per l'administrador.
- Inici de sessió, segon factor, consulta de sessió i tancament de sessió provats correctament.

## 8. Tasques encara no incloses en aquesta fase

Aquesta fase no implementa ni valida encara:
- La interfície d'usuari definitiva per iniciar sessió i gestionar el TOTP.
- El flux de recuperació del compte mitjançant codis de recuperació.
- El canvi o restabliment de contrasenya.
- La gestió completa d'usuaris i invitacions des d'una interfície administrativa.
- La gestió de participants, temporades, jornades, combinacions i classificacions de la quiniela.

Aquestes funcionalitats s'han de tractar en fases posteriors.
