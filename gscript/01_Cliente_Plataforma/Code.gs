/**
 * ============================================================================
 * PLATAFORMA PRIVADA DE CONTEÚDO EXCLUSIVO — BACKEND (GOOGLE APPS SCRIPT)
 * ============================================================================
 * Arquitetura:
 * - Armazenamento de mídia: Google Drive (estrutura hierárquica por plano)
 * - Controle de clientes e credenciais: JSON privado no Drive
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
  RECOVERY_TEXT: 'Esqueceu sua senha ou precisa renovar a assinatura? Entre em contato com o suporte informando seu e-mail cadastrado.',
  PROFILE_NAME: 'Studio Prive',
  PROFILE_HANDLE: '@studioprive',
  PROFILE_BIO: 'Meu espaço exclusivo, feito para quem gosta de estar mais perto.',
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
const MEDIA_CHUNK_BYTES = 3 * 1024 * 1024; // Transport chunk, not a maximum file size.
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


/* Stanford Javascript Crypto Library v1.0.8 (BSD), selected modules.
 * Source: https://github.com/bitwiseshiftleft/sjcl/tree/1.0.8
 * License:
 * SJCL is open. You can use, modify and redistribute it under a BSD
 * license or under the GNU GPL, version 2.0.
 * 
 * ---------------------------------------------------------------------
 * 
 * http://opensource.org/licenses/BSD-2-Clause
 * 
 * Copyright (c) 2009-2015, Emily Stark, Mike Hamburg and Dan Boneh at
 * Stanford University. All rights reserved.
 * 
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are
 * met:
 * 
 * 1. Redistributions of source code must retain the above copyright
 * notice, this list of conditions and the following disclaimer.
 * 
 * 2. Redistributions in binary form must reproduce the above copyright
 * notice, this list of conditions and the following disclaimer in the
 * documentation and/or other materials provided with the distribution.
 * 
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS
 * IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED
 * TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A
 * PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
 * HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
 * SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED
 * TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
 * PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
 * LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
 * NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
 * SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 * 
 * ---------------------------------------------------------------------
 * 
 * http://opensource.org/licenses/GPL-2.0
 * 
 * The Stanford Javascript Crypto Library (hosted here on GitHub) is a
 * project by the Stanford Computer Security Lab to build a secure,
 * powerful, fast, small, easy-to-use, cross-browser library for
 * cryptography in Javascript.
 * 
 * Copyright (c) 2009-2015, Emily Stark, Mike Hamburg and Dan Boneh at
 * Stanford University.
 * 
 * This program is free software; you can redistribute it and/or modify it
 * under the terms of the GNU General Public License as published by the
 * Free Software Foundation; either version 2 of the License, or (at your
 * option) any later version.
 * 
 * This program is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General
 * Public License for more details.
 * 
 * You should have received a copy of the GNU General Public License along
 * with this program; if not, write to the Free Software Foundation, Inc.,
 * 59 Temple Place, Suite 330, Boston, MA 02111-1307 USA
 */
const PASSWORD_CRYPTO_ = (function() {
/** @fileOverview Javascript cryptography implementation.
 *
 * Crush to remove comments, shorten variable names and
 * generally reduce transmission size.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

"use strict";
/*jslint indent: 2, bitwise: false, nomen: false, plusplus: false, white: false, regexp: false */
/*global document, window, escape, unescape, module, require, Uint32Array */

/**
 * The Stanford Javascript Crypto Library, top-level namespace.
 * @namespace
 */
var sjcl = {
  /**
   * Symmetric ciphers.
   * @namespace
   */
  cipher: {},

  /**
   * Hash functions.  Right now only SHA256 is implemented.
   * @namespace
   */
  hash: {},

  /**
   * Key exchange functions.  Right now only SRP is implemented.
   * @namespace
   */
  keyexchange: {},
  
  /**
   * Cipher modes of operation.
   * @namespace
   */
  mode: {},

  /**
   * Miscellaneous.  HMAC and PBKDF2.
   * @namespace
   */
  misc: {},
  
  /**
   * Bit array encoders and decoders.
   * @namespace
   *
   * @description
   * The members of this namespace are functions which translate between
   * SJCL's bitArrays and other objects (usually strings).  Because it
   * isn't always clear which direction is encoding and which is decoding,
   * the method names are "fromBits" and "toBits".
   */
  codec: {},
  
  /**
   * Exceptions.
   * @namespace
   */
  exception: {
    /**
     * Ciphertext is corrupt.
     * @constructor
     */
    corrupt: function(message) {
      this.toString = function() { return "CORRUPT: "+this.message; };
      this.message = message;
    },
    
    /**
     * Invalid parameter.
     * @constructor
     */
    invalid: function(message) {
      this.toString = function() { return "INVALID: "+this.message; };
      this.message = message;
    },
    
    /**
     * Bug or missing feature in SJCL.
     * @constructor
     */
    bug: function(message) {
      this.toString = function() { return "BUG: "+this.message; };
      this.message = message;
    },

    /**
     * Something isn't ready.
     * @constructor
     */
    notReady: function(message) {
      this.toString = function() { return "NOT READY: "+this.message; };
      this.message = message;
    }
  }
};

/** @fileOverview Arrays of bits, encoded as arrays of Numbers.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

/**
 * Arrays of bits, encoded as arrays of Numbers.
 * @namespace
 * @description
 * <p>
 * These objects are the currency accepted by SJCL's crypto functions.
 * </p>
 *
 * <p>
 * Most of our crypto primitives operate on arrays of 4-byte words internally,
 * but many of them can take arguments that are not a multiple of 4 bytes.
 * This library encodes arrays of bits (whose size need not be a multiple of 8
 * bits) as arrays of 32-bit words.  The bits are packed, big-endian, into an
 * array of words, 32 bits at a time.  Since the words are double-precision
 * floating point numbers, they fit some extra data.  We use this (in a private,
 * possibly-changing manner) to encode the number of bits actually  present
 * in the last word of the array.
 * </p>
 *
 * <p>
 * Because bitwise ops clear this out-of-band data, these arrays can be passed
 * to ciphers like AES which want arrays of words.
 * </p>
 */
sjcl.bitArray = {
  /**
   * Array slices in units of bits.
   * @param {bitArray} a The array to slice.
   * @param {Number} bstart The offset to the start of the slice, in bits.
   * @param {Number} bend The offset to the end of the slice, in bits.  If this is undefined,
   * slice until the end of the array.
   * @return {bitArray} The requested slice.
   */
  bitSlice: function (a, bstart, bend) {
    a = sjcl.bitArray._shiftRight(a.slice(bstart/32), 32 - (bstart & 31)).slice(1);
    return (bend === undefined) ? a : sjcl.bitArray.clamp(a, bend-bstart);
  },

  /**
   * Extract a number packed into a bit array.
   * @param {bitArray} a The array to slice.
   * @param {Number} bstart The offset to the start of the slice, in bits.
   * @param {Number} blength The length of the number to extract.
   * @return {Number} The requested slice.
   */
  extract: function(a, bstart, blength) {
    // FIXME: this Math.floor is not necessary at all, but for some reason
    // seems to suppress a bug in the Chromium JIT.
    var x, sh = Math.floor((-bstart-blength) & 31);
    if ((bstart + blength - 1 ^ bstart) & -32) {
      // it crosses a boundary
      x = (a[bstart/32|0] << (32 - sh)) ^ (a[bstart/32+1|0] >>> sh);
    } else {
      // within a single word
      x = a[bstart/32|0] >>> sh;
    }
    return x & ((1<<blength) - 1);
  },

  /**
   * Concatenate two bit arrays.
   * @param {bitArray} a1 The first array.
   * @param {bitArray} a2 The second array.
   * @return {bitArray} The concatenation of a1 and a2.
   */
  concat: function (a1, a2) {
    if (a1.length === 0 || a2.length === 0) {
      return a1.concat(a2);
    }
    
    var last = a1[a1.length-1], shift = sjcl.bitArray.getPartial(last);
    if (shift === 32) {
      return a1.concat(a2);
    } else {
      return sjcl.bitArray._shiftRight(a2, shift, last|0, a1.slice(0,a1.length-1));
    }
  },

  /**
   * Find the length of an array of bits.
   * @param {bitArray} a The array.
   * @return {Number} The length of a, in bits.
   */
  bitLength: function (a) {
    var l = a.length, x;
    if (l === 0) { return 0; }
    x = a[l - 1];
    return (l-1) * 32 + sjcl.bitArray.getPartial(x);
  },

  /**
   * Truncate an array.
   * @param {bitArray} a The array.
   * @param {Number} len The length to truncate to, in bits.
   * @return {bitArray} A new array, truncated to len bits.
   */
  clamp: function (a, len) {
    if (a.length * 32 < len) { return a; }
    a = a.slice(0, Math.ceil(len / 32));
    var l = a.length;
    len = len & 31;
    if (l > 0 && len) {
      a[l-1] = sjcl.bitArray.partial(len, a[l-1] & 0x80000000 >> (len-1), 1);
    }
    return a;
  },

  /**
   * Make a partial word for a bit array.
   * @param {Number} len The number of bits in the word.
   * @param {Number} x The bits.
   * @param {Number} [_end=0] Pass 1 if x has already been shifted to the high side.
   * @return {Number} The partial word.
   */
  partial: function (len, x, _end) {
    if (len === 32) { return x; }
    return (_end ? x|0 : x << (32-len)) + len * 0x10000000000;
  },

  /**
   * Get the number of bits used by a partial word.
   * @param {Number} x The partial word.
   * @return {Number} The number of bits used by the partial word.
   */
  getPartial: function (x) {
    return Math.round(x/0x10000000000) || 32;
  },

  /**
   * Compare two arrays for equality in a predictable amount of time.
   * @param {bitArray} a The first array.
   * @param {bitArray} b The second array.
   * @return {boolean} true if a == b; false otherwise.
   */
  equal: function (a, b) {
    if (sjcl.bitArray.bitLength(a) !== sjcl.bitArray.bitLength(b)) {
      return false;
    }
    var x = 0, i;
    for (i=0; i<a.length; i++) {
      x |= a[i]^b[i];
    }
    return (x === 0);
  },

  /** Shift an array right.
   * @param {bitArray} a The array to shift.
   * @param {Number} shift The number of bits to shift.
   * @param {Number} [carry=0] A byte to carry in
   * @param {bitArray} [out=[]] An array to prepend to the output.
   * @private
   */
  _shiftRight: function (a, shift, carry, out) {
    var i, last2=0, shift2;
    if (out === undefined) { out = []; }
    
    for (; shift >= 32; shift -= 32) {
      out.push(carry);
      carry = 0;
    }
    if (shift === 0) {
      return out.concat(a);
    }
    
    for (i=0; i<a.length; i++) {
      out.push(carry | a[i]>>>shift);
      carry = a[i] << (32-shift);
    }
    last2 = a.length ? a[a.length-1] : 0;
    shift2 = sjcl.bitArray.getPartial(last2);
    out.push(sjcl.bitArray.partial(shift+shift2 & 31, (shift + shift2 > 32) ? carry : out.pop(),1));
    return out;
  },
  
  /** xor a block of 4 words together.
   * @private
   */
  _xor4: function(x,y) {
    return [x[0]^y[0],x[1]^y[1],x[2]^y[2],x[3]^y[3]];
  },

  /** byteswap a word array inplace.
   * (does not handle partial words)
   * @param {sjcl.bitArray} a word array
   * @return {sjcl.bitArray} byteswapped array
   */
  byteswapM: function(a) {
    var i, v, m = 0xff00;
    for (i = 0; i < a.length; ++i) {
      v = a[i];
      a[i] = (v >>> 24) | ((v >>> 8) & m) | ((v & m) << 8) | (v << 24);
    }
    return a;
  }
};

/** @fileOverview Bit array codec implementations.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

/**
 * UTF-8 strings
 * @namespace
 */
sjcl.codec.utf8String = {
  /** Convert from a bitArray to a UTF-8 string. */
  fromBits: function (arr) {
    var out = "", bl = sjcl.bitArray.bitLength(arr), i, tmp;
    for (i=0; i<bl/8; i++) {
      if ((i&3) === 0) {
        tmp = arr[i/4];
      }
      out += String.fromCharCode(tmp >>> 8 >>> 8 >>> 8);
      tmp <<= 8;
    }
    return decodeURIComponent(escape(out));
  },

  /** Convert from a UTF-8 string to a bitArray. */
  toBits: function (str) {
    str = unescape(encodeURIComponent(str));
    var out = [], i, tmp=0;
    for (i=0; i<str.length; i++) {
      tmp = tmp << 8 | str.charCodeAt(i);
      if ((i&3) === 3) {
        out.push(tmp);
        tmp = 0;
      }
    }
    if (i&3) {
      out.push(sjcl.bitArray.partial(8*(i&3), tmp));
    }
    return out;
  }
};

/** @fileOverview Bit array codec implementations.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

/**
 * Hexadecimal
 * @namespace
 */
sjcl.codec.hex = {
  /** Convert from a bitArray to a hex string. */
  fromBits: function (arr) {
    var out = "", i;
    for (i=0; i<arr.length; i++) {
      out += ((arr[i]|0)+0xF00000000000).toString(16).substr(4);
    }
    return out.substr(0, sjcl.bitArray.bitLength(arr)/4);//.replace(/(.{8})/g, "$1 ");
  },
  /** Convert from a hex string to a bitArray. */
  toBits: function (str) {
    var i, out=[], len;
    str = str.replace(/\s|0x/g, "");
    len = str.length;
    str = str + "00000000";
    for (i=0; i<str.length; i+=8) {
      out.push(parseInt(str.substr(i,8),16)^0);
    }
    return sjcl.bitArray.clamp(out, len*4);
  }
};


/** @fileOverview Javascript SHA-256 implementation.
 *
 * An older version of this implementation is available in the public
 * domain, but this one is (c) Emily Stark, Mike Hamburg, Dan Boneh,
 * Stanford University 2008-2010 and BSD-licensed for liability
 * reasons.
 *
 * Special thanks to Aldo Cortesi for pointing out several bugs in
 * this code.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

/**
 * Context for a SHA-256 operation in progress.
 * @constructor
 */
sjcl.hash.sha256 = function (hash) {
  if (!this._key[0]) { this._precompute(); }
  if (hash) {
    this._h = hash._h.slice(0);
    this._buffer = hash._buffer.slice(0);
    this._length = hash._length;
  } else {
    this.reset();
  }
};

/**
 * Hash a string or an array of words.
 * @static
 * @param {bitArray|String} data the data to hash.
 * @return {bitArray} The hash value, an array of 16 big-endian words.
 */
sjcl.hash.sha256.hash = function (data) {
  return (new sjcl.hash.sha256()).update(data).finalize();
};

sjcl.hash.sha256.prototype = {
  /**
   * The hash's block size, in bits.
   * @constant
   */
  blockSize: 512,
   
  /**
   * Reset the hash state.
   * @return this
   */
  reset:function () {
    this._h = this._init.slice(0);
    this._buffer = [];
    this._length = 0;
    return this;
  },
  
  /**
   * Input several words to the hash.
   * @param {bitArray|String} data the data to hash.
   * @return this
   */
  update: function (data) {
    if (typeof data === "string") {
      data = sjcl.codec.utf8String.toBits(data);
    }
    var i, b = this._buffer = sjcl.bitArray.concat(this._buffer, data),
        ol = this._length,
        nl = this._length = ol + sjcl.bitArray.bitLength(data);
    if (nl > 9007199254740991){
      throw new sjcl.exception.invalid("Cannot hash more than 2^53 - 1 bits");
    }

    if (typeof Uint32Array !== 'undefined') {
	var c = new Uint32Array(b);
    	var j = 0;
    	for (i = 512+ol - ((512+ol) & 511); i <= nl; i+= 512) {
      	    this._block(c.subarray(16 * j, 16 * (j+1)));
      	    j += 1;
    	}
    	b.splice(0, 16 * j);
    } else {
	for (i = 512+ol - ((512+ol) & 511); i <= nl; i+= 512) {
      	    this._block(b.splice(0,16));
      	}
    }
    return this;
  },
  
  /**
   * Complete hashing and output the hash value.
   * @return {bitArray} The hash value, an array of 8 big-endian words.
   */
  finalize:function () {
    var i, b = this._buffer, h = this._h;

    // Round out and push the buffer
    b = sjcl.bitArray.concat(b, [sjcl.bitArray.partial(1,1)]);
    
    // Round out the buffer to a multiple of 16 words, less the 2 length words.
    for (i = b.length + 2; i & 15; i++) {
      b.push(0);
    }
    
    // append the length
    b.push(Math.floor(this._length / 0x100000000));
    b.push(this._length | 0);

    while (b.length) {
      this._block(b.splice(0,16));
    }

    this.reset();
    return h;
  },

  /**
   * The SHA-256 initialization vector, to be precomputed.
   * @private
   */
  _init:[],
  /*
  _init:[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19],
  */
  
  /**
   * The SHA-256 hash key, to be precomputed.
   * @private
   */
  _key:[],
  /*
  _key:
    [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
     0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
     0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
     0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
     0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
     0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
     0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
     0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2],
  */


  /**
   * Function to precompute _init and _key.
   * @private
   */
  _precompute: function () {
    var i = 0, prime = 2, factor, isPrime;

    function frac(x) { return (x-Math.floor(x)) * 0x100000000 | 0; }

    for (; i<64; prime++) {
      isPrime = true;
      for (factor=2; factor*factor <= prime; factor++) {
        if (prime % factor === 0) {
          isPrime = false;
          break;
        }
      }
      if (isPrime) {
        if (i<8) {
          this._init[i] = frac(Math.pow(prime, 1/2));
        }
        this._key[i] = frac(Math.pow(prime, 1/3));
        i++;
      }
    }
  },
  
  /**
   * Perform one cycle of SHA-256.
   * @param {Uint32Array|bitArray} w one block of words.
   * @private
   */
  _block:function (w) {  
    var i, tmp, a, b,
      h = this._h,
      k = this._key,
      h0 = h[0], h1 = h[1], h2 = h[2], h3 = h[3],
      h4 = h[4], h5 = h[5], h6 = h[6], h7 = h[7];

    /* Rationale for placement of |0 :
     * If a value can overflow is original 32 bits by a factor of more than a few
     * million (2^23 ish), there is a possibility that it might overflow the
     * 53-bit mantissa and lose precision.
     *
     * To avoid this, we clamp back to 32 bits by |'ing with 0 on any value that
     * propagates around the loop, and on the hash state h[].  I don't believe
     * that the clamps on h4 and on h0 are strictly necessary, but it's close
     * (for h4 anyway), and better safe than sorry.
     *
     * The clamps on h[] are necessary for the output to be correct even in the
     * common case and for short inputs.
     */
    for (i=0; i<64; i++) {
      // load up the input word for this round
      if (i<16) {
        tmp = w[i];
      } else {
        a   = w[(i+1 ) & 15];
        b   = w[(i+14) & 15];
        tmp = w[i&15] = ((a>>>7  ^ a>>>18 ^ a>>>3  ^ a<<25 ^ a<<14) + 
                         (b>>>17 ^ b>>>19 ^ b>>>10 ^ b<<15 ^ b<<13) +
                         w[i&15] + w[(i+9) & 15]) | 0;
      }
      
      tmp = (tmp + h7 + (h4>>>6 ^ h4>>>11 ^ h4>>>25 ^ h4<<26 ^ h4<<21 ^ h4<<7) +  (h6 ^ h4&(h5^h6)) + k[i]); // | 0;
      
      // shift register
      h7 = h6; h6 = h5; h5 = h4;
      h4 = h3 + tmp | 0;
      h3 = h2; h2 = h1; h1 = h0;

      h0 = (tmp +  ((h1&h2) ^ (h3&(h1^h2))) + (h1>>>2 ^ h1>>>13 ^ h1>>>22 ^ h1<<30 ^ h1<<19 ^ h1<<10)) | 0;
    }

    h[0] = h[0]+h0 | 0;
    h[1] = h[1]+h1 | 0;
    h[2] = h[2]+h2 | 0;
    h[3] = h[3]+h3 | 0;
    h[4] = h[4]+h4 | 0;
    h[5] = h[5]+h5 | 0;
    h[6] = h[6]+h6 | 0;
    h[7] = h[7]+h7 | 0;
  }
};



/** @fileOverview HMAC implementation.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

/** HMAC with the specified hash function.
 * @constructor
 * @param {bitArray} key the key for HMAC.
 * @param {Object} [Hash=sjcl.hash.sha256] The hash function to use.
 */
sjcl.misc.hmac = function (key, Hash) {
  this._hash = Hash = Hash || sjcl.hash.sha256;
  var exKey = [[],[]], i,
      bs = Hash.prototype.blockSize / 32;
  this._baseHash = [new Hash(), new Hash()];

  if (key.length > bs) {
    key = Hash.hash(key);
  }
  
  for (i=0; i<bs; i++) {
    exKey[0][i] = key[i]^0x36363636;
    exKey[1][i] = key[i]^0x5C5C5C5C;
  }
  
  this._baseHash[0].update(exKey[0]);
  this._baseHash[1].update(exKey[1]);
  this._resultHash = new Hash(this._baseHash[0]);
};

/** HMAC with the specified hash function.  Also called encrypt since it's a prf.
 * @param {bitArray|String} data The data to mac.
 */
sjcl.misc.hmac.prototype.encrypt = sjcl.misc.hmac.prototype.mac = function (data) {
  if (!this._updated) {
    this.update(data);
    return this.digest(data);
  } else {
    throw new sjcl.exception.invalid("encrypt on already updated hmac called!");
  }
};

sjcl.misc.hmac.prototype.reset = function () {
  this._resultHash = new this._hash(this._baseHash[0]);
  this._updated = false;
};

sjcl.misc.hmac.prototype.update = function (data) {
  this._updated = true;
  this._resultHash.update(data);
};

sjcl.misc.hmac.prototype.digest = function () {
  var w = this._resultHash.finalize(), result = new (this._hash)(this._baseHash[1]).update(w).finalize();

  this.reset();

  return result;
};

/** @fileOverview Password-based key-derivation function, version 2.0.
 *
 * @author Emily Stark
 * @author Mike Hamburg
 * @author Dan Boneh
 */

/** Password-Based Key-Derivation Function, version 2.0.
 *
 * Generate keys from passwords using PBKDF2-HMAC-SHA256.
 *
 * This is the method specified by RSA's PKCS #5 standard.
 *
 * @param {bitArray|String} password  The password.
 * @param {bitArray|String} salt The salt.  Should have lots of entropy.
 * @param {Number} [count=1000] The number of iterations.  Higher numbers make the function slower but more secure.
 * @param {Number} [length] The length of the derived key.  Defaults to the
                            output size of the hash function.
 * @param {Object} [Prff=sjcl.misc.hmac] The pseudorandom function family.
 * @return {bitArray} the derived key.
 */
sjcl.misc.pbkdf2 = function (password, salt, count, length, Prff) {
  count = count || 10000;
  
  if (length < 0 || count < 0) {
    throw new sjcl.exception.invalid("invalid params to pbkdf2");
  }
  
  if (typeof password === "string") {
    password = sjcl.codec.utf8String.toBits(password);
  }
  
  if (typeof salt === "string") {
    salt = sjcl.codec.utf8String.toBits(salt);
  }
  
  Prff = Prff || sjcl.misc.hmac;
  
  var prf = new Prff(password),
      u, ui, i, j, k, out = [], b = sjcl.bitArray;

  for (k = 1; 32 * out.length < (length || 1); k++) {
    u = ui = prf.encrypt(b.concat(salt,[k]));
    
    for (i=1; i<count; i++) {
      ui = prf.encrypt(ui);
      for (j=0; j<ui.length; j++) {
        u[j] ^= ui[j];
      }
    }
    
    out = out.concat(u);
  }

  if (length) { out = b.clamp(out, length); }

  return out;
};

return sjcl;
})();

const PASSWORD_ITERATIONS_ = 600000;
function normalizeEmail_(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}
function validEmail_(value) {
  return typeof value === 'string' && value === normalizeEmail_(value) && value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validPassword_(value) {
  return typeof value === 'string' && value.length >= 12 && value.length <= 128;
}
function passwordDigest_(password,salt,iterations) {
  const crypto=PASSWORD_CRYPTO_;
  return crypto.codec.hex.fromBits(crypto.misc.pbkdf2(password,crypto.codec.hex.toBits(salt),iterations,256));
}
function newCredentials_(password) {
  if(!validPassword_(password)) throw new Error('Use uma senha de 12 a 128 caracteres.');
  const salt=Utilities.getUuid().replace(/-/g,'').toLowerCase()+Utilities.getUuid().replace(/-/g,'').toLowerCase();
  return {algorithm:'PBKDF2-HMAC-SHA256',iterations:PASSWORD_ITERATIONS_,salt,hash:passwordDigest_(password,salt,PASSWORD_ITERATIONS_)};
}
function validCredentials_(value) {
  return !!value && value.algorithm==='PBKDF2-HMAC-SHA256' && value.iterations===PASSWORD_ITERATIONS_ &&
    /^[a-f0-9]{64}$/.test(value.salt) && /^[a-f0-9]{64}$/.test(value.hash);
}
function verifyPassword_(password,credentials) {
  if(!validPassword_(password)||!validCredentials_(credentials))return false;
  const actual=passwordDigest_(password,credentials.salt,credentials.iterations);
  let diff=0;
  for(let i=0;i<64;i++)diff|=actual.charCodeAt(i)^credentials.hash.charCodeAt(i);
  return diff===0;
}


/** Site settings: explicit whitelist, no credentials or private media IDs in public payload. */
function siteDefaults_() {
  return {
    brandName:'PriveHub',brandSubtitle:'Seu espaço exclusivo',
    profileName:'Studio Prive',profileHandle:'@studioprive',
    profileBio:'Meu espaço exclusivo, feito para quem gosta de estar mais perto.',
    loginMessage:'Entre com seu e-mail e senha para acessar seu conteúdo exclusivo.',
    footerText:'Conteúdo privado para membros.',
    contactLabel:'Falar com o suporte',supportEmail:'',whatsapp:'',contactUrl:'',helpUrl:'',renewalUrl:'',supportHours:'',
    recoveryText:'Entre em contato com o suporte informando seu e-mail cadastrado para redefinir sua senha.',
    theme:'dark',accent:'#f2a6bd',background:'#101013',surface:'#1a1a20',
    avatarId:'',bannerId:''
  };
}
function siteLuminance_(hex) {
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
function siteContrast_(a,b){
  const x=siteLuminance_(a),y=siteLuminance_(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
function normalizeSiteSettings_(input) {
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Configuração inválida.');
  input={helpUrl:'',renewalUrl:'',supportHours:'',...input};
  const result={};
  const limits={brandName:60,brandSubtitle:90,profileName:80,profileHandle:60,profileBio:500,
    loginMessage:240,footerText:160,contactLabel:60,supportEmail:254,whatsapp:15,contactUrl:500,recoveryText:500,helpUrl:500,renewalUrl:500,supportHours:160};
  Object.keys(limits).forEach(key=>{
    if(typeof input[key]!=='string')throw new Error('Campo inválido: '+key);
    const value=input[key].trim();
    if(value.length>limits[key]||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value))throw new Error('Campo inválido ou muito longo: '+key);
    result[key]=value;
  });
  ['brandName','profileName','loginMessage','contactLabel','recoveryText'].forEach(key=>{
    if(!result[key])throw new Error('Preencha: '+key);
  });
  result.supportEmail=normalizeEmail_(result.supportEmail);
  if(result.supportEmail&&!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(result.supportEmail))throw new Error('E-mail de suporte inválido.');
  if(result.whatsapp&&!/^[1-9]\d{7,14}$/.test(result.whatsapp))throw new Error('WhatsApp: informe apenas números, incluindo o DDI.');
  // Deliberately accept HTTPS only, no embedded credentials, whitespace or backslashes.
  ['contactUrl','helpUrl','renewalUrl'].forEach(key=>{if(result[key]&&!/^https:\/\/[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}(?::\d{1,5})?(?:[/?#][^\s\\<>"']*)?$/i.test(result[key]))throw new Error('Link de contato inválido. Use HTTPS.');});
  if(!['dark','light'].includes(input.theme))throw new Error('Tema inválido.');
  result.theme=input.theme;
  ['accent','background','surface'].forEach(key=>{
    if(typeof input[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(input[key]))throw new Error('Cor inválida: '+key);
    result[key]=input[key].toLowerCase();
  });
  const text=result.theme==='dark'?'#f7f5f7':'#17171b';
  if(siteContrast_(text,result.background)<4.5||siteContrast_(text,result.surface)<4.5||
     siteContrast_(result.accent,result.background)<4.5||siteContrast_(result.accent,result.surface)<4.5){
    throw new Error('As cores precisam ter contraste mínimo de 4,5:1 com fundo e superfície. Escolha tons mais contrastantes.');
  }
  ['avatarId','bannerId'].forEach(key=>{
    const value=input[key]||'';
    if(typeof value!=='string'||(value&&!/^[A-Za-z0-9_-]{1,150}$/.test(value)))throw new Error('Imagem inválida.');
    result[key]=value;
  });
  return result;
}
function siteSettingsFromDb_(db) {
  return db.siteSettings===undefined?siteDefaults_():normalizeSiteSettings_(db.siteSettings);
}
function siteRevisionFromDb_(db) { return db.siteRevision===undefined?0:db.siteRevision; }
function sitePublicView_(settings) {
  const {avatarId,bannerId,...safe}=settings;
  return {...safe,hasAvatar:!!avatarId,hasBanner:!!bannerId,
    contactUrl:safe.contactUrl||(safe.whatsapp?'https://wa.me/'+safe.whatsapp:safe.supportEmail?'mailto:'+encodeURIComponent(safe.supportEmail).replace('%40','@'):'')};
}
const BRAND_IMAGE_LIMITS_={avatar:512*1024,banner:1536*1024};
function imageSignatureMatches_(bytes,mime){
  const b=i=>bytes[i]&255;
  if(mime==='image/png')return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>b(i)===v);
  if(mime==='image/jpeg')return bytes.length>=4&&b(0)===255&&b(1)===216&&b(2)===255&&b(bytes.length-2)===255&&b(bytes.length-1)===217;
  if(mime==='image/webp')return bytes.length>=12&&[82,73,70,70].every((v,i)=>b(i)===v)&&[87,69,66,80].every((v,i)=>b(i+8)===v);
  return false;
}


/** Managed posts are separate from legacy Drive collections; never expose drafts. */
function publicationList_(db){
  if(db.publications===undefined)return [];
  if(!Array.isArray(db.publications)||db.publications.length>2000)throw new Error('Publicações inválidas.');
  const ids=new Set();
  db.publications.forEach(x=>{
    if(!x||typeof x.folderId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(x.folderId)||ids.has(x.folderId)||
      !['FOTOS','VIDEOS'].includes(x.type)||!['BASICO','PREMIUM','VIP'].includes(x.level)||
      !['DRAFT','PUBLISHED','ARCHIVED'].includes(x.status)||typeof x.title!=='string'||!x.title.trim()||x.title.length>120||
      typeof x.caption!=='string'||x.caption.length>2000||!Number.isSafeInteger(x.revision)||x.revision<1||
      !Number.isSafeInteger(x.createdAt)||x.createdAt<0||!Number.isSafeInteger(x.updatedAt)||x.updatedAt<x.createdAt||
      !Number.isSafeInteger(x.publishedAt)||x.publishedAt<0||(x.status==='PUBLISHED'&&!x.publishedAt))throw new Error('Registro de publicação inválido.');
    ids.add(x.folderId);
  });
  return db.publications;
}
function publicationFolder_(post){
  return assertPrivateFile_(DriveApp.getFolderById(post.folderId));
}


/** One current event. Provider credentials never enter the shared database. */
function liveEmbedValid_(provider,url){
  return typeof url==='string'&&(provider==='DACAST'?/^https:\/\/iframe\.dacast\.com\/live\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/?$/.test(url):provider==='SVP'&&/^https:\/\/www\.(?:webvideocore\.net|streamingvideoprovider\.com)\/share\/[A-Za-z0-9_-]+\/?$/.test(url));
}
function liveRecord_(db){
  const l=db.live;
  if(l===undefined||l===null)return null;
  if(!l||typeof l!=='object'||!/^[a-f0-9-]{36}$/i.test(l.id)||!Number.isSafeInteger(l.revision)||l.revision<1||
    !['SCHEDULED','LIVE','ENDED'].includes(l.status)||!['BASICO','PREMIUM','VIP'].includes(l.level)||
    typeof l.title!=='string'||!l.title.trim()||l.title.length>120||typeof l.description!=='string'||l.description.length>1000||
    !Number.isSafeInteger(l.startAt)||!Number.isSafeInteger(l.endAt)||l.endAt<=l.startAt||l.endAt-l.startAt>86400000||
    !liveEmbedValid_(l.provider,l.embedUrl)||typeof l.contentId!=='string'||l.contentId.length>200||
    (l.provider==='DACAST'&&(!/^[A-Za-z0-9_-]{1,200}$/.test(l.contentId)||l.contentId!==l.embedUrl.replace(/\/$/,'').split('/').slice(-2).join('-live-')))||
    typeof l.protectedPlayback!=='boolean'||!Array.isArray(l.muted)||l.muted.length>1000||
    l.muted.some(id=>!Number.isSafeInteger(id)||id<1)||typeof l.slowMode!=='boolean')throw Error('Registro de live inválido.');
  return l;
}
function livePhase_(l,now){
  if(!l||l.status==='ENDED'||now>=l.endAt)return 'HIDDEN';
  if(l.status==='LIVE'&&now>=l.startAt)return 'LIVE';
  return 'SCHEDULED';
}
function livePublic_(l,now){
  const phase=livePhase_(l,now);
  if(phase==='HIDDEN')return null;
  return {id:l.id,title:l.title,description:l.description,startAt:l.startAt,endAt:l.endAt,phase};
}
function liveChatKey_(){
  const key=PropertiesService.getScriptProperties().getProperty('PRIVEHUB_ABLY_KEY');
  if(!key||!/^[A-Za-z0-9_.-]+:[A-Za-z0-9_-]+$/.test(key))throw Error('Chat não configurado.');
  return key;
}
function liveChatFetch_(id,method,body){
  const key=liveChatKey_();
  const url='https://main.realtime.ably.net/channels/'+encodeURIComponent('privehub-live-'+id)+'/messages'+(method==='get'?'?limit=50&direction=backwards':'');
  const opts={method,headers:{Authorization:'Basic '+Utilities.base64Encode(key)},muteHttpExceptions:true,followRedirects:false};
  if(body){opts.contentType='application/json';opts.payload=JSON.stringify(body);}
  const response=UrlFetchApp.fetch(url,opts);
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throw Error('Serviço de chat indisponível.');
  return method==='get'?JSON.parse(response.getContentText()):null;
}
function liveChatHistory_(l,admin){
  const raw=liveChatFetch_(l.id,'get');
  if(!Array.isArray(raw))throw Error('Resposta de chat inválida.');
  return raw.slice(0,50).reverse().filter(m=>m.name==='chat').map(m=>{
    let d;try{d=typeof m.data==='string'?JSON.parse(m.data):m.data;}catch(e){return null;}
    if(!d||typeof d.text!=='string'||d.text.length>500||typeof d.name!=='string'||d.name.length>80||
       !['ADMIN','MEMBER'].includes(d.role)||!Number.isSafeInteger(d.memberId))return null;
    const result={id:String(m.id||''),name:d.name,text:d.text,role:d.role,timestamp:Number(m.timestamp)||0};
    if(admin)result.memberId=d.memberId;
    return result;
  }).filter(Boolean);
}
function liveChatSend_(l,memberId,name,role,text){
  if(typeof text!=='string'||!text.trim()||text.trim().length>500)throw Error('Mensagem de 1 a 500 caracteres.');
  if(role==='MEMBER'&&l.muted.includes(memberId))throw Error('Você está silenciado nesta live.');
  const cache=CacheService.getScriptCache(),key='LIVE_RATE_'+l.id+'_'+memberId;
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('Tente novamente.');
  try{
    if(cache.get(key))throw Error('Aguarde antes de enviar outra mensagem.');
    cache.put(key,'1',role==='MEMBER'&&l.slowMode?15:3);
  }finally{lock.releaseLock();}
  liveChatFetch_(l.id,'post',{name:'chat',data:JSON.stringify({memberId,name:String(name).slice(0,80),role,text:text.trim()})});
}

function validateDatabase_(db) {
  if (!db || db.schemaVersion !== 2 || !Number.isSafeInteger(db.revision) || db.revision < 0 ||
      !Number.isSafeInteger(db.nextId) || db.nextId < 1 || !Array.isArray(db.clients)) {
    throw new Error('Banco JSON inválido ou versão incompatível. Configure/migre pelo administrador.');
  }
  if(db.siteRevision!==undefined&&(!Number.isSafeInteger(db.siteRevision)||db.siteRevision<0))throw new Error('Revisão do site inválida.');
  if(db.siteSettings!==undefined)normalizeSiteSettings_(db.siteSettings);
  publicationList_(db);
  liveRecord_(db);
  const ids=new Set(), emails=new Set();
  db.clients.forEach(c=>{
    if(!c || !Number.isSafeInteger(c.id) || c.id<1 || c.id>=db.nextId || ids.has(c.id) ||
       typeof c.nome!=='string' || !c.nome.trim() ||
       !['BASICO','PREMIUM','VIP'].includes(c.plano) ||
       !validYmd_(c.dataCriacao)||!validYmd_(c.dataValidade) ||
       !['ATIVO','BLOQUEADO','EXPIRADO'].includes(c.status)||typeof c.observacoes!=='string' ||
       (c.email===null ? c.credentials!==null || c.authVersion!==null :
        !validEmail_(c.email)||emails.has(c.email)||!validCredentials_(c.credentials)||
        typeof c.authVersion!=='string'||!/^[a-f0-9-]{36}$/i.test(c.authVersion)) ||
       Object.prototype.hasOwnProperty.call(c,'codigo') || Object.prototype.hasOwnProperty.call(c,'senha')) {
      throw new Error('Registro inválido ou duplicado no banco JSON.');
    }
    ids.add(c.id);if(c.email!==null)emails.add(c.email);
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
    if(r.email===null) return;
    map[r.email] = {
      publications:publicationList_(db),
      live:liveRecord_(db),
      id: r.id, email: r.email, credentials:r.credentials, authVersion:r.authVersion, name: r.nome, plan: r.plano,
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
  try{
    const db=readDatabase_(databaseFile_(PROP_KEYS.DATABASE_ID));
    const settings=db.siteSettings===undefined?{...siteDefaults_(),brandName:APP_CONFIG.BRAND_NAME,
      brandSubtitle:APP_CONFIG.BRAND_SUBTITLE,profileName:APP_CONFIG.PROFILE_NAME,
      profileHandle:APP_CONFIG.PROFILE_HANDLE,profileBio:APP_CONFIG.PROFILE_BIO,
      contactUrl:APP_CONFIG.CONTACT_URL.includes('5500000000000')?'':APP_CONFIG.CONTACT_URL,
      contactLabel:APP_CONFIG.CONTACT_LABEL,recoveryText:APP_CONFIG.RECOVERY_TEXT}:siteSettingsFromDb_(db);
    return {success:true,config:sitePublicView_(settings),revision:siteRevisionFromDb_(db)};
  }catch(err){return {success:false,error:'Não foi possível carregar a identidade do site.'};}
}

/** Public branding only. Caller selects a slot, never a file ID. Uploaded branding is intended for visitors. */
function getSiteBrandImage(kind) {
  try{
    if(kind!=='avatar'&&kind!=='banner')throw new Error('Imagem inválida.');
    const db=readDatabase_(databaseFile_(PROP_KEYS.DATABASE_ID));
    const settings=siteSettingsFromDb_(db);
    const id=settings[kind+'Id'];
    if(!id)return {success:true,dataUrl:''};
    const file=assertPrivateFile_(DriveApp.getFileById(id));
    const mime=file.getMimeType(),size=file.getSize();
    if(!['image/jpeg','image/png','image/webp'].includes(mime)||size<=0||size>BRAND_IMAGE_LIMITS_[kind])throw new Error('Imagem inválida.');
    const bytes=file.getBlob().getBytes();
    if(bytes.length!==size||!imageSignatureMatches_(bytes,mime))throw new Error('Imagem inválida.');
    return {success:true,dataUrl:'data:'+mime+';base64,'+Utilities.base64Encode(bytes)};
  }catch(err){return {success:false,error:'Imagem de marca indisponível.'};}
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
    email: client.email,
    plan: client.plan,
    planLabel: PLAN_LABEL[client.plan],
    createdAt: client.createdAtBR,
    expiresAt: client.expiresAtBR,
    daysRemaining: daysRemaining
  };
}


/** Best-effort rate limit; CacheService can evict entries. Lock protects counters only. */
function reserveLoginAttempt_(email) {
  const cache=CacheService.getScriptCache();
  const key='AUTH_RATE_'+PASSWORD_CRYPTO_.codec.hex.fromBits(PASSWORD_CRYPTO_.hash.sha256.hash(email));
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1500))return false;
  try {
    const now=Date.now();
    const take=(name,period,max)=>{
      let r;try{r=JSON.parse(cache.get(name)||'null');}catch(e){}
      if(!r||now>=r.until)r={count:0,until:now+period*1000};
      if(r.count>=max)return false;
      r.count++;
      cache.put(name,JSON.stringify(r),Math.max(1,Math.ceil((r.until-now)/1000)));
      return true;
    };
    return take('AUTH_GLOBAL_V2',60,30)&&take(key,600,5);
  }finally{lock.releaseLock();}
}

function loginWithEmail(emailInput,password,isAdultConfirmed) {
  const invalid={success:false,error:'E-mail ou senha incorretos, ou acesso indisponível.'};
  try {
    if(isAdultConfirmed!==true)return {success:false,reason:'AGE_REQUIRED',error:'Confirme que você tem 18 anos ou mais para continuar.'};
    const email=normalizeEmail_(emailInput);
    if(!validEmail_(email)||!validPassword_(password))return invalid;
    if(!reserveLoginAttempt_(email))return {success:false,error:'Muitas tentativas. Aguarde alguns minutos e tente novamente.'};
    const client=loadClientsMap_()[email];
    // Keep unknown addresses on the same expensive verification path.
    const dummy={algorithm:'PBKDF2-HMAC-SHA256',iterations:PASSWORD_ITERATIONS_,salt:'0'.repeat(64),hash:'0'.repeat(64)};
    const verified=verifyPassword_(password,client?client.credentials:dummy);
    const now=Date.now();
    if(!verified||!client||client.status!=='ATIVO'||now>client.expiresTimestamp)return invalid;
    const token=Utilities.getUuid()+'-'+Utilities.getUuid();
    const record={email:client.email,clientId:client.id,authVersion:client.authVersion,createdAt:now};
    CacheService.getScriptCache().put('SESSION_V2_'+token,JSON.stringify(record),APP_CONFIG.SESSION_TTL_SECONDS);
    return {success:true,session:buildSessionPayload_(token,client)};
  }catch(err){return {success:false,error:'Serviço de acesso indisponível. Tente novamente.'};}
}

/**
 * Valida a sessão no servidor e confere em tempo real se o cliente continua ativo e dentro da validade
 */
function validateSession_(token) {
  if (typeof token !== 'string'||!/^[a-f0-9-]{73}$/i.test(token)) {
    throw new Error('Sessão inválida ou expirada. Faça login novamente.');
  }

  const cache = CacheService.getScriptCache();
  const raw = cache.get('SESSION_V2_' + token);
  if (!raw) {
    throw new Error('Sua sessão expirou. Entre novamente com seu e-mail e senha.');
  }

  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    throw new Error('Sessão inválida. Faça login novamente.');
  }

  const map = loadClientsMap_();
  const client = parsed && map[parsed.email];
  if (!client || client.id !== parsed.clientId || client.authVersion !== parsed.authVersion || client.status !== 'ATIVO') {
    cache.remove('SESSION_V2_' + token);
    throw new Error('Seu acesso foi encerrado ou bloqueado.');
  }

  if (client.expiresTimestamp && Date.now() > client.expiresTimestamp) {
    cache.remove('SESSION_V2_' + token);
    throw new Error('A validade do seu acesso expirou.');
  }

  // Renova TTL da sessão ativa
  try {
    cache.put('SESSION_V2_' + token, raw, APP_CONFIG.SESSION_TTL_SECONDS);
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
      CacheService.getScriptCache().remove('SESSION_V2_' + token);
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
    if (!f.isTrashed() && isImageFile_(f) && isPrivateMedia_(f)) {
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
    if (f.isTrashed()||!isPrivateMedia_(f)) continue;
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

    const managed=client.publications||[];
    const managedIds=new Set(managed.map(p=>p.folderId));
    photos=photos.filter(x=>!managedIds.has(x.id));videos=videos.filter(x=>!managedIds.has(x.id));
    managed.filter(p=>p.status==='PUBLISHED'&&allowedLevels.includes(p.level)).forEach(post=>{
      try{const item=managedCatalogItem_(post);if(item)(post.type==='FOTOS'?photos:videos).push(item);}catch(e){}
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
    const managed=client.publications||[];
    const post=typeof collectionId==='string'&&collectionId.startsWith('POST_')?managed.find(p=>'POST_'+p.folderId===collectionId):null;
    if(typeof collectionId!=='string'||(collectionId.startsWith('POST_')&&!post)||managed.some(p=>p.folderId===collectionId))throw new Error('Publicação indisponível.');
    if(post){if(post.status!=='PUBLISHED'||post.type!==type||!allowedLevels.includes(post.level))throw new Error('Publicação indisponível.');return {success:true,items:managedItems_(post)};}
    const target = resolveAuthorizedCollectionFolder_(structure, allowedLevels, type, collectionId);

    if (type === 'VIDEOS') {
      const fallbackCoverId = findFolderCoverId_(target.folder);
      const videos = getVideosFromFolder_(target.folder).map(v => ({
        id: v.id,
        name: v.name,
        title: v.title,
        size: v.size,
        nativeEligible: NATIVE_VIDEO_MIMES.includes(v.mimeType) && v.sizeBytes > 0,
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
    if(!['thumb','full'].includes(mode)||typeof fileId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(fileId))throw new Error('Imagem inválida.');
    const isThumb = mode === 'thumb';

    const cache = CacheService.getScriptCache();
    const file = assertPrivateFile_(DriveApp.getFileById(fileId));
    if (file.isTrashed() || !isImageFile_(file)) {
      throw new Error('Imagem indisponível.');
    }

    if (!mediaAccess_(file,structure,allowedLevels,client.publications||[],'FOTOS',true)) {
      throw new Error('Acesso não autorizado a esta imagem.');
    }

    const thumbKey='IMG_THUMB_V2_'+fileId+'_'+file.getLastUpdated().getTime();
    if (isThumb) {
      const cachedThumb = cache.get(thumbKey);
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
      if(file.getSize()>MEDIA_CHUNK_BYTES)return {success:true,chunked:true};
      blob = file.getBlob();
    }

    let mime = blob.getContentType();
    if(!IMAGE_MIMES.includes(mime))throw new Error('Formato de imagem incompatível.');
    const bytes=blob.getBytes();
    if(!bytes.length)throw new Error('Imagem vazia.');
    if(bytes.length>MEDIA_CHUNK_BYTES)return {success:true,chunked:true};
    const dataUrl='data:'+mime+';base64,'+Utilities.base64Encode(bytes);

    if (isThumb && dataUrl.length < 95000) {
      try {
        cache.put(thumbKey, dataUrl, 900);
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


/** Private, size-independent media transfer. The owner OAuth token stays on the server. */
function getMediaChunk(token,fileId,type,offset,version){
  try{
    const client=validateSession_(token);
    if(typeof fileId!=='string'||!/^[A-Za-z0-9_-]{1,150}$/.test(fileId)||
       !['FOTOS','VIDEOS'].includes(type)||!Number.isSafeInteger(offset)||offset<0||
       offset%MEDIA_CHUNK_BYTES!==0||(offset!==0&&typeof version!=='string'))throw new Error('Solicitação inválida.');
    const file=assertPrivateFile_(DriveApp.getFileById(fileId));
    const structure=getStructureIds_(),levels=getAllowedLevels_(client.plan);
    let accessStructure=structure;
    if(type==='VIDEOS'){
      accessStructure={levels:{}};
      levels.forEach(level=>{
        if(structure.levels[level]){
          const id=structure.levels[level].videosId;
          accessStructure.levels[level]={fotosId:id,videosId:id};
        }
      });
    }
    if(file.isTrashed()||!(type==='FOTOS'?isImageFile_(file):isVideoFile_(file))||
       !mediaAccess_(file,accessStructure,levels,client.publications||[],type,type==='FOTOS')){
      throw new Error('Mídia indisponível ou não autorizada.');
    }
    const mime=file.getMimeType(),size=file.getSize(),stamp=size+':'+file.getLastUpdated().getTime();
    if(!(type==='FOTOS'?IMAGE_MIMES:NATIVE_VIDEO_MIMES).includes(mime)){
      return {success:false,reason:'UNSUPPORTED',error:'Formato incompatível com o player local.'};
    }
    if(!Number.isSafeInteger(size)||size<=0||offset>=size||(version!=null&&version!==stamp)){
      throw new Error('Arquivo vazio ou alterado. Atualize a coleção.');
    }
    const end=Math.min(size,offset+MEDIA_CHUNK_BYTES)-1;
    let bytes;
    if(offset===0&&end===size-1){
      bytes=file.getBlob().getBytes();
    }else{
      const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(fileId)+'?alt=media&supportsAllDrives=true';
      const response=UrlFetchApp.fetch(url,{headers:{
        Authorization:'Bearer '+ScriptApp.getOAuthToken(),Range:'bytes='+offset+'-'+end,
        'Accept-Encoding':'identity'
      },muteHttpExceptions:true,followRedirects:false});
      const headers=response.getAllHeaders();
      const rangeKey=Object.keys(headers).find(k=>k.toLowerCase()==='content-range');
      if(response.getResponseCode()!==206||!rangeKey||String(headers[rangeKey])!=='bytes '+offset+'-'+end+'/'+size){
        return {success:false,reason:'TRANSFER_ERROR',error:'Falha ao ler parte do arquivo. Verifique a API Google Drive e as cotas do Apps Script.'};
      }
      bytes=response.getContent();
    }
    if(bytes.length!==end-offset+1||file.getSize()+':'+file.getLastUpdated().getTime()!==stamp){
      throw new Error('Arquivo alterado durante o carregamento.');
    }
    return {success:true,mimeType:mime,total:size,offset,nextOffset:end+1,version:stamp,base64:Utilities.base64Encode(bytes)};
  }catch(err){
    return {success:false,reason:'DENIED_OR_ERROR',error:'Não foi possível carregar a mídia. Confira o acesso e tente novamente.'};
  }
}

/** Owner-only, read-only installation checks. Never logs credentials, IDs or customer data. */
function runInstallChecks_(checks){
  requireOwner_();
  const results=checks.map(([name,fn])=>{
    try{fn();return {name,ok:true};}
    catch(err){return {name,ok:false};}
  });
  const report={success:results.every(r=>r.ok),checks:results};
  Logger.log(JSON.stringify(report,null,2));
  return report;
}
function checkPrivateFolder_(id,parentId){
  const folder=DriveApp.getFolderById(id);
  assertPrivateFile_(folder);
  if(parentId){
    const parents=folder.getParents();let found=false;
    while(parents.hasNext())if(parents.next().getId()===parentId)found=true;
    if(!found)throw new Error('Pasta fora da estrutura.');
  }
  return folder;
}

function diagnosticarCliente(){
  return runInstallChecks_([
    ['Banco JSON privado e válido',()=>readDatabase_(databaseFile_(PROP_KEYS.DATABASE_ID))],
    ['Configuração pública disponível',()=>{if(!getPublicConfig().success)throw new Error('Configuração indisponível');}],
    ['Pasta raiz privada',()=>checkPrivateFolder_(getStructureIds_().rootId)],
    ...PLAN_LEVELS.map(level=>['Estrutura privada '+level,()=>{
      const structure=getStructureIds_(),entry=structure.levels[level];
      checkPrivateFolder_(entry.folderId,structure.rootId);
      checkPrivateFolder_(entry.fotosId,entry.folderId);
      checkPrivateFolder_(entry.videosId,entry.folderId);
    }]),
    ['Cache disponível',()=>{const cache=CacheService.getScriptCache(),key='DIAG_'+Utilities.getUuid();try{cache.put(key,'ok',60);if(cache.get(key)!=='ok')throw new Error('Cache indisponível');}finally{cache.remove(key);}}]
  ]);
}

function managedItems_(post){
  const folder=publicationFolder_(post);
  const list=post.type==='FOTOS'?getImagesFromFolder_(folder):getVideosFromFolder_(folder);
  return list.filter(item=>{
    try{const f=assertPrivateFile_(DriveApp.getFileById(item.id));return (post.type==='FOTOS'?['image/jpeg','image/png','image/webp']:NATIVE_VIDEO_MIMES).includes(f.getMimeType());}catch(e){return false;}
  }).map(item=>post.type==='FOTOS'?{id:item.id,name:item.name,title:item.title}:
    {id:item.id,name:item.name,title:item.title,size:item.size,
      nativeEligible:NATIVE_VIDEO_MIMES.includes(item.mimeType)&&item.sizeBytes>0,
      coverId:null,previewUrl:item.previewUrl});
}
function managedCatalogItem_(post){
  const items=managedItems_(post);
  if(!items.length)return null;
  return {id:'POST_'+post.folderId,kind:'post',level:post.level,levelLabel:PLAN_LABEL[post.level],
    title:post.title,description:post.caption,caption:post.caption,count:items.length,
    coverId:post.type==='FOTOS'?items[0].id:null,updatedAt:post.publishedAt};
}
/** A managed folder takes precedence over legacy access, including after an accidental move. */
function mediaAccess_(file,structure,levels,posts,type,allowVideoCover){
  if(posts.length){
    const direct=new Set(),ancestors=new Set();
    const parents=file.getParents();
    while(parents.hasNext()){
      const parent=parents.next();direct.add(parent.getId());ancestors.add(parent.getId());
      const grandparents=parent.getParents();while(grandparents.hasNext())ancestors.add(grandparents.next().getId());
    }
    const matched=posts.filter(p=>ancestors.has(p.folderId));
    if(matched.length){
      // Fail closed for ambiguous placement or nested media.
      if(matched.length!==1)return false;
      const p=matched[0];
      if(!direct.has(p.folderId)||p.status!=='PUBLISHED'||!levels.includes(p.level)||
         (p.type!==type&&!(allowVideoCover&&p.type==='VIDEOS')))return false;
      try{publicationFolder_(p);assertPrivateFile_(file);return true;}catch(e){return false;}
    }
  }
  return isFileAllowedForPlan_(file,structure,levels);
}

function isPrivateMedia_(file){try{assertPrivateFile_(file);return true;}catch(e){return false;}}

function authorizedLive_(client,id,playing){
  const l=client.live,now=Date.now();
  if(!l||l.id!==id||!getAllowedLevels_(client.plan).includes(l.level)||livePhase_(l,now)==='HIDDEN'||
    (playing&&livePhase_(l,now)!=='LIVE'))throw Error('Live indisponível.');
  return l;
}
function getLiveAvailability(token){
  try{const client=validateSession_(token),l=client.live;return {success:true,live:l&&getAllowedLevels_(client.plan).includes(l.level)?livePublic_(l,Date.now()):null};}
  catch(e){return {success:false,error:'Live indisponível.'};}
}
function livePlaybackUrl_(l,now){
  if(!l.protectedPlayback)throw Error('Proteção de playback não configurada.');
  if(l.provider==='SVP')return l.embedUrl; // Provider password/access controls are independently required.
  const secret=PropertiesService.getScriptProperties().getProperty('PRIVEHUB_DACAST_SIGNING_KEY');
  if(!secret)throw Error('Assinatura Dacast não configurada.');
  const expiry=Math.min(l.endAt,now+120000);
  const stamp=Utilities.formatDate(new Date(expiry),'UTC','yyyyMMddHHmmss');
  const digest=Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,l.contentId+':'+secret+':'+stamp,Utilities.Charset.UTF_8);
  const hex=digest.map(b=>('0'+(b&255).toString(16)).slice(-2)).join('');
  return l.embedUrl.replace(/\/$/,'')+'/?uss_token=2.'+stamp+'.'+hex;
}
function getLiveRoom(token,id){
  try{
    const l=authorizedLive_(validateSession_(token),id,true);
    return {success:true,url:livePlaybackUrl_(l,Date.now()),provider:l.provider};
  }catch(e){return {success:false,error:'Transmissão indisponível ou proteção não configurada.'};}
}
function getLiveChat(token,id){
  try{const l=authorizedLive_(validateSession_(token),id,true);return {success:true,messages:liveChatHistory_(l,false)};}
  catch(e){return {success:false,error:'Chat indisponível.'};}
}
function sendLiveChat(token,id,text){
  try{const client=validateSession_(token),l=authorizedLive_(client,id,true);
    const display=String(client.name||'Membro').trim().split(/\s+/)[0].replace(/@.*/,'')||'Membro';
    liveChatSend_(l,client.id,display,'MEMBER',text);return {success:true};
  }catch(e){return {success:false,error:'Não foi possível enviar. Verifique seu acesso, silenciamento ou aguarde alguns segundos.'};}
}
