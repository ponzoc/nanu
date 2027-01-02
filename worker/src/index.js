const encoder = new TextEncoder();
const decoder = new TextDecoder();
const ITERACIONS_PBKDF2 = 30000;
const LONGITUD_SAL = 16;
const LONGITUD_HASH = 32;

async function derivarHashContrasenya(contrasenya, sal, iteracions) {
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(contrasenya),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: sal,
      iterations: iteracions,
      hash: "SHA-256"
    },
    material,
    LONGITUD_HASH * 8
  );

  return new Uint8Array(bits);
}

async function obtenirClauPepper(env) {
  if (
    typeof env.PASSWORD_PEPPER !== "string" ||
    !/^[0-9a-fA-F]{64}$/.test(env.PASSWORD_PEPPER)
  ) {
    throw new Error("PASSWORD_PEPPER no està configurat correctament.");
  }

  const pepperBytes = hexToBytes(env.PASSWORD_PEPPER);

  return await crypto.subtle.importKey(
    "raw",
    pepperBytes,
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );
}

async function aplicarPepper(hashPBKDF2, env) {
  const clau = await obtenirClauPepper(env);

  const resultat = await crypto.subtle.sign(
    "HMAC",
    clau,
    hashPBKDF2
  );

  return new Uint8Array(resultat);
}

async function crearCredencial(contrasenya, env) {
  if (typeof contrasenya !== "string" || contrasenya.length < 12) {
    throw new Error("La contrasenya no compleix els requisits mínims.");
  }

  const sal = crypto.getRandomValues(
    new Uint8Array(LONGITUD_SAL)
  );

  const hashPBKDF2 = await derivarHashContrasenya(
    contrasenya,
    sal,
    ITERACIONS_PBKDF2
  );

  const hashFinal = await aplicarPepper(hashPBKDF2, env);

  return {
    contrasenya_hash: bytesToHex(hashFinal),
    sal: bytesToHex(sal),
    algoritme_hash: "PBKDF2-HMAC-SHA256",
    iteracions: ITERACIONS_PBKDF2,
    versio: 1
  };
}

function compararBytesConstantTime(a, b) {
  if (a.length !== b.length) {
    return false;
  }

  let diferencia = 0;

  for (let i = 0; i < a.length; i++) {
    diferencia |= a[i] ^ b[i];
  }

  return diferencia === 0;
}

async function verificarContrasenya(contrasenya, credencial, env) {
  if (
    typeof contrasenya !== "string" ||
    !credencial ||
    credencial.algoritme_hash !== "PBKDF2-HMAC-SHA256" ||
    Number(credencial.versio) !== 1
  ) {
    return false;
  }

  const iteracions = Number(credencial.iteracions);

    if (
    !Number.isInteger(iteracions) ||
    iteracions !== ITERACIONS_PBKDF2
  ) {
    return false;
  }

  try {
    const sal = hexToBytesLong(credencial.sal);
    const hashEmmagatzemat = hexToBytesLong(
      credencial.contrasenya_hash
    );

    if (
      sal.length !== LONGITUD_SAL ||
      hashEmmagatzemat.length !== LONGITUD_HASH
    ) {
      return false;
    }

    const hashPBKDF2 = await derivarHashContrasenya(
      contrasenya,
      sal,
      iteracions
    );

    const hashCalculat = await aplicarPepper(hashPBKDF2, env);

    return compararBytesConstantTime(
      hashCalculat,
      hashEmmagatzemat
    );
  } catch {
    return false;
  }
}

// Converteix una clau hexadecimal en bytes.
function hexToBytes(hex) {
  if (
    typeof hex !== "string" ||
    !/^[0-9a-f]{64}$/i.test(hex)
  ) {
    throw new Error("Clau criptogràfica no vàlida");
  }

  const bytes = new Uint8Array(32);

  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }

  return bytes;
}

// Codificació hexadecimal.
function bytesToHex(bytes) {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

// Importa la clau AES.
async function obtenirClauAES(env) {
  const rawKey = hexToBytes(env.TOTP_ENCRYPTION_KEY);

  return crypto.subtle.importKey(
    "raw",
    rawKey,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

// Xifra un secret TOTP.
async function xifrarSecretTOTP(secret, env) {
  const key = await obtenirClauAES(env);

  const iv = crypto.getRandomValues(
    new Uint8Array(12)
  );

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(secret)
  );

  return {
    secret_xifrat: bytesToHex(
      new Uint8Array(encrypted)
    ),
    vector_inicialitzacio: bytesToHex(iv)
  };
}

// Desxifra un secret TOTP.
async function desxifrarSecretTOTP(
  secretXifrat,
  vectorInicialitzacio,
  env
) {
  const key = await obtenirClauAES(env);

  const encrypted = hexToBytesLong(secretXifrat);
  const iv = hexToBytesLong(vectorInicialitzacio);

  if (iv.length !== 12) {
    throw new Error("Vector d'inicialització no vàlid");
  }

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    encrypted
  );

  return decoder.decode(decrypted);
}

// Conversió hexadecimal de longitud variable.
function hexToBytesLong(hex) {
  if (
    typeof hex !== "string" ||
    hex.length === 0 ||
    hex.length % 2 !== 0 ||
    !/^[0-9a-f]+$/i.test(hex)
  ) {
    throw new Error("Dades hexadecimal no vàlides");
  }

  const bytes = new Uint8Array(hex.length / 2);

  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }

  return bytes;
}

// Importa la clau HMAC de recuperació.
async function obtenirClauHMAC(env) {
  return crypto.subtle.importKey(
    "raw",
    hexToBytes(env.RECOVERY_HMAC_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

// Calcula el hash HMAC d'un codi de recuperació.
async function calcularHashRecuperacio(codi, usuariId, env) {
  const key = await obtenirClauHMAC(env);

  const missatge =
    `NANU-RECOVERY-v1:${usuariId}:${codi}`;

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(missatge)
  );

  return bytesToHex(new Uint8Array(signature));
}


// Descoderifica Base32.
function base32ToBytes(base32) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = base32.replace(/=+$/g, "").toUpperCase();

  let buffer = 0;
  let bits = 0;
  const output = [];

  for (const char of clean) {
    const value = alphabet.indexOf(char);

    if (value === -1) {
      throw new Error("Secret Base32 no vàlid");
    }

    buffer = (buffer << 5) | value;
    bits += 5;

    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >> bits) & 255);
    }
  }

  return new Uint8Array(output);
}

// Genera un codi TOTP segons RFC 6238.
async function generarTOTP(
  secretBase32,
  timestampMs = Date.now()
) {
  const secret = base32ToBytes(secretBase32);

  const counter = BigInt(
    Math.floor(timestampMs / 1000 / 30)
  );

  const message = new Uint8Array(8);
  new DataView(message.buffer).setBigUint64(
    0,
    counter,
    false
  );

  const key = await crypto.subtle.importKey(
    "raw",
    secret,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, message)
  );

  const offset = signature[signature.length - 1] & 0x0f;

  const binary =
    ((signature[offset] & 0x7f) << 24) |
    (signature[offset + 1] << 16) |
    (signature[offset + 2] << 8) |
    signature[offset + 3];

  return String(binary % 1000000).padStart(6, "0");
}

// Comprovacions criptogràfiques internes.
async function comprovarCriptografia(env) {
  const resultat = {
    clau_aes: false,
    xifratge_aes: false,
    clau_hmac: false,
    totp_rfc6238: false
  };

  try {
    const prova = "prova-interna-NANU";

    const xifrat = await xifrarSecretTOTP(prova, env);

    const desxifrat = await desxifrarSecretTOTP(
      xifrat.secret_xifrat,
      xifrat.vector_inicialitzacio,
      env
    );

    resultat.clau_aes = true;
    resultat.xifratge_aes = desxifrat === prova;
  } catch {
    resultat.clau_aes = false;
    resultat.xifratge_aes = false;
  }

  try {
    const key = await obtenirClauHMAC(env);

    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode("prova-interna-NANU")
    );

    resultat.clau_hmac = signature.byteLength === 32;
  } catch {
    resultat.clau_hmac = false;
  }

  try {
    // Vector oficial de prova RFC 6238:
    // 12345678901234567890 a l'instant 59 segons.
    const secretProva = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    const codi = await generarTOTP(secretProva, 59000);

    resultat.totp_rfc6238 = codi === "287082";
  } catch {
    resultat.totp_rfc6238 = false;
  }

  return resultat;
}



// --- Autenticació NANU: sessions en memòria al navegador ---
const ORIGEN_PERMES_PER_DEFECTE = "https://ponzoc.github.io";
const DURADA_REPTE_MS = 5 * 60 * 1000;
const DURADA_SESSIO_MS = 12 * 60 * 60 * 1000;
const FINESTRA_LIMIT_MS = 15 * 60 * 1000;

function respostaJSON(dades, status = 200, capçaleres = {}) {
  return Response.json(dades, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Pragma": "no-cache",
      ...capçaleres
    }
  });
}

function capçaleresCORS(origin, origenPermes) {
  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-NANU-Bootstrap-Key",
    "Access-Control-Max-Age": "86400"
  };
  if (origin === origenPermes) {
    headers["Access-Control-Allow-Origin"] = origenPermes;
  }
  return headers;
}

function tokenAleatori() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return bytesToHex(new Uint8Array(digest));
}

async function clauLimitHMAC(valor, env) {
  const key = await obtenirClauHMAC(env);
  const signatura = await crypto.subtle.sign(
    "HMAC", key, encoder.encode(`NANU-LOGIN-LIMIT-v1:${valor}`)
  );
  return bytesToHex(new Uint8Array(signatura));
}

async function registrarIntentLogin(env, clau, limit) {
  const ara = Date.now();
  await env.NANU_DB.prepare(`
    INSERT INTO intents_login (clau_hash, intents, finestra_inici_ms, bloqueig_fins_ms)
    VALUES (?, 1, ?, NULL)
    ON CONFLICT(clau_hash) DO UPDATE SET
      intents = CASE
        WHEN ? - intents_login.finestra_inici_ms >= ?
          OR (intents_login.bloqueig_fins_ms IS NOT NULL AND ? >= intents_login.bloqueig_fins_ms)
        THEN 1 ELSE intents_login.intents + 1 END,
      finestra_inici_ms = CASE
        WHEN ? - intents_login.finestra_inici_ms >= ?
          OR (intents_login.bloqueig_fins_ms IS NOT NULL AND ? >= intents_login.bloqueig_fins_ms)
        THEN ? ELSE intents_login.finestra_inici_ms END,
      bloqueig_fins_ms = CASE
        WHEN ? - intents_login.finestra_inici_ms >= ?
          OR (intents_login.bloqueig_fins_ms IS NOT NULL AND ? >= intents_login.bloqueig_fins_ms)
        THEN NULL
        WHEN intents_login.bloqueig_fins_ms IS NULL AND intents_login.intents + 1 >= ?
        THEN ? + ?
        ELSE intents_login.bloqueig_fins_ms END
  `).bind(
    clau, ara,
    ara, FINESTRA_LIMIT_MS, ara,
    ara, FINESTRA_LIMIT_MS, ara, ara,
    ara, FINESTRA_LIMIT_MS, ara, limit, ara, FINESTRA_LIMIT_MS
  ).run();

  const fila = await env.NANU_DB.prepare(
    "SELECT intents, bloqueig_fins_ms FROM intents_login WHERE clau_hash = ?"
  ).bind(clau).first();

  return Boolean(fila && (
    Number(fila.intents) >= limit ||
    (fila.bloqueig_fins_ms !== null && Number(fila.bloqueig_fins_ms) > ara)
  ));
}

async function limitBloqueigActiu(env, clau) {
  const fila = await env.NANU_DB.prepare(
    "SELECT bloqueig_fins_ms FROM intents_login WHERE clau_hash = ?"
  ).bind(clau).first();
  return Boolean(fila && fila.bloqueig_fins_ms !== null && Number(fila.bloqueig_fins_ms) > Date.now());
}

async function netejarLimitsLogin(env, claus) {
  for (const clau of claus) {
    await env.NANU_DB.prepare(
      "DELETE FROM intents_login WHERE clau_hash = ?"
    ).bind(clau).run();
  }
}

async function llegirCosJSONLimitat(request, midaMaxima = 4096) {
  const midaDeclarada = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(midaDeclarada) && midaDeclarada > midaMaxima) {
    throw new Error("COS_MASSA_GRAN");
  }

  const reader = request.body?.getReader();
  if (!reader) throw new Error("COS_BUIT");

  const fragments = [];
  let midaTotal = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      midaTotal += value.byteLength;
      if (midaTotal > midaMaxima) {
        await reader.cancel();
        throw new Error("COS_MASSA_GRAN");
      }
      fragments.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(midaTotal);
  let offset = 0;
  for (const fragment of fragments) {
    bytes.set(fragment, offset);
    offset += fragment.byteLength;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

function obtenirBearer(request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer ([A-Za-z0-9_-]{40,60})$/);
  return match ? match[1] : null;
}

async function verificarTOTP(secret, codi, darrerPas) {
  if (typeof codi !== "string" || !/^\d{6}$/.test(codi)) return null;
  const pasActual = Math.floor(Date.now() / 30000);
  for (const desfasament of [-1, 0, 1]) {
    const pas = pasActual + desfasament;
    if (pas < 0 || (darrerPas !== null && darrerPas !== undefined && pas <= Number(darrerPas))) continue;
    const esperat = await generarTOTP(secret, pas * 30000);
    if (compararBytesConstantTime(encoder.encode(esperat), encoder.encode(codi))) {
      return pas;
    }
  }
  return null;
}

async function obtenirSessio(request, env) {
  const token = obtenirBearer(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const fila = await env.NANU_DB.prepare(`
    SELECT s.usuari_id, u.correu_electronic, u.estat, u.correu_verificat
    FROM sessions s
    JOIN usuaris u ON u.id = s.usuari_id
    WHERE s.token_hash = ?
      AND s.data_revocacio IS NULL
      AND datetime(s.data_expiracio) > CURRENT_TIMESTAMP
      AND u.estat = 'actiu'
      AND u.correu_verificat = 1
    LIMIT 1
  `).bind(tokenHash).first();
  return fila || null;
}

async function gestionarLogin(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return respostaJSON({ error: "Content-Type no vàlid" }, 415);
  }
  let cos;
  try {
    cos = await llegirCosJSONLimitat(request, 4096);
  } catch (error) {
    if (error?.message === "COS_MASSA_GRAN") {
      return respostaJSON({ error: "Sol·licitud massa gran" }, 413);
    }
    return respostaJSON({ error: "Sol·licitud no vàlida" }, 400);
  }
  const correu = typeof cos?.correu_electronic === "string" ? cos.correu_electronic.trim().toLowerCase() : "";
  const contrasenya = typeof cos?.contrasenya === "string" ? cos.contrasenya : "";
  if (correu.length < 5 || correu.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correu) || contrasenya.length < 1 || contrasenya.length > 256) {
    return respostaJSON({ error: "Credencials incorrectes" }, 401);
  }

  const ip = request.headers.get("CF-Connecting-IP") || "ip-no-disponible";
  const clauCorreu = await clauLimitHMAC(`email:${correu}`, env);
  const clauIP = await clauLimitHMAC(`ip:${ip}`, env);
  const bloqueigCorreu = await registrarIntentLogin(env, clauCorreu, 5);
  const bloqueigIP = await registrarIntentLogin(env, clauIP, 30);
  if (bloqueigCorreu || bloqueigIP) {
    return respostaJSON({ error: "No s'ha pogut iniciar la sessió. Torna-ho a provar més tard." }, 429, { "Retry-After": "900" });
  }

  const usuari = await env.NANU_DB.prepare(`
    SELECT u.id, u.estat, u.correu_verificat,
           c.contrasenya_hash, c.sal, c.algoritme_hash, c.iteracions, c.versio
    FROM usuaris u
    LEFT JOIN credencials c ON c.usuari_id = u.id
    WHERE u.correu_electronic = ? COLLATE NOCASE
    LIMIT 1
  `).bind(correu).first();

  let contrasenyaCorrecta = false;
  if (usuari?.contrasenya_hash) {
    contrasenyaCorrecta = await verificarContrasenya(contrasenya, usuari, env);
  } else {
    // Derivació fictícia per reduir diferències temporals si el compte no existeix.
    const salFicticia = new Uint8Array(16);
    const hashFictici = await derivarHashContrasenya(contrasenya, salFicticia, ITERACIONS_PBKDF2);
    await aplicarPepper(hashFictici, env);
  }

  if (!usuari || !contrasenyaCorrecta || usuari.estat !== "actiu" || Number(usuari.correu_verificat) !== 1) {
    return respostaJSON({ error: "Credencials incorrectes" }, 401);
  }

  const segonFactor = await env.NANU_DB.prepare(`
    SELECT estat FROM autenticacio_totp WHERE usuari_id = ? LIMIT 1
  `).bind(usuari.id).first();
  if (!segonFactor || segonFactor.estat !== "actiu") {
    return respostaJSON({ error: "El segon factor no està activat per aquest compte. Cal completar-ne l'alta." }, 403);
  }

  const repte = tokenAleatori();
  const repteHash = await sha256Hex(repte);
  const expiracio = new Date(Date.now() + DURADA_REPTE_MS).toISOString();
  await env.NANU_DB.prepare(`
    INSERT INTO reptes_autenticacio (token_hash, usuari_id, intents, data_expiracio)
    VALUES (?, ?, 0, ?)
  `).bind(repteHash, usuari.id, expiracio).run();

  await netejarLimitsLogin(env, [clauCorreu, clauIP]);
  return respostaJSON({ requereix_totp: true, challenge_token: repte, expires_in: 300 });
}

async function gestionarVerificacioTOTP(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return respostaJSON({ error: "Content-Type no vàlid" }, 415);
  }
  let cos;
  try {
    cos = await llegirCosJSONLimitat(request, 4096);
  } catch (error) {
    if (error?.message === "COS_MASSA_GRAN") {
      return respostaJSON({ error: "Sol·licitud massa gran" }, 413);
    }
    return respostaJSON({ error: "Sol·licitud no vàlida" }, 400);
  }
  const repte = typeof cos?.challenge_token === "string" ? cos.challenge_token : "";
  const codi = typeof cos?.codi === "string" ? cos.codi : "";
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(repte) || !/^\d{6}$/.test(codi)) {
    return respostaJSON({ error: "Repte o codi no vàlid" }, 401);
  }

  const repteHash = await sha256Hex(repte);
  const fila = await env.NANU_DB.prepare(`
    SELECT r.usuari_id, r.intents, t.secret_xifrat, t.vector_inicialitzacio,
           t.darrer_pas_validat, t.estat AS estat_totp
    FROM reptes_autenticacio r
    JOIN autenticacio_totp t ON t.usuari_id = r.usuari_id
    JOIN usuaris u ON u.id = r.usuari_id
    WHERE r.token_hash = ? AND datetime(r.data_expiracio) > CURRENT_TIMESTAMP
      AND r.intents < 5 AND t.estat = 'actiu'
      AND u.estat = 'actiu' AND u.correu_verificat = 1
    LIMIT 1
  `).bind(repteHash).first();
  if (!fila) return respostaJSON({ error: "Repte caducat o no vàlid" }, 401);

  const clauLimitTOTP = await clauLimitHMAC(`totp:${fila.usuari_id}`, env);
  if (await limitBloqueigActiu(env, clauLimitTOTP)) {
    return respostaJSON({ error: "Massa intents. Torna-ho a provar més tard." }, 429, { "Retry-After": "900" });
  }

  let secret;
  let pasValidat = null;
  try {
    secret = await desxifrarSecretTOTP(fila.secret_xifrat, fila.vector_inicialitzacio, env);
    pasValidat = await verificarTOTP(secret, codi, fila.darrer_pas_validat);
  } catch {
    return respostaJSON({ error: "No s'ha pogut validar el segon factor" }, 500);
  }

  if (pasValidat === null) {
    await env.NANU_DB.prepare(`
      UPDATE reptes_autenticacio SET intents = intents + 1
      WHERE token_hash = ? AND intents < 5
    `).bind(repteHash).run();
    await registrarIntentLogin(env, clauLimitTOTP, 5);
    return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  }

  // Consumim el repte amb una actualització condicional: només una
  // petició concurrent pot obtenir el dret de crear la sessió.
  const consumRepte = await env.NANU_DB.prepare(`
    UPDATE reptes_autenticacio SET intents = 5
    WHERE token_hash = ? AND intents < 5
      AND datetime(data_expiracio) > CURRENT_TIMESTAMP
  `).bind(repteHash).run();
  if (!consumRepte.meta || consumRepte.meta.changes !== 1) {
    return respostaJSON({ error: "Repte caducat, ja utilitzat o no vàlid" }, 401);
  }

  // També impedim reutilitzar el mateix pas TOTP en altres reptes.
  const actualitzacio = await env.NANU_DB.prepare(`
    UPDATE autenticacio_totp SET darrer_pas_validat = ?
    WHERE usuari_id = ? AND estat = 'actiu'
      AND (darrer_pas_validat IS NULL OR darrer_pas_validat < ?)
  `).bind(pasValidat, fila.usuari_id, pasValidat).run();
  if (!actualitzacio.meta || actualitzacio.meta.changes !== 1) {
    return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  }
  await netejarLimitsLogin(env, [clauLimitTOTP]);

  const tokenSessio = tokenAleatori();
  const tokenSessioHash = await sha256Hex(tokenSessio);
  const expiracio = new Date(Date.now() + DURADA_SESSIO_MS).toISOString();
  await env.NANU_DB.prepare(`
    INSERT INTO sessions (token_hash, usuari_id, data_expiracio)
    VALUES (?, ?, ?)
  `).bind(tokenSessioHash, fila.usuari_id, expiracio).run();
  await env.NANU_DB.prepare("DELETE FROM reptes_autenticacio WHERE token_hash = ?").bind(repteHash).run();

  return respostaJSON({
    autenticat: true,
    token: tokenSessio,
    token_type: "Bearer",
    expires_at: expiracio,
    expires_in: Math.floor(DURADA_SESSIO_MS / 1000)
  });
}

async function gestionarSessio(request, env) {
  if (request.method !== "GET") return respostaJSON({ error: "Mètode no permès" }, 405);
  const sessio = await obtenirSessio(request, env);
  if (!sessio) return respostaJSON({ autenticat: false }, 401);
  const rols = await env.NANU_DB.prepare(`
    SELECT r.nom FROM usuaris_rols ur
    JOIN rols r ON r.id = ur.rol_id
    WHERE ur.usuari_id = ? ORDER BY r.nom
  `).bind(sessio.usuari_id).all();
  const participant = await env.NANU_DB.prepare(`
    SELECT s.codi
    FROM usuaris u
    LEFT JOIN socis s ON s.id = u.soci_id
    WHERE u.id = ?
    LIMIT 1
  `).bind(sessio.usuari_id).first();
  return respostaJSON({
    autenticat: true,
    usuari: {
      id: sessio.usuari_id,
      correu_electronic: sessio.correu_electronic,
      codi_participant: participant?.codi ?? null,
      rols: (rols.results || []).map(x => x.nom)
    }
  });
}

async function gestionarCanviContrasenya(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const sessio = await obtenirSessio(request, env);
  if (!sessio) return respostaJSON({ error: "No autenticat" }, 401);
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const contrasenya = typeof lectura.cos?.contrasenya === "string" ? lectura.cos.contrasenya : "";
  const codi = typeof lectura.cos?.codi === "string" ? lectura.cos.codi : "";
  if (contrasenya.length < 12 || contrasenya.length > 256 || !/^[0-9]{6}$/.test(codi)) return respostaJSON({ error: "La contrasenya o el codi TOTP no compleixen els requisits" }, 400);
  const limitKey = await clauLimitHMAC('password-change:' + sessio.usuari_id, env);
  if (await registrarIntentLogin(env, limitKey, 5)) return respostaJSON({ error: "S'han superat els intents. Torna-ho a provar més tard." }, 429, { "Retry-After": "900" });
  const fila = await env.NANU_DB.prepare("SELECT secret_xifrat, vector_inicialitzacio, darrer_pas_validat, estat FROM autenticacio_totp WHERE usuari_id = ? LIMIT 1").bind(sessio.usuari_id).first();
  if (!fila || fila.estat !== 'actiu') return respostaJSON({ error: "El segon factor no està disponible" }, 403);
  let secret;
  let pas;
  try { secret = await desxifrarSecretTOTP(fila.secret_xifrat, fila.vector_inicialitzacio, env); pas = await verificarTOTP(secret, codi, fila.darrer_pas_validat); }
  catch { return respostaJSON({ error: "No s'ha pogut validar el segon factor" }, 500); }
  if (pas === null) return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  let credencial;
  try { credencial = await crearCredencial(contrasenya, env); }
  catch { return respostaJSON({ error: "No s'ha pogut preparar la nova contrasenya" }, 500); }
  try {
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE credencials SET contrasenya_hash = ?, sal = ?, algoritme_hash = ?, iteracions = ?, versio = ?, data_canvi_contrasenya = CURRENT_TIMESTAMP WHERE usuari_id = ?").bind(credencial.contrasenya_hash, credencial.sal, credencial.algoritme_hash, credencial.iteracions, credencial.versio, sessio.usuari_id),
      env.NANU_DB.prepare("UPDATE autenticacio_totp SET darrer_pas_validat = ? WHERE usuari_id = ? AND estat = 'actiu'").bind(pas, sessio.usuari_id),
      env.NANU_DB.prepare("UPDATE sessions SET data_revocacio = CURRENT_TIMESTAMP WHERE usuari_id = ? AND data_revocacio IS NULL").bind(sessio.usuari_id),
      env.NANU_DB.prepare("DELETE FROM reptes_autenticacio WHERE usuari_id = ?").bind(sessio.usuari_id),
      env.NANU_DB.prepare("DELETE FROM intents_login WHERE clau_hash = ?").bind(limitKey)
    ]);
  } catch { return respostaJSON({ error: "No s'ha pogut actualitzar la contrasenya" }, 500); }
  return respostaJSON({ contrasenya_actualitzada: true, sessions_revocades: true });
}

async function gestionarRegeneracioCodisRecuperacio(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const sessio = await obtenirSessio(request, env);
  if (!sessio) return respostaJSON({ error: "No autenticat" }, 401);
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const clauLimit = await clauLimitHMAC(`recovery-codes:${sessio.usuari_id}`, env);
  if (await registrarIntentLogin(env, clauLimit, 5)) return respostaJSON({ error: "Massa intents. Torna-ho a provar més tard." }, 429, { "Retry-After": "900" });
  const codi = typeof lectura.cos?.codi === "string" ? lectura.cos.codi : "";
  if (!/^\d{6}$/.test(codi)) return respostaJSON({ error: "Cal un codi TOTP de sis dígits" }, 400);
  const fila = await env.NANU_DB.prepare("SELECT secret_xifrat, vector_inicialitzacio, darrer_pas_validat FROM autenticacio_totp WHERE usuari_id = ? AND estat = 'actiu' LIMIT 1").bind(sessio.usuari_id).first();
  if (!fila) return respostaJSON({ error: "El segon factor no està disponible" }, 403);
  let pasValidat = null;
  try {
    const secret = await desxifrarSecretTOTP(fila.secret_xifrat, fila.vector_inicialitzacio, env);
    pasValidat = await verificarTOTP(secret, codi, fila.darrer_pas_validat);
  } catch {
    return respostaJSON({ error: "No s'ha pogut validar el segon factor" }, 500);
  }
  if (pasValidat === null) return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  const actualitzacio = await env.NANU_DB.prepare("UPDATE autenticacio_totp SET darrer_pas_validat = ? WHERE usuari_id = ? AND estat = 'actiu' AND (darrer_pas_validat IS NULL OR darrer_pas_validat < ?)").bind(pasValidat, sessio.usuari_id, pasValidat).run();
  if (!actualitzacio.meta || actualitzacio.meta.changes !== 1) return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  await netejarLimitsLogin(env, [clauLimit]);
  const codis = [];
  const operacions = [env.NANU_DB.prepare("DELETE FROM codis_recuperacio WHERE usuari_id = ?").bind(sessio.usuari_id)];
  for (let i = 0; i < 10; i++) {
    const codiRecuperacio = tokenAleatori().slice(0, 12).toUpperCase();
    const hash = await calcularHashRecuperacio(codiRecuperacio, sessio.usuari_id, env);
    codis.push(codiRecuperacio);
    operacions.push(env.NANU_DB.prepare("INSERT INTO codis_recuperacio (usuari_id, codi_hash) VALUES (?, ?)").bind(sessio.usuari_id, hash));
  }
  try {
    await env.NANU_DB.batch(operacions);
  } catch {
    return respostaJSON({ error: "No s'han pogut regenerar els codis de recuperació" }, 500);
  }
  return respostaJSON({
    codis_recuperacio: codis,
    instruccio: "Desa aquests deu codis en un lloc segur. Els codis anteriors han quedat invalidats i aquests només es mostraran una vegada."
  });
}
async function gestionarLogout(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const token = obtenirBearer(request);
  if (token) {
    const tokenHash = await sha256Hex(token);
    await env.NANU_DB.prepare(`
      UPDATE sessions SET data_revocacio = CURRENT_TIMESTAMP
      WHERE token_hash = ? AND data_revocacio IS NULL
    `).bind(tokenHash).run();
  }
  return respostaJSON({ sessio_tancada: true });
}


async function llegirJSON(request, midaMaxima = 4096) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { error: respostaJSON({ error: "Content-Type no vàlid" }, 415) };
  }
  try {
    return { cos: await llegirCosJSONLimitat(request, midaMaxima) };
  } catch (error) {
    if (error?.message === "COS_MASSA_GRAN") {
      return { error: respostaJSON({ error: "Sol·licitud massa gran" }, 413) };
    }
    return { error: respostaJSON({ error: "Sol·licitud no vàlida" }, 400) };
  }
}

function correuValid(correu) {
  return typeof correu === "string" && correu.length >= 5 && correu.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correu);
}

async function crearInvitacio(env, correu, nomRol, creadaPer, horesValides, codiParticipant = null, tipus = "alta", usuariId = null) {
  const rol = await env.NANU_DB.prepare("SELECT id FROM rols WHERE nom = ? LIMIT 1").bind(nomRol).first();
  if (!rol) throw new Error("ROL_NO_TROBAT");
  const codi = tokenAleatori();
  const codiHash = await sha256Hex(codi);
  const expiracio = new Date(Date.now() + horesValides * 60 * 60 * 1000).toISOString();
  const resultat = await env.NANU_DB.prepare("INSERT INTO invitacions (correu_electronic, rol_id, codi_hash, creada_per, data_expiracio, codi_participant, tipus, usuari_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(correu.trim().toLowerCase(), rol.id, codiHash, creadaPer, expiracio, codiParticipant, tipus, usuariId).run();
  return { codi, expiracio, invitacio_id: resultat.meta?.last_row_id ?? null };
}


async function gestionarBootstrap(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const secretConfigurat = env.NANU_BOOTSTRAP_KEY;
  const secretRebut = request.headers.get("X-NANU-Bootstrap-Key") || "";
  if (typeof secretConfigurat !== "string" || !/^[0-9a-fA-F]{64}$/.test(secretConfigurat) ||
      !/^[0-9a-fA-F]{64}$/.test(secretRebut)) {
    return respostaJSON({ error: "Autorització no vàlida" }, 401);
  }
  if (!compararBytesConstantTime(hexToBytes(secretConfigurat), hexToBytes(secretRebut))) {
    return respostaJSON({ error: "Autorització no vàlida" }, 401);
  }

  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const correu = typeof lectura.cos?.correu_electronic === "string"
    ? lectura.cos.correu_electronic.trim().toLowerCase() : "";
  if (!correuValid(correu)) return respostaJSON({ error: "Adreça electrònica no vàlida" }, 400);

  const administrador = await env.NANU_DB.prepare(`
    SELECT u.id FROM usuaris u
    JOIN usuaris_rols ur ON ur.usuari_id = u.id
    JOIN rols r ON r.id = ur.rol_id
    WHERE r.nom = 'administrador' LIMIT 1
  `).first();
  if (administrador) return respostaJSON({ error: "La configuració inicial ja s'ha completat" }, 409);

  const rolAdmin = await env.NANU_DB.prepare(
    "SELECT id FROM rols WHERE nom = 'administrador' LIMIT 1"
  ).first();
  if (!rolAdmin) return respostaJSON({ error: "Configuració de rols incompleta" }, 500);

  const invitacioPendent = await env.NANU_DB.prepare(`
    SELECT id FROM invitacions
    WHERE rol_id = ? AND data_utilitzacio IS NULL
      AND datetime(data_expiracio) > CURRENT_TIMESTAMP
    LIMIT 1
  `).bind(rolAdmin.id).first();
  if (invitacioPendent) return respostaJSON({ error: "Ja existeix una invitació inicial pendent" }, 409);

  try {
    const invitacio = await crearInvitacio(env, correu, "administrador", null, 24);
    return respostaJSON({
      invitacio_creada: true,
      correu_electronic: correu,
      codi_invitacio: invitacio.codi,
      caduca: invitacio.expiracio,
      instruccio: "Guarda aquest codi: només es mostrarà aquesta vegada. Retira NANU_BOOTSTRAP_KEY dels secrets del Worker després de completar aquesta operació."
    }, 201);
  } catch {
    return respostaJSON({ error: "No s'ha pogut crear la invitació inicial" }, 500);
  }
}

async function autoritzarAdministrador(request, env) {
 const sessio = await obtenirSessio(request, env);
 if (!sessio) return { error: respostaJSON({ error: 'No autenticat' }, 401) };
 const admin = await env.NANU_DB.prepare("SELECT 1 AS autoritzat FROM usuaris_rols ur JOIN rols r ON r.id = ur.rol_id WHERE ur.usuari_id = ? AND r.nom = 'administrador' LIMIT 1").bind(sessio.usuari_id).first();
 if (!admin) return { error: respostaJSON({ error: 'No autoritzat' }, 403) };
 return { sessio };
}
async function gestionarLlistarInvitacions(request, env) {
 const auth = await autoritzarAdministrador(request, env);
 if (auth.error) return auth.error;
 const result = await env.NANU_DB.prepare("SELECT i.id, i.correu_electronic, i.codi_participant, i.data_expiracio, i.tipus FROM invitacions i JOIN rols r ON r.id = i.rol_id WHERE r.nom = 'soci' AND i.data_utilitzacio IS NULL AND datetime(i.data_expiracio) > CURRENT_TIMESTAMP ORDER BY datetime(i.data_expiracio) ASC").all();
 return respostaJSON({ invitacions: result.results || [] });
}
async function gestionarEliminarInvitacio(request, env, id) {
 const auth = await autoritzarAdministrador(request, env);
 if (auth.error) return auth.error;
 if (!/^\d+$/.test(id || '')) return respostaJSON({ error: 'Identificador no vàlid' }, 400);
 const result = await env.NANU_DB.prepare("DELETE FROM invitacions WHERE id = ? AND rol_id = (SELECT id FROM rols WHERE nom = 'soci' LIMIT 1) AND data_utilitzacio IS NULL AND datetime(data_expiracio) > CURRENT_TIMESTAMP").bind(Number(id)).run();
 if ((result.meta?.changes || 0) !== 1) return respostaJSON({ error: 'La invitació ja no existeix o no es pot eliminar' }, 404);
 return respostaJSON({ invitacio_eliminada: true, id: Number(id) });
}
async function gestionarNovaInvitacio(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const sessio = await obtenirSessio(request, env);
  if (!sessio) return respostaJSON({ error: "No autenticat" }, 401);

  const rolAdmin = await env.NANU_DB.prepare(`
    SELECT 1 AS autoritzat FROM usuaris_rols ur
    JOIN rols r ON r.id = ur.rol_id
    WHERE ur.usuari_id = ? AND r.nom = 'administrador' LIMIT 1
  `).bind(sessio.usuari_id).first();
  if (!rolAdmin) return respostaJSON({ error: "No autoritzat" }, 403);

  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const correu = typeof lectura.cos?.correu_electronic === "string"
    ? lectura.cos.correu_electronic.trim().toLowerCase() : "";
  const codiParticipant = typeof lectura.cos?.codi_participant === "string"
    ? lectura.cos.codi_participant.trim().toUpperCase() : "";
  if (!correuValid(correu)) return respostaJSON({ error: "Adreça electrònica no vàlida" }, 400);
  if (!/^[A-Z]{3}$/.test(codiParticipant)) {
    return respostaJSON({ error: "El codi de participant ha de tenir exactament tres lletres" }, 400);
  }

  const usuari = await env.NANU_DB.prepare(
    "SELECT id FROM usuaris WHERE correu_electronic = ? COLLATE NOCASE LIMIT 1"
  ).bind(correu).first();
  if (usuari) return respostaJSON({ error: "No es pot crear una invitació per a aquest compte" }, 409);

  const rolSoci = await env.NANU_DB.prepare(
    "SELECT id FROM rols WHERE nom = 'soci' LIMIT 1"
  ).first();
  if (!rolSoci) return respostaJSON({ error: "Configuració de rols incompleta" }, 500);

  const pendent = await env.NANU_DB.prepare(`
    SELECT id FROM invitacions
    WHERE correu_electronic = ? COLLATE NOCASE
      AND rol_id = ? AND data_utilitzacio IS NULL
      AND datetime(data_expiracio) > CURRENT_TIMESTAMP
    LIMIT 1
  `).bind(correu, rolSoci.id).first();
  if (pendent) return respostaJSON({ error: "Ja existeix una invitació pendent per a aquesta adreça" }, 409);

  try {
    const invitacio = await crearInvitacio(env, correu, "soci", sessio.usuari_id, 7 * 24, codiParticipant);
    return respostaJSON({
      invitacio_creada: true,
      correu_electronic: correu,
      codi_participant: codiParticipant,
      codi_invitacio: invitacio.codi,
      caduca: invitacio.expiracio
    }, 201);
  } catch (error) {
    if (String(error?.message || "").includes("Codi")) {
      return respostaJSON({ error: "Aquest codi ja està assignat o reservat" }, 409);
    }
    return respostaJSON({ error: "No s'ha pogut crear la invitació" }, 500);
  }
}


function bytesToBase32(bytes) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let buffer = 0;
  let bits = 0;
  let output = "";
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(buffer >> bits) & 31];
    }
  }
  if (bits > 0) output += alphabet[(buffer << (5 - bits)) & 31];
  return output;
}

async function gestionarIniciActivacio(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const codiInvitacio = typeof lectura.cos?.codi_invitacio === "string" ? lectura.cos.codi_invitacio : "";
  const correu = typeof lectura.cos?.correu_electronic === "string" ? lectura.cos.correu_electronic.trim().toLowerCase() : "";
  const contrasenya = typeof lectura.cos?.contrasenya === "string" ? lectura.cos.contrasenya : "";
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(codiInvitacio) || !correuValid(correu) || contrasenya.length < 12 || contrasenya.length > 256) {
    return respostaJSON({ error: "Dades d'activació no vàlides" }, 400);
  }

  const codiHash = await sha256Hex(codiInvitacio);
  const invitacio = await env.NANU_DB.prepare(`
    SELECT i.id, i.correu_electronic, i.rol_id, i.codi_participant, i.tipus, i.usuari_id,
           r.nom AS nom_rol
    FROM invitacions i
    JOIN rols r ON r.id = i.rol_id
    WHERE i.codi_hash = ? AND i.data_utilitzacio IS NULL
      AND datetime(i.data_expiracio) > CURRENT_TIMESTAMP
      AND i.correu_electronic = ? COLLATE NOCASE
    LIMIT 1
  `).bind(codiHash, correu).first();
  if (!invitacio) return respostaJSON({ error: "La invitació no és vàlida o ha caducat" }, 400);
  if (invitacio.nom_rol === "soci" && !/^[A-Z]{3}$/.test(invitacio.codi_participant || "")) {
    return respostaJSON({ error: "La invitació no té un codi de participant vàlid. Contacta amb l'administrador." }, 409);
  }

  let usuari = await env.NANU_DB.prepare(
    "SELECT id, estat FROM usuaris WHERE correu_electronic = ? COLLATE NOCASE LIMIT 1"
  ).bind(correu).first();
  if (invitacio.tipus === "restabliment" && (!usuari || Number(usuari.id) !== Number(invitacio.usuari_id) || usuari.estat !== "pendent")) {
    return respostaJSON({ error: "Aquesta invitació de restabliment no correspon al compte pendent" }, 409);
  }
  if (invitacio.tipus === "alta" && usuari && usuari.estat !== "pendent") {
    return respostaJSON({ error: "Aquest compte ja existeix o no es pot activar amb aquesta invitació" }, 409);
  }
  if (!usuari) {
    const creat = await env.NANU_DB.prepare(`
      INSERT INTO usuaris (soci_id, correu_electronic, correu_verificat, estat)
      VALUES (NULL, ?, 0, 'pendent')
    `).bind(correu).run();
    const id = creat.meta?.last_row_id;
    if (!id) return respostaJSON({ error: "No s'ha pogut iniciar l'activació" }, 500);
    usuari = { id, estat: "pendent" };
  }

  try {
    const credencial = await crearCredencial(contrasenya, env);
    await env.NANU_DB.prepare(`
      INSERT INTO credencials
        (usuari_id, contrasenya_hash, sal, algoritme_hash, iteracions, versio)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(usuari_id) DO UPDATE SET
        contrasenya_hash = excluded.contrasenya_hash,
        sal = excluded.sal,
        algoritme_hash = excluded.algoritme_hash,
        iteracions = excluded.iteracions,
        versio = excluded.versio,
        data_canvi_contrasenya = CURRENT_TIMESTAMP
    `).bind(usuari.id, credencial.contrasenya_hash, credencial.sal,
      credencial.algoritme_hash, credencial.iteracions, credencial.versio).run();

    await env.NANU_DB.prepare(`
      INSERT OR IGNORE INTO usuaris_rols (usuari_id, rol_id) VALUES (?, ?)
    `).bind(usuari.id, invitacio.rol_id).run();

    const secretBytes = crypto.getRandomValues(new Uint8Array(20));
    const secretTOTP = bytesToBase32(secretBytes);
    const secretXifrat = await xifrarSecretTOTP(secretTOTP, env);
    await env.NANU_DB.prepare(`
      INSERT INTO autenticacio_totp
        (usuari_id, secret_xifrat, vector_inicialitzacio, estat, darrer_pas_validat, data_activacio)
      VALUES (?, ?, ?, 'pendent', NULL, NULL)
      ON CONFLICT(usuari_id) DO UPDATE SET
        secret_xifrat = excluded.secret_xifrat,
        vector_inicialitzacio = excluded.vector_inicialitzacio,
        estat = 'pendent', darrer_pas_validat = NULL, data_activacio = NULL
    `).bind(usuari.id, secretXifrat.secret_xifrat, secretXifrat.vector_inicialitzacio).run();

    await env.NANU_DB.prepare(
      "DELETE FROM activacions WHERE invitacio_id = ? OR usuari_id = ?"
    ).bind(invitacio.id, usuari.id).run();
    const tokenActivacio = tokenAleatori();
    const tokenHash = await sha256Hex(tokenActivacio);
    const expiracio = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await env.NANU_DB.prepare(`
      INSERT INTO activacions (token_hash, invitacio_id, usuari_id, intents, data_expiracio)
      VALUES (?, ?, ?, 0, ?)
    `).bind(tokenHash, invitacio.id, usuari.id, expiracio).run();

    const etiqueta = `NANU:${correu}`;
    const uri = `otpauth://totp/${encodeURIComponent(etiqueta)}?secret=${secretTOTP}&issuer=NANU&algorithm=SHA1&digits=6&period=30`;
    return respostaJSON({
      activacio_iniciada: true,
      activation_token: tokenActivacio,
      expires_in: 900,
      secret_totp: secretTOTP,
      otpauth_uri: uri,
      instruccio: "Afegeix aquest compte a la teva aplicació autenticadora i valida el codi de sis dígits. El secret TOTP només es mostra ara; no el comparteixis."
    }, 201);
  } catch {
    return respostaJSON({ error: "No s'ha pogut preparar l'activació" }, 500);
  }
}

async function gestionarVerificacioActivacio(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const token = typeof lectura.cos?.activation_token === "string" ? lectura.cos.activation_token : "";
  const codi = typeof lectura.cos?.codi === "string" ? lectura.cos.codi : "";
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !/^\d{6}$/.test(codi)) {
    return respostaJSON({ error: "Repte o codi no vàlid" }, 400);
  }

  const tokenHash = await sha256Hex(token);
  const fila = await env.NANU_DB.prepare(`
    SELECT a.token_hash, a.invitacio_id, a.usuari_id, a.intents,
           i.codi_participant, i.tipus, i.usuari_id AS invitacio_usuari_id,
           u.soci_id, r.nom AS nom_rol,
           t.secret_xifrat, t.vector_inicialitzacio, t.darrer_pas_validat
    FROM activacions a
    JOIN invitacions i ON i.id = a.invitacio_id
    JOIN rols r ON r.id = i.rol_id
    JOIN autenticacio_totp t ON t.usuari_id = a.usuari_id
    JOIN usuaris u ON u.id = a.usuari_id
    WHERE a.token_hash = ? AND a.intents < 5
      AND datetime(a.data_expiracio) > CURRENT_TIMESTAMP
      AND i.data_utilitzacio IS NULL
      AND datetime(i.data_expiracio) > CURRENT_TIMESTAMP
      AND (i.tipus = 'alta' OR i.usuari_id = a.usuari_id)
      AND t.estat = 'pendent' AND u.estat = 'pendent'
    LIMIT 1
  `).bind(tokenHash).first();
  if (!fila) return respostaJSON({ error: "L'activació ha caducat o no és vàlida" }, 401);

  let secret;
  let pasValidat;
  try {
    secret = await desxifrarSecretTOTP(fila.secret_xifrat, fila.vector_inicialitzacio, env);
    pasValidat = await verificarTOTP(secret, codi, fila.darrer_pas_validat);
  } catch {
    return respostaJSON({ error: "No s'ha pogut validar el segon factor" }, 500);
  }
  if (pasValidat === null) {
    await env.NANU_DB.prepare(
      "UPDATE activacions SET intents = intents + 1 WHERE token_hash = ? AND intents < 5"
    ).bind(tokenHash).run();
    return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  }

  const consum = await env.NANU_DB.prepare(`
    UPDATE activacions SET intents = 5
    WHERE token_hash = ? AND intents < 5
      AND datetime(data_expiracio) > CURRENT_TIMESTAMP
  `).bind(tokenHash).run();
  if (!consum.meta || consum.meta.changes !== 1) {
    return respostaJSON({ error: "L'activació ja s'ha utilitzat o ha caducat" }, 401);
  }

  const invitacioConsumida = await env.NANU_DB.prepare(`
    UPDATE invitacions SET data_utilitzacio = CURRENT_TIMESTAMP
    WHERE id = ? AND data_utilitzacio IS NULL
      AND datetime(data_expiracio) > CURRENT_TIMESTAMP
  `).bind(fila.invitacio_id).run();
  if (!invitacioConsumida.meta || invitacioConsumida.meta.changes !== 1) {
    await env.NANU_DB.prepare(
      "UPDATE activacions SET intents = 0 WHERE token_hash = ? AND intents = 5"
    ).bind(tokenHash).run();
    return respostaJSON({ error: "La invitació ja s'ha utilitzat o ha caducat" }, 401);
  }

  const codis = [];
  const insercions = [];
  for (let i = 0; i < 10; i++) {
    const codiRecuperacio = tokenAleatori().slice(0, 12).toUpperCase();
    const hash = await calcularHashRecuperacio(codiRecuperacio, fila.usuari_id, env);
    codis.push(codiRecuperacio);
    insercions.push(env.NANU_DB.prepare(`
      INSERT INTO codis_recuperacio (usuari_id, codi_hash) VALUES (?, ?)
    `).bind(fila.usuari_id, hash));
  }

  try {
    await env.NANU_DB.batch([
      ...(fila.nom_rol === "soci" ? (fila.soci_id
        ? [
            env.NANU_DB.prepare("UPDATE socis SET codi = ?, estat = 'actiu', data_actualitzacio = CURRENT_TIMESTAMP WHERE id = ?").bind(fila.codi_participant, fila.soci_id)
          ]
        : [
            env.NANU_DB.prepare("INSERT INTO socis (codi, estat) VALUES (?, 'actiu')").bind(fila.codi_participant),
            env.NANU_DB.prepare("UPDATE usuaris SET soci_id = (SELECT id FROM socis WHERE codi = ? AND estat = 'actiu'), data_actualitzacio = CURRENT_TIMESTAMP WHERE id = ? AND estat = 'pendent'").bind(fila.codi_participant, fila.usuari_id)
          ]) : []),
      env.NANU_DB.prepare("UPDATE autenticacio_totp SET estat = 'actiu', darrer_pas_validat = ?, data_activacio = CURRENT_TIMESTAMP WHERE usuari_id = ? AND estat = 'pendent'").bind(pasValidat, fila.usuari_id),
      env.NANU_DB.prepare("UPDATE usuaris SET estat = 'actiu', correu_verificat = 1, data_actualitzacio = CURRENT_TIMESTAMP WHERE id = ? AND estat = 'pendent'").bind(fila.usuari_id),
      env.NANU_DB.prepare("DELETE FROM activacions WHERE token_hash = ?").bind(tokenHash),
      ...insercions
    ]);
  } catch {
    const novaExpiracio = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    try {
      await env.NANU_DB.batch([
        env.NANU_DB.prepare(
          "UPDATE invitacions SET data_utilitzacio = NULL WHERE id = ? AND data_utilitzacio IS NOT NULL"
        ).bind(fila.invitacio_id),
        env.NANU_DB.prepare(
          "UPDATE activacions SET intents = 0, data_expiracio = ? WHERE token_hash = ? AND intents = 5"
        ).bind(novaExpiracio, tokenHash)
      ]);
    } catch {}
    return respostaJSON({ error: "No s'ha pogut completar l'activació. Pots tornar-ho a provar amb el mateix codi i la mateixa invitació." }, 500);
  }

  return respostaJSON({
    compte_activat: true,
    correu_verificat: true,
    segon_factor_activat: true,
    codis_recuperacio: codis,
    instruccio: "Desa aquests deu codis en un lloc segur. Cada codi només es pot utilitzar una vegada i no es tornaran a mostrar."
  });
}


async function gestionarLlistarUsuaris(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const result = await env.NANU_DB.prepare("SELECT u.id, u.correu_electronic, u.estat, u.correu_verificat, s.codi AS codi_participant, s.estat AS estat_participant, t.estat AS estat_totp, GROUP_CONCAT(r.nom, ',') AS rols FROM usuaris u JOIN socis s ON s.id=u.soci_id LEFT JOIN autenticacio_totp t ON t.usuari_id=u.id LEFT JOIN usuaris_rols ur ON ur.usuari_id=u.id LEFT JOIN rols r ON r.id=ur.rol_id GROUP BY u.id, u.correu_electronic, u.estat, u.correu_verificat, s.codi, s.estat, t.estat ORDER BY s.codi COLLATE NOCASE").all();
  return respostaJSON({ usuaris: result.results || [] });
}

async function gestionarCanviEstatUsuari(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const id = Number(lectura.cos?.usuari_id);
  const estat = lectura.cos?.estat;
  if (!Number.isSafeInteger(id) || id <= 0 || !["actiu", "desactivat"].includes(estat)) return respostaJSON({ error: "Dades de canvi d'estat no vàlides" }, 400);
  if (id === Number(auth.sessio.usuari_id) && estat === "desactivat") return respostaJSON({ error: "No pots desactivar el compte amb què tens oberta aquesta sessió" }, 409);
  const usuari = await env.NANU_DB.prepare("SELECT u.id, u.estat, u.correu_verificat, u.soci_id, u.correu_electronic, t.estat AS estat_totp, EXISTS(SELECT 1 FROM usuaris_rols ur JOIN rols r ON r.id=ur.rol_id WHERE ur.usuari_id=u.id AND r.nom='administrador') AS es_admin FROM usuaris u LEFT JOIN autenticacio_totp t ON t.usuari_id=u.id WHERE u.id=? LIMIT 1").bind(id).first();
  if (!usuari || !usuari.soci_id) return respostaJSON({ error: "No s'ha trobat el compte participant" }, 404);
  if (usuari.estat === "pendent") return respostaJSON({ error: "El compte encara no ha completat l'activació o el restabliment" }, 409);
  if (estat === "actiu" && (Number(usuari.correu_verificat) !== 1 || usuari.estat_totp !== "actiu")) return respostaJSON({ error: "No es pot activar un compte sense correu habilitat i segon factor configurat" }, 409);
  if (estat === "desactivat" && Number(usuari.es_admin) === 1) {
    const admins = await env.NANU_DB.prepare("SELECT COUNT(*) AS total FROM usuaris u JOIN usuaris_rols ur ON ur.usuari_id=u.id JOIN rols r ON r.id=ur.rol_id WHERE r.nom='administrador' AND u.estat='actiu'").first();
    if (Number(admins?.total || 0) <= 1) return respostaJSON({ error: "No es pot desactivar l'últim administrador actiu" }, 409);
  }
  try {
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE usuaris SET estat=?, data_actualitzacio=CURRENT_TIMESTAMP WHERE id=?").bind(estat,id),
      env.NANU_DB.prepare("UPDATE socis SET estat=?, data_actualitzacio=CURRENT_TIMESTAMP WHERE id=?").bind(estat === "actiu" ? "actiu" : "inactiu",usuari.soci_id),
      ...(estat === "desactivat" ? [
        env.NANU_DB.prepare("UPDATE sessions SET data_revocacio=CURRENT_TIMESTAMP WHERE usuari_id=? AND data_revocacio IS NULL").bind(id),
        env.NANU_DB.prepare("DELETE FROM reptes_autenticacio WHERE usuari_id=?").bind(id)
      ] : []),
      ...(estat === "actiu" && usuari.estat !== "actiu" ? [
        env.NANU_DB.prepare("DELETE FROM intents_login WHERE clau_hash=?").bind(await clauLimitHMAC("email:" + usuari.correu_electronic.toLowerCase(), env))
      ] : [])
    ]);
  } catch {
    return respostaJSON({ error: "No s'ha pogut actualitzar l'estat del compte" }, 500);
  }
  return respostaJSON({ estat_actualitzat: true, usuari_id: id, estat });
}

async function gestionarCanviCodiParticipant(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const id = Number(lectura.cos?.usuari_id);
  const codi = typeof lectura.cos?.codi_participant === "string" ? lectura.cos.codi_participant.trim().toUpperCase() : "";
  if (!Number.isSafeInteger(id) || id <= 0 || !/^[A-Z]{3}$/.test(codi)) return respostaJSON({ error: "Identificador o codi de participant no vàlid" }, 400);
  const usuari = await env.NANU_DB.prepare("SELECT soci_id FROM usuaris WHERE id=? LIMIT 1").bind(id).first();
  if (!usuari?.soci_id) return respostaJSON({ error: "No s'ha trobat el compte participant" }, 404);
  try {
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE socis SET codi=?, data_actualitzacio=CURRENT_TIMESTAMP WHERE id=?").bind(codi,usuari.soci_id),
      env.NANU_DB.prepare("UPDATE invitacions SET codi_participant=? WHERE usuari_id=? AND tipus='restabliment' AND data_utilitzacio IS NULL AND datetime(data_expiracio)>CURRENT_TIMESTAMP").bind(codi,id)
    ]);
  } catch {
    return respostaJSON({ error: "Aquest codi ja està assignat o reservat, o no s'ha pogut actualitzar" }, 409);
  }
  return respostaJSON({ codi_actualitzat: true, usuari_id: id, codi_participant: codi });
}

async function gestionarCanviCorreuUsuari(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const id = Number(lectura.cos?.usuari_id);
  const correu = typeof lectura.cos?.correu_electronic === "string" ? lectura.cos.correu_electronic.trim().toLowerCase() : "";
  if (!Number.isSafeInteger(id) || id <= 0 || !correuValid(correu)) return respostaJSON({ error: "Identificador o correu electrònic no vàlid" }, 400);
  const usuari = await env.NANU_DB.prepare("SELECT estat FROM usuaris WHERE id=? LIMIT 1").bind(id).first();
  if (!usuari) return respostaJSON({ error: "No s'ha trobat el compte" }, 404);
  if (usuari.estat === "pendent") return respostaJSON({ error: "No es pot canviar el correu mentre hi ha un procés d'activació o restabliment pendent" }, 409);
  const duplicat = await env.NANU_DB.prepare("SELECT id FROM usuaris WHERE correu_electronic=? COLLATE NOCASE AND id<>? LIMIT 1").bind(correu,id).first();
  if (duplicat) return respostaJSON({ error: "Aquest correu ja està associat a un altre compte" }, 409);
  try {
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE usuaris SET correu_electronic=?, correu_verificat=1, data_actualitzacio=CURRENT_TIMESTAMP WHERE id=?").bind(correu,id),
      env.NANU_DB.prepare("UPDATE sessions SET data_revocacio=CURRENT_TIMESTAMP WHERE usuari_id=? AND data_revocacio IS NULL").bind(id),
      env.NANU_DB.prepare("DELETE FROM reptes_autenticacio WHERE usuari_id=?").bind(id)
    ]);
  } catch {
    return respostaJSON({ error: "No s'ha pogut actualitzar el correu electrònic" }, 409);
  }
  return respostaJSON({ correu_actualitzat: true, usuari_id: id, correu_electronic: correu, sessions_revocades: true });
}

async function gestionarRestablimentAccesUsuari(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const id = Number(lectura.cos?.usuari_id);
  if (!Number.isSafeInteger(id) || id <= 0) return respostaJSON({ error: "Identificador de compte no vàlid" }, 400);
  if (id === Number(auth.sessio.usuari_id)) return respostaJSON({ error: "No pots restablir el compte amb què tens oberta aquesta sessió" }, 409);
  const usuari = await env.NANU_DB.prepare("SELECT u.id, u.correu_electronic, u.estat, u.soci_id, s.codi, EXISTS(SELECT 1 FROM usuaris_rols ur JOIN rols r ON r.id=ur.rol_id WHERE ur.usuari_id=u.id AND r.nom='administrador') AS es_admin FROM usuaris u JOIN socis s ON s.id=u.soci_id WHERE u.id=? LIMIT 1").bind(id).first();
  if (!usuari) return respostaJSON({ error: "No s'ha trobat el compte participant" }, 404);
  if (usuari.estat === "pendent") return respostaJSON({ error: "Aquest compte ja té un procés d'activació o restabliment pendent" }, 409);
  if (Number(usuari.es_admin) === 1 && usuari.estat === "actiu") {
    const admins = await env.NANU_DB.prepare("SELECT COUNT(*) AS total FROM usuaris u JOIN usuaris_rols ur ON ur.usuari_id=u.id JOIN rols r ON r.id=ur.rol_id WHERE r.nom='administrador' AND u.estat='actiu'").first();
    if (Number(admins?.total || 0) <= 1) return respostaJSON({ error: "No es pot restablir l'últim administrador actiu" }, 409);
  }
  let invitacio;
  try {
    invitacio = await crearInvitacio(env, usuari.correu_electronic, "soci", auth.sessio.usuari_id, 7 * 24, usuari.codi, "restabliment", id);
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE usuaris SET estat='pendent', correu_verificat=0, data_actualitzacio=CURRENT_TIMESTAMP WHERE id=?").bind(id),
      env.NANU_DB.prepare("UPDATE socis SET estat='inactiu', data_actualitzacio=CURRENT_TIMESTAMP WHERE id=?").bind(usuari.soci_id),
      env.NANU_DB.prepare("DELETE FROM credencials WHERE usuari_id=?").bind(id),
      env.NANU_DB.prepare("DELETE FROM autenticacio_totp WHERE usuari_id=?").bind(id),
      env.NANU_DB.prepare("DELETE FROM codis_recuperacio WHERE usuari_id=?").bind(id),
      env.NANU_DB.prepare("UPDATE sessions SET data_revocacio=CURRENT_TIMESTAMP WHERE usuari_id=? AND data_revocacio IS NULL").bind(id),
      env.NANU_DB.prepare("DELETE FROM reptes_autenticacio WHERE usuari_id=?").bind(id),
      env.NANU_DB.prepare("DELETE FROM activacions WHERE usuari_id=?").bind(id)
    ]);
  } catch {
    if (invitacio?.invitacio_id) {
      try { await env.NANU_DB.prepare("DELETE FROM invitacions WHERE id=?").bind(invitacio.invitacio_id).run(); } catch {}
    }
    return respostaJSON({ error: "No s'ha pogut preparar el restabliment del compte" }, 500);
  }
  return respostaJSON({ invitacio_creada: true, tipus: "restabliment", correu_electronic: usuari.correu_electronic, codi_participant: usuari.codi, codi_invitacio: invitacio.codi, caduca: invitacio.expiracio, instruccio: "Copia i envia el missatge de restabliment al participant. L'enllaç permetrà establir una contrasenya nova i configurar de nou el segon factor." }, 201);
}

async function gestionarEliminacioDefinitivaUsuari(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const id = Number(lectura.cos?.usuari_id);
  const codi = typeof lectura.cos?.codi === "string" ? lectura.cos.codi : "";
  if (!Number.isSafeInteger(id) || id <= 0 || !/^[0-9]{6}$/.test(codi)) return respostaJSON({ error: "Identificador o codi TOTP no vàlid" }, 400);
  if (id === Number(auth.sessio.usuari_id)) return respostaJSON({ error: "No pots eliminar definitivament el compte amb què tens oberta aquesta sessió" }, 409);
  const target = await env.NANU_DB.prepare("SELECT u.id, u.correu_electronic, u.soci_id, u.estat, EXISTS(SELECT 1 FROM usuaris_rols ur JOIN rols r ON r.id=ur.rol_id WHERE ur.usuari_id=u.id AND r.nom='administrador') AS es_admin FROM usuaris u WHERE u.id=? LIMIT 1").bind(id).first();
  if (!target) return respostaJSON({ error: "No s'ha trobat el compte" }, 404);
  if (Number(target.es_admin) === 1 && target.estat === "actiu") {
    const admins = await env.NANU_DB.prepare("SELECT COUNT(*) AS total FROM usuaris u JOIN usuaris_rols ur ON ur.usuari_id=u.id JOIN rols r ON r.id=ur.rol_id WHERE r.nom='administrador' AND u.estat='actiu'").first();
    if (Number(admins?.total || 0) <= 1) return respostaJSON({ error: "No es pot eliminar l'últim administrador actiu" }, 409);
  }
  const clauLimit = await clauLimitHMAC("admin-delete:" + auth.sessio.usuari_id, env);
  if (await registrarIntentLogin(env, clauLimit, 5)) return respostaJSON({ error: "S'han superat els intents. Torna-ho a provar més tard." }, 429, { "Retry-After": "900" });
  const segonFactor = await env.NANU_DB.prepare("SELECT secret_xifrat, vector_inicialitzacio, darrer_pas_validat, estat FROM autenticacio_totp WHERE usuari_id=? LIMIT 1").bind(auth.sessio.usuari_id).first();
  if (!segonFactor || segonFactor.estat !== "actiu") return respostaJSON({ error: "El segon factor de l'administrador no està disponible" }, 403);
  let pasValidat;
  try {
    const secret = await desxifrarSecretTOTP(segonFactor.secret_xifrat, segonFactor.vector_inicialitzacio, env);
    pasValidat = await verificarTOTP(secret, codi, segonFactor.darrer_pas_validat);
  } catch {
    return respostaJSON({ error: "No s'ha pogut validar el segon factor" }, 500);
  }
  if (pasValidat === null) return respostaJSON({ error: "Codi incorrecte o ja utilitzat" }, 401);
  const limitEmail = await clauLimitHMAC("email:" + target.correu_electronic.toLowerCase(), env);
  const limitPassword = await clauLimitHMAC("password-change:" + id, env);
  const limitRecovery = await clauLimitHMAC("recovery-codes:" + id, env);
  try {
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE autenticacio_totp SET darrer_pas_validat=? WHERE usuari_id=? AND estat='actiu'").bind(pasValidat,auth.sessio.usuari_id),
      env.NANU_DB.prepare("DELETE FROM invitacions WHERE usuari_id=? OR correu_electronic=? COLLATE NOCASE").bind(id,target.correu_electronic),
      ...(target.soci_id ? [env.NANU_DB.prepare("UPDATE usuaris SET soci_id=NULL WHERE id=?").bind(id)] : []),
      env.NANU_DB.prepare("DELETE FROM usuaris WHERE id=?").bind(id),
      ...(target.soci_id ? [env.NANU_DB.prepare("DELETE FROM socis WHERE id=?").bind(target.soci_id)] : []),
      env.NANU_DB.prepare("DELETE FROM intents_login WHERE clau_hash IN (?, ?, ?, ?)").bind(limitEmail,limitPassword,limitRecovery,clauLimit)
    ]);
  } catch {
    return respostaJSON({ error: "No s'ha pogut eliminar definitivament el compte" }, 500);
  }
  return respostaJSON({ compte_eliminat: true, usuari_id: id });
}


function textGestio(valor, max=120) {
  if (typeof valor !== "string") return "";
  return valor.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, max);
}

function dataDDMMYYYYValida(valor) {
  if (typeof valor !== "string") return false;
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[3]), Number(m[2])-1, Number(m[1])));
  return d.getUTCFullYear() === Number(m[3]) && d.getUTCMonth() === Number(m[2])-1 && d.getUTCDate() === Number(m[1]);
}

async function gestionarLlistarTemporades(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const result = await env.NANU_DB.prepare(`
    SELECT t.id, t.nom, t.activa, t.data_creacio,
      (SELECT COUNT(*) FROM temporada_participants p WHERE p.temporada_id=t.id AND p.actiu=1) AS participants_actius,
      (SELECT COUNT(*) FROM jornades j WHERE j.temporada_id=t.id) AS total_jornades,
      h.nom AS historic_nom
    FROM temporades t
    LEFT JOIN temporada_historics h ON h.temporada_id=t.id
    ORDER BY t.activa DESC, t.id DESC
  `).all();
  return respostaJSON({ temporades: result.results || [] });
}

async function gestionarCrearTemporada(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const lectura = await llegirJSON(request, 100000);
  if (lectura.error) return lectura.error;
  const nom = textGestio(lectura.cos?.nom, 80);
  if (!nom) return respostaJSON({ error: "El nom de la temporada és obligatori i no pot superar els 80 caràcters" }, 400);

  const historic = lectura.cos?.ranquing_historic;
  if (!historic || typeof historic !== "object" || Array.isArray(historic) ||
      typeof historic.nom_temporada !== "string" || !textGestio(historic.nom_temporada, 80) ||
      !Array.isArray(historic.participants) || historic.participants.length > 100) {
    return respostaJSON({ error: "No s'ha pogut recuperar el rànquing anterior. Actualitza la pantalla i torna-ho a provar." }, 400);
  }
  for (const participant of historic.participants) {
    if (!participant || typeof participant !== "object" ||
        typeof participant.nom !== "string" || !/^[A-Z]{3}$/.test(participant.nom) ||
        !Array.isArray(participant.jornades) || participant.jornades.length > 100 ||
        typeof participant.premis !== "number" || !Number.isFinite(participant.premis) || participant.premis < 0) {
      return respostaJSON({ error: "El rànquing anterior no té un format vàlid i no es pot arxivar." }, 400);
    }
    if (participant.jornades.some(p => typeof p !== "number" || !Number.isFinite(p) || p < 0)) {
      return respostaJSON({ error: "Les puntuacions del rànquing anterior no són vàlides." }, 400);
    }
  }

  await env.NANU_DB.prepare(`
    UPDATE jornades
    SET estat='publicada', estat_cicle='publicada',
        data_publicacio=COALESCE(data_publicacio, CURRENT_TIMESTAMP)
    WHERE estat_cicle='creada'
      AND datetime(data_limit_apostes)<=CURRENT_TIMESTAMP
      AND temporada_id IN (SELECT id FROM temporades WHERE activa=1)
  `).run();
  const jornadaPendent = await env.NANU_DB.prepare(`
    SELECT j.id, j.numero_jornada FROM jornades j
    JOIN temporades t ON t.id=j.temporada_id
    WHERE t.activa=1 AND j.estat='oberta' LIMIT 1
  `).first();
  if (jornadaPendent) return respostaJSON({ error: "No es pot iniciar una temporada nova mentre hi hagi una jornada oberta. Tanca primer la jornada actual." }, 409);

  const duplicada = await env.NANU_DB.prepare("SELECT id FROM temporades WHERE nom=? COLLATE NOCASE LIMIT 1").bind(nom).first();
  if (duplicada) return respostaJSON({ error: "Ja existeix una temporada amb aquest nom" }, 409);

  const temporadaAnterior = await env.NANU_DB.prepare(
    "SELECT id, nom FROM temporades WHERE activa=1 LIMIT 1"
  ).first();
  const nomTemporadaHistoric = textGestio(historic.nom_temporada, 80);
  const nomHistoric = `historic_${nomTemporadaHistoric.replace(/ /g, "_")}`;
  let temporadaId;
  try {
    const insert = await env.NANU_DB.prepare("INSERT INTO temporades (nom, activa) VALUES (?, 0)").bind(nom).run();
    temporadaId = Number(insert.meta?.last_row_id);
    if (!Number.isSafeInteger(temporadaId) || temporadaId < 1) throw new Error("ID_TEMPORADA_INVALID");
    await env.NANU_DB.batch([
      env.NANU_DB.prepare(`
        INSERT INTO temporada_participants (temporada_id, usuari_id, codi_participant)
        SELECT ?, u.id, s.codi
        FROM usuaris u JOIN socis s ON s.id=u.soci_id
        WHERE u.estat='actiu' AND s.estat='actiu' AND s.codi GLOB '[A-Z][A-Z][A-Z]'
      `).bind(temporadaId),
      env.NANU_DB.prepare(`
        INSERT INTO temporada_ranquing (temporada_id, usuari_id, codi_participant)
        SELECT temporada_id, usuari_id, codi_participant
        FROM temporada_participants WHERE temporada_id=?
      `).bind(temporadaId),
      env.NANU_DB.prepare("INSERT INTO temporada_historics (temporada_id, nom, dades_json) VALUES (?, ?, ?)")
        .bind(temporadaId, nomHistoric, JSON.stringify(historic)),
      env.NANU_DB.prepare("UPDATE temporades SET activa=0 WHERE activa=1"),
      env.NANU_DB.prepare("UPDATE temporades SET activa=1 WHERE id=?").bind(temporadaId)
    ]);
  } catch {
    if (Number.isSafeInteger(temporadaId) && temporadaId > 0) {
      try { await env.NANU_DB.prepare("DELETE FROM temporades WHERE id=?").bind(temporadaId).run(); } catch {}
    }
    return respostaJSON({ error: "No s'ha pogut crear la temporada ni conservar el rànquing anterior. No s'ha activat cap temporada nova." }, 409);
  }
  return respostaJSON({
    temporada_creada: true,
    temporada: { id: temporadaId, nom, activa: 1, historic_nom: nomHistoric }
  }, 201);
}

async function gestionarCanviarNomTemporada(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const id = Number(lectura.cos?.temporada_id);
  const nom = textGestio(lectura.cos?.nom, 80);
  if (!Number.isSafeInteger(id) || id < 1 || !nom) return respostaJSON({ error: "Identificador o nom de temporada no vàlid" }, 400);
  try {
    const resultat = await env.NANU_DB.prepare(
      "UPDATE temporades SET nom=? WHERE id=?"
    ).bind(nom, id).run();
    if ((resultat.meta?.changes || 0) !== 1) {
      return respostaJSON({ error: "No s'ha trobat la temporada" }, 404);
    }
  } catch {
    return respostaJSON({ error: "Ja existeix una temporada amb aquest nom." }, 409);
  }
  return respostaJSON({ nom_actualitzat: true, temporada_id: id, nom });
}

async function gestionarRanquingPublic(request, env) {
  if (request.method !== "GET") return respostaJSON({ error: "Mètode no permès" }, 405);
  const temporada = await env.NANU_DB.prepare("SELECT id, nom FROM temporades WHERE activa=1 ORDER BY id DESC LIMIT 1").first();
  if (!temporada) return respostaJSON({ temporadaId: null, temporada: null, numeroJornada: 0, participants: [] });
  const jornadesResultat = await env.NANU_DB.prepare("SELECT id, numero_jornada, estat_cicle FROM jornades WHERE temporada_id=? AND estat_cicle IN ('publicada','en_joc','finalitzada') ORDER BY numero_jornada").bind(Number(temporada.id)).all();
  const jornades = jornadesResultat.results || [];
  const numeroJornada = jornades.reduce((max, fila) => Math.max(max, Number(fila.numero_jornada) || 0), 0);
  const participantsResultat = await env.NANU_DB.prepare("SELECT u.id AS usuari_id, s.codi AS codi_participant, COALESCE(tr.premis, 0) AS premis FROM socis s JOIN usuaris u ON u.soci_id=s.id LEFT JOIN temporada_ranquing tr ON tr.temporada_id=? AND tr.usuari_id=u.id WHERE s.estat='actiu' AND u.estat='actiu' ORDER BY s.codi").bind(Number(temporada.id)).all();
  const participants = (participantsResultat.results || []).filter(fila => /^[A-Z]{3}$/.test(String(fila.codi_participant || ""))).map(fila => ({ usuariId: Number(fila.usuari_id), nom: String(fila.codi_participant), premis: Number(fila.premis) || 0, jornades: Array(numeroJornada).fill(0), punts: 0 }));
  const perUsuari = new Map(participants.map(p => [p.usuariId, p]));
  for (const jornada of jornades) {
    if (jornada.estat_cicle !== "finalitzada") continue;
    const dades = await env.NANU_DB.prepare("SELECT jr.partits_json, a.usuari_id, a.signes_json FROM jornada_resultats jr LEFT JOIN apostes a ON a.jornada_id=jr.jornada_id WHERE jr.jornada_id=?").bind(Number(jornada.id)).all();
    const files = dades.results || [];
    if (files.length === 0) continue;
    let resultats;
    try { resultats = JSON.parse(files[0].partits_json); } catch { continue; }
    if (!Array.isArray(resultats) || resultats.length !== 15) continue;
    const ordenats = [...resultats].sort((a,b) => Number(a.numero)-Number(b.numero));
    if (ordenats.some((p,i) => Number(p?.numero) !== i+1 || (i < 14 ? !["1","X","2"].includes(String(p?.signe || "")) : !/^\d{1,2}-\d{1,2}$/.test(String(p?.signe || ""))))) continue;
    for (const fila of files) {
      const participant = perUsuari.get(Number(fila.usuari_id));
      if (!participant || typeof fila.signes_json !== "string") continue;
      let signes;
      try { signes = JSON.parse(fila.signes_json); } catch { continue; }
      if (!Array.isArray(signes) || signes.length !== 15) continue;
      let encerts = 0;
      for (let i=0; i<15; i++) if (typeof signes[i] === "string" && signes[i].trim().toUpperCase() === String(ordenats[i].signe)) encerts++;
      const index = Number(jornada.numero_jornada)-1;
      if (index >= 0 && index < participant.jornades.length) participant.jornades[index] = encerts;
    }
  }
  for (const participant of participants) { participant.punts = participant.jornades.reduce((total, punts) => total + punts, 0); delete participant.usuariId; }
  return respostaJSON({ temporadaId: Number(temporada.id), temporada: temporada.nom, numeroJornada, dataActualitzacio: new Date().toISOString(), participants });
}

async function obtenirParticipantAposta(request, env) {
  const sessio = await obtenirSessio(request, env);
  if (!sessio) return { error: respostaJSON({ error: "No autenticat" }, 401) };
  const participant = await env.NANU_DB.prepare(`
    SELECT u.id AS usuari_id, s.codi AS codi_participant
    FROM usuaris u
    JOIN socis s ON s.id=u.soci_id
    WHERE u.id=? AND u.estat='actiu' AND s.estat='actiu'
      AND s.codi GLOB '[A-Z][A-Z][A-Z]'
    LIMIT 1
  `).bind(Number(sessio.usuari_id)).first();
  if (!participant) return { error: respostaJSON({ error: "El compte no té un codi de participant actiu" }, 403) };
  return { sessio, participant };
}

async function gestionarLlegirAposta(request, env) {
  if (request.method !== "GET") return respostaJSON({ error: "Mètode no permès" }, 405);
  const auth = await obtenirParticipantAposta(request, env);
  if (auth.error) return auth.error;
  const jornada = await env.NANU_DB.prepare(`
    SELECT j.id, j.numero_jornada, j.data_jornada, j.data_limit_apostes,
      j.estat_cicle, j.partits_json, t.nom AS temporada
    FROM jornades j
    JOIN temporades t ON t.id=j.temporada_id
    WHERE t.activa=1
    ORDER BY j.numero_jornada DESC
    LIMIT 1
  `).first();
  if (!jornada) return respostaJSON({ jornada: null });
  let partits;
  try { partits = JSON.parse(jornada.partits_json); }
  catch { return respostaJSON({ error: "La configuració de la jornada no és vàlida" }, 500); }
  if (!Array.isArray(partits) || partits.length !== 15 ||
      partits.some((p, i) => Number(p?.numero) !== i + 1 ||
        typeof p?.local !== "string" || typeof p?.visitant !== "string")) {
    return respostaJSON({ error: "La jornada no conté els 15 partits correctament definits" }, 500);
  }
  const filaAposta = await env.NANU_DB.prepare(
    "SELECT signes_json FROM apostes WHERE jornada_id=? AND usuari_id=? LIMIT 1"
  ).bind(Number(jornada.id), Number(auth.participant.usuari_id)).first();
  let signes = null;
  if (filaAposta) {
    try {
      const dades = JSON.parse(filaAposta.signes_json);
      if (Array.isArray(dades) && dades.length === 15 &&
          dades.slice(0, 14).every(s => ["1", "X", "2"].includes(s)) &&
          /^\d-\d$/.test(String(dades[14] || ""))) signes = dades;
    } catch {}
  }
  return respostaJSON({
    jornada: {
      id: Number(jornada.id),
      temporada: jornada.temporada,
      numeroJornada: Number(jornada.numero_jornada),
      dataJornada: jornada.data_jornada,
      dataLimitApostes: jornada.data_limit_apostes,
      estat: jornada.estat_cicle,
      partits,
      signes
    }
  });
}

async function gestionarDesarAposta(request, env) {
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const auth = await obtenirParticipantAposta(request, env);
  if (auth.error) return auth.error;
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const signes = lectura.cos?.signes;
  if (!Array.isArray(signes) || signes.length !== 15 ||
      !signes.slice(0, 14).every(s => ["1", "X", "2"].includes(s)) ||
      !/^\d-\d$/.test(String(signes[14] || ""))) {
    return respostaJSON({ error: "L'aposta ha de contenir 14 signes vàlids i el resultat exacte del Ple 15" }, 400);
  }
  const jornada = await env.NANU_DB.prepare(`
    SELECT j.id, j.estat_cicle, j.data_limit_apostes
    FROM jornades j
    JOIN temporades t ON t.id=j.temporada_id
    WHERE t.activa=1
    ORDER BY j.numero_jornada DESC
    LIMIT 1
  `).first();
  if (!jornada) return respostaJSON({ error: "No hi ha cap jornada disponible per introduir apostes" }, 404);
  if (jornada.estat_cicle !== "creada" || !Number.isFinite(Date.parse(jornada.data_limit_apostes)) ||
      Date.parse(jornada.data_limit_apostes) <= Date.now()) {
    return respostaJSON({ error: "El termini per introduir o modificar l'aposta ja s'ha tancat" }, 409);
  }
  const signesJson = JSON.stringify(signes);
  try {
    const canvi = await env.NANU_DB.prepare(`
      INSERT INTO apostes
        (jornada_id, usuari_id, codi_participant, signes_json, data_creacio, data_actualitzacio)
      SELECT ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      WHERE EXISTS (
        SELECT 1 FROM jornades
        WHERE id=? AND estat_cicle='creada'
          AND datetime(data_limit_apostes)>CURRENT_TIMESTAMP
      )
      ON CONFLICT(jornada_id, usuari_id) DO UPDATE SET
        codi_participant=excluded.codi_participant,
        signes_json=excluded.signes_json,
        data_actualitzacio=CURRENT_TIMESTAMP
      WHERE EXISTS (
        SELECT 1 FROM jornades
        WHERE id=? AND estat_cicle='creada'
          AND datetime(data_limit_apostes)>CURRENT_TIMESTAMP
      )
    `).bind(
      Number(jornada.id), Number(auth.participant.usuari_id), auth.participant.codi_participant,
      signesJson, Number(jornada.id), Number(jornada.id)
    ).run();
    if (canvi.meta?.changes !== 1) {
      return respostaJSON({ error: "El termini per introduir o modificar l'aposta ja s'ha tancat" }, 409);
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "desar_aposta_error", jornada_id: Number(jornada.id), message: String(error?.message || error) }));
    return respostaJSON({ error: "L'aposta no s'ha pogut guardar" }, 500);
  }
  return respostaJSON({ aposta_desar: true, signes });
}

async function gestionarJornadaPublica(request, env) {
  if (request.method !== "GET") return respostaJSON({ error: "Mètode no permès" }, 405);
  const jornada = await env.NANU_DB.prepare(`
    SELECT j.id, j.temporada_id, t.nom AS temporada, j.numero_jornada,
      j.data_jornada, j.data_limit_apostes, j.estat_cicle,
      j.lligues_json, j.partits_json
    FROM jornades j
    JOIN temporades t ON t.id=j.temporada_id
    WHERE j.estat_cicle IN ('publicada','en_joc','finalitzada')
    ORDER BY t.activa DESC, j.temporada_id DESC, j.numero_jornada DESC
    LIMIT 1
  `).first();
  if (!jornada) return respostaJSON({ jornada: null, resultats: null });
  let partits;
  let lligues;
  try {
    partits = JSON.parse(jornada.partits_json);
    lligues = JSON.parse(jornada.lligues_json);
  } catch {
    return respostaJSON({ error: "La configuració de la jornada desada a D1 no és vàlida" }, 500);
  }
  if (!Array.isArray(partits) || partits.length !== 15 || !Array.isArray(lligues)) {
    return respostaJSON({ error: "La configuració de la jornada desada a D1 és incompleta" }, 500);
  }
  const participantsResultat = await env.NANU_DB.prepare(`
    SELECT s.codi
    FROM socis s
    JOIN usuaris u ON u.soci_id=s.id
    WHERE s.estat='actiu' AND u.estat='actiu'
    ORDER BY s.codi
  `).all();
  const apostesResultat = await env.NANU_DB.prepare(`
    SELECT codi_participant, signes_json
    FROM apostes
    WHERE jornada_id=?
    ORDER BY codi_participant
  `).bind(Number(jornada.id)).all();
  const apostesDesades = new Map();
  for (const fila of apostesResultat.results || []) {
    try {
      const signes = JSON.parse(fila.signes_json);
      const codi = String(fila.codi_participant || "");
      if (/^[A-Z]{3}$/.test(codi) && Array.isArray(signes) &&
          signes.length === 15 && signes.every(s => typeof s === "string")) {
        apostesDesades.set(codi, signes);
      }
    } catch {}
  }
  const apostes = (participantsResultat.results || [])
    .map(fila => String(fila.codi || ""))
    .filter(codi => /^[A-Z]{3}$/.test(codi))
    .map(codi => ({
      nom: codi,
      signes: apostesDesades.get(codi) || Array(15).fill("?")
    }));
  const dadesFeed = await llegirResultatsJornada(env);
  const resultats = await obtenirResultatsJornada(env, jornada, dadesFeed);
  return respostaJSON({
    jornada: {
      temporadaId: Number(jornada.temporada_id),
      temporada: jornada.temporada,
      numeroJornada: Number(jornada.numero_jornada),
      dataJornada: jornada.data_jornada,
      dataLimitApostes: jornada.data_limit_apostes,
      estat: jornada.estat_cicle,
      lligues,
      partits,
      apostes
    },
    resultats: resultats ? {
      publicat: resultats.publicat,
      finalitzada: resultats.finalitzada,
      dataJornada: resultats.dataJornada,
      dataActualitzacio: resultats.dataActualitzacio,
      partits: treureMarcadorsInterns(resultats.partits)
    } : null
  });
}

async function gestionarLlistarJornades(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  const result = await env.NANU_DB.prepare(`
    SELECT j.id, j.temporada_id, t.nom AS temporada, j.numero_jornada, j.data_jornada,
      j.data_limit_apostes, j.estat_cicle AS estat, j.data_creacio, j.data_publicacio,
      j.lligues_json, j.partits_json,
      (SELECT COUNT(*) FROM apostes a WHERE a.jornada_id=j.id) AS total_apostes
    FROM jornades j JOIN temporades t ON t.id=j.temporada_id
    ORDER BY j.temporada_id DESC, j.numero_jornada DESC
  `).all();
  return respostaJSON({ jornades: result.results || [] });
}

async function gestionarCrearJornada(request, env) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "POST") return respostaJSON({ error: "Mètode no permès" }, 405);
  const lectura = await llegirJSON(request, 20000);
  if (lectura.error) return lectura.error;
  const cos = lectura.cos || {};
  const temporadaId = Number(cos.temporada_id);
  const dataJornada = textGestio(cos.data_jornada, 10);
  const dataLimitRaw = typeof cos.data_limit_apostes === "string" ? cos.data_limit_apostes : "";
  const dataLimit = Date.parse(dataLimitRaw);
  if (!Number.isSafeInteger(temporadaId) || temporadaId < 1) return respostaJSON({ error: "Selecciona una temporada vàlida" }, 400);
  if (!dataDDMMYYYYValida(dataJornada)) return respostaJSON({ error: "La data de la jornada no és vàlida" }, 400);
  if (!Number.isFinite(dataLimit) || dataLimit <= Date.now()) return respostaJSON({ error: "El termini per apostar ha de ser una data futura vàlida" }, 400);
  if (!Array.isArray(cos.lligues) || cos.lligues.length === 0 || cos.lligues.length > 30) return respostaJSON({ error: "Selecciona almenys una lliga" }, 400);
  const lligues = [...new Set(cos.lligues.map(Number))];
  if (lligues.some(id => !Number.isSafeInteger(id) || id < 1)) return respostaJSON({ error: "Hi ha un identificador de lliga no vàlid" }, 400);
  if (!Array.isArray(cos.partits) || cos.partits.length !== 15) return respostaJSON({ error: "Cal definir exactament 15 partits" }, 400);
  const partits = [];
  const numeros = new Set();
  for (const raw of cos.partits) {
    const numero = Number(raw?.numero);
    const idLeague = Number(raw?.idLeague);
    const local = textGestio(raw?.local, 60);
    const visitant = textGestio(raw?.visitant, 60);
    if (!Number.isInteger(numero) || numero < 1 || numero > 15 || numeros.has(numero) ||
        !Number.isSafeInteger(idLeague) || !lligues.includes(idLeague) ||
        !local || !visitant || local.toLocaleLowerCase() === visitant.toLocaleLowerCase()) {
      return respostaJSON({ error: "Un dels partits no és vàlid: revisa el número, la lliga i els dos equips" }, 400);
    }
    numeros.add(numero);
    partits.push({ numero, idLeague, local, visitant });
  }
  partits.sort((a,b) => a.numero-b.numero);
  const temporada = await env.NANU_DB.prepare("SELECT id, nom, activa FROM temporades WHERE id=?").bind(temporadaId).first();
  if (!temporada) return respostaJSON({ error: "No s'ha trobat la temporada" }, 404);
  if (Number(temporada.activa) !== 1) return respostaJSON({ error: "Només es poden crear jornades a la temporada activa" }, 409);
  await env.NANU_DB.prepare(`
    UPDATE jornades
    SET estat='publicada', estat_cicle='publicada',
        data_publicacio=COALESCE(data_publicacio, CURRENT_TIMESTAMP)
    WHERE temporada_id=? AND estat_cicle='creada'
      AND datetime(data_limit_apostes)<=CURRENT_TIMESTAMP
  `).bind(temporadaId).run();
  const oberta = await env.NANU_DB.prepare("SELECT id FROM jornades WHERE temporada_id=? AND estat='oberta' LIMIT 1").bind(temporadaId).first();
  if (oberta) return respostaJSON({ error: "Aquesta temporada ja té una jornada oberta" }, 409);
  const next = await env.NANU_DB.prepare("SELECT COALESCE(MAX(numero_jornada),0)+1 AS numero FROM jornades WHERE temporada_id=?").bind(temporadaId).first();
  const numeroJornada = Number(next?.numero || 1);
  try {
    const insert = await env.NANU_DB.prepare(`
      INSERT INTO jornades (temporada_id, numero_jornada, data_jornada, data_limit_apostes, lligues_json, partits_json, estat, estat_cicle)
      VALUES (?, ?, ?, ?, ?, ?, 'oberta', 'creada')
    `).bind(temporadaId, numeroJornada, dataJornada, new Date(dataLimit).toISOString(), JSON.stringify(lligues), JSON.stringify(partits)).run();
    return respostaJSON({ jornada_creada: true, jornada: { id: Number(insert.meta?.last_row_id), temporada_id: temporadaId, temporada: temporada.nom, numero_jornada: numeroJornada, data_jornada: dataJornada, data_limit_apostes: new Date(dataLimit).toISOString(), lligues, partits, estat: "creada" } }, 201);
  } catch {
    return respostaJSON({ error: "No s'ha pogut crear la jornada. Potser ja existeix una jornada oberta o hi ha un conflicte de numeració." }, 409);
  }
}

async function validarTOTPPerAccioAdmin(usuariId, codi, env) {
  if (typeof codi !== "string" || !/^\d{6}$/.test(codi)) return false;
  const fila = await env.NANU_DB.prepare(
    "SELECT secret_xifrat, vector_inicialitzacio, darrer_pas_validat FROM autenticacio_totp WHERE usuari_id=? AND estat='actiu' LIMIT 1"
  ).bind(usuariId).first();
  if (!fila) return false;
  let pas;
  try {
    const secret = await desxifrarSecretTOTP(fila.secret_xifrat, fila.vector_inicialitzacio, env);
    pas = await verificarTOTP(secret, codi, fila.darrer_pas_validat);
  } catch { return false; }
  if (pas === null) return false;
  const actualitzacio = await env.NANU_DB.prepare(
    "UPDATE autenticacio_totp SET darrer_pas_validat=? WHERE usuari_id=? AND estat='actiu' AND (darrer_pas_validat IS NULL OR darrer_pas_validat<?)"
  ).bind(pas, usuariId, pas).run();
  return actualitzacio.meta?.changes === 1;
}

function validarDadesJornada(cos) {
  const dataJornada = textGestio(cos?.data_jornada, 10);
  const dataLimit = Date.parse(typeof cos?.data_limit_apostes === "string" ? cos.data_limit_apostes : "");
  if (!dataDDMMYYYYValida(dataJornada)) throw new Error("La data de la jornada no és vàlida");
  if (!Number.isFinite(dataLimit)) throw new Error("La data límit d'apostes no és vàlida");
  if (!Array.isArray(cos.lligues) || cos.lligues.length === 0 || cos.lligues.length > 30) throw new Error("Selecciona almenys una lliga");
  const lligues = [...new Set(cos.lligues.map(Number))];
  if (lligues.some(id => !Number.isSafeInteger(id) || id < 1)) throw new Error("Hi ha un identificador de lliga no vàlid");
  if (!Array.isArray(cos.partits) || cos.partits.length !== 15) throw new Error("Cal definir exactament 15 partits");
  const partits = [];
  const numeros = new Set();
  for (const raw of cos.partits) {
    const numero = Number(raw?.numero), idLeague = Number(raw?.idLeague);
    const local = textGestio(raw?.local, 60), visitant = textGestio(raw?.visitant, 60);
    if (!Number.isInteger(numero) || numero < 1 || numero > 15 || numeros.has(numero) ||
        !Number.isSafeInteger(idLeague) || !lligues.includes(idLeague) ||
        !local || !visitant || local.toLocaleLowerCase() === visitant.toLocaleLowerCase()) {
      throw new Error("Un dels partits no és vàlid: revisa el número, la lliga i els dos equips");
    }
    numeros.add(numero); partits.push({ numero, idLeague, local, visitant });
  }
  if (numeros.size !== 15) throw new Error("Cal definir els 15 números de partit");
  partits.sort((a,b) => a.numero-b.numero);
  return { dataJornada, dataLimit, lligues, partits };
}

async function gestionarEditarJornada(request, env, idRaw) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "POST" || !/^\d+$/.test(idRaw || "")) return respostaJSON({ error: "Identificador o mètode no vàlid" }, 400);
  const lectura = await llegirJSON(request, 20000);
  if (lectura.error) return lectura.error;
  let dades;
  try { dades = validarDadesJornada(lectura.cos || {}); }
  catch (error) { return respostaJSON({ error: error.message }, 400); }
  const jornada = await env.NANU_DB.prepare("SELECT id, estat_cicle FROM jornades WHERE id=?").bind(Number(idRaw)).first();
  if (!jornada) return respostaJSON({ error: "No s'ha trobat la jornada" }, 404);
  if (!["creada","publicada"].includes(jornada.estat_cicle)) return respostaJSON({ error: "Només es poden editar jornades creades o publicades" }, 409);
  const total = await env.NANU_DB.prepare("SELECT COUNT(*) AS total FROM apostes WHERE jornada_id=?").bind(Number(idRaw)).first();
  const result = await env.NANU_DB.prepare(`
    UPDATE jornades SET data_jornada=?, data_limit_apostes=?, lligues_json=?, partits_json=?
    WHERE id=? AND estat_cicle IN ('creada','publicada')
  `).bind(dades.dataJornada, new Date(dades.dataLimit).toISOString(), JSON.stringify(dades.lligues), JSON.stringify(dades.partits), Number(idRaw)).run();
  if (result.meta?.changes !== 1) return respostaJSON({ error: "La jornada ha canviat d'estat i no s'ha pogut editar" }, 409);
  return respostaJSON({ jornada_actualitzada: true, apostes_afectades: Number(total?.total || 0) });
}

async function gestionarEliminarJornada(request, env, idRaw) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "POST" || !/^\d+$/.test(idRaw || "")) return respostaJSON({ error: "Identificador o mètode no vàlid" }, 400);
  const lectura = await llegirJSON(request, 4096);
  if (lectura.error) return lectura.error;
  const codi = typeof lectura.cos?.codi === "string" ? lectura.cos.codi : "";
  const jornada = await env.NANU_DB.prepare("SELECT id, estat_cicle FROM jornades WHERE id=?").bind(Number(idRaw)).first();
  if (!jornada) return respostaJSON({ error: "No s'ha trobat la jornada" }, 404);
  if (jornada.estat_cicle === "finalitzada") return respostaJSON({ error: "No es pot eliminar una jornada finalitzada" }, 409);
  if (!await validarTOTPPerAccioAdmin(auth.sessio.usuari_id, codi, env)) {
    return respostaJSON({ error: "Codi TOTP incorrecte o ja utilitzat" }, 401);
  }
  try {
    await env.NANU_DB.batch([
      env.NANU_DB.prepare("UPDATE jornades SET estat='oberta' WHERE id=?").bind(Number(idRaw)),
      env.NANU_DB.prepare("DELETE FROM apostes WHERE jornada_id=?").bind(Number(idRaw)),
      env.NANU_DB.prepare("DELETE FROM jornada_resultats WHERE jornada_id=?").bind(Number(idRaw)),
      env.NANU_DB.prepare("DELETE FROM jornades WHERE id=? AND estat_cicle<>'finalitzada'").bind(Number(idRaw))
    ]);
  } catch {
    return respostaJSON({ error: "No s'ha pogut eliminar la jornada i les seves apostes" }, 409);
  }
  return respostaJSON({ jornada_eliminada: true });
}

const ESTATS_PARTIT_FINALITZAT = new Set(["FT", "AET", "PEN", "AP", "AWD", "WO"]);

function normalitzarEquip(valor) {
  return String(valor || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("ca").replace(/[^a-z0-9]/g, "");
}

function resultatsDeJornada(dades, jornada) {
  if (!dades || dades.dataJornada !== jornada.data_jornada ||
      (dades.temporadaId !== undefined && Number(dades.temporadaId) !== Number(jornada.temporada_id)) ||
      (dades.numeroJornada !== undefined && Number(dades.numeroJornada) !== Number(jornada.numero_jornada)) ||
      !Array.isArray(dades.partits) || dades.partits.length !== 15) return null;
  let configurats;
  try { configurats = JSON.parse(jornada.partits_json); } catch { return null; }
  if (!Array.isArray(configurats) || configurats.length !== 15) return null;
  const mapa = new Map(dades.partits.map(p => [Number(p.numero), p]));
  const coincideixen = configurats.every(p => {
    const r = mapa.get(Number(p.numero));
    return r && normalitzarEquip(p.local) === normalitzarEquip(r.local) &&
      normalitzarEquip(p.visitant) === normalitzarEquip(r.visitant);
  });
  return coincideixen ? dades.partits : null;
}

async function llegirResultatsD1(env, jornada) {
  const fila = await env.NANU_DB.prepare(
    "SELECT partits_json, publicat, data_actualitzacio FROM jornada_resultats WHERE jornada_id=?"
  ).bind(Number(jornada.id)).first();
  if (!fila) return null;
  try {
    const partits = JSON.parse(fila.partits_json);
    const configurats = JSON.parse(jornada.partits_json);
    if (!Array.isArray(partits) || partits.length !== 15 ||
        !Array.isArray(configurats) || configurats.length !== 15) return null;
    const mapa = new Map(partits.map(p => [Number(p.numero), p]));
    const coincideixen = configurats.every(p => {
      const r = mapa.get(Number(p.numero));
      return r && normalitzarEquip(p.local) === normalitzarEquip(r.local) &&
        normalitzarEquip(p.visitant) === normalitzarEquip(r.visitant);
    });
    return coincideixen ? { fila, partits } : null;
  } catch {
    return null;
  }
}

function combinarResultatsAmbD1(partitsFeed, partitsD1) {
  if (!Array.isArray(partitsD1)) return partitsFeed;
  const mapaD1 = new Map(partitsD1.map(p => [Number(p.numero), p]));
  if (!Array.isArray(partitsFeed)) return partitsD1;
  return partitsFeed.map(partit => {
    const desat = mapaD1.get(Number(partit.numero));
    if (!desat) return partit;
    const ambMetadades = {
      ...partit,
      fixtureId: partit.fixtureId ?? desat.fixtureId,
      dataInici: partit.dataInici ?? desat.dataInici,
      senseInformacio: desat.senseInformacio ?? partit.senseInformacio
    };
    if (desat._manualitzat !== true) return ambMetadades;
    return { ...ambMetadades, ...desat, dataInici: partit.dataInici ?? desat.dataInici };
  });
}

async function obtenirResultatsJornada(env, jornada, dadesFeed) {
  const partitsFeed = resultatsDeJornada(dadesFeed, jornada);
  const desats = await llegirResultatsD1(env, jornada);
  if (!partitsFeed && !desats) return null;
  const partits = combinarResultatsAmbD1(partitsFeed, desats?.partits);
  return {
    temporadaId: Number(jornada.temporada_id),
    numeroJornada: Number(jornada.numero_jornada),
    publicat: true,
    finalitzada: jornada.estat_cicle === "finalitzada",
    dataJornada: jornada.data_jornada,
    dataActualitzacio: desats?.fila.data_actualitzacio ?? dadesFeed?.dataActualitzacio ?? new Date().toISOString(),
    partits,
    _filaD1: desats?.fila ?? null,
    _partitsD1: desats?.partits ?? null
  };
}

function treureMarcadorsInterns(partits) {
  return partits.map(({ _manualitzat, ...partit }) => partit);
}

function partitAmbResultatValid(p) {
  const numero = Number(p?.numero);
  const estat = String(p?.strStatus || "").trim().toUpperCase();
  const marcador = Number.isInteger(p?.intHomeScore) && p.intHomeScore >= 0 &&
    Number.isInteger(p?.intAwayScore) && p.intAwayScore >= 0;
  if (!ESTATS_PARTIT_FINALITZAT.has(estat) || !marcador) return false;
  return numero === 15
    ? /^\d{1,2}-\d{1,2}$/.test(String(p?.signe || ""))
    : ["1", "X", "2"].includes(String(p?.signe || ""));
}

function haArribatIniciPrimerPartit(resultats, ara = Date.now()) {
  if (!Array.isArray(resultats) || resultats.length === 0) return false;
  const inicis = resultats
    .map(partit => Date.parse(partit?.dataInici || ""))
    .filter(Number.isFinite);
  if (inicis.length === 0) return false;
  return Math.min(...inicis) <= ara;
}

function resultatsSenseDades(jornada) {
  try {
    return JSON.parse(jornada.partits_json).map(p => ({
      numero: Number(p.numero), local: p.local, visitant: p.visitant,
      signe: "-", strStatus: "NS", intHomeScore: null, intAwayScore: null
    }));
  } catch { return []; }
}

async function llegirResultatsJornada(env) {
  if (!env.JORNADA_RESULTATS_URL) return null;
  try {
    const url = new URL(env.JORNADA_RESULTATS_URL);
    url.searchParams.set("_nanu", String(Date.now()));
    const response = await fetch(url.toString(), {
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(10000)
    });
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.warn(JSON.stringify({ event: "consulta_resultats_error", message: String(error?.message || error) }));
    return null;
  }
}


async function enviarResultatsGitHub(env, dades) {
  if (!env.GITHUB_TOKEN) throw new Error("Falta configurar el secret GITHUB_TOKEN al Worker de proves.");
  const brancaProves = "fase-06-gestio-temporades-jornades";
  const ref = typeof env.GITHUB_REF === "string" ? env.GITHUB_REF.trim() : "";
  if (ref !== brancaProves) {
    console.error(JSON.stringify({ event: "github_dispatch_blocked", ref: ref || null }));
    throw new Error("L'actualització de resultats només està autoritzada a la branca de proves de NANU.");
  }
  const resultatsFile = typeof env.GITHUB_RESULTATS_FILE === "string" ? env.GITHUB_RESULTATS_FILE.trim() : "";
  if (!["resultats.json", "resultats-prova-temporal.json"].includes(resultatsFile)) {
    throw new Error("El Worker no té un fitxer de resultats autoritzat per sincronitzar.");
  }
  const response = await fetch("https://api.github.com/repos/ponzoc/nanu/actions/workflows/execute-actions.yml/dispatches", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "NANU-Worker"
    },
    body: JSON.stringify({
      ref,
      inputs: {
        action: "desar-resultats-manuals",
        isTest: "false",
        payload: JSON.stringify(dades),
        resultatsFile
      }
    })
  });
  if (response.status !== 204) {
    const detall = await response.text();
    console.error(JSON.stringify({ event: "github_dispatch_error", status: response.status, detall: detall.slice(0, 400) }));
    throw new Error("No s'ha pogut enviar l'actualització de resultats a GitHub Actions.");
  }
}

async function gestionarLlegirResultatsJornada(request, env, idRaw) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "GET" || !/^\d+$/.test(idRaw || "")) return respostaJSON({ error: "Identificador o mètode no vàlid" }, 400);
  const jornada = await env.NANU_DB.prepare(
    "SELECT id, temporada_id, numero_jornada, data_jornada, estat_cicle, partits_json FROM jornades WHERE id=?"
  ).bind(Number(idRaw)).first();
  if (!jornada) return respostaJSON({ error: "No s'ha trobat la jornada" }, 404);
  if (!["en_joc", "finalitzada"].includes(jornada.estat_cicle)) {
    return respostaJSON({ error: "Només es poden revisar els resultats d'una jornada en joc o finalitzada" }, 409);
  }
  const desats = await llegirResultatsD1(env, jornada);
  if (jornada.estat_cicle === "finalitzada") {
    if (!desats) return respostaJSON({ error: "La jornada finalitzada encara no té resultats consolidats vàlids a D1" }, 409);
    return respostaJSON({ resultats: {
      temporadaId: Number(jornada.temporada_id), numeroJornada: Number(jornada.numero_jornada),
      dataJornada: jornada.data_jornada, publicat: Number(desats.fila.publicat) === 1, finalitzada: true,
      dataActualitzacio: desats.fila.data_actualitzacio, partits: desats.partits
    }});
  }
  const dadesFeed = await llegirResultatsJornada(env);
  const partitsFeed = resultatsDeJornada(dadesFeed, jornada);
  if (!partitsFeed && !desats) {
    return respostaJSON({ error: "No s'han trobat resultats de la jornada ni a D1 ni al fitxer de resultats" }, 404);
  }
  return respostaJSON({ resultats: {
    temporadaId: Number(jornada.temporada_id), numeroJornada: Number(jornada.numero_jornada),
    publicat: true, finalitzada: false, dataJornada: jornada.data_jornada,
    dataActualitzacio: desats?.fila.data_actualitzacio ?? dadesFeed?.dataActualitzacio ?? new Date().toISOString(),
    partits: combinarResultatsAmbD1(partitsFeed, desats?.partits)
  }});
}

async function gestionarDesarResultatsJornada(request, env, idRaw) {
  const auth = await autoritzarAdministrador(request, env);
  if (auth.error) return auth.error;
  if (request.method !== "POST" || !/^\d+$/.test(idRaw || "")) return respostaJSON({ error: "Identificador o mètode no vàlid" }, 400);
  const lectura = await llegirJSON(request, 30000);
  if (lectura.error) return lectura.error;
  const jornada = await env.NANU_DB.prepare(
    "SELECT id, temporada_id, numero_jornada, data_jornada, estat_cicle, partits_json FROM jornades WHERE id=?"
  ).bind(Number(idRaw)).first();
  if (!jornada) return respostaJSON({ error: "No s'ha trobat la jornada" }, 404);
  if (!["en_joc", "finalitzada"].includes(jornada.estat_cicle)) {
    return respostaJSON({ error: "Només es poden modificar els resultats d'una jornada en joc o finalitzada" }, 409);
  }
  const entrada = lectura.cos?.resultats;
  if (!entrada || entrada.dataJornada !== jornada.data_jornada ||
      typeof entrada.dataActualitzacio !== "string" ||
      !Array.isArray(entrada.partits) || entrada.partits.length !== 15) {
    return respostaJSON({ error: "Les dades dels resultats no corresponen a aquesta jornada o són incompletes" }, 400);
  }
  let configurats;
  try { configurats = JSON.parse(jornada.partits_json); } catch {
    return respostaJSON({ error: "La configuració de la jornada no és vàlida" }, 500);
  }
  const desats = await llegirResultatsD1(env, jornada);
  if (desats && entrada.dataActualitzacio !== desats.fila.data_actualitzacio) {
    return respostaJSON({ error: "Aquests resultats s'han modificat des que els has carregat. Torna a carregar-los abans de desar per evitar sobreescriure canvis més recents." }, 409);
  }
  const dadesFeed = await llegirResultatsJornada(env);
  const partitsFeed = resultatsDeJornada(dadesFeed, jornada);
  if (!partitsFeed && !desats) {
    return respostaJSON({ error: "No es poden desar els resultats perquè no hi ha una versió de referència de la jornada" }, 409);
  }
  const mapaConfigurats = new Map(configurats.map(p => [Number(p.numero), p]));
  const mapaFeed = new Map((partitsFeed || []).map(p => [Number(p.numero), p]));
  const mapaD1 = new Map((desats?.partits || []).map(p => [Number(p.numero), p]));
  const numeros = new Set();
  const partits = [];
  for (const raw of entrada.partits) {
    const numero = Number(raw?.numero), configurat = mapaConfigurats.get(numero);
    const estat = typeof raw?.strStatus === "string" ? raw.strStatus.trim().toUpperCase() : "";
    const local = raw?.intHomeScore, visitant = raw?.intAwayScore;
    if (!configurat || numeros.has(numero) || !/^[A-Z0-9 _-]{1,15}$/.test(estat) ||
        !(local === null || (Number.isInteger(local) && local >= 0 && local <= 99)) ||
        !(visitant === null || (Number.isInteger(visitant) && visitant >= 0 && visitant <= 99))) {
      return respostaJSON({ error: "Hi ha un resultat o estat de partit no vàlid" }, 400);
    }
    numeros.add(numero);
    const acabat = ESTATS_PARTIT_FINALITZAT.has(estat) && Number.isInteger(local) && Number.isInteger(visitant);
    const signe = acabat
      ? (numero === 15 ? `${local}-${visitant}` : local > visitant ? "1" : local < visitant ? "2" : "X")
      : "-";
    const feed = mapaFeed.get(numero);
    const previD1 = mapaD1.get(numero);
    const estatFeed = String(feed?.strStatus || "NS").trim().toUpperCase();
    const manualitzat = feed
      ? estat !== estatFeed || local !== (feed.intHomeScore ?? null) || visitant !== (feed.intAwayScore ?? null)
      : Boolean(previD1?._manualitzat) ||
        estat !== String(previD1?.strStatus || "NS").trim().toUpperCase() ||
        local !== (previD1?.intHomeScore ?? null) || visitant !== (previD1?.intAwayScore ?? null);
    partits.push({
      ...(feed || {}), ...(previD1 || {}), ...raw,
      numero, local: configurat.local, visitant: configurat.visitant,
      dataInici: feed?.dataInici ?? raw.dataInici ?? previD1?.dataInici,
      strStatus: estat, intHomeScore: local, intAwayScore: visitant, signe,
      _manualitzat: manualitzat
    });
  }
  if (numeros.size !== 15) return respostaJSON({ error: "Cal incloure els 15 partits" }, 400);
  partits.sort((a, b) => a.numero - b.numero);
  const dataActualitzacio = new Date().toISOString();
  const partitsJson = JSON.stringify(partits);
  try {
    if (desats) {
      const canvi = await env.NANU_DB.prepare(`
        UPDATE jornada_resultats
        SET partits_json=?, publicat=1, data_actualitzacio=?
        WHERE jornada_id=? AND data_actualitzacio=?
      `).bind(partitsJson, dataActualitzacio, Number(idRaw), desats.fila.data_actualitzacio).run();
      if (canvi.meta?.changes !== 1) {
        return respostaJSON({ error: "Els resultats han canviat mentre els desaves. Torna a carregar-los i repeteix l'edició." }, 409);
      }
    } else {
      const canvi = await env.NANU_DB.prepare(`
        INSERT INTO jornada_resultats (jornada_id, partits_json, publicat, data_actualitzacio)
        VALUES (?, ?, 1, ?)
        ON CONFLICT(jornada_id) DO NOTHING
      `).bind(Number(idRaw), partitsJson, dataActualitzacio).run();
      if (canvi.meta?.changes !== 1) {
        return respostaJSON({ error: "Una altra operació ha desat resultats abans que aquesta. Torna a carregar-los." }, 409);
      }
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "desar_resultats_d1_error", jornada_id: Number(idRaw), message: String(error?.message || error) }));
    return respostaJSON({ error: "No s'han pogut desar els resultats a D1" }, 500);
  }

  let sincronitzacioFitxer = false;
  let avisSincronitzacio = null;
  const coincideixFitxer = partitsFeed !== null;
  if (coincideixFitxer) {
    try {
      await enviarResultatsGitHub(env, {
        temporadaId: Number(jornada.temporada_id),
        numeroJornada: Number(jornada.numero_jornada),
        publicat: true, finalitzada: jornada.estat_cicle === "finalitzada",
        dataJornada: jornada.data_jornada, dataActualitzacio,
        partits: treureMarcadorsInterns(partits)
      });
      sincronitzacioFitxer = true;
    } catch (error) {
      avisSincronitzacio = "Els resultats ja són segurs a D1, però no s'ha pogut iniciar la sincronització del fitxer JSON.";
      console.warn(JSON.stringify({ event: "sincronitzacio_resultats_pendent", jornada_id: Number(idRaw), message: String(error?.message || error) }));
    }
  } else {
    avisSincronitzacio = "Els resultats ja són segurs a D1. El fitxer JSON no conté aquesta jornada i no s'ha modificat.";
  }
  return respostaJSON({
    resultats_desar: true, sincronitzacio_fitxer: sincronitzacioFitxer,
    avis_sincronitzacio: avisSincronitzacio, dataActualitzacio
  });
}

async function actualitzarEstatsJornades(env) {
  const publicacio = await env.NANU_DB.prepare(`
    UPDATE jornades SET estat='publicada', estat_cicle='publicada',
      data_publicacio=COALESCE(data_publicacio, CURRENT_TIMESTAMP)
    WHERE estat_cicle='creada' AND datetime(data_limit_apostes) <= datetime('now')
  `).run();

  const dadesFeed = await llegirResultatsJornada(env);
  const candidates = await env.NANU_DB.prepare(`
    SELECT id, temporada_id, numero_jornada, data_jornada, partits_json, estat_cicle
    FROM jornades WHERE estat_cicle IN ('publicada','en_joc')
  `).all();
  let jornadesEnJoc = 0;
  let jornadesFinalitzades = 0;
  let resultatsSincronitzatsD1 = 0;

  for (const jornada of candidates.results || []) {
    const dadesJornada = await obtenirResultatsJornada(env, jornada, dadesFeed);
    const resultats = dadesJornada?.partits ?? null;
    if (jornada.estat_cicle === "publicada") {
      if (!haArribatIniciPrimerPartit(resultats)) continue;
      const canvi = await env.NANU_DB.prepare(`
        UPDATE jornades SET estat_cicle='en_joc'
        WHERE id=? AND estat_cicle='publicada'
      `).bind(jornada.id).run();
      jornadesEnJoc += canvi.meta?.changes || 0;
      if (canvi.meta?.changes !== 1) continue;
    }

    const filaD1 = dadesJornada?._filaD1;
    const partitsD1 = dadesJornada?._partitsD1;
    if (filaD1 && Array.isArray(resultats) &&
        JSON.stringify(partitsD1) !== JSON.stringify(resultats)) {
      const dataActualitzacio = new Date().toISOString();
      const canvi = await env.NANU_DB.prepare(`
        UPDATE jornada_resultats
        SET partits_json=?, data_actualitzacio=?
        WHERE jornada_id=? AND data_actualitzacio=?
      `).bind(JSON.stringify(resultats), dataActualitzacio, jornada.id, filaD1.data_actualitzacio).run();
      if (canvi.meta?.changes === 1) resultatsSincronitzatsD1 += 1;
    }

    const totsFinalitzats = Array.isArray(resultats) && resultats.length === 15 &&
      resultats.every(partitAmbResultatValid);
    if (!totsFinalitzats) continue;

    const consolidats = resultats;
    const dataActualitzacio = new Date().toISOString();
    try {
      await env.NANU_DB.batch([
        env.NANU_DB.prepare(`
          INSERT INTO jornada_resultats (jornada_id, partits_json, publicat, data_actualitzacio)
          VALUES (?, ?, 1, ?)
          ON CONFLICT(jornada_id) DO UPDATE SET
            partits_json=excluded.partits_json, publicat=1, data_actualitzacio=excluded.data_actualitzacio
        `).bind(jornada.id, JSON.stringify(consolidats), dataActualitzacio),
        env.NANU_DB.prepare(`
          UPDATE jornades SET estat='publicada', estat_cicle='finalitzada'
          WHERE id=? AND estat_cicle='en_joc'
        `).bind(jornada.id)
      ]);
      try {
        await enviarResultatsGitHub(env, {
          temporadaId: Number(jornada.temporada_id),
          numeroJornada: Number(jornada.numero_jornada),
          publicat: true, finalitzada: true, dataJornada: jornada.data_jornada,
          dataActualitzacio, partits: treureMarcadorsInterns(consolidats)
        });
      } catch (error) {
        console.warn(JSON.stringify({ event: "sincronitzacio_finalitzacio_fitxer_error", jornada_id: jornada.id, message: String(error?.message || error) }));
      }
      jornadesFinalitzades += 1;
    } catch (error) {
      console.error(JSON.stringify({ event: "finalitzacio_jornada_error", jornada_id: jornada.id, message: String(error?.message || error) }));
    }
  }

  return {
    jornades_publicades: publicacio.meta?.changes || 0,
    jornades_en_joc: jornadesEnJoc,
    resultats_sincronitzats_d1: resultatsSincronitzatsD1,
    jornades_finalitzades: jornadesFinalitzades
  };
}

export default {
  async scheduled(controller, env) {
    if (!["1 * * * *", "*/15 * * * *"].includes(controller.cron)) return;
    console.log(JSON.stringify({
      event: "inici_actualitzacio_estats_jornades",
      cron: controller.cron,
      scheduled_time: new Date(controller.scheduledTime).toISOString()
    }));
    const resultat = await actualitzarEstatsJornades(env);
    console.log(JSON.stringify({
      event: "actualitzacio_estats_jornades",
      cron: controller.cron,
      scheduled_time: new Date(controller.scheduledTime).toISOString(),
      ...resultat
    }));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const origenPermes = env.ORIGEN_PERMES || ORIGEN_PERMES_PER_DEFECTE;
    const cors = capçaleresCORS(origin, origenPermes);

    if (request.method === "OPTIONS") {
      if (origin !== origenPermes) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname.startsWith("/auth/") && origin !== origenPermes) {
      return respostaJSON({ error: "Origen no autoritzat" }, 403);
    }

    if (url.pathname.startsWith("/public/") && origin !== origenPermes) {
      return respostaJSON({ error: "Origen no autoritzat" }, 403);
    }

    let response;
    if (url.pathname === "/auth/aposta" && request.method === "GET") {
      response = await gestionarLlegirAposta(request, env);
    } else if (url.pathname === "/auth/aposta" && request.method === "POST") {
      response = await gestionarDesarAposta(request, env);
    } else if (url.pathname === "/public/ranquing") {
      response = await gestionarRanquingPublic(request, env);
    } else if (url.pathname === "/public/jornada") {
      response = await gestionarJornadaPublica(request, env);
    } else if (url.pathname === "/health") {
      response = respostaJSON({ service: "nanu-api", status: "ok" });
    } else if (url.pathname === "/health/db") {
      try {
        const result = await env.NANU_DB.prepare("SELECT 1 AS connected").first();
        response = respostaJSON({ service: "nanu-api", database: result?.connected === 1 ? "connected" : "error" }, result?.connected === 1 ? 200 : 500);
      } catch {
        response = respostaJSON({ service: "nanu-api", database: "error" }, 500);
      }
    } else if (url.pathname === "/health/crypto") {
      const checks = await comprovarCriptografia(env);
      const success = Object.values(checks).every(Boolean);
      response = respostaJSON({ service: "nanu-api", cryptography: success ? "ok" : "error", checks }, success ? 200 : 500);
    } else if (url.pathname === "/auth/activate/start") {
      response = await gestionarIniciActivacio(request, env);
    } else if (url.pathname === "/auth/activate/verify") {
      response = await gestionarVerificacioActivacio(request, env);
    } else if (url.pathname === "/auth/bootstrap") {
      response = await gestionarBootstrap(request, env);
    } else if (url.pathname === "/auth/invitations" && request.method === "GET") {
      response = await gestionarLlistarInvitacions(request, env);
    } else if (url.pathname === "/auth/invitations" && request.method === "DELETE") {
      response = await gestionarEliminarInvitacio(request, env, url.searchParams.get("id"));
    } else if (url.pathname === "/auth/invitations") {
      response = await gestionarNovaInvitacio(request, env);
    } else if (url.pathname === "/auth/admin/users" && request.method === "GET") {
      response = await gestionarLlistarUsuaris(request, env);
    } else if (url.pathname === "/auth/admin/users/status") {
      response = await gestionarCanviEstatUsuari(request, env);
    } else if (url.pathname === "/auth/admin/users/code") {
      response = await gestionarCanviCodiParticipant(request, env);
    } else if (url.pathname === "/auth/admin/users/email") {
      response = await gestionarCanviCorreuUsuari(request, env);
    } else if (url.pathname === "/auth/admin/users/reset") {
      response = await gestionarRestablimentAccesUsuari(request, env);
    } else if (url.pathname === "/auth/admin/users/delete") {
      response = await gestionarEliminacioDefinitivaUsuari(request, env);
    } else if (url.pathname === "/auth/admin/temporades" && request.method === "GET") {
      response = await gestionarLlistarTemporades(request, env);
    } else if (url.pathname === "/auth/admin/temporades") {
      response = await gestionarCrearTemporada(request, env);
    } else if (url.pathname === "/auth/admin/temporades/nom") {
      response = await gestionarCanviarNomTemporada(request, env);
    } else if (url.pathname === "/auth/admin/jornades" && request.method === "GET") {
      response = await gestionarLlistarJornades(request, env);
    } else if (/^\/auth\/admin\/jornades\/\d+\/resultats$/.test(url.pathname) && request.method === "GET") {
      response = await gestionarLlegirResultatsJornada(request, env, url.pathname.split("/")[4]);
    } else if (/^\/auth\/admin\/jornades\/\d+\/resultats$/.test(url.pathname) && request.method === "POST") {
      response = await gestionarDesarResultatsJornada(request, env, url.pathname.split("/")[4]);
    } else if (/^\/auth\/admin\/jornades\/\d+\/editar$/.test(url.pathname)) {
      response = await gestionarEditarJornada(request, env, url.pathname.split("/")[4]);
    } else if (/^\/auth\/admin\/jornades\/\d+\/eliminar$/.test(url.pathname)) {
      response = await gestionarEliminarJornada(request, env, url.pathname.split("/")[4]);
    } else if (url.pathname === "/auth/admin/jornades") {
      response = await gestionarCrearJornada(request, env);
    } else if (url.pathname === "/auth/login") {
      response = await gestionarLogin(request, env);
    } else if (url.pathname === "/auth/totp/verify") {
      response = await gestionarVerificacioTOTP(request, env);
    } else if (url.pathname === "/auth/password/change") {
      response = await gestionarCanviContrasenya(request, env);
    } else if (url.pathname === "/auth/recovery-codes/regenerate") {
      response = await gestionarRegeneracioCodisRecuperacio(request, env);
    } else if (url.pathname === "/auth/session") {
      response = await gestionarSessio(request, env);
    } else if (url.pathname === "/auth/logout") {
      response = await gestionarLogout(request, env);
    } else {
      response = respostaJSON({ error: "Not Found" }, 404);
    }

    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "no-referrer");
    return new Response(response.body, { status: response.status, headers });
  }
};

