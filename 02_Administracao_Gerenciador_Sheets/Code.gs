/**
 * ============================================================================
 * GERENCIADOR DE ACESSOS E PLANILHA — PROJETO INDEPENDENTE (ADMIN)
 * ============================================================================
 * Conecta-se à planilha "PLATAFORMA_CONTROLE_CLIENTES" no seu Google Drive
 * para criar, liberar, renovar, editar e bloquear códigos de acesso.
 */

const MANAGER_CONFIG = {
  TITLE: 'PriveHub | Gerenciador de Acessos',
  SPREADSHEET_NAME: 'PLATAFORMA_CONTROLE_CLIENTES',
  SHEET_TAB_NAME: 'Clientes',
  SESSION_TTL_SECONDS: 21600 // 6 horas
};

const PROPS = {
  SHEET_ID: 'ADMIN_MANAGER_SHEET_ID_V1',
  ADMIN_PASS: 'ADMIN_MANAGER_PASSWORD_V1'
};

const VALID_PLANS = ['BASICO', 'PREMIUM', 'VIP'];
const PLAN_LABELS = { BASICO: 'Básico', PREMIUM: 'Premium', VIP: 'VIP' };

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(MANAGER_CONFIG.TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=5');
}

/* ============================================================================
 * 1. CONFIGURAÇÃO INICIAL E CONEXÃO COM A PLANILHA
 * ============================================================================ */

/**
 * Execute esta função uma vez no editor do Apps Script para:
 * 1) Localizar automaticamente a planilha PLATAFORMA_CONTROLE_CLIENTES (ou criar se não existir)
 * 2) Gerar sua senha de acesso ao painel (exibida no Registro de Execução)
 */
function requireOwner_() {
  const active = Session.getActiveUser().getEmail();
  const effective = Session.getEffectiveUser().getEmail();
  if (!active || !effective || active.toLowerCase() !== effective.toLowerCase()) {
    throw new Error('Operacao exclusiva do proprietario.');
  }
}

function configurarGerenciador() {
  requireOwner_();
  const props = PropertiesService.getScriptProperties();

  let pass = props.getProperty(PROPS.ADMIN_PASS);
  if (!pass) {
    pass = 'ADM-' + Utilities.getUuid().replace(/-/g, '').substring(0, 12).toUpperCase();
    props.setProperty(PROPS.ADMIN_PASS, pass);
  }

  const ss = resolveSpreadsheet_();
  props.setProperty(PROPS.SHEET_ID, ss.getId());

  Logger.log('=== GERENCIADOR CONFIGURADO ===');
  Logger.log('Planilha conectada: ' + ss.getName() + ' -> ' + ss.getUrl());
  Logger.log('Sua Senha de Acesso ao Painel: ' + pass);

  return {
    planilha: ss.getName(),
    url: ss.getUrl(),
    senhaAdmin: pass
  };
}

function resolveSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(PROPS.SHEET_ID);
  let ss = null;

  if (savedId) {
    try {
      const f = DriveApp.getFileById(savedId);
      if (f && !f.isTrashed()) ss = SpreadsheetApp.openById(savedId);
    } catch (e) {
      ss = null;
    }
  }

  if (!ss) {
    const files = DriveApp.getFilesByName(MANAGER_CONFIG.SPREADSHEET_NAME);
    while (files.hasNext()) {
      const f = files.next();
      if (!f.isTrashed() && f.getMimeType() === MimeType.GOOGLE_SHEETS) {
        ss = SpreadsheetApp.openById(f.getId());
        props.setProperty(PROPS.SHEET_ID, ss.getId());
        break;
      }
    }
  }

  if (!ss) {
    ss = SpreadsheetApp.create(MANAGER_CONFIG.SPREADSHEET_NAME);
    props.setProperty(PROPS.SHEET_ID, ss.getId());
  }

  ensureSheetStructure_(ss);
  return ss;
}

function ensureSheetStructure_(ss) {
  let sheet = ss.getSheetByName(MANAGER_CONFIG.SHEET_TAB_NAME);
  if (!sheet) {
    const first = ss.getSheets()[0];
    if (first && first.getLastRow() === 0) {
      first.setName(MANAGER_CONFIG.SHEET_TAB_NAME);
      sheet = first;
    } else {
      sheet = ss.insertSheet(MANAGER_CONFIG.SHEET_TAB_NAME);
    }
  }

  const headers = ['Codigo', 'Nome', 'Plano', 'DataCriacao', 'DataValidade', 'Status', 'Observacoes'];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    const range = sheet.getRange(1, 1, 1, headers.length);
    range.setFontWeight('bold');
    range.setBackground('#15223a');
    range.setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 7, 165);
  }
  return sheet;
}

function getTargetSheet_() {
  const ss = resolveSpreadsheet_();
  return ensureSheetStructure_(ss);
}

/* ============================================================================
 * 2. AUTENTICAÇÃO DO PAINEL
 * ============================================================================ */

function adminLogin(passwordInput) {
  try {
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

function assertRowMatchesCode_(sheet, rowNumber, expectedCode) {
  const lastRow = sheet.getLastRow();
  if (rowNumber < 2 || rowNumber > lastRow) {
    throw new Error('Registro não encontrado. Atualize a lista.');
  }
  const actual = normalizeCode_(sheet.getRange(rowNumber, 1).getValue());
  if (actual !== normalizeCode_(expectedCode)) {
    throw new Error('A planilha foi alterada externamente. Atualizando lista...');
  }
}

/* ============================================================================
 * 4. OPERAÇÕES CRUD NA PLANILHA (CRIAR, LIBERAR, BLOQUEAR, RENOVAR, EDITAR)
 * ============================================================================ */

function adminGetData(token) {
  try {
    verifyToken_(token);
    const ss = resolveSpreadsheet_();
    const sheet = ensureSheetStructure_(ss);
    const lastRow = sheet.getLastRow();
    const nowMs = Date.now();

    const stats = { total: 0, liberados: 0, bloqueados: 0, expirados: 0 };
    const clientes = [];

    if (lastRow >= 2) {
      const rows = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const codigo = normalizeCode_(r[0]);
        if (!codigo) continue;

        const nome = String(r[1] || 'Cliente').trim();
        const planoRaw = String(r[2] || 'BASICO').trim().toUpperCase();
        const plano = VALID_PLANS.includes(planoRaw) ? planoRaw : 'BASICO';
        const dCriacao = parseDate_(r[3]);
        const dValidade = parseDate_(r[4]);
        const statusSheet = String(r[5] || 'ATIVO').trim().toUpperCase();
        const obs = String(r[6] || '').trim();

        const expMs = dValidade
          ? new Date(dValidade.getFullYear(), dValidade.getMonth(), dValidade.getDate(), 23, 59, 59, 999).getTime()
          : null;
        const isExpired = expMs !== null && nowMs > expMs;

        let statusEfetivo = statusSheet;
        if (statusSheet === 'ATIVO' && isExpired) {
          statusEfetivo = 'EXPIRADO';
        }

        const podeAcessar = statusEfetivo === 'ATIVO';
        stats.total++;
        if (podeAcessar) stats.liberados++;
        else if (statusEfetivo === 'EXPIRADO') stats.expirados++;
        else stats.bloqueados++;

        const diasRestantes = expMs !== null
          ? Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24))
          : null;

        clientes.push({
          rowNumber: i + 2,
          codigo: codigo,
          nome: nome,
          plano: plano,
          planoLabel: PLAN_LABELS[plano],
          dataCriacao: dCriacao ? formatYMD_(dCriacao) : '',
          dataCriacaoBR: dCriacao ? formatBR_(dCriacao) : '—',
          dataValidade: dValidade ? formatYMD_(dValidade) : '',
          dataValidadeBR: dValidade ? formatBR_(dValidade) : 'Sem data',
          diasRestantes: diasRestantes,
          status: statusEfetivo,
          podeAcessar: podeAcessar,
          observacoes: obs
        });
      }
    }

    clientes.sort((a, b) => b.rowNumber - a.rowNumber);

    return {
      success: true,
      sheetName: ss.getName(),
      sheetUrl: ss.getUrl(),
      stats: stats,
      clientes: clientes
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function adminCreateClient(token, payload) {
  try {
    verifyToken_(token);
    const sheet = getTargetSheet_();

    const nome = String(payload.nome || '').trim();
    if (!nome) throw new Error('Informe o nome do cliente.');

    const plano = String(payload.plano || 'BASICO').trim().toUpperCase();
    if (!VALID_PLANS.includes(plano)) throw new Error('Plano inválido.');

    const dias = parseInt(payload.dias, 10) || 30;
    const statusInicial = payload.liberado === false ? 'BLOQUEADO' : 'ATIVO';
    const obs = String(payload.observacoes || '').trim();

    const existing = Object.create(null);
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      codes.forEach(c => {
        const norm = normalizeCode_(c[0]);
        if (norm) existing[norm] = true;
      });
    }

    let codigo = payload.codigoPersonalizado ? normalizeCode_(payload.codigoPersonalizado) : '';
    if (codigo) {
      if (existing[codigo]) throw new Error('O código "' + codigo + '" já existe na planilha.');
    } else {
      codigo = generateCode_(existing, plano);
    }

    const now = new Date();
    const hoje = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const validade = new Date(hoje.getTime());
    validade.setDate(validade.getDate() + dias);

    sheet.appendRow([
      codigo,
      nome,
      plano,
      formatYMD_(hoje),
      formatYMD_(validade),
      statusInicial,
      obs
    ]);

    return {
      success: true,
      cliente: {
        codigo: codigo,
        nome: nome,
        plano: plano,
        planoLabel: PLAN_LABELS[plano],
        dataValidade: formatYMD_(validade),
        dataValidadeBR: formatBR_(validade),
        status: statusInicial
      }
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Alterna rapidamente entre PODE ACESSAR (ATIVO) e NÃO PODE ACESSAR (BLOQUEADO)
 */
function adminSetAccess(token, rowNumber, expectedCode, allowAccess) {
  try {
    verifyToken_(token);
    const sheet = getTargetSheet_();
    assertRowMatchesCode_(sheet, rowNumber, expectedCode);

    const novoStatus = allowAccess ? 'ATIVO' : 'BLOQUEADO';
    sheet.getRange(rowNumber, 6).setValue(novoStatus);

    return { success: true, status: novoStatus };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Renova a validade somando dias e garantindo status ATIVO
 */
function adminRenewClient(token, rowNumber, expectedCode, dias) {
  try {
    verifyToken_(token);
    const sheet = getTargetSheet_();
    assertRowMatchesCode_(sheet, rowNumber, expectedCode);

    const addDays = parseInt(dias, 10) || 30;
    const now = new Date();
    const hoje = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const currentValid = parseDate_(sheet.getRange(rowNumber, 5).getValue());

    const base = (currentValid && currentValid.getTime() > hoje.getTime()) ? currentValid : hoje;
    const novaData = new Date(base.getTime());
    novaData.setDate(novaData.getDate() + addDays);

    sheet.getRange(rowNumber, 5).setValue(formatYMD_(novaData));
    sheet.getRange(rowNumber, 6).setValue('ATIVO');

    return {
      success: true,
      novaValidade: formatYMD_(novaData),
      novaValidadeBR: formatBR_(novaData)
    };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Edita todos os campos de uma linha da planilha
 */
function adminUpdateClient(token, rowNumber, expectedCode, payload) {
  try {
    verifyToken_(token);
    const sheet = getTargetSheet_();
    assertRowMatchesCode_(sheet, rowNumber, expectedCode);

    const novoCodigo = normalizeCode_(payload.codigo);
    const nome = String(payload.nome || '').trim();
    const plano = String(payload.plano || 'BASICO').trim().toUpperCase();
    const validDate = parseDate_(payload.dataValidade);
    const status = String(payload.status || 'ATIVO').trim().toUpperCase();
    const obs = String(payload.observacoes || '').trim();

    if (!novoCodigo) throw new Error('O código não pode ficar vazio.');
    if (!nome) throw new Error('O nome não pode ficar vazio.');
    if (!VALID_PLANS.includes(plano)) throw new Error('Plano inválido.');
    if (!validDate) throw new Error('Data de validade inválida.');
    if (!['ATIVO', 'BLOQUEADO', 'EXPIRADO'].includes(status)) throw new Error('Status inválido.');

    if (novoCodigo !== normalizeCode_(expectedCode)) {
      const lastRow = sheet.getLastRow();
      const codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < codes.length; i++) {
        if ((i + 2) !== rowNumber && normalizeCode_(codes[i][0]) === novoCodigo) {
          throw new Error('Já existe outro cliente com o código ' + novoCodigo);
        }
      }
    }

    const criacaoAtual = sheet.getRange(rowNumber, 4).getValue() || formatYMD_(new Date());

    sheet.getRange(rowNumber, 1, 1, 7).setValues([[
      novoCodigo,
      nome,
      plano,
      criacaoAtual,
      formatYMD_(validDate),
      status,
      obs
    ]]);

    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function adminDeleteClient(token, rowNumber, expectedCode) {
  try {
    verifyToken_(token);
    const sheet = getTargetSheet_();
    assertRowMatchesCode_(sheet, rowNumber, expectedCode);
    sheet.deleteRow(rowNumber);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Permite vincular manualmente outra planilha pelo ID ou URL do Google Sheets
 */
function adminLinkSheet(token, urlOrId) {
  try {
    verifyToken_(token);
    const raw = String(urlOrId || '').trim();
    const match = raw.match(/\/d\/([a-zA-Z0-9-_]+)/);
    const id = match ? match[1] : raw;

    if (!id) throw new Error('Informe o link ou ID da planilha.');
    const ss = SpreadsheetApp.openById(id);
    ensureSheetStructure_(ss);

    PropertiesService.getScriptProperties().setProperty(PROPS.SHEET_ID, ss.getId());
    return { success: true, sheetName: ss.getName(), sheetUrl: ss.getUrl() };
  } catch (err) {
    return { success: false, error: 'Não foi possível abrir a planilha: ' + err.message };
  }
}
