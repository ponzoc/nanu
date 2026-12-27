# Fase 05 — Àrea privada i gestió de comptes

## Objectiu

Integrar l'accés privat a NANU com a quarta pestanya, «El meu compte», i completar els fluxos d'autenticació i administració de comptes de participants.

## Canvis funcionals

- Pestanya privada integrada amb les pestanyes públiques; mostra les dades del compte autenticat.
- Canvi de contrasenya amb doble entrada, validació de longitud i confirmació TOTP. El canvi revoca les sessions existents.
- Invitacions administratives: crear, consultar i eliminar invitacions pendents. El missatge complet d'invitació es mostra a la interfície i es pot copiar per enviar-lo manualment.
- Activació mitjançant enllaç d'invitació: establiment de contrasenya, configuració TOTP i lliurament dels deu codis de recuperació.
- Regeneració dels codis de recuperació, protegida per sessió i TOTP.
- Gestió administrativa de comptes: llistar, activar, desactivar, canviar el codi de participant, canviar el correu d'accés, restablir l'accés i eliminar definitivament.
- La desactivació revoca les sessions, però conserva el codi de participant reservat.
- En reactivar un compte es neteja el bloqueig de login associat al correu del compte; no s'elimina el control compartit per IP.
- El canvi de correu revoca les sessions existents.
- El restabliment conserva el registre de participant i el codi, però invalida contrasenya, TOTP, codis de recuperació, reptes i sessions. El participant torna a configurar les credencials a través d'una invitació específica de restabliment.
- La supressió definitiva requereix TOTP de l'administrador, impedeix eliminar el compte propi o l'últim administrador actiu i allibera el codi de participant.

## Dades i regles

- Els participants s'identifiquen amb un codi únic de tres lletres majúscules; no es demanen noms ni cognoms.
- Els codis es reserven mentre el compte existeix, també quan està desactivat. Només s'alliberen amb la supressió definitiva.
- Les invitacions de tipus `alta` i `restabliment` tenen validacions diferents. Un restabliment ha d'estar vinculat al compte existent i al seu codi.
- L'activació d'un restabliment actualitza el registre `socis` existent i no crea un participant duplicat.
- La supressió elimina el compte i el registre de participant, així com les dades d'autenticació relacionades per les claus foranes existents.

## Backend i desplegament

El codi del Worker és a `worker/src/index.js`. La configuració `worker/wrangler.toml` defineix dos entorns independents:

- Producció: Worker `nanu-api`, D1 `d1-nanu`, origen web `https://ponzoc.github.io`.
- Proves: Worker `nanu-api-proves`, D1 `d1-nanu-proves`, origen web `https://nanu-proves.pages.dev`.

El frontend selecciona l'API segons `VITE_API_BASE_URL` si està definida; altrament, selecciona l'API de proves per als dominis `*.nanu-proves.pages.dev` i la de producció per a la resta.

Els secrets del Worker s'han de configurar separadament a cada entorn i mai no s'han d'incloure al repositori: `PASSWORD_PEPPER`, `RECOVERY_HMAC_KEY` i `TOTP_ENCRYPTION_KEY`.

La migració `worker/migrations/0002_reserva-codis-i-restabliment.sql` documenta els canvis de D1 introduïts en aquesta fase. S'ha d'aplicar una sola vegada sobre una base de dades que ja contingui l'esquema d'autenticació de les fases anteriors.

## Validacions funcionals completades a l'entorn de proves

- Canvi de contrasenya provat amb compte participant i administrador.
- Creació, consulta, còpia i eliminació d'invitacions; les operacions administratives han estat rebutjades amb HTTP 403 quan s'han intentat amb un compte de participant.
- Activació completa amb configuració TOTP, generació i còpia dels deu codis de recuperació.
- Regeneració dels codis de recuperació.
- Desactivació, bloqueig de login mentre el compte és desactivat i reactivació amb accés immediat.
- Reserva del codi mentre el compte és desactivat.
- Canvi de codi i correu; les sessions obertes del compte s'han revocat.
- Restabliment d'accés complet, amb noves credencials, nou TOTP, deu codis de recuperació i inici de sessió correcte.
- Supressió definitiva: el compte desapareix, les credencials antigues no permeten entrar i el codi alliberat es pot reutilitzar en una invitació nova.
- Canvi posterior del correu del compte recreat i inici de sessió correcte amb el correu original.

## Límits coneguts

Les taules de combinacions de la Quiniela encara no formen part de l'esquema de D1. Per tant, aquesta fase no implementa ni pot provar l'eliminació en cascada de combinacions futures. Quan s'afegeixin, caldrà definir-ne explícitament la relació i la política d'eliminació.

## Estat

Les proves funcionals descrites s'han completat a l'entorn de proves. La PR continua oberta i sense fusionar. Abans d'integrar-la a `main`, cal revisar la compilació, el desplegament de Pages, la configuració de secrets i bindings dels dos entorns i fer una ronda final de proves sobre el codi reconstruït des de la branca.
