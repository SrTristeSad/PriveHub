/**
 * ============================================================================
 * PLATAFORMA PRIVADA DE CONTEÚDO EXCLUSIVO — BACKEND (GOOGLE APPS SCRIPT)
 * ============================================================================
 * Arquitetura:
 * - Armazenamento de mídia: Google Drive (estrutura hierárquica por plano)
 * - Controle de clientes e códigos: Google Sheets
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
  SPREADSHEET_NAME: 'PLATAFORMA_CONTROLE_CLIENTES',
  SHEET_TAB_NAME: 'Clientes',
  SESSION_TTL_SECONDS: 21600, // 6 horas
  CATALOG_CACHE_TTL_SECONDS: 600, // 10 minutos
  CLIENTS_CACHE_TTL_SECONDS: 60 // 1 minuto (invalidado imediatamente em ações admin)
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
const VIDEO_MIMES = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime', 'video/x-matroska', 'video/x-msvideo'];

const PROP_KEYS = {
  STRUCTURE_IDS: 'PLATFORM_STRUCTURE_IDS_V1',
  SPREADSHEET_ID: 'PLATFORM_SPREADSHEET_ID_V1',
  ADMIN_KEY: 'PLATFORM_ADMIN_SECRET_KEY_V1'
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
 * 1. INSTALAÇÃO IDEMPOTENTE (DRIVE + SHEETS + CHAVE ADMINISTRATIVA)
 * ============================================================================ */

/**
 * Execute esta função manualmente no editor do Apps Script para criar/verificar
 * todas as pastas no Google Drive, a planilha no Google Sheets e a chave admin.
 * É 100% idempotente: rodar novamente não duplica pastas nem perde IDs.
 */
function instalarPlataforma() {
  requireOwner_();
  const props = PropertiesService.getScriptProperties();

  // 1. Garantir chave administrativa secreta no servidor
  let adminKey = props.getProperty(PROP_KEYS.ADMIN_KEY);
  if (!adminKey) {
    adminKey = 'ADM-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase();
    props.setProperty(PROP_KEYS.ADMIN_KEY, adminKey);
  }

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

  // 5. Planilha de controle de clientes
  const ss = resolveOrCreateSpreadsheet_(props.getProperty(PROP_KEYS.SPREADSHEET_ID));
  props.setProperty(PROP_KEYS.SPREADSHEET_ID, ss.getId());

  const resumo = {
    status: 'Instalação concluída com sucesso (idempotente)',
    pastaRaizUrl: rootFolder.getUrl(),
    pastaRaizId: rootFolder.getId(),
    planilhaUrl: ss.getUrl(),
    planilhaId: ss.getId(),
    chaveAdministrativa: adminKey,
    estrutura: structure
  };

  Logger.log('=== INSTALAÇÃO DA PLATAFORMA ===');
  Logger.log('Pasta PLATAFORMA: ' + resumo.pastaRaizUrl);
  Logger.log('Planilha de Clientes: ' + resumo.planilhaUrl);
  Logger.log('Chave Administrativa (guarde em local seguro): ' + adminKey);
  Logger.log(JSON.stringify(resumo, null, 2));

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

function resolveOrCreateSpreadsheet_(existingId) {
  let ss = null;
  if (existingId) {
    try {
      const file = DriveApp.getFileById(existingId);
      if (file && !file.isTrashed()) {
        ss = SpreadsheetApp.openById(existingId);
      }
    } catch (e) {
      ss = null;
    }
  }

  if (!ss) {
    const files = DriveApp.getFilesByName(APP_CONFIG.SPREADSHEET_NAME);
    while (files.hasNext()) {
      const f = files.next();
      if (!f.isTrashed() && f.getMimeType() === MimeType.GOOGLE_SHEETS) {
        ss = SpreadsheetApp.openById(f.getId());
        break;
      }
    }
  }

  if (!ss) {
    ss = SpreadsheetApp.create(APP_CONFIG.SPREADSHEET_NAME);
  }

  let sheet = ss.getSheetByName(APP_CONFIG.SHEET_TAB_NAME);
  if (!sheet) {
    const first = ss.getSheets()[0];
    if (first && first.getLastRow() === 0) {
      first.setName(APP_CONFIG.SHEET_TAB_NAME);
      sheet = first;
    } else {
      sheet = ss.insertSheet(APP_CONFIG.SHEET_TAB_NAME);
    }
  }

  const headers = [
    'Codigo',
    'Nome',
    'Plano',
    'DataCriacao',
    'DataValidade',
    'Status',
    'Observacoes'
  ];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#15223a');
    headerRange.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 7, 170);
  }

  return ss;
}

function getStructureIds_() {
  const raw = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.STRUCTURE_IDS);
  if (!raw) {
    throw new Error('Plataforma ainda não instalada. Execute a função instalarPlataforma() no editor do Apps Script.');
  }
  return JSON.parse(raw);
}

function getClientsSheet_() {
  const ssId = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.SPREADSHEET_ID);
  if (!ssId) {
    throw new Error('Planilha de clientes não configurada. Execute instalarPlataforma() primeiro.');
  }
  const ss = SpreadsheetApp.openById(ssId);
  const sheet = ss.getSheetByName(APP_CONFIG.SHEET_TAB_NAME);
  if (!sheet) {
    throw new Error('Aba "' + APP_CONFIG.SHEET_TAB_NAME + '" não encontrada na planilha.');
  }
  return sheet;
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

function parseSheetDate_(val) {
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
 * 3. GESTÃO DE CLIENTES E FUNÇÕES ADMINISTRATIVAS PROTEGIDAS
 * ============================================================================ */

function requireOwner_() {
  const active = Session.getActiveUser().getEmail();
  const effective = Session.getEffectiveUser().getEmail();
  if (!active || !effective || active.toLowerCase() !== effective.toLowerCase()) {
    throw new Error('Operacao exclusiva do proprietario.');
  }
}

function verifyAdminKey_(adminKey) {
  requireOwner_();
  const stored = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.ADMIN_KEY);
  if (!stored) {
    throw new Error('Chave administrativa não configurada. Execute instalarPlataforma().');
  }
  if (!adminKey || String(adminKey).trim() !== stored) {
    throw new Error('Acesso administrativo negado: chave inválida.');
  }
}

function invalidateClientsCache_() {
  try {
    CacheService.getScriptCache().remove('CLIENTS_INDEX_V1');
  } catch (e) {}
}

/**
 * Lê todos os clientes da planilha (com cache curto invalidado em qualquer alteração)
 */
function loadClientsMap_() {
  const sheet = getClientsSheet_();
  const lastRow = sheet.getLastRow();
  const map = Object.create(null);

  if (lastRow >= 2) {
    const values = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
    for (let i = 0; i < values.length; i++) {
      const row = values[i];
      const code = normalizeCode_(row[0]);
      if (!code) continue;

      const planRaw = String(row[2] || 'BASICO').trim().toUpperCase();
      const plan = PLAN_LEVELS.includes(planRaw) ? planRaw : null;
      const createdDate = parseSheetDate_(row[3]);
      const validDate = parseSheetDate_(row[4]);
      const statusRaw = (!plan || (row[4] && !validDate)) ? 'BLOQUEADO' : String(row[5] || 'BLOQUEADO').trim().toUpperCase();

      map[code] = {
        rowNumber: i + 2,
        code: code,
        name: String(row[1] || 'Membro').trim(),
        plan: plan,
        createdAtYMD: createdDate ? formatDateYMD_(createdDate) : '',
        createdAtBR: createdDate ? formatDateBR_(createdDate) : '—',
        expiresAtYMD: validDate ? formatDateYMD_(validDate) : '',
        expiresAtBR: validDate ? formatDateBR_(validDate) : 'Sem validade',
        expiresTimestamp: validDate
          ? new Date(validDate.getFullYear(), validDate.getMonth(), validDate.getDate(), 23, 59, 59, 999).getTime()
          : null,
        status: statusRaw,
        notes: String(row[6] || '').trim()
      };
    }
  }

  return map;
}

function generateUniqueCodeString_(existingMap, prefix) {
  const clean = (prefix || 'ACESSO').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  for (let attempt = 0; attempt < 30; attempt++) {
    const code = clean + '-' + Utilities.getUuid().replace(/-/g, '').toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(existingMap, code)) return code;
  }
  throw new Error('Nao foi possivel gerar um codigo unico.');
}

/**
 * [ADMIN] Gera e cadastra um novo código de cliente na planilha
 */
function adminGerarCodigo(adminKey, nomeCliente, plano, diasValidade, observacoes, codigoPersonalizado) {
  verifyAdminKey_(adminKey);

  const planUpper = String(plano || 'BASICO').trim().toUpperCase();
  if (!PLAN_LEVELS.includes(planUpper)) {
    throw new Error('Plano inválido. Use: BASICO, PREMIUM ou VIP.');
  }

  const days = parseInt(diasValidade, 10) || 30;
  const map = loadClientsMap_();

  let code = codigoPersonalizado ? normalizeCode_(codigoPersonalizado) : '';
  if (code) {
    if (map[code]) throw new Error('O código informado já existe na planilha.');
  } else {
    code = generateUniqueCodeString_(map, planUpper);
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const validUntil = new Date(today.getTime());
  validUntil.setDate(validUntil.getDate() + days);

  const sheet = getClientsSheet_();
  sheet.appendRow([
    code,
    String(nomeCliente || 'Cliente').trim(),
    planUpper,
    formatDateYMD_(today),
    formatDateYMD_(validUntil),
    'ATIVO',
    String(observacoes || '').trim()
  ]);

  invalidateClientsCache_();

  return {
    success: true,
    cliente: {
      codigo: code,
      nome: String(nomeCliente || 'Cliente').trim(),
      plano: planUpper,
      dataCriacao: formatDateYMD_(today),
      dataValidade: formatDateYMD_(validUntil),
      status: 'ATIVO',
      observacoes: String(observacoes || '').trim()
    }
  };
}

/**
 * [ADMIN] Consulta códigos cadastrados (com filtro opcional por nome, código, plano ou status)
 */
function adminConsultarCodigos(adminKey, filtro) {
  verifyAdminKey_(adminKey);
  const map = loadClientsMap_();
  const q = String(filtro || '').trim().toUpperCase();
  const nowMs = Date.now();

  const lista = Object.keys(map).map(k => {
    const c = map[k];
    const isExpired = c.expiresTimestamp && nowMs > c.expiresTimestamp;
    return {
      codigo: c.code,
      nome: c.name,
      plano: c.plan,
      dataCriacao: c.createdAtYMD,
      dataValidade: c.expiresAtYMD,
      status: (c.status === 'ATIVO' && isExpired) ? 'EXPIRADO' : c.status,
      observacoes: c.notes
    };
  }).filter(item => {
    if (!q) return true;
    return (item.codigo + ' ' + item.nome + ' ' + item.plano + ' ' + item.status).toUpperCase().includes(q);
  });

  return { success: true, total: lista.length, clientes: lista };
}

/**
 * [ADMIN] Bloqueia imediatamente um código de acesso
 */
function adminBloquearCodigo(adminKey, codigo, motivo) {
  verifyAdminKey_(adminKey);
  const code = normalizeCode_(codigo);
  const map = loadClientsMap_();
  const client = map[code];
  if (!client) throw new Error('Código não encontrado: ' + code);

  const sheet = getClientsSheet_();
  sheet.getRange(client.rowNumber, 6).setValue('BLOQUEADO');
  if (motivo) {
    const updatedNotes = client.notes ? client.notes + ' | Bloqueado: ' + motivo : 'Bloqueado: ' + motivo;
    sheet.getRange(client.rowNumber, 7).setValue(updatedNotes);
  }

  invalidateClientsCache_();
  return { success: true, codigo: code, status: 'BLOQUEADO' };
}

/**
 * [ADMIN] Desbloqueia um código previamente bloqueado
 */
function adminDesbloquearCodigo(adminKey, codigo) {
  verifyAdminKey_(adminKey);
  const code = normalizeCode_(codigo);
  const map = loadClientsMap_();
  const client = map[code];
  if (!client) throw new Error('Código não encontrado: ' + code);

  const sheet = getClientsSheet_();
  sheet.getRange(client.rowNumber, 6).setValue('ATIVO');

  invalidateClientsCache_();
  return { success: true, codigo: code, status: 'ATIVO' };
}

/**
 * [ADMIN] Renova a validade de um código (aceita número de dias a somar ou data YYYY-MM-DD / DD/MM/YYYY)
 */
function adminRenovarValidade(adminKey, codigo, diasOuNovaData) {
  verifyAdminKey_(adminKey);
  const code = normalizeCode_(codigo);
  const map = loadClientsMap_();
  const client = map[code];
  if (!client) throw new Error('Código não encontrado: ' + code);

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let newDate = null;

  if (typeof diasOuNovaData === 'number' || /^\d+$/.test(String(diasOuNovaData).trim())) {
    const addDays = parseInt(diasOuNovaData, 10);
    const currentValid = parseSheetDate_(client.expiresAtYMD);
    const base = (currentValid && currentValid.getTime() > today.getTime()) ? currentValid : today;
    newDate = new Date(base.getTime());
    newDate.setDate(newDate.getDate() + addDays);
  } else {
    newDate = parseSheetDate_(diasOuNovaData);
  }

  if (!newDate) {
    throw new Error('Informe um número de dias válido (ex: 30) ou uma data (ex: 2026-12-31).');
  }

  const sheet = getClientsSheet_();
  const ymd = formatDateYMD_(newDate);
  sheet.getRange(client.rowNumber, 5).setValue(ymd);
  if (client.status === 'EXPIRADO') {
    sheet.getRange(client.rowNumber, 6).setValue('ATIVO');
  }

  invalidateClientsCache_();
  return { success: true, codigo: code, novaValidade: ymd };
}

/**
 * [ADMIN] Altera o plano de um cliente (BASICO, PREMIUM, VIP)
 */
function adminAlterarPlano(adminKey, codigo, novoPlano) {
  verifyAdminKey_(adminKey);
  const code = normalizeCode_(codigo);
  const planUpper = String(novoPlano || '').trim().toUpperCase();
  if (!PLAN_LEVELS.includes(planUpper)) {
    throw new Error('Plano inválido. Use: BASICO, PREMIUM ou VIP.');
  }

  const map = loadClientsMap_();
  const client = map[code];
  if (!client) throw new Error('Código não encontrado: ' + code);

  const sheet = getClientsSheet_();
  sheet.getRange(client.rowNumber, 3).setValue(planUpper);

  invalidateClientsCache_();
  return { success: true, codigo: code, plano: planUpper };
}

/**
 * [ADMIN] Limpa o cache do catálogo (útil após enviar novos arquivos ao Drive)
 */
function adminLimparCache(adminKey) {
  verifyAdminKey_(adminKey);
  limparCachePlataforma();
  return { success: true, message: 'Cache atualizado com sucesso.' };
}

/**
 * Função utilitária para ser executada diretamente no editor do Apps Script pela criadora
 */
function limparCachePlataforma() {
  requireOwner_();
  const cache = CacheService.getScriptCache();
  const keys = ['CLIENTS_INDEX_V1'];
  PLAN_LEVELS.forEach(lvl => {
    keys.push('CAT_PHOTOS_V1_' + lvl);
    keys.push('CAT_VIDEOS_V1_' + lvl);
  });
  try {
    cache.removeAll(keys);
  } catch (e) {}
  return true;
}

/**
 * Exemplo prático para a criadora testar/gerar o primeiro código direto no editor do Apps Script
 */
function exemploGerarPrimeiroCodigo() {
  requireOwner_();
  const adminKey = PropertiesService.getScriptProperties().getProperty(PROP_KEYS.ADMIN_KEY);
  const res = adminGerarCodigo(adminKey, 'Cliente Teste VIP', 'VIP', 30, 'Primeiro acesso de teste', '');
  Logger.log('Código criado: ' + JSON.stringify(res, null, 2));
  return res;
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
  if (!client || client.status !== 'ATIVO') {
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
