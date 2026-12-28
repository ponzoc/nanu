# NANU — Documentació de la fase 03: accés privat i actualització de dades públiques

## Objectiu

Incorporar al frontend de NANU l'accés privat amb autenticació de doble factor, mantenint accessibles les seccions públiques sense iniciar sessió, i actualitzar periòdicament les dades públiques sense haver de recarregar tota la pàgina.

## Canvis implementats

### 1. Integració de l'autenticació al frontend

S'ha incorporat el mòdul `src/auth.ts`, que centralitza la comunicació amb l'API de Cloudflare Worker:

- URL de l'API: `https://nanu-api.ponzoc.workers.dev`.
- Inici de sessió amb correu electrònic i contrasenya mitjançant `POST /auth/login`.
- Verificació del segon factor TOTP mitjançant `POST /auth/totp/verify`.
- Validació de la sessió mitjançant `GET /auth/session`.
- Tancament de sessió mitjançant `POST /auth/logout`.
- Gestió dels errors d'autenticació i de les sessions caducades o no vàlides.

El token de sessió es desa a `sessionStorage`, no a `localStorage`. Això permet conservar la sessió en actualitzar la pàgina dins de la mateixa pestanya, mentre que habitualment s'elimina en tancar-la.

La sessió es torna a validar en carregar l'aplicació, periòdicament cada cinc minuts i quan la pestanya torna a estar visible. La durada màxima de la sessió al servidor continua sent de 12 hores.

### 2. Pantalla d'accés privat

S'ha creat el component `src/components/AccesPrivat.tsx`, amb els passos següents:

1. Formulari de correu electrònic i contrasenya.
2. Formulari per introduir el codi TOTP.
3. Visualització de l'estat d'autenticació i de l'àrea privada quan l'accés és correcte.

En aquesta fase, l'àrea privada és encara una pantalla provisional. Mostra la identitat autenticada i informa que les funcions dels participants i les eines de l'administrador s'incorporaran en una etapa posterior.

### 3. Integració a l'aplicació principal

S'ha actualitzat `src/App.tsx` per integrar el flux d'autenticació i mantenir les seccions públiques accessibles sense iniciar sessió.

La capçalera permet identificar si hi ha una sessió activa i accedir a l'àrea privada. Després de tancar la sessió, el correu deixa d'aparèixer i l'accés privat torna a demanar les credencials.

### 4. Actualització automàtica de les dades públiques

Les dades públiques dels fitxers següents es consulten automàticament cada 30 segons:

- `jornadaEnJoc.json`
- `resultats.json`
- `ranquing.json`

L'actualització no requereix recarregar tota la pàgina, es pausa quan la pestanya no és visible i es reprèn quan torna a estar-ho. També evita iniciar una nova consulta si ja n'hi ha una en curs, manté les dades anteriors si una consulta periòdica falla i mostra l'hora de la darrera actualització.

Aquest mecanisme és independent de l'estat d'autenticació.

### 5. Estils

S'han afegit a `src/styles.css` els estils necessaris per als formularis d'accés, l'àrea privada i els nous elements de la interfície, mantenint els estils existents.

## Decisions tècniques i de seguretat

- El frontend continua allotjat a GitHub Pages.
- L'autenticació continua gestionada pel Cloudflare Worker `nanu-api`.
- No s'han hagut de modificar el Worker, la base de dades D1 ni els secrets de Cloudflare en aquesta fase.
- El token de sessió s'emmagatzema a `sessionStorage`.
- `sessionStorage` és accessible des del JavaScript del mateix origen. Per tant, una vulnerabilitat XSS podria exposar el token. Cal mantenir una política estricta de seguretat del frontend i no emmagatzemar-hi contrasenyes, codis TOTP ni codis de recuperació.

## Proves realitzades

Des del navegador Firefox, a l'aplicació publicada a GitHub Pages, s'han verificat correctament els punts següents:

| Prova | Resultat |
|---|---|
| Accés a les seccions públiques sense identificar-se | Correcte |
| Inici de sessió amb correu i contrasenya | Correcte |
| Verificació del segon factor TOTP | Correcte |
| Accés a l'àrea privada després de l'autenticació | Correcte |
| Persistència de la sessió en actualitzar la pàgina amb F5 | Correcte |
| Actualització automàtica de l'hora cada 30 segons | Correcte |
| Tancament de sessió | Correcte |
| Retorn a la petició de credencials després de tancar sessió | Correcte |

En actualitzar la pàgina amb F5, l'aplicació mostra inicialment les seccions públiques, però conserva la sessió a la mateixa pestanya. El correu de l'usuari continua visible a la capçalera i, en tornar a prémer «Accés privat», s'hi pot entrar sense tornar a introduir les credencials.

En tancar la sessió, el correu deixa d'aparèixer a la capçalera i el següent accés privat torna a requerir correu electrònic i contrasenya, seguits del codi TOTP.

## Estat de la fase

**Fase 03 completada i provada.**

La interfície pública continua funcionant, l'autenticació de doble factor està integrada al frontend, la sessió es conserva correctament en la mateixa pestanya i les dades públiques s'actualitzen automàticament.

## Tasques pendents per a etapes posteriors

- Incorporar les funcions pròpies de cada participant.
- Permetre consultar i modificar la combinació pròpia.
- Incorporar les eines de gestió de l'administrador.
- Desenvolupar la gestió de participants i invitacions des de la interfície web.
