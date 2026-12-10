"""Streaming authenticated backup container. No plaintext temporary file on the PC."""
import os
import struct

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.kdf.scrypt import Scrypt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"PHBK\x01"
SALT_SIZE = 16
PREFIX_SIZE = 8
CHUNK = 1024 * 1024
HEADER_SIZE = len(MAGIC) + SALT_SIZE + PREFIX_SIZE
MAX_FRAME = 2**32 - 1


def password_bytes(password):
    if not isinstance(password, str):
        raise ValueError("Senha inválida.")
    data = password.encode("utf-8")
    if not 12 <= len(data) <= 1024:
        raise ValueError("Use uma senha de 12 a 1024 bytes.")
    return data


def key(password, salt):
    return Scrypt(salt=salt, length=32, n=2**17, r=8, p=1).derive(password_bytes(password))


def read_exact(source, length):
    result = bytearray()
    while len(result) < length:
        chunk = source.read(length - len(result))
        if not chunk:
            raise ValueError("Backup truncado ou incompleto.")
        result.extend(chunk)
    return bytes(result)


def frame_parameters(header, index, length):
    if not 0 <= index <= MAX_FRAME:
        raise ValueError("Limite de tamanho do backup excedido.")
    counter = struct.pack(">I", index)
    return header[-PREFIX_SIZE:] + counter, header + counter + struct.pack(">I", length)


class EncryptedWriter:
    def __init__(self, destination, password):
        self.destination = destination
        salt = os.urandom(SALT_SIZE)
        self.header = MAGIC + salt + os.urandom(PREFIX_SIZE)
        self.cipher = AESGCM(key(password, salt))
        self.index = 0
        self.buffer = bytearray()
        self.finished = False
        self.destination.write(self.header)

    def _frame(self, data):
        nonce, aad = frame_parameters(self.header, self.index, len(data))
        self.destination.write(struct.pack(">I", len(data)))
        self.destination.write(self.cipher.encrypt(nonce, data, aad))
        self.index += 1

    def write(self, data):
        if self.finished:
            raise ValueError("Backup já finalizado.")
        view = memoryview(data)
        while view:
            count = min(CHUNK - len(self.buffer), len(view))
            self.buffer.extend(view[:count])
            view = view[count:]
            if len(self.buffer) == CHUNK:
                self._frame(bytes(self.buffer))
                self.buffer.clear()

    def finish(self):
        if self.finished:
            raise ValueError("Backup já finalizado.")
        if self.buffer:
            self._frame(bytes(self.buffer))
            self.buffer.clear()
        # Authenticated zero-length frame marks the end; truncation is never valid.
        self._frame(b"")
        self.finished = True
        self.destination.flush()


def decrypt(source, password):
    header = read_exact(source, HEADER_SIZE)
    if not header.startswith(MAGIC):
        raise ValueError("Formato de backup criptografado inválido.")
    salt = header[len(MAGIC):len(MAGIC) + SALT_SIZE]
    cipher = AESGCM(key(password, salt))
    index = 0
    short = False
    while True:
        length = struct.unpack(">I", read_exact(source, 4))[0]
        if length > CHUNK or (short and length != 0):
            raise ValueError("Bloco de backup inválido.")
        nonce, aad = frame_parameters(header, index, length)
        data = read_exact(source, length + 16)
        try:
            plain = cipher.decrypt(nonce, data, aad)
        except InvalidTag as exc:
            raise ValueError("Senha incorreta ou backup alterado/corrompido.") from exc
        if length == 0:
            if source.read(1):
                raise ValueError("Dados adicionais após o fim do backup.")
            return
        short = length < CHUNK
        index += 1
        yield plain


def verify(source, password):
    total = sum(len(chunk) for chunk in decrypt(source, password))
    if not total:
        raise ValueError("Backup vazio.")
    return total
