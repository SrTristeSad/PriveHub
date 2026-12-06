/**
 * ============================================================================
 * GERENCIADOR DE ACESSOS E JSON — PROJETO INDEPENDENTE (ADMIN)
 * ============================================================================
 * Mantém um banco JSON privado no Google Drive
 * para criar, liberar, renovar, editar e bloquear códigos de acesso.
 */

const MANAGER_CONFIG = {
  TITLE: 'PriveHub | Gerenciador de Acessos',
  DATABASE_NAME: 'privehub-clientes.json',
  SESSION_TTL_SECONDS: 21600 // 6 horas
};

const PROPS = {
  DATABASE_ID: 'PRIVEHUB_CLIENTS_JSON_ID_V1',
  ADMIN_PASS: 'ADMIN_MANAGER_PASSWORD_V1'
};

const VALID_PLANS = ['BASICO', 'PREMIUM', 'VIP'];
const PLAN_LABELS = { BASICO: 'Básico', PREMIUM: 'Premium', VIP: 'VIP' };

function doGet() {
  requireOwner_();
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(MANAGER_CONFIG.TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=5');
}

/* Configuração do banco privado: execute no editor do Apps Script. */
function requireOwner_() {
  const active = Session.getActiveUser().getEmail();
  const effective = Session.getEffectiveUser().getEmail();
  if (!active || !effective || active.toLowerCase() !== effective.toLowerCase()) {
    throw new Error('Operacao exclusiva do proprietario.');
  }
}


/** JSON versionado, privado, identificado exclusivamente pelo ID do arquivo. */
function validYmd_(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function validCode_(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    value === value.trim().toUpperCase() && !/[\x00-\x1f\x7f]/.test(value);
}

function validateDatabase_(db) {
  if (!db || db.schemaVersion !== 1 || !Number.isSafeInteger(db.revision) || db.revision < 0 ||
      !Number.isSafeInteger(db.nextId) || db.nextId < 1 || !Array.isArray(db.clients)) {
    throw new Error('Banco JSON inválido ou versão incompatível.');
  }
  const ids = new Set(), codes = new Set();
  db.clients.forEach(c => {
    if (!c || !Number.isSafeInteger(c.id) || c.id < 1 || c.id >= db.nextId ||
        ids.has(c.id) || !validCode_(c.codigo) || codes.has(c.codigo) ||
        typeof c.nome !== 'string' || !c.nome.trim() ||
        !['BASICO', 'PREMIUM', 'VIP'].includes(c.plano) ||
        !validYmd_(c.dataCriacao) || !validYmd_(c.dataValidade) ||
        !['ATIVO', 'BLOQUEADO', 'EXPIRADO'].includes(c.status) ||
        typeof c.observacoes !== 'string') {
      throw new Error('Registro inválido ou duplicado no banco JSON.');
    }
    ids.add(c.id); codes.add(c.codigo);
  });
  return db;
}

function assertPrivateFile_(file) {
  const owner = file.getOwner();
  const email = Session.getEffectiveUser().getEmail().toLowerCase();
  if (file.isTrashed() || file.getSharingAccess() !== DriveApp.Access.PRIVATE ||
      !owner || !email || owner.getEmail().toLowerCase() !== email ||
      file.getEditors().concat(file.getViewers()).some(u => u.getEmail().toLowerCase() !== email)) {
    throw new Error('O banco JSON deve permanecer privado e pertencer à conta proprietária.');
  }
  return file;
}

function readDatabase_(file) {
  return validateDatabase_(JSON.parse(file.getBlob().getDataAsString('UTF-8')));
}

function databaseFile_(propertyName) {
  const id = PropertiesService.getScriptProperties().getProperty(propertyName);
  if (!id) throw new Error('Banco JSON não configurado.');
  return assertPrivateFile_(DriveApp.getFileById(id));
}


function configurarGerenciador() {
  requireOwner_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    let id = props.getProperty(PROPS.DATABASE_ID);
    if (!id) {
      const initial = {schemaVersion: 1, revision: 0, nextId: 1, clients: []};
      const file = DriveApp.createFile(MANAGER_CONFIG.DATABASE_NAME, JSON.stringify(initial, null, 2), 'application/json');
      assertPrivateFile_(file);
      id = file.getId();
      props.setProperty(PROPS.DATABASE_ID, id);
    }
    const file = databaseFile_(PROPS.DATABASE_ID);
    readDatabase_(file);
    let pass = props.getProperty(PROPS.ADMIN_PASS);
    if (!pass) {
      pass = 'ADM-' + Utilities.getUuid().replace(/-/g, '').toUpperCase();
      props.setProperty(PROPS.ADMIN_PASS, pass);
    }
    Logger.log('ID do banco JSON (copie para as propriedades do projeto cliente): ' + id);
    Logger.log('Senha administrativa: ' + pass);
    return { databaseId: id, databaseName: file.getName(), senhaAdmin: pass };
  } finally { lock.releaseLock(); }
}

/** Único escritor: mantém a leitura, alteração e gravação sob o mesmo lock. */
function mutateDatabase_(mutator) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const file = databaseFile_(PROPS.DATABASE_ID);
    const db = readDatabase_(file);
    const result = mutator(db);
    db.revision++;
    validateDatabase_(db);
    file.setContent(JSON.stringify(db, null, 2));
    return result;
  } finally { lock.releaseLock(); }
}

/* ============================================================================
 * 2. AUTENTICAÇÃO DO PAINEL
 * ============================================================================ */

function adminLogin(passwordInput) {
  try {
    requireOwner_();
    const props = PropertiesService.getScriptProperties();
    let stored = props.getProperty(PROPS.ADMIN_PASS);
    if (!stored) {
      return { success: false, error: 'Painel ainda nao configurado pelo proprietario.' };
    }

    const clean = String(passwordInput || '').trim();
    if (!clean || clean !== stored) {
      return { success: false, error: 'Senha de acesso incorreta.' };
    }

    const token = Utilities.getUuid() + '-' + Utilities.getUuid();
    CacheService.getScriptCache().put('MGR_TOK_' + token, '1', MANAGER_CONFIG.SESSION_TTL_SECONDS);
    return { success: true, token: token };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function verifyToken_(token) {
  requireOwner_();
  if (!token) throw new Error('Sessão inválida. Faça login novamente.');
  const cache = CacheService.getScriptCache();
  const key = 'MGR_TOK_' + String(token).trim();
  if (cache.get(key) !== '1') {
    throw new Error('Sessão expirada. Entre novamente.');
  }
  try {
    cache.put(key, '1', MANAGER_CONFIG.SESSION_TTL_SECONDS);
  } catch (e) {}
}

function adminCheckSession(token) {
  try {
    verifyToken_(token);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function adminLogout(token) {
  try {
    if (token) CacheService.getScriptCache().remove('MGR_TOK_' + String(token).trim());
  } catch (e) {}
  return { success: true };
}

/* ============================================================================
 * 3. UTILITÁRIOS DE DATA E CÓDIGO
 * ============================================================================ */

function formatYMD_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function formatBR_(date) {
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const d = Utilities.formatDate(date, Session.getScriptTimeZone(), 'dd');
  const m = parseInt(Utilities.formatDate(date, Session.getScriptTimeZone(), 'MM'), 10) - 1;
  const y = Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy');
  return d + ' ' + meses[m] + ' ' + y;
}

function parseDate_(val) {
  if (!val) return null;
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  const str = String(val).trim();
  let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
  return null;
}

function normalizeCode_(c) {
  return String(c || '').trim().toUpperCase();
}

function generateCode_(existingSet, prefix) {
  const clean = (prefix || 'ACESSO').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  for (let attempt = 0; attempt < 30; attempt++) {
    const code = clean + '-' + Utilities.getUuid().replace(/-/g, '').toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(existingSet, code)) return code;
  }
  throw new Error('Nao foi possivel gerar um codigo unico.');
}


function findClient_(db, id, expectedCode) {
  const c = db.clients.find(r => r.id === id && r.codigo === normalizeCode_(expectedCode));
  if (!c) throw new Error('Registro alterado ou removido. Atualize a lista.');
  return c;
}
function validDays_(value) {
  const days = value === undefined || value === '' ? 30 : Number(value);
  if (!Number.isInteger(days) || days < 1 || days > 3650) throw new Error('Informe de 1 a 3650 dias.');
  return days;
}
function expiryAfter_(base, days) {
  const date = new Date(base.getTime());
  date.setDate(date.getDate() + days);
  return date;
}


function adminGetData(token) {
  try {
    verifyToken_(token);
    const file = databaseFile_(PROPS.DATABASE_ID);
    const db = readDatabase_(file);
    const nowMs = Date.now();
    const stats = {total:0, liberados:0, bloqueados:0, expirados:0};
    const clientes = db.clients.map(c => {
      const created = parseDate_(c.dataCriacao);
      const expires = parseDate_(c.dataValidade);
      const expMs = new Date(expires.getFullYear(), expires.getMonth(), expires.getDate(), 23, 59, 59, 999).getTime();
      const status = c.status === 'ATIVO' && nowMs > expMs ? 'EXPIRADO' : c.status;
      stats.total++;
      if (status === 'ATIVO') stats.liberados++;
      else if (status === 'EXPIRADO') stats.expirados++;
      else stats.bloqueados++;
      return {...c, status, planoLabel: PLAN_LABELS[c.plano],
        dataCriacaoBR: formatBR_(created), dataValidadeBR: formatBR_(expires),
        diasRestantes: Math.ceil((expMs-nowMs)/86400000), podeAcessar: status === 'ATIVO'};
    }).sort((a,b) => b.id-a.id);
    return {success:true, databaseName:file.getName(), revision:db.revision, stats, clientes};
  } catch(err) { return {success:false, error:err.message}; }
}

function adminCreateClient(token, payload) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      const nome = String(payload.nome || '').trim();
      const plano = String(payload.plano || 'BASICO').trim().toUpperCase();
      if (!nome) throw new Error('Informe o nome do cliente.');
      if (!VALID_PLANS.includes(plano)) throw new Error('Plano inválido.');
      const dias = validDays_(payload.dias);
      const existing = Object.create(null);
      db.clients.forEach(c => { existing[c.codigo] = true; });
      const codigo = normalizeCode_(payload.codigoPersonalizado) || generateCode_(existing, plano);
      if (!validCode_(codigo) || existing[codigo]) throw new Error('Código inválido ou já cadastrado.');
      const hoje = new Date();
      const validade = expiryAfter_(hoje, dias);
      const c = {id:db.nextId++, codigo, nome, plano, dataCriacao:formatYMD_(hoje),
        dataValidade:formatYMD_(validade), status:payload.liberado === false ? 'BLOQUEADO' : 'ATIVO',
        observacoes:String(payload.observacoes || '').trim()};
      db.clients.push(c);
      return {success:true, cliente:{...c, planoLabel:PLAN_LABELS[plano], dataValidadeBR:formatBR_(validade)}};
    });
  } catch(err) { return {success:false, error:err.message}; }
}

function adminSetAccess(token, id, expectedCode, allowAccess) {
  try {
    verifyToken_(token);
    if (typeof allowAccess !== 'boolean') throw new Error('Status inválido.');
    return mutateDatabase_(db => {
      const c = findClient_(db,id,expectedCode);
      c.status = allowAccess ? 'ATIVO' : 'BLOQUEADO';
      return {success:true,status:c.status};
    });
  } catch(err) { return {success:false,error:err.message}; }
}

function adminRenewClient(token,id,expectedCode,dias) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      const c = findClient_(db,id,expectedCode);
      const today = parseDate_(formatYMD_(new Date()));
      const current = parseDate_(c.dataValidade);
      const expiry = expiryAfter_(current > today ? current : today, validDays_(dias));
      c.dataValidade = formatYMD_(expiry);
      c.status = 'ATIVO';
      return {success:true,novaValidade:c.dataValidade,novaValidadeBR:formatBR_(expiry)};
    });
  } catch(err) { return {success:false,error:err.message}; }
}

function adminUpdateClient(token,id,expectedCode,payload) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      const c = findClient_(db,id,expectedCode);
      const codigo = normalizeCode_(payload.codigo);
      const nome = String(payload.nome || '').trim();
      const plano = String(payload.plano || '').trim().toUpperCase();
      const status = String(payload.status || '').trim().toUpperCase();
      const dataValidade = String(payload.dataValidade || '');
      if (!validCode_(codigo) || !nome || !VALID_PLANS.includes(plano) ||
          !validYmd_(dataValidade) || !['ATIVO','BLOQUEADO','EXPIRADO'].includes(status)) {
        throw new Error('Confira código, nome, plano, validade e status.');
      }
      if (db.clients.some(r=>r.id !== id && r.codigo === codigo)) throw new Error('Código já cadastrado.');
      Object.assign(c,{codigo,nome,plano,status,dataValidade,observacoes:String(payload.observacoes || '').trim()});
      return {success:true};
    });
  } catch(err) { return {success:false,error:err.message}; }
}

function adminDeleteClient(token,id,expectedCode) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      findClient_(db,id,expectedCode);
      db.clients = db.clients.filter(c=>c.id!==id);
      return {success:true};
    });
  } catch(err) { return {success:false,error:err.message}; }
}
