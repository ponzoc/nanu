# NANU — Documentació de la fase 04: invitacions i alta de participants

**Estat:** completada i provada  
**Data de tancament:** 23 de desembre de 2026

## 1. Objectiu de la fase

Completar el flux administratiu d'invitació i alta de participants, vincular cada compte amb el seu codi de participant i verificar que un participant nou pot iniciar sessió amb contrasenya i segon factor TOTP.

## 2. Model de dades dels participants

S'ha simplificat la taula `socis` per minimitzar les dades personals emmagatzemades.

La taula conserva els camps:

- `id`
- `estat`
- `data_creacio`
- `data_actualitzacio`
- `codi`

S'han eliminat de `socis` els camps de nom, cognoms, correu electrònic i telèfon. El correu electrònic continua a `usuaris` i és l'identificador per iniciar sessió. La relació entre el compte i el participant es fa mitjançant `usuaris.soci_id`.

No s'emmagatzemen noms ni cognoms reals dels participants.

## 3. Codis de participant

Cada participant disposa d'un codi visible de tres lletres majúscules (A–Z).

S'ha afegit `invitacions.codi_participant` i s'han creat les restriccions següents a D1:

- Un codi ha de tenir exactament tres lletres majúscules.
- No es pot assignar un codi que ja pertanyi a un participant actiu.
- Les invitacions pendents també reserven el codi.
- Els codis d'invitacions caducades o utilitzades deixen d'estar reservats.
- Els codis de participants inactius o que han causat baixa es poden reutilitzar.

Aquestes regles es controlen mitjançant un índex únic parcial i quatre triggers SQLite.

El compte administrador inicial s'ha vinculat al participant `JAV`, amb estat `actiu` i rol `administrador`.

## 4. Creació d'invitacions

S'ha desplegat i provat el flux administratiu de creació d'invitacions mitjançant:

`POST /auth/invitations`

L'endpoint requereix una sessió autenticada amb rol `administrador` i rep:

- `correu_electronic`
- `codi_participant`

La invitació es crea amb el rol `soci` i una vigència de set dies. La resposta inclou el codi d'invitació, que l'administrador ha de comunicar al participant per un canal extern.

No s'ha integrat cap servei d'enviament automàtic de correu electrònic.

Si el codi de participant ja està assignat o reservat per una invitació pendent, l'API rebutja l'operació amb HTTP 409.

## 5. Activació del compte

S'ha completat el procés d'activació d'un participant nou mitjançant:

1. `POST /auth/activate/start`
   - Valida el codi d'invitació, el correu electrònic i la contrasenya.
   - Inicia el repte d'activació i retorna un token temporal i el secret TOTP per configurar l'aplicació autenticadora.
   - El repte temporal té una vigència de 15 minuts.

2. Configuració de Google Authenticator amb el secret TOTP rebut.

3. `POST /auth/activate/verify`
   - Verifica el codi TOTP.
   - Consumeix la invitació.
   - Crea el registre de participant amb el codi assignat.
   - Vincula el participant amb el compte d'usuari.
   - Activa el compte i el segon factor.
   - Genera deu codis de recuperació d'un sol ús, que només es mostren en aquesta resposta.

Els codis de recuperació s'han guardat de manera privada. Cap token, secret TOTP, codi d'invitació, contrasenya ni codi de recuperació s'ha incorporat a aquesta documentació.

## 6. Prova completa d'un participant nou

S'ha creat i activat una invitació de prova per al participant `XUL`.

Des de Firefox i des de l'origen publicat de GitHub Pages s'han verificat correctament aquests passos:

| Comprovació | Resultat |
|---|---|
| Creació de la invitació administrativa | HTTP 201 |
| Inici del procés d'activació | Correcte |
| Verificació TOTP i activació del compte | HTTP 200 |
| Generació dels deu codis de recuperació | Correcte |
| `POST /auth/login` | HTTP 200 |
| `POST /auth/totp/verify` | HTTP 200 |
| `GET /auth/session` | HTTP 200 |
| Sessió autenticada | `true` |
| Codi de participant retornat | `XUL` |
| Rol retornat per l'API | `soci` |

La consulta de sessió ha confirmat que el compte autenticat queda vinculat al participant `XUL` i que rep el rol `soci`.

## 7. Estat final de la fase

**Fase 04 completada i provada.**

Queden verificats:

- El model de dades reduït dels participants.
- La validació i reserva dels codis de tres lletres.
- La vinculació entre usuaris i participants.
- La creació d'invitacions per part de l'administrador.
- L'activació de comptes mitjançant invitació.
- La configuració i verificació del segon factor TOTP.
- La generació dels codis de recuperació.
- L'inici de sessió complet d'un participant nou i la identificació del seu codi i rol.

Aquesta fase no inclou encara la gestió completa dels comptes des d'una interfície administrativa ni la recuperació de contrasenya o del segon factor.
