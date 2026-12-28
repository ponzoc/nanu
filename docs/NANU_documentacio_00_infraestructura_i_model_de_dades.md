# NANU --- Documentació del projecte

## Document 00 --- Infraestructura inicial i model de dades

-   **Projecte:** Intranet privada del club NANU
-   **Versió del document:** 1.0
-   **Data:** 15 de desembre de 2026
-   **Estat:** Etapes inicials completades
-   **Idioma del projecte:** Català

------------------------------------------------------------------------

## 1. Objectiu

Aquest document recull la infraestructura inicial creada per a la
intranet privada de NANU i les primeres decisions de disseny de la base
de dades.

La documentació s'actualitzarà mitjançant **un fitxer nou per cada etapa
completada**, mantenint un historial dels passos del projecte. Els
documents es redactaran en català i en format Markdown (`.md`), adequat
per incorporar-lo al repositori GitHub.

## 2. Arquitectura inicial

S'ha preparat una arquitectura basada en serveis de Cloudflare i GitHub:

  -----------------------------------------------------------------------
  Component               Nom / servei            Funció
  ----------------------- ----------------------- -----------------------
  Repositori de codi      GitHub                  Emmagatzematge i
                                                  control de versions del
                                                  projecte

  Allotjament del         GitHub Pages            Publicació de la
  frontend                                        interfície estàtica

  Backend                 Cloudflare Workers      API i lògica del
                                                  servidor

  Base de dades           Cloudflare D1           Emmagatzematge de dades
                                                  relacionals

  Binding D1 del Worker   `NANU_DB`               Accés del Worker a la
                                                  base de dades
  -----------------------------------------------------------------------

### 2.1. Recursos creats

-   Worker de Cloudflare: `nanu-api`.
-   Base de dades D1: `d1-nanu`.
-   Binding configurat al Worker: `NANU_DB`, associat a `d1-nanu`.

**Nota:** el nom del binding és `NANU_DB` perquè ha de ser un
identificador vàlid de JavaScript. El nom de la base de dades continua
sent `d1-nanu`.

### 2.2. Comprovacions realitzades

S'han verificat satisfactòriament:

1.  La resposta de salut del Worker (`/health`).
2.  La connexió del Worker amb D1 (`/health/db`), que ha retornat
    `database: connected`.
3.  L'execució de consultes SQL des de la consola de D1.

Durant una prova inicial, la funció SQLite `sqlite_version()` ha
retornat un error d'autorització a D1. La comprovació s'ha substituït
per una consulta simple amb valors literals, que ha funcionat
correctament. Aquest error no va indicar una fallada de la base de
dades.

## 3. Criteris de disseny

-   Els noms de les taules i dels camps de l'aplicació s'escriuen en
    català.
-   Les dades dels socis es mantenen separades de les credencials i
    comptes d'accés.
-   Els identificadors interns són numèrics quan escau.
-   Els estats es restringeixen mitjançant `CHECK` quan s'han definit
    valors tancats.
-   Les dades d'autenticació sensibles es dissenyaran en una etapa
    específica; no s'han introduït credencials reals.
-   No s'han d'emmagatzemar dades personals reals en proves de
    connectivitat.

## 4. Taules creades

### 4.1. Taula `socis`

Emmagatzema les dades bàsiques dels membres del club.

  -----------------------------------------------------------------------
  Camp                    Tipus                   Regles
  ----------------------- ----------------------- -----------------------
  `id`                    INTEGER                 Clau primària
                                                  autoincremental

  `nom`                   TEXT                    Obligatori

  `cognoms`               TEXT                    Obligatori

  `correu_electronic`     TEXT                    Opcional

  `telefon`               TEXT                    Opcional

  `estat`                 TEXT                    Obligatori; `actiu`,
                                                  `inactiu` o `baixa`;
                                                  valor inicial `actiu`

  `data_creacio`          TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`

  `data_actualitzacio`    TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`
  -----------------------------------------------------------------------

Índexs creats: - `idx_socis_cognoms` sobre (`cognoms`, `nom`). -
`idx_socis_correu` sobre (`correu_electronic`).

L'índex de correu no imposa unicitat.

### 4.2. Taula `usuaris`

Emmagatzema els comptes que permeten accedir a la intranet.
L'identificador d'accés és una adreça de correu electrònic.

  -----------------------------------------------------------------------
  Camp                    Tipus                   Regles
  ----------------------- ----------------------- -----------------------
  `id`                    INTEGER                 Clau primària
                                                  autoincremental

  `soci_id`               INTEGER                 Opcional, únic; clau
                                                  forana cap a
                                                  `socis(id)`

  `correu_electronic`     TEXT                    Obligatori, únic i
                                                  comparació sense
                                                  distinció entre
                                                  majúscules i minúscules
                                                  (`COLLATE NOCASE`)

  `correu_verificat`      INTEGER                 Obligatori; `0` o `1`;
                                                  valor inicial `0`

  `estat`                 TEXT                    Obligatori; `pendent`,
                                                  `actiu`, `bloquejat` o
                                                  `desactivat`; valor
                                                  inicial `pendent`

  `data_creacio`          TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`

  `data_actualitzacio`    TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`
  -----------------------------------------------------------------------

La relació amb `socis` utilitza `ON DELETE RESTRICT`. Un compte pot
existir sense estar associat a un soci (`soci_id` nul), per exemple per
a un administrador que no sigui soci.

### 4.3. Taula `rols`

Emmagatzema els rols disponibles.

  -----------------------------------------------------------------------
  Camp                    Tipus                   Regles
  ----------------------- ----------------------- -----------------------
  `id`                    INTEGER                 Clau primària
                                                  autoincremental

  `nom`                   TEXT                    Obligatori i únic

  `descripcio`            TEXT                    Opcional

  `data_creacio`          TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`
  -----------------------------------------------------------------------

Rols inicials inserits: - `administrador`: gestió i administració de la
intranet. - `soci`: accés a les funcionalitats dels socis.

### 4.4. Taula `usuaris_rols`

Relaciona els comptes amb els rols en una relació de molts a molts.

  -----------------------------------------------------------------------
  Camp                    Tipus                   Regles
  ----------------------- ----------------------- -----------------------
  `usuari_id`             INTEGER                 Obligatori; clau forana
                                                  cap a `usuaris(id)`

  `rol_id`                INTEGER                 Obligatori; clau forana
                                                  cap a `rols(id)`

  `data_assignacio`       TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`
  -----------------------------------------------------------------------

La clau primària composta és (`usuari_id`, `rol_id`). Les relacions amb
usuaris utilitzen `ON DELETE CASCADE` i les relacions amb rols utilitzen
`ON DELETE RESTRICT`.

### 4.5. Taula `sessions`

Emmagatzema les sessions d'accés dels usuaris.

  -----------------------------------------------------------------------
  Camp                    Tipus                   Regles
  ----------------------- ----------------------- -----------------------
  `token_hash`            TEXT                    Clau primària; s'hi
                                                  preveu desar el hash
                                                  del token, no el token
                                                  original

  `usuari_id`             INTEGER                 Obligatori; clau forana
                                                  cap a `usuaris(id)`

  `data_creacio`          TEXT                    Obligatori; valor
                                                  inicial
                                                  `CURRENT_TIMESTAMP`

  `data_expiracio`        TEXT                    Obligatori

  `data_revocacio`        TEXT                    Opcional
  -----------------------------------------------------------------------

Índexs creats: - `idx_sessions_usuari` sobre `usuari_id`. -
`idx_sessions_expiracio` sobre `data_expiracio`.

La relació amb `usuaris` utilitza `ON DELETE CASCADE`.

**Important:** la taula està creada, però encara no s'ha implementat el
codi que genera, calcula, desa, valida o revoca sessions. Tampoc no
s'han creat sessions reals.

## 5. Decisions d'autenticació pendents d'implementació

S'ha acordat com a orientació:

-   L'usuari s'identificarà amb el seu correu electrònic.
-   Es vol implementar autenticació multifactor (MFA).
-   Es valorarà oferir TOTP i passkeys mitjançant WebAuthn.
-   Els tokens de sessió es generaran al servidor i a la base de dades
    només se'n desarà el hash.
-   La cookie de sessió haurà de tenir atributs de seguretat adequats,
    com `HttpOnly`, `Secure` i una política `SameSite` compatible amb
    l'arquitectura final.
-   Les sessions hauran de poder caducar i revocar-se.

S'havien proposat com a valors inicials una durada màxima de set dies i
un límit d'inactivitat de dotze hores. **Aquests valors són una proposta
pendent de confirmar i implementar**, no una configuració activa.

Encara no s'han creat taules de credencials WebAuthn, secrets TOTP,
codis de recuperació, invitacions ni registres d'auditoria.

## 6. Estat actual del projecte

  Element                                 Estat
  --------------------------------------- ---------------------
  Repositori GitHub                       Creat
  GitHub Pages                            Configurat
  Compte Cloudflare                       Creat
  Worker `nanu-api`                       Creat
  Base de dades `d1-nanu`                 Creada
  Binding `NANU_DB`                       Configurat i provat
  Taula `socis`                           Creada
  Taula `usuaris`                         Creada
  Taula `rols`                            Creada
  Taula `usuaris_rols`                    Creada
  Taula `sessions`                        Creada
  Implementació efectiva d'autenticació   Pendent
  MFA (TOTP / WebAuthn)                   Pendent
  Gestió efectiva de sessions i cookies   Pendent

## 7. Properes etapes previstes

1.  Dissenyar i implementar l'autenticació multifactor.
2.  Crear les estructures necessàries per a TOTP i passkeys/WebAuthn.
3.  Implementar la creació, validació, caducitat i revocació de
    sessions.
4.  Implementar el flux d'invitació i activació de comptes.
5.  Aplicar l'autorització basada en rols a les operacions de l'API.
6.  Desenvolupar la interfície de la intranet i connectar-la amb l'API.

Les etapes es completaran i documentaran progressivament. Cada document
nou descriurà només els canvis realitzats i les decisions confirmades en
aquella etapa.

------------------------------------------------------------------------

**Fi del document 00.**
