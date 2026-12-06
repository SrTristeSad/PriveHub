/**
 * ============================================================================
 * PLATAFORMA PRIVADA DE CONTEÚDO EXCLUSIVO — BACKEND (GOOGLE APPS SCRIPT)
 * ============================================================================
 * Arquitetura:
 * - Armazenamento de mídia: Google Drive (estrutura hierárquica por plano)
 * - Controle de clientes e códigos: JSON privado no Drive
 * - Sessões e cache de catálogo: CacheService & PropertiesService
 */

const APP_CONFIG = {
  APP_TITLE: 'PriveHub',
  BRAND_NAME: 'PRIVEHUB',
  BRAND_SUBTITLE: 'SEU CANTINHO PRIVADO',
  HERO_EYEBROW: 'UM ESPAÇO FEITO PARA VOCÊ',
  HERO_TITLE_1: 'Seu momento.',
  HERO_TITLE_HIGHLIGHT: 'Seu espaço.',
  HERO_SUBTITLE: 'Explore novas fotos, abra suas coleções favoritas e aproveite os vídeos com toda a tranquilidade.',
  CONTACT_URL: 'https://wa.me/5500000000000?text=Ol%C3%A1!%20Preciso%20de%20ajuda%20com%20meu%20acesso.',
  CONTACT_LABEL: 'Falar com o suporte',
  RECOVERY_TEXT: 'Os códigos de acesso são individuais e intransferíveis. Caso tenha perdido o seu código ou precise renovar seu plano, entre em contato diretamente pelo botão abaixo informando o nome cadastrado.',
  ROOT_FOLDER_NAME: 'PLATAFORMA',
  SESSION_TTL_SECONDS: 21600, // 6 horas
  CATALOG_CACHE_TTL_SECONDS: 600 // 10 minutos
};

const PLAN_LEVELS = ['BASICO', 'PREMIUM', 'VIP'];

const PLAN_RANK = {
  BASICO: 1,
  PREMIUM: 2,
  VIP: 3
};

const PLAN_LABEL = {
  BASICO: 'Básico',
  PREMIUM: 'Premium',
  VIP: 'VIP'
};

const IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const NATIVE_VIDEO_MAX_BYTES = 8 * 1024 * 1024; // conservative pilot limit, not an Apps Script guarantee
const NATIVE_VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/ogg'];
const VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime', 'video/x-matroska', 'video/x-msvideo'];

const PROP_KEYS = {
  STRUCTURE_IDS: 'PLATFORM_STRUCTURE_IDS_V1',
  DATABASE_ID: 'PRIVEHUB_CLIENTS_JSON_ID_V1'
};

/**
 * Ponto de entrada da Web App
 */
function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(APP_CONFIG.APP_TITLE)
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=5');
}

/* ============================================================================
 * 1. INSTALAÇÃO IDEMPOTENTE (DRIVE + JSON)
 * ============================================================================ */

/**
 * Execute esta função manualmente no editor do Apps Script para criar/verificar
 * as pastas de mídia e validar o banco JSON criado pelo painel administrativo.
 * É 100% idempotente: rodar novamente não duplica pastas nem perde IDs.
 */
function instalarPlataforma() {
  requireOwner_();
  const props = PropertiesService.getScriptProperties();

  // Validar a configuração sem criar um segundo banco.
  readDatabase_(databaseFile_(PROP_KEYS.DATABASE_ID));

  // 2. Recuperar IDs salvos (se houver)
  let saved = {};
  try {
    const raw = props.getProperty(PROP_KEYS.STRUCTURE_IDS);
    if (raw) saved = JSON.parse(raw);
  } catch (e) {
    saved = {};
  }

  // 3. Pasta raiz PLATAFORMA
  const rootFolder = resolveOrCreateFolder_(DriveApp.getRootFolder(), APP_CONFIG.ROOT_FOLDER_NAME, saved.rootId);
  const structure = {
    rootId: rootFolder.getId(),
    levels: {}
  };

  // 4. Pastas de nível (BASICO, PREMIUM, VIP) e subpastas (FOTOS, VIDEOS)
  PLAN_LEVELS.forEach(level => {
    const savedLevel = (saved.levels && saved.levels[level]) || {};
    const levelFolder = resolveOrCreateFolder_(rootFolder, level, savedLevel.folderId);
    const fotosFolder = resolveOrCreateFolder_(levelFolder, 'FOTOS', savedLevel.fotosId);
    const videosFolder = resolveOrCreateFolder_(levelFolder, 'VIDEOS', savedLevel.videosId);

    structure.levels[level] = {
      folderId: levelFolder.getId(),
      fotosId: fotosFolder.getId(),
      videosId: videosFolder.getId()
    };
  });

  props.setProperty(PROP_KEYS.STRUCTURE_IDS, JSON.stringify(structure));

  const resumo = {
    status: 'Instalação concluída',
    pastaRaizUrl: rootFolder.getUrl(),
    pastaRaizId: rootFolder.getId(),
    estrutura: structure
  };
  Logger.log('Pasta PLATAFORMA: ' + resumo.pastaRaizUrl);
  return resumo;
}

function resolveOrCreateFolder_(parentFolder, name, existingId) {
  if (existingId) {
    try {
      const f = DriveApp.getFolderById(existingId);
      if (f && !f.isTrashed()) {
        if (f.getName() !== name) f.setName(name);
        return f;
      }
    } catch (e) {
      // ID inválido ou removido; segue para busca por nome
    }
  }

  const iter = parentFolder.getFoldersByName(name);
  while (iter.hasNext()) {
    const candidate = iter.next();
    if (!candidate.isTrashed()) {
      return candidate;
    }
  }

  return parentFolder.createFolder(name);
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

function getStructureIds_() {
  const raw = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.STRUCTURE_IDS);
  if (!raw) {
    throw new Error('Plataforma ainda não instalada. Execute a função instalarPlataforma() no editor do Apps Script.');
  }
  return JSON.parse(raw);
}

/* ============================================================================
 * 2. UTILITÁRIOS DE DATA, ORDENAÇÃO NATURAL E IDENTIFICAÇÃO DE MÍDIA
 * ============================================================================ */

function naturalSort_(a, b) {
  return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function isImageFile_(file) {
  const mime = file.getMimeType();
  const lower = file.getName().toLowerCase();
  return IMAGE_MIMES.includes(mime) ||
    lower.endsWith('.jpg') || lower.endsWith('.jpeg') ||
    lower.endsWith('.png') || lower.endsWith('.webp') || lower.endsWith('.gif');
}

function isVideoFile_(file) {
  const mime = file.getMimeType();
  const lower = file.getName().toLowerCase();
  return VIDEO_MIMES.includes(mime) ||
    lower.endsWith('.mp4') || lower.endsWith('.webm') ||
    lower.endsWith('.mkv') || lower.endsWith('.mov') || lower.endsWith('.avi');
}

function formatSize_(bytes) {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return (mb / 1024).toFixed(1) + ' GB';
  return Math.max(1, Math.round(mb)) + ' MB';
}

function formatDateYMD_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function formatDateBR_(date) {
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const d = Utilities.formatDate(date, Session.getScriptTimeZone(), 'dd');
  const m = parseInt(Utilities.formatDate(date, Session.getScriptTimeZone(), 'MM'), 10) - 1;
  const y = Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy');
  return d + ' ' + meses[m] + ' ' + y;
}

function parseClientDate_(val) {
  if (!val) return null;
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return new Date(val.getFullYear(), val.getMonth(), val.getDate());
  }
  const str = String(val).trim();
  // YYYY-MM-DD
  let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    return new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
  }
  // DD/MM/YYYY
  m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    return new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
  }
  return null;
}

function normalizeCode_(code) {
  return String(code || '').trim().toUpperCase();
}

function maskCode_(code) {
  const clean = normalizeCode_(code);
  if (clean.length <= 4) return '••••';
  return clean.slice(0, 3) + '••••' + clean.slice(-3);
}

/* ============================================================================
 * 3. LEITURA DE CLIENTES E MANUTENÇÃO DO CATÁLOGO
 * ============================================================================ */

function requireOwner_() {
  const active = Session.getActiveUser().getEmail();
  const effective = Session.getEffectiveUser().getEmail();
  if (!active || !effective || active.toLowerCase() !== effective.toLowerCase()) {
    throw new Error('Operacao exclusiva do proprietario.');
  }
}

/** Cada autorização lê o banco atualizado; o cliente nunca grava nele. */
function loadClientsMap_() {
  let db;
  try {
    db = readDatabase_(databaseFile_(PROP_KEYS.DATABASE_ID));
  } catch (err) {
    console.error('Falha na leitura do banco de clientes: ' + err.message);
    throw new Error('Serviço de acesso indisponível. Tente novamente mais tarde.');
  }
  const map = Object.create(null);
  db.clients.forEach(r => {
    const created = parseClientDate_(r.dataCriacao);
    const expires = parseClientDate_(r.dataValidade);
    map[r.codigo] = {
      id: r.id, code: r.codigo, name: r.nome, plan: r.plano,
      createdAtYMD: r.dataCriacao, createdAtBR: formatDateBR_(created),
      expiresAtYMD: r.dataValidade, expiresAtBR: formatDateBR_(expires),
      expiresTimestamp: new Date(expires.getFullYear(), expires.getMonth(), expires.getDate(), 23, 59, 59, 999).getTime(),
      status: r.status, notes: r.observacoes
    };
  });
  return map;
}

/**
 * Função utilitária para ser executada diretamente no editor do Apps Script pela criadora
 */
function limparCachePlataforma() {
  requireOwner_();
  const cache = CacheService.getScriptCache();
  const keys = [];
  PLAN_LEVELS.forEach(lvl => {
    keys.push('CAT_PHOTOS_V1_' + lvl);
    keys.push('CAT_VIDEOS_V1_' + lvl);
  });
  try {
    cache.removeAll(keys);
  } catch (e) {}
  return true;
}

/* ============================================================================
 * 4. AUTENTICAÇÃO E SESSÕES DOS CLIENTES
 * ============================================================================ */

function getPublicConfig() {
  return {
    success: true,
    config: {
      brandName: APP_CONFIG.BRAND_NAME,
      brandSubtitle: APP_CONFIG.BRAND_SUBTITLE,
      heroEyebrow: APP_CONFIG.HERO_EYEBROW,
      heroTitle1: APP_CONFIG.HERO_TITLE_1,
      heroTitleHighlight: APP_CONFIG.HERO_TITLE_HIGHLIGHT,
      heroSubtitle: APP_CONFIG.HERO_SUBTITLE,
      contactUrl: APP_CONFIG.CONTACT_URL,
      contactLabel: APP_CONFIG.CONTACT_LABEL,
      recoveryText: APP_CONFIG.RECOVERY_TEXT
    }
  };
}

function buildSessionPayload_(token, client) {
  const nowMs = Date.now();
  let daysRemaining = null;
  if (client.expiresTimestamp) {
    daysRemaining = Math.max(0, Math.ceil((client.expiresTimestamp - nowMs) / (1000 * 60 * 60 * 24)));
  }
  return {
    token: token,
    clientName: client.name,
    maskedCode: maskCode_(client.code),
    plan: client.plan,
    planLabel: PLAN_LABEL[client.plan],
    createdAt: client.createdAtBR,
    expiresAt: client.expiresAtBR,
    daysRemaining: daysRemaining
  };
}

function loginWithCode(codeInput, isAdultConfirmed) {
  try {
    if (isAdultConfirmed !== true) {
      return {
        success: false,
        reason: 'AGE_REQUIRED',
        error: 'Confirme que você tem 18 anos ou mais para continuar.'
      };
    }

    const code = normalizeCode_(codeInput);
    if (!code) {
      return {
        success: false,
        reason: 'INVALID_CODE',
        error: 'Digite seu código de acesso.'
      };
    }

    const map = loadClientsMap_();
    const client = map[code];
    if (!client) {
      return {
        success: false,
        reason: 'INVALID_CODE',
        error: 'Código de acesso não encontrado. Verifique se digitou corretamente.'
      };
    }

    if (client.status === 'BLOQUEADO' || client.status === 'INATIVO') {
      return {
        success: false,
        reason: 'BLOCKED',
        error: 'Este código de acesso está bloqueado. Entre em contato com o suporte.'
      };
    }

    const nowMs = Date.now();
    if (client.expiresTimestamp && nowMs > client.expiresTimestamp) {
      return {
        success: false,
        reason: 'EXPIRED',
        error: 'A validade deste código expirou em ' + client.expiresAtBR + '.'
      };
    }

    if (client.status !== 'ATIVO') {
      return {
        success: false,
        reason: 'BLOCKED',
        error: 'Este código não está ativo no momento.'
      };
    }

    const token = Utilities.getUuid() + '-' + Utilities.getUuid();
    const sessionRecord = {
      code: client.code,
      clientId: client.id,
      createdAt: nowMs
    };

    CacheService.getScriptCache().put(
      'SESSION_' + token,
      JSON.stringify(sessionRecord),
      APP_CONFIG.SESSION_TTL_SECONDS
    );

    return {
      success: true,
      session: buildSessionPayload_(token, client)
    };
  } catch (err) {
    return {
      success: false,
      error: err.message
    };
  }
}

/**
 * Valida a sessão no servidor e confere em tempo real se o cliente continua ativo e dentro da validade
 */
function validateSession_(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  }

  const cache = CacheService.getScriptCache();
  const raw = cache.get('SESSION_' + token);
  if (!raw) {
    throw new Error('Sua sessão expirou. Informe seu código para entrar novamente.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error('Sessão inválida. Faça login novamente.');
  }

  const map = loadClientsMap_();
  const client = map[parsed.code];
  if (!client || client.id !== parsed.clientId || client.status !== 'ATIVO') {
    cache.remove('SESSION_' + token);
    throw new Error('Seu acesso foi encerrado ou bloqueado.');
  }

  if (client.expiresTimestamp && Date.now() > client.expiresTimestamp) {
    cache.remove('SESSION_' + token);
    throw new Error('A validade do seu acesso expirou.');
  }

  // Renova TTL da sessão ativa
  try {
    cache.put('SESSION_' + token, raw, APP_CONFIG.SESSION_TTL_SECONDS);
  } catch (e) {}

  return client;
}

function validateExistingSession(token) {
  try {
    const client = validateSession_(token);
    return {
      success: true,
      session: buildSessionPayload_(token, client)
    };
  } catch (err) {
    return {
      success: false,
      error: err.message
    };
  }
}

function logoutSession(token) {
  try {
    if (token) {
      CacheService.getScriptCache().remove('SESSION_' + token);
    }
    return { success: true };
  } catch (e) {
    return { success: true };
  }
}

/* ============================================================================
 * 5. LEITURA SEGURA DE FOTOS E VÍDEOS DO GOOGLE DRIVE POR PLANO
 * ============================================================================ */

function getAllowedLevels_(userPlan) {
  const userRank = PLAN_RANK[userPlan] || 0;
  return PLAN_LEVELS.filter(lvl => PLAN_RANK[lvl] <= userRank);
}

function getImagesFromFolder_(folder) {
  const files = folder.getFiles();
  const list = [];
  while (files.hasNext()) {
    const f = files.next();
    if (!f.isTrashed() && isImageFile_(f)) {
      list.push({
        id: f.getId(),
        name: f.getName(),
        title: f.getName().replace(/\.[^/.]+$/, ''),
        updatedAt: f.getLastUpdated().getTime()
      });
    }
  }
  list.sort(naturalSort_);
  return list;
}

function findFolderCoverId_(folder) {
  const imgs = getImagesFromFolder_(folder);
  if (imgs.length === 0) return null;
  const namedCover = imgs.find(img => /^(capa|cover|poster|thumb|folder)\./i.test(img.name));
  return namedCover ? namedCover.id : imgs[0].id;
}

function getVideosFromFolder_(folder) {
  const files = folder.getFiles();
  const videos = [];
  const imagesByBase = {};

  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed()) continue;
    if (isVideoFile_(f)) {
      videos.push({
        id: f.getId(),
        name: f.getName(),
        title: f.getName().replace(/\.[^/.]+$/, ''),
        size: formatSize_(f.getSize()),
        sizeBytes: f.getSize(),
        mimeType: f.getMimeType(),
        previewUrl: 'https://drive.google.com/file/d/' + f.getId() + '/preview',
        updatedAt: f.getLastUpdated().getTime()
      });
    } else if (isImageFile_(f)) {
      const base = f.getName().replace(/\.[^/.]+$/, '').toLowerCase();
      imagesByBase[base] = f.getId();
    }
  }

  videos.sort(naturalSort_);
  videos.forEach(v => {
    const base = v.title.toLowerCase();
    v.coverId = imagesByBase[base] || null;
  });

  return videos;
}

/**
 * Lê os álbuns e fotos avulsas de um único nível (com cache)
 */
function getLevelPhotosCatalog_(level, fotosFolderId) {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'CAT_PHOTOS_V1_' + level;
  const cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  const rootFotos = DriveApp.getFolderById(fotosFolderId);
  const collections = [];

  // 1. Subpastas = Álbuns de fotos
  const subFolders = rootFotos.getFolders();
  while (subFolders.hasNext()) {
    const sf = subFolders.next();
    if (sf.isTrashed()) continue;
    const imgs = getImagesFromFolder_(sf);
    if (imgs.length > 0) {
      const coverId = findFolderCoverId_(sf);
      collections.push({
        id: sf.getId(),
        kind: 'album',
        level: level,
        levelLabel: PLAN_LABEL[level],
        title: sf.getName(),
        description: 'Ensaio exclusivo · ' + PLAN_LABEL[level],
        count: imgs.length,
        coverId: coverId,
        updatedAt: sf.getLastUpdated().getTime()
      });
    }
  }

  // 2. Fotos soltas na raiz de FOTOS/ -> reunidas em uma galeria única do nível
  const looseImgs = getImagesFromFolder_(rootFotos);
  if (looseImgs.length > 0) {
    const namedCover = looseImgs.find(img => /^(capa|cover|poster|thumb|folder)\./i.test(img.name));
    const latestUpdate = looseImgs.reduce((max, item) => Math.max(max, item.updatedAt), 0);
    collections.push({
      id: 'LOOSE_' + level,
      kind: 'loose',
      level: level,
      levelLabel: PLAN_LABEL[level],
      title: level === 'BASICO' ? 'Galeria espontânea' : 'Registros avulsos · ' + PLAN_LABEL[level],
      description: 'Fotos avulsas reunidas aqui',
      count: looseImgs.length,
      coverId: namedCover ? namedCover.id : looseImgs[0].id,
      updatedAt: latestUpdate
    });
  }

  try {
    cache.put(cacheKey, JSON.stringify(collections), APP_CONFIG.CATALOG_CACHE_TTL_SECONDS);
  } catch (e) {}

  return collections;
}

/**
 * Lê as coleções de vídeos e vídeos avulsos de um único nível (com cache)
 */
function getLevelVideosCatalog_(level, videosFolderId) {
  const cache = CacheService.getScriptCache();
  const cacheKey = 'CAT_VIDEOS_V1_' + level;
  const cached = cache.get(cacheKey);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (e) {}
  }

  const rootVideos = DriveApp.getFolderById(videosFolderId);
  const collections = [];

  // 1. Subpastas = Coleções de vídeos
  const subFolders = rootVideos.getFolders();
  while (subFolders.hasNext()) {
    const sf = subFolders.next();
    if (sf.isTrashed()) continue;
    const vids = getVideosFromFolder_(sf);
    if (vids.length > 0) {
      const coverId = findFolderCoverId_(sf);
      collections.push({
        id: sf.getId(),
        kind: 'collection',
        level: level,
        levelLabel: PLAN_LABEL[level],
        title: sf.getName(),
        description: 'Coleção de vídeos · ' + PLAN_LABEL[level],
        count: vids.length,
        coverId: coverId,
        updatedAt: sf.getLastUpdated().getTime()
      });
    }
  }

  // 2. Vídeos soltos na raiz de VIDEOS/ -> reunidos em uma seção geral do nível
  const looseVids = getVideosFromFolder_(rootVideos);
  if (looseVids.length > 0) {
    const coverId = findFolderCoverId_(rootVideos);
    const latestUpdate = looseVids.reduce((max, item) => Math.max(max, item.updatedAt), 0);
    collections.push({
      id: 'LOOSE_' + level,
      kind: 'loose',
      level: level,
      levelLabel: PLAN_LABEL[level],
      title: level === 'BASICO' ? 'Clipes recentes' : 'Vídeos avulsos · ' + PLAN_LABEL[level],
      description: 'Vídeos diretos na sala de exibição',
      count: looseVids.length,
      coverId: coverId,
      updatedAt: latestUpdate
    });
  }

  try {
    cache.put(cacheKey, JSON.stringify(collections), APP_CONFIG.CATALOG_CACHE_TTL_SECONDS);
  } catch (e) {}

  return collections;
}

/**
 * Retorna apenas o catálogo permitido para o plano do cliente autenticado
 */
function getLibraryCatalog(token) {
  try {
    const client = validateSession_(token);
    const structure = getStructureIds_();
    const allowedLevels = getAllowedLevels_(client.plan);

    let photos = [];
    let videos = [];

    allowedLevels.forEach(level => {
      const levelCfg = structure.levels[level];
      if (levelCfg) {
        photos = photos.concat(getLevelPhotosCatalog_(level, levelCfg.fotosId));
        videos = videos.concat(getLevelVideosCatalog_(level, levelCfg.videosId));
      }
    });

    return {
      success: true,
      session: buildSessionPayload_(token, client),
      photos: photos,
      videos: videos
    };
  } catch (err) {
    return {
      success: false,
      error: err.message
    };
  }
}

/**
 * Verifica se uma pasta pertence diretamente a FOTOS ou VIDEOS de um nível permitido
 */
function resolveAuthorizedCollectionFolder_(structure, allowedLevels, type, collectionId) {
  const key = type === 'VIDEOS' ? 'videosId' : 'fotosId';

  if (collectionId.indexOf('LOOSE_') === 0) {
    const level = collectionId.replace('LOOSE_', '');
    if (!allowedLevels.includes(level) || !structure.levels[level]) {
      throw new Error('Acesso não autorizado a este conteúdo.');
    }
    return {
      folder: DriveApp.getFolderById(structure.levels[level][key]),
      level: level,
      isLoose: true
    };
  }

  const folder = DriveApp.getFolderById(collectionId);
  if (folder.isTrashed()) {
    throw new Error('Esta coleção não está mais disponível.');
  }

  const parents = folder.getParents();
  while (parents.hasNext()) {
    const pId = parents.next().getId();
    for (let i = 0; i < allowedLevels.length; i++) {
      const lvl = allowedLevels[i];
      if (structure.levels[lvl] && structure.levels[lvl][key] === pId) {
        return {
          folder: folder,
          level: lvl,
          isLoose: false
        };
      }
    }
  }

  throw new Error('Acesso negado: esta coleção não faz parte do seu plano.');
}

/**
 * Carrega os itens (fotos ou vídeos) de um álbum/coleção sob demanda
 */
function getCollectionDetails(token, type, collectionId) {
  try {
    const client = validateSession_(token);
    if (!['FOTOS', 'VIDEOS'].includes(type)) throw new Error('Tipo de colecao invalido.');
    const structure = getStructureIds_();
    const allowedLevels = getAllowedLevels_(client.plan);
    const target = resolveAuthorizedCollectionFolder_(structure, allowedLevels, type, collectionId);

    if (type === 'VIDEOS') {
      const fallbackCoverId = findFolderCoverId_(target.folder);
      const videos = getVideosFromFolder_(target.folder).map(v => ({
        id: v.id,
        name: v.name,
        title: v.title,
        size: v.size,
        nativeEligible: NATIVE_VIDEO_MIMES.includes(v.mimeType) && v.sizeBytes > 0 && v.sizeBytes <= NATIVE_VIDEO_MAX_BYTES,
        coverId: v.coverId || fallbackCoverId,
        previewUrl: v.previewUrl
      }));
      return { success: true, items: videos };
    } else {
      const images = getImagesFromFolder_(target.folder).map(img => ({
        id: img.id,
        name: img.name,
        title: img.title
      }));
      return { success: true, items: images };
    }
  } catch (err) {
    return {
      success: false,
      error: err.message
    };
  }
}

/**
 * Verifica se um arquivo pertence a alguma pasta permitida pelo plano do cliente
 */
function isFileAllowedForPlan_(file, structure, allowedLevels) {
  const allowedRootIds = {};
  allowedLevels.forEach(lvl => {
    if (structure.levels[lvl]) {
      allowedRootIds[structure.levels[lvl].fotosId] = true;
      allowedRootIds[structure.levels[lvl].videosId] = true;
    }
  });

  const parents = file.getParents();
  while (parents.hasNext()) {
    const parent = parents.next();
    const pId = parent.getId();
    if (allowedRootIds[pId]) return true;

    const grandParents = parent.getParents();
    while (grandParents.hasNext()) {
      if (allowedRootIds[grandParents.next().getId()]) return true;
    }
  }
  return false;
}

/**
 * Entrega miniaturas leves ('thumb') ou imagem original ('full') sob demanda,
 * validando sessão e nível de acesso em cada requisição.
 */
function getImageData(token, fileId, mode) {
  try {
    const client = validateSession_(token);
    const structure = getStructureIds_();
    const allowedLevels = getAllowedLevels_(client.plan);
    const isThumb = mode === 'thumb';

    const cache = CacheService.getScriptCache();
    const file = DriveApp.getFileById(fileId);
    if (file.isTrashed() || !isImageFile_(file)) {
      throw new Error('Imagem indisponível.');
    }

    if (!isFileAllowedForPlan_(file, structure, allowedLevels)) {
      throw new Error('Acesso não autorizado a esta imagem.');
    }

    if (isThumb) {
      const cachedThumb = cache.get('IMG_THUMB_V1_' + fileId);
      if (cachedThumb) {
        return { success: true, dataUrl: cachedThumb };
      }
    }

    let blob = null;
    if (isThumb) {
      try {
        blob = file.getThumbnail();
      } catch (e) {
        blob = null;
      }
    }
    if (!blob) {
      blob = file.getBlob();
    }

    let mime = blob.getContentType();
    if (!mime || !mime.startsWith('image/')) {
      const lower = file.getName().toLowerCase();
      if (lower.endsWith('.png')) mime = 'image/png';
      else if (lower.endsWith('.webp')) mime = 'image/webp';
      else if (lower.endsWith('.gif')) mime = 'image/gif';
      else mime = 'image/jpeg';
    }

    const dataUrl = 'data:' + mime + ';base64,' + Utilities.base64Encode(blob.getBytes());

    if (isThumb && dataUrl.length < 95000) {
      try {
        cache.put('IMG_THUMB_V1_' + fileId, dataUrl, 900);
      } catch (e) {}
    }

    return {
      success: true,
      dataUrl: dataUrl
    };
  } catch (err) {
    return {
      success: false,
      error: err.message
    };
  }
}


/** Native playback of small videos only. No public URL or owner OAuth token is returned. */
function getNativeVideoData(token, fileId) {
  try {
    const client = validateSession_(token);
    if (typeof fileId !== 'string' || !/^[A-Za-z0-9_-]{1,150}$/.test(fileId)) {
      throw new Error('Arquivo inválido.');
    }
    const file = DriveApp.getFileById(fileId);
    const structure = getStructureIds_();
    const levels = getAllowedLevels_(client.plan);
    // A video must be in the allowed video tree, not a photo folder.
    const videoOnly = { levels: {} };
    levels.forEach(level => {
      if (structure.levels[level]) {
        const id = structure.levels[level].videosId;
        videoOnly.levels[level] = { fotosId: id, videosId: id };
      }
    });
    if (file.isTrashed() || !isVideoFile_(file) || !isFileAllowedForPlan_(file, videoOnly, levels)) {
      throw new Error('Vídeo indisponível ou não autorizado.');
    }
    const mime = file.getMimeType();
    const size = file.getSize();
    if (!NATIVE_VIDEO_MIMES.includes(mime) || size <= 0 || size > NATIVE_VIDEO_MAX_BYTES) {
      return { success:false, reason:'UNSUPPORTED', error:'Este formato ou tamanho não é compatível com o player local.' };
    }
    const bytes = file.getBlob().getBytes();
    if (bytes.length !== size || bytes.length > NATIVE_VIDEO_MAX_BYTES) {
      throw new Error('O arquivo mudou. Atualize a coleção.');
    }
    return {success:true, mimeType:mime, base64:Utilities.base64Encode(bytes)};
  } catch (err) {
    return {success:false, reason:'DENIED_OR_ERROR', error:'Não foi possível carregar o vídeo. Confira o acesso e tente novamente.'};
  }
}
