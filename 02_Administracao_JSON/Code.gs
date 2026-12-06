/**
 * ============================================================================
 * GERENCIADOR DE ACESSOS E JSON — PROJETO INDEPENDENTE (ADMIN)
 * ============================================================================
 * Mantém um banco JSON privado no Google Drive
 * para criar, liberar, renovar, editar e bloquear contas de clientes.
 */

const MANAGER_CONFIG = {
  TITLE: 'PriveHub | Gerenciador de Acessos',
  DATABASE_NAME: 'privehub-clientes.json',
  SESSION_TTL_SECONDS: 21600 // 6 horas
};

const PROPS = {
  DATABASE_ID: 'PRIVEHUB_CLIENTS_JSON_ID_V1',
  ADMIN_PASS: 'ADMIN_MANAGER_PASSWORD_V1', // legacy migration only
  ADMIN_ACCOUNT: 'ADMIN_ACCOUNT_V2'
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


function configurarGerenciador() {
  requireOwner_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    let id = props.getProperty(PROPS.DATABASE_ID);
    if (!id) {
      const initial = {schemaVersion: 2, revision: 0, nextId: 1, clients: []};
      const file = DriveApp.createFile(MANAGER_CONFIG.DATABASE_NAME, JSON.stringify(initial, null, 2), 'application/json');
      assertPrivateFile_(file);
      id = file.getId();
      props.setProperty(PROPS.DATABASE_ID, id);
    }
    const file = databaseFile_(PROPS.DATABASE_ID);
    migrateLegacyDatabase_(file);
    readDatabase_(file);
    let account=readAdminAccount_(),initialPassword='';
    if(!account){
      const old=props.getProperty(PROPS.ADMIN_PASS);
      const email=normalizeEmail_(Session.getEffectiveUser().getEmail());
      if(!validEmail_(email))throw new Error('E-mail do proprietário indisponível.');
      initialPassword=validPassword_(old)?old:temporaryAdminPassword_();
      account=writeAdminAccount_(email,initialPassword);
    }
    props.deleteProperty(PROPS.ADMIN_PASS);
    if(initialPassword)CacheService.getScriptCache().remove('MGR_RATE_V2');
    Logger.log('ID do banco JSON: '+id);
    Logger.log('E-mail administrativo: '+account.email);
    if(initialPassword)Logger.log('Senha inicial (guarde em local seguro): '+initialPassword);
    return {databaseId:id,databaseName:file.getName(),emailAdmin:account.email,senhaAdmin:initialPassword||undefined};

  } finally { lock.releaseLock(); }
}

/** Called only by owner setup, while old deployments are stopped. */
function migrateLegacyDatabase_(file) {
  const raw=file.getBlob().getDataAsString('UTF-8');
  const old=JSON.parse(raw);
  if(old.schemaVersion===2){validateDatabase_(old);return;}
  if(old.schemaVersion!==1||!Array.isArray(old.clients))throw new Error('Versão de banco não suportada.');
  const db={schemaVersion:2,revision:old.revision+1,nextId:old.nextId,clients:old.clients.map(c=>({
    id:c.id,nome:c.nome,plano:c.plano,dataCriacao:c.dataCriacao,dataValidade:c.dataValidade,
    status:c.status,observacoes:c.observacoes,email:null,credentials:null,authVersion:null
  }))};
  validateDatabase_(db);
  const backup=DriveApp.createFile('privehub-backup-v1-'+Date.now()+'.json',raw,'application/json');
  assertPrivateFile_(backup);
  file.setContent(JSON.stringify(db,null,2));
  Logger.log('Migração concluída. Clientes pendentes de e-mail/senha: '+db.clients.length);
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

function temporaryAdminPassword_(){
  return 'ADM-'+Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');
}
function readAdminAccount_(){
  const raw=PropertiesService.getScriptProperties().getProperty(PROPS.ADMIN_ACCOUNT);
  if(!raw)return null;
  const account=JSON.parse(raw);
  if(!validEmail_(account.email)||!validCredentials_(account.credentials)||
     typeof account.version!=='string'||!/^[a-f0-9-]{36}$/i.test(account.version))throw new Error('Conta administrativa inválida. Recupere pelo editor.');
  return account;
}
function writeAdminAccount_(email,password){
  const account={email,credentials:newCredentials_(password),version:Utilities.getUuid()};
  PropertiesService.getScriptProperties().setProperty(PROPS.ADMIN_ACCOUNT,JSON.stringify(account));
  return account;
}
/** Owner recovery, execute in Apps Script editor; private suffix prevents browser RPC. */
function recuperarContaAdmin_(){
  requireOwner_();
  const email=normalizeEmail_(Session.getEffectiveUser().getEmail());
  if(!validEmail_(email))throw new Error('E-mail do proprietário indisponível.');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const password=temporaryAdminPassword_();
    writeAdminAccount_(email,password);
    PropertiesService.getScriptProperties().deleteProperty(PROPS.ADMIN_PASS);
    CacheService.getScriptCache().remove('MGR_RATE_V2');
    Logger.log('E-mail administrativo: '+email);
    Logger.log('Senha temporária: '+password);
  }finally{lock.releaseLock();}
}
function reserveAdminAttempt_(){
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1500))return false;
  try{
    const cache=CacheService.getScriptCache(),key='MGR_RATE_V2',now=Date.now();
    let r;try{r=JSON.parse(cache.get(key)||'null');}catch(e){}
    if(!r||now>=r.until)r={count:0,until:now+600000};
    if(r.count>=8)return false;
    r.count++;cache.put(key,JSON.stringify(r),Math.max(1,Math.ceil((r.until-now)/1000)));
    return true;
  }finally{lock.releaseLock();}
}
function adminLogin(emailInput,password) {
  try {
    requireOwner_();
    const account=readAdminAccount_();
    if(!account)return {success:false,error:'Execute configurarGerenciador no editor para configurar a conta.'};
    if(!validPassword_(password)||!reserveAdminAttempt_())return {success:false,error:'Credenciais inválidas ou muitas tentativas. Tente novamente mais tarde.'};
    const valid=verifyPassword_(password,account.credentials);
    if(!valid||normalizeEmail_(emailInput)!==account.email)return {success:false,error:'E-mail ou senha incorretos.'};
    const lock=LockService.getScriptLock();lock.waitLock(30000);
    try{
      if(readAdminAccount_()?.version!==account.version)throw new Error('Conta alterada. Entre novamente.');
      const token=Utilities.getUuid()+'-'+Utilities.getUuid();
      CacheService.getScriptCache().put('MGR_TOK_V2_'+token,account.version,MANAGER_CONFIG.SESSION_TTL_SECONDS);
      return {success:true,token};
    }finally{lock.releaseLock();}
  }catch(err){return {success:false,error:err.message};}
}
function verifyToken_(token){
  requireOwner_();
  if(typeof token!=='string'||!/^[a-f0-9-]{73}$/i.test(token))throw new Error('Sessão inválida. Faça login novamente.');
  const account=readAdminAccount_(),cache=CacheService.getScriptCache(),key='MGR_TOK_V2_'+token;
  if(!account||cache.get(key)!==account.version)throw new Error('Sessão expirada. Entre novamente.');
  cache.put(key,account.version,MANAGER_CONFIG.SESSION_TTL_SECONDS);
  return account;
}
function adminCheckSession(token){
  try{verifyToken_(token);return {success:true};}catch(err){return {success:false,error:err.message};}
}
function adminLogout(token){
  try{requireOwner_();if(typeof token==='string')CacheService.getScriptCache().remove('MGR_TOK_V2_'+token);}catch(e){}
  return {success:true};
}
function adminGetAccount(token){
  try{const account=verifyToken_(token);return {success:true,email:account.email};}
  catch(err){return {success:false,error:err.message};}
}
function adminUpdateAccount(token,payload){
  try{
    const account=verifyToken_(token);
    const email=normalizeEmail_(payload?.email),password=payload?.newPassword||'';
    if(!validEmail_(email))throw new Error('Informe um e-mail válido.');
    if(password&&!validPassword_(password))throw new Error('A nova senha deve ter de 12 a 128 caracteres.');
    if(email===account.email&&!password)throw new Error('Nenhuma alteração informada.');
    if(!validPassword_(payload?.currentPassword)||!reserveAdminAttempt_())throw new Error('Senha inválida ou muitas tentativas.');
    if(!verifyPassword_(payload.currentPassword,account.credentials))throw new Error('Senha atual incorreta.');
    const credentials=password?newCredentials_(password):account.credentials;
    const lock=LockService.getScriptLock();lock.waitLock(30000);
    try{
      if(verifyToken_(token).version!==account.version)throw new Error('A conta foi alterada. Entre novamente.');
      const next={email,credentials,version:Utilities.getUuid()};
      PropertiesService.getScriptProperties().setProperty(PROPS.ADMIN_ACCOUNT,JSON.stringify(next));
      CacheService.getScriptCache().remove('MGR_TOK_V2_'+token);
      CacheService.getScriptCache().remove('MGR_RATE_V2');
      return {success:true};
    }finally{lock.releaseLock();}
  }catch(err){return {success:false,error:err.message};}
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

function findClient_(db,id,expectedEmail) {
  const c=db.clients.find(r=>r.id===id&&(r.email||'')===normalizeEmail_(expectedEmail));
  if(!c)throw new Error('Registro alterado ou removido. Atualize a lista.');
  return c;
}
function publicClient_(c) {
  const {credentials,authVersion,...safe}=c;
  return {...safe, email:safe.email||'', pendingCredentials:safe.email===null};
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
      if (status === 'ATIVO' && c.email!==null) stats.liberados++;
      else if (status === 'EXPIRADO') stats.expirados++;
      else stats.bloqueados++;
      return {...publicClient_(c), status, planoLabel: PLAN_LABELS[c.plano],
        dataCriacaoBR: formatBR_(created), dataValidadeBR: formatBR_(expires),
        diasRestantes: Math.ceil((expMs-nowMs)/86400000), podeAcessar: status === 'ATIVO' && c.email!==null};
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
      const email=normalizeEmail_(payload.email);
      if(!validEmail_(email)||db.clients.some(c=>c.email===email))throw new Error('E-mail inválido ou já cadastrado.');
      const credentials=newCredentials_(payload.senha);
      const hoje = new Date();
      const validade = expiryAfter_(hoje, dias);
      const c = {id:db.nextId++, email, credentials, authVersion:Utilities.getUuid(), nome, plano, dataCriacao:formatYMD_(hoje),
        dataValidade:formatYMD_(validade), status:payload.liberado === false ? 'BLOQUEADO' : 'ATIVO',
        observacoes:String(payload.observacoes || '').trim()};
      db.clients.push(c);
      return {success:true, cliente:{...publicClient_(c), planoLabel:PLAN_LABELS[plano], dataValidadeBR:formatBR_(validade)}};
    });
  } catch(err) { return {success:false, error:err.message}; }
}

function adminSetAccess(token, id, expectedEmail, allowAccess) {
  try {
    verifyToken_(token);
    if (typeof allowAccess !== 'boolean') throw new Error('Status inválido.');
    return mutateDatabase_(db => {
      const c = findClient_(db,id,expectedEmail);
      if(allowAccess&&c.email===null)throw new Error('Configure o e-mail e a senha primeiro.');
      c.status = allowAccess ? 'ATIVO' : 'BLOQUEADO';
      if(!allowAccess&&c.email!==null)c.authVersion=Utilities.getUuid();
      return {success:true,status:c.status};
    });
  } catch(err) { return {success:false,error:err.message}; }
}

function adminRenewClient(token,id,expectedEmail,dias) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      const c = findClient_(db,id,expectedEmail);
      const today = parseDate_(formatYMD_(new Date()));
      const current = parseDate_(c.dataValidade);
      const expiry = expiryAfter_(current > today ? current : today, validDays_(dias));
      c.dataValidade = formatYMD_(expiry);
      c.status = 'ATIVO';
      return {success:true,novaValidade:c.dataValidade,novaValidadeBR:formatBR_(expiry)};
    });
  } catch(err) { return {success:false,error:err.message}; }
}

function adminUpdateClient(token,id,expectedEmail,payload) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      const c = findClient_(db,id,expectedEmail);
      const email = normalizeEmail_(payload.email);
      const nome = String(payload.nome || '').trim();
      const plano = String(payload.plano || '').trim().toUpperCase();
      const status = String(payload.status || '').trim().toUpperCase();
      const dataValidade = String(payload.dataValidade || '');
      if (!validEmail_(email) || !nome || !VALID_PLANS.includes(plano) ||
          !validYmd_(dataValidade) || !['ATIVO','BLOQUEADO','EXPIRADO'].includes(status)) {
        throw new Error('Confira e-mail, nome, plano, validade e status.');
      }
      if (db.clients.some(r=>r.id !== id && r.email === email)) throw new Error('E-mail já cadastrado.');
      const changedEmail=c.email!==email;
      const changingPassword=typeof payload.senha==='string'&&payload.senha.length>0;
      if(c.email===null&&!changingPassword)throw new Error('Defina uma senha para ativar a conta.');
      if(changingPassword)c.credentials=newCredentials_(payload.senha);
      if(changedEmail||changingPassword||status!=='ATIVO')c.authVersion=Utilities.getUuid();
      Object.assign(c,{email,nome,plano,status,dataValidade,observacoes:String(payload.observacoes || '').trim()});
      return {success:true};
    });
  } catch(err) { return {success:false,error:err.message}; }
}

function adminDeleteClient(token,id,expectedEmail) {
  try {
    verifyToken_(token);
    return mutateDatabase_(db => {
      findClient_(db,id,expectedEmail);
      db.clients = db.clients.filter(c=>c.id!==id);
      return {success:true};
    });
  } catch(err) { return {success:false,error:err.message}; }
}


/** Owner-only customization API. Uploaded images are intentionally public branding, not subscription media. */
function adminGetSiteSettings(token){
  try{
    verifyToken_(token);
    const db=readDatabase_(databaseFile_(PROPS.DATABASE_ID));
    const settings=siteSettingsFromDb_(db);
    // Keep raw file IDs internal, and keep blank contactUrl distinct from derived contact links.
    const {avatarId,bannerId,...draft}=settings;
    return {success:true,settings:draft,hasAvatar:!!avatarId,hasBanner:!!bannerId,revision:siteRevisionFromDb_(db)};
  }catch(err){return {success:false,error:err.message};}
}

function saveBrandImage_(kind,upload){
  if(!upload||typeof upload!=='object'||!['image/jpeg','image/png','image/webp'].includes(upload.mime)||
     typeof upload.base64!=='string'||upload.base64.length>Math.ceil(BRAND_IMAGE_LIMITS_[kind]/3)*4||
     !/^[A-Za-z0-9+/]+={0,2}$/.test(upload.base64))throw new Error('Imagem de marca inválida ou acima do limite.');
  const bytes=Utilities.base64Decode(upload.base64);
  if(bytes.length<=0||bytes.length>BRAND_IMAGE_LIMITS_[kind]||!imageSignatureMatches_(bytes,upload.mime))throw new Error('Imagem inválida ou acima do limite.');
  const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[upload.mime];
  const blob=Utilities.newBlob(bytes,upload.mime,'privehub-brand-'+kind+'-'+Utilities.getUuid()+'.'+ext);
  const file=DriveApp.createFile(blob);
  try{assertPrivateFile_(file);return file.getId();}catch(err){try{file.setTrashed(true);}catch(ignore){}throw err;}
}

function adminSaveSiteSettings(token,payload,expectedRevision){
  const created=[];
  try{
    verifyToken_(token);
    if(!payload||typeof payload!=='object'||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw new Error('Configuração inválida.');
    // File IDs supplied by a caller are ignored. Only the saved record or validated uploads may set them.
    const draft=normalizeSiteSettings_({...payload.settings,avatarId:'',bannerId:''});
    const result=mutateDatabase_(db=>{
      const revision=siteRevisionFromDb_(db);
      if(revision!==expectedRevision)throw new Error('A configuração foi alterada em outra sessão. Recarregue antes de salvar.');
      const previous=siteSettingsFromDb_(db);
      ['avatar','banner'].forEach(kind=>{
        const action=payload[kind]||{action:'keep'};
        if(!['keep','remove','upload'].includes(action.action))throw new Error('Ação de imagem inválida.');
        let id=previous[kind+'Id'];
        if(action.action==='remove')id='';
        if(action.action==='upload'){id=saveBrandImage_(kind,action);created.push(id);}
        draft[kind+'Id']=id;
      });
      db.siteSettings=draft;
      db.siteRevision=revision+1;
      return {success:true,revision:db.siteRevision,hasAvatar:!!draft.avatarId,hasBanner:!!draft.bannerId};
    });
    return result;
  }catch(err){
    // A failed write could be ambiguous; leave new private files rather than risk deleting a referenced asset.
    return {success:false,error:err.message};
  }
}

function adminGetSiteBrandImage(token,kind) {
  try {
    verifyToken_(token);
    if(kind!=='avatar'&&kind!=='banner')throw new Error('Imagem inválida.');
    const settings=siteSettingsFromDb_(readDatabase_(databaseFile_(PROPS.DATABASE_ID)));
    const id=settings[kind+'Id'];
    if(!id)return {success:true,dataUrl:''};
    const file=assertPrivateFile_(DriveApp.getFileById(id));
    const mime=file.getMimeType(),size=file.getSize();
    if(size<=0||size>BRAND_IMAGE_LIMITS_[kind]||!['image/jpeg','image/png','image/webp'].includes(mime))throw new Error('Imagem inválida.');
    const bytes=file.getBlob().getBytes();
    if(bytes.length!==size||!imageSignatureMatches_(bytes,mime))throw new Error('Imagem inválida.');
    return {success:true,dataUrl:'data:'+mime+';base64,'+Utilities.base64Encode(bytes)};
  }catch(err){return {success:false,error:'Imagem indisponível.'};}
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

function diagnosticarAdmin(){
  return runInstallChecks_([
    ['Banco JSON privado e válido',()=>readDatabase_(databaseFile_(PROPS.DATABASE_ID))],
    ['Conta administrativa configurada',()=>{if(!readAdminAccount_())throw new Error('Conta ausente');}],
    ['Credencial antiga removida',()=>{if(PropertiesService.getScriptProperties().getProperty(PROPS.ADMIN_PASS))throw new Error('Credencial antiga');}],
    ['Cache disponível',()=>{const cache=CacheService.getScriptCache(),key='DIAG_'+Utilities.getUuid();try{cache.put(key,'ok',60);if(cache.get(key)!=='ok')throw new Error('Cache indisponível');}finally{cache.remove(key);}}]
  ]);
}
/** Separate benchmark of the actual KDF runtime, with synthetic input only. */
function medirAutenticacaoAdmin(){
  requireOwner_();
  const start=Date.now();
  const hash=passwordDigest_('PriveHub-diagnostic-only','01'.repeat(32),PASSWORD_ITERATIONS_);
  if(!/^[a-f0-9]{64}$/.test(hash))throw new Error('Falha de derivação.');
  const report={iterations:PASSWORD_ITERATIONS_,durationMs:Date.now()-start};
  Logger.log(JSON.stringify(report));
  return report;
}

const PUBLICATION_ROOT_PROP_='PRIVEHUB_PUBLICATION_ROOT_V1';
const POST_UPLOAD_LIMITS_={FOTOS:4*1024*1024,VIDEOS:8*1024*1024};
function publicationRoot_(){
  const props=PropertiesService.getScriptProperties(),id=props.getProperty(PUBLICATION_ROOT_PROP_);
  if(id)return assertPrivateFile_(DriveApp.getFolderById(id));
  const folder=DriveApp.createFolder('PriveHub Publicações Gerenciadas '+Utilities.getUuid().slice(0,8));
  assertPrivateFile_(folder);props.setProperty(PUBLICATION_ROOT_PROP_,folder.getId());return folder;
}
function publicationRecord_(db,id,revision){
  const post=publicationList_(db).find(p=>p.folderId===id);
  if(!post||post.revision!==revision)throw new Error('Publicação alterada ou não encontrada. Recarregue.');
  return post;
}
function publicationDraft_(payload){
  const title=typeof payload?.title==='string'?payload.title.trim():'';
  const caption=typeof payload?.caption==='string'?payload.caption.trim():'';
  if(!title||title.length>120||caption.length>2000||!['FOTOS','VIDEOS'].includes(payload?.type)||!VALID_PLANS.includes(payload?.level))throw new Error('Confira título, legenda, tipo e plano.');
  return {title,caption,type:payload.type,level:payload.level};
}
function adminListPublications(token){
  try{verifyToken_(token);const db=readDatabase_(databaseFile_(PROPS.DATABASE_ID));return {success:true,posts:publicationList_(db).slice().sort((a,b)=>b.updatedAt-a.updatedAt)};}
  catch(err){return {success:false,error:err.message};}
}
function adminCreatePublication(token,payload){
  try{
    verifyToken_(token);const draft=publicationDraft_(payload);
    return mutateDatabase_(db=>{
      verifyToken_(token);
      const list=publicationList_(db);if(list.length>=2000)throw new Error('Limite de publicações.');
      const folder=assertPrivateFile_(publicationRoot_().createFolder('Post '+Utilities.getUuid()));
      const now=Date.now(),post={...draft,folderId:folder.getId(),status:'DRAFT',revision:1,createdAt:now,updatedAt:now,publishedAt:0};
      db.publications=list.concat(post);return {success:true,post};
    });
  }catch(err){return {success:false,error:err.message};}
}
function publicationMedia_(post){
  const files=publicationFolder_(post).getFiles(),items=[];
  while(files.hasNext()){
    const f=files.next();if(f.isTrashed())continue;
    assertPrivateFile_(f);
    const mime=f.getMimeType();
    if(post.type==='FOTOS'?!['image/jpeg','image/png','image/webp'].includes(mime):!['video/mp4','video/webm','video/ogg'].includes(mime))throw new Error('Formato de mídia não permitido na publicação.');
    items.push({id:f.getId(),name:f.getName(),size:f.getSize(),mime});
  }
  return items;
}
function adminGetPublication(token,id){
  try{
    verifyToken_(token);const post=publicationList_(readDatabase_(databaseFile_(PROPS.DATABASE_ID))).find(p=>p.folderId===id);
    if(!post)throw new Error('Publicação não encontrada.');
    return {success:true,post,items:publicationMedia_(post)};
  }catch(err){return {success:false,error:err.message};}
}
function postVideoSignature_(bytes,mime){
  const b=i=>bytes[i]&255;
  if(mime==='video/mp4')return bytes.length>=12&&[102,116,121,112].every((v,i)=>b(i+4)===v);
  if(mime==='video/webm')return bytes.length>=4&&[26,69,223,163].every((v,i)=>b(i)===v);
  if(mime==='video/ogg')return bytes.length>=4&&[79,103,103,83].every((v,i)=>b(i)===v);
  return false;
}
function adminUploadPublicationMedia(token,id,revision,upload){
  try{
    verifyToken_(token);
    return mutateDatabase_(db=>{
      verifyToken_(token);
      const post=publicationRecord_(db,id,revision);
      if(post.status!=='DRAFT')throw new Error('Volte a publicação para rascunho antes de enviar mídias.');
      const limit=POST_UPLOAD_LIMITS_[post.type],mime=upload?.mime;
      const mimes=post.type==='FOTOS'?['image/jpeg','image/png','image/webp']:['video/mp4','video/webm','video/ogg'];
      if(!mimes.includes(mime)||typeof upload.base64!=='string'||upload.base64.length>Math.ceil(limit/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(upload.base64))throw new Error('Formato ou tamanho de mídia inválido.');
      const bytes=Utilities.base64Decode(upload.base64);
      if(!bytes.length||bytes.length>limit||!(post.type==='FOTOS'?imageSignatureMatches_(bytes,mime):postVideoSignature_(bytes,mime)))throw new Error('Arquivo inválido ou acima do limite.');
      if(publicationMedia_(post).length>=50)throw new Error('Limite de 50 arquivos por publicação.');
      const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4','video/webm':'webm','video/ogg':'ogv'}[mime];
      const base=String(upload.name||'midia').replace(/\.[^.]*$/,'').replace(/[\x00-\x1f\/\\]/g,'_').slice(0,100)||'midia';
      const file=publicationFolder_(post).createFile(Utilities.newBlob(bytes,mime,base+'.'+ext));
      assertPrivateFile_(file);
      post.revision++;post.updatedAt=Date.now();
      return {success:true,post};
    });
  }catch(err){return {success:false,error:err.message};}
}
function adminUpdatePublication(token,id,revision,payload){
  try{
    verifyToken_(token);const draft=publicationDraft_(payload);
    if(!['DRAFT','PUBLISHED','ARCHIVED'].includes(payload.status))throw new Error('Situação inválida.');
    return mutateDatabase_(db=>{
      verifyToken_(token);
      const post=publicationRecord_(db,id,revision);
      if(post.type!==draft.type)throw new Error('O tipo de mídia não pode ser alterado.');
      if(payload.status==='PUBLISHED'&&!publicationMedia_(post).length)throw new Error('Adicione pelo menos uma mídia antes de publicar.');
      const now=Date.now();
      if(payload.status==='PUBLISHED'&&post.status!=='PUBLISHED')post.publishedAt=now;
      Object.assign(post,draft,{status:payload.status,revision:post.revision+1,updatedAt:now});
      return {success:true,post};
    });
  }catch(err){return {success:false,error:err.message};}
}
/** Remove only an actual file in the selected draft; trash is recoverable in Drive. */
function adminRemovePublicationMedia(token,id,revision,fileId){
  try{
    verifyToken_(token);
    return mutateDatabase_(db=>{
      verifyToken_(token);const post=publicationRecord_(db,id,revision);
      if(post.status!=='DRAFT')throw new Error('Volte ao rascunho para remover mídia.');
      if(!publicationMedia_(post).some(f=>f.id===fileId))throw new Error('Arquivo não pertence à publicação.');
      assertPrivateFile_(DriveApp.getFileById(fileId)).setTrashed(true);
      post.revision++;post.updatedAt=Date.now();return {success:true,post};
    });
  }catch(err){return {success:false,error:err.message};}
}


/** JSON backups only. No media bytes or administrative Script Properties copied. */
const BACKUP_ROOT_='PRIVEHUB_BACKUP_FOLDER_V1';
const BACKUP_STATE_='PRIVEHUB_BACKUP_STATE_V1';
const BACKUP_OWNER_='PRIVEHUB_BACKUP_OWNER_V1';
const BACKUP_HANDLER_='backupDiarioPriveHub_';
function backupState_(){
  const raw=PropertiesService.getScriptProperties().getProperty(BACKUP_STATE_);
  return raw?JSON.parse(raw):{};
}
function backupFolder_(create){
  const props=PropertiesService.getScriptProperties(),id=props.getProperty(BACKUP_ROOT_);
  if(id)return assertPrivateFile_(DriveApp.getFolderById(id));
  if(!create)return null;
  const folder=assertPrivateFile_(DriveApp.createFolder('PriveHub Backups '+Utilities.getUuid().slice(0,8)));
  props.setProperty(BACKUP_ROOT_,folder.getId());return folder;
}
function backupTriggers_(){
  return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===BACKUP_HANDLER_);
}
function backupInfo_(){
  const state=backupState_();
  return {enabled:backupTriggers_().length>0,lastSuccess:state.lastSuccess||null,lastRevision:state.lastRevision??null,lastError:state.lastError||null};
}
function writeBackup_(automatic){
  const props=PropertiesService.getScriptProperties(),state=backupState_(),now=new Date();
  const day=Utilities.formatDate(now,Session.getScriptTimeZone(),'yyyy-MM-dd');
  if(automatic&&state.lastAutoDay===day)return {success:true,skipped:true,...backupInfo_()};
  const db=readDatabase_(databaseFile_(PROPS.DATABASE_ID));
  const folder=backupFolder_(true);
  const name='privehub-db-'+now.toISOString().replace(/[:.]/g,'-')+'-r'+db.revision+'-'+Utilities.getUuid()+'.json';
  const file=assertPrivateFile_(folder.createFile(name,JSON.stringify(db,null,2),'application/json'));
  readDatabase_(file); // verify snapshot before reporting success
  const next={...state,lastSuccess:now.toISOString(),lastRevision:db.revision,lastError:null};
  if(automatic)next.lastAutoDay=day;
  props.setProperty(BACKUP_STATE_,JSON.stringify(next));
  return {success:true,...backupInfo_()};
}
function adminBackupStatus(token){
  try{verifyToken_(token);return {success:true,...backupInfo_()};}
  catch(e){return {success:false,error:'Não foi possível consultar os backups.'};}
}
function adminBackupNow(token){
  try{
    verifyToken_(token);
    const lock=LockService.getScriptLock();lock.waitLock(30000);
    try{verifyToken_(token);return writeBackup_(false);}finally{lock.releaseLock();}
  }catch(e){return {success:false,error:'Backup não confirmado. Verifique o Drive e as execuções.'};}
}
function adminSetAutomaticBackup(token,enabled){
  try{
    verifyToken_(token);if(typeof enabled!=='boolean')throw Error('Invalid input');
    const lock=LockService.getScriptLock();lock.waitLock(30000);
    try{
      verifyToken_(token);
      const props=PropertiesService.getScriptProperties(),triggers=backupTriggers_();
      if(enabled){
        backupFolder_(true);
        props.setProperty(BACKUP_OWNER_,normalizeEmail_(Session.getEffectiveUser().getEmail()));
        if(!triggers.length)ScriptApp.newTrigger(BACKUP_HANDLER_).timeBased().everyDays(1).create();
      }else{
        props.deleteProperty(BACKUP_OWNER_);
        triggers.forEach(t=>ScriptApp.deleteTrigger(t));
      }
      return {success:true,...backupInfo_()};
    }finally{lock.releaseLock();}
  }catch(e){return {success:false,error:'Não foi possível configurar o acionador. Confira as autorizações no Apps Script.'};}
}
/** Private trigger handler; runs as the account that created the installable trigger. */
function backupDiarioPriveHub_(){
  const props=PropertiesService.getScriptProperties();
  const effective=normalizeEmail_(Session.getEffectiveUser().getEmail());
  if(!effective||props.getProperty(BACKUP_OWNER_)!==effective)return;
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    if(props.getProperty(BACKUP_OWNER_)!==effective||!backupTriggers_().length)return;
    try{return writeBackup_(true);}
    catch(e){
      props.setProperty(BACKUP_STATE_,JSON.stringify({...backupState_(),lastError:new Date().toISOString()}));
      throw new Error('Falha no backup diário do PriveHub.');
    }
  }finally{lock.releaseLock();}
}

function adminGetLive(token){
  try{verifyToken_(token);const l=liveRecord_(readDatabase_(databaseFile_(PROPS.DATABASE_ID)));
    return {success:true,live:l,phase:livePhase_(l,Date.now()),chatConfigured:!!PropertiesService.getScriptProperties().getProperty('PRIVEHUB_ABLY_KEY')};
  }catch(e){return {success:false,error:'Não foi possível carregar a live.'};}
}
function adminSaveLive(token,payload,expectedRevision){
  try{
    verifyToken_(token);
    return mutateDatabase_(db=>{
      verifyToken_(token);
      const previous=liveRecord_(db),now=Date.now();
      if((previous?.revision||0)!==expectedRevision)throw Error('Live alterada. Recarregue.');
      if(!payload||!['SCHEDULED','LIVE','ENDED'].includes(payload.status))throw Error('Situação inválida.');
      if(payload.status==='ENDED'){
        if(!previous)throw Error('Nenhuma live.');
        db.live={...previous,status:'ENDED',revision:previous.revision+1};return {success:true,live:db.live};
      }
      const fresh=!previous||livePhase_(previous,now)==='HIDDEN';
      if(fresh&&payload.status!=='SCHEDULED')throw Error('Agende primeiro.');
      if(payload.endAt<=now)throw Error('Informe um encerramento futuro.');
      if(payload.status==='LIVE'&&(payload.startAt>now||payload.protectedPlayback!==true))throw Error('Confirme a proteção e o horário antes de iniciar.');
      if(!fresh&&previous.status==='LIVE'&&(payload.startAt!==previous.startAt||payload.status!=='LIVE'))throw Error('Encerre a live antes de reagendar.');
      if(!fresh&&previous.status==='LIVE'&&(payload.provider!==previous.provider||payload.embedUrl!==previous.embedUrl||payload.contentId!==previous.contentId||payload.level!==previous.level))throw Error('Encerre a live antes de alterar provedor ou plano.');
      const l={id:fresh?Utilities.getUuid():previous.id,revision:(previous?.revision||0)+1,
        title:String(payload.title||'').trim(),description:String(payload.description||'').trim(),
        level:payload.level,provider:payload.provider,embedUrl:payload.embedUrl,contentId:payload.provider==='DACAST'?String(payload.contentId||'').trim():'',
        startAt:payload.startAt,endAt:payload.endAt,status:payload.status,protectedPlayback:payload.protectedPlayback===true,
        muted:fresh?[]:previous.muted,slowMode:payload.slowMode===true};
      db.live=l;liveRecord_(db);return {success:true,live:l};
    });
  }catch(e){return {success:false,error:e.message};}
}
function adminLiveChat(token,id){
  try{verifyToken_(token);const l=liveRecord_(readDatabase_(databaseFile_(PROPS.DATABASE_ID)));
    if(!l||l.id!==id)throw Error('Live indisponível.');
    return {success:true,messages:liveChatHistory_(l,true)};
  }catch(e){return {success:false,error:'Chat indisponível. Configure o Ably.'};}
}
function adminSendLiveChat(token,id,text){
  try{verifyToken_(token);const db=readDatabase_(databaseFile_(PROPS.DATABASE_ID)),l=liveRecord_(db);
    if(!l||l.id!==id||livePhase_(l,Date.now())!=='LIVE')throw Error('Live encerrada.');
    liveChatSend_(l,0,siteSettingsFromDb_(db).profileName,'ADMIN',text);return {success:true};
  }catch(e){return {success:false,error:'Não foi possível enviar. Confira a live e aguarde alguns segundos.'};}
}
function adminMuteLiveMember(token,id,memberId,muted){
  try{verifyToken_(token);
    if(!Number.isSafeInteger(memberId)||memberId<1||typeof muted!=='boolean')throw Error('Usuário inválido.');
    return mutateDatabase_(db=>{
      verifyToken_(token);const l=liveRecord_(db);
      if(!l||l.id!==id||livePhase_(l,Date.now())!=='LIVE')throw Error('Live indisponível.');
      l.muted=l.muted.filter(n=>n!==memberId);if(muted)l.muted.push(memberId);l.revision++;
      return {success:true,live:l};
    });
  }catch(e){return {success:false,error:'Não foi possível moderar.'};}
}
