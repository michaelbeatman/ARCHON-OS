"""
backend/backup_crypto.py
Versiegelte Sicherungsdateien (X25519 + HKDF-SHA256 + AES-256-GCM).

Archon kennt nur den OEFFENTLICHEN Schluessel und kann damit versiegeln, aber
nichts wieder oeffnen. Der private Schluessel existiert ausschliesslich als
Wiederherstellungs-Code, den der Betreiber getrennt aufbewahrt. Wer nur den
Rechner oder nur das NAS in die Hand bekommt, kann die Kopien nicht lesen.

Dateiformat: MAGIC(8) || ephemerer Public Key(32) || Bloecke zu 1 MiB, jeder
Block mit eigenem GCM-Tag. Die Nonce enthaelt Blocknummer und Schluss-Markierung,
damit vertauschte, fehlende oder abgeschnittene Bloecke auffallen.
"""
from __future__ import annotations

import base64
import hashlib
import os
import tempfile
from typing import BinaryIO, Iterator, Tuple

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

MAGIC = b"ARCHSEL1"
SEALED_SUFFIX = ".sealed"
PUBLIC_KEY_FILENAME = "archon_backup_public.key"
_CHUNK = 1024 * 1024
_TAG = 16
_CHECK_CHARS = 4


class BackupKeyMissing(RuntimeError):
    """Kein oeffentlicher Sicherungs-Schluessel eingerichtet."""


class SealedFileError(ValueError):
    """Falscher Code oder beschaedigte/veraenderte Datei."""


def _checksum(body: str) -> str:
    return base64.b32encode(hashlib.sha256(body.encode("ascii")).digest()).decode("ascii")[:_CHECK_CHARS]


def generate_recovery_code() -> Tuple[str, str]:
    """Erzeugt (Wiederherstellungs-Code, oeffentlicher Schluessel als Text)."""
    private = X25519PrivateKey.generate()
    raw = private.private_bytes(
        serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption()
    )
    body = base64.b32encode(raw).decode("ascii").rstrip("=")
    full = body + _checksum(body)
    code = "-".join(full[i : i + 4] for i in range(0, len(full), 4))
    return code, _public_text(private.public_key())


def _public_text(key: X25519PublicKey) -> str:
    return base64.b64encode(
        key.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    ).decode("ascii")


def _private_from_code(code: str) -> X25519PrivateKey:
    full = "".join(c for c in str(code).upper() if c.isalnum())
    body, check = full[:-_CHECK_CHARS], full[-_CHECK_CHARS:]
    if len(body) != 52 or _checksum(body) != check:
        raise SealedFileError("Der Wiederherstellungs-Code ist unvollständig oder enthält einen Tippfehler.")
    try:
        raw = base64.b32decode(body + "====")
    except ValueError as exc:
        raise SealedFileError("Der Wiederherstellungs-Code enthält ungültige Zeichen.") from exc
    return X25519PrivateKey.from_private_bytes(raw)


def public_key_for_code(code: str) -> str:
    return _public_text(_private_from_code(code).public_key())


def load_public_key(directory: str) -> str:
    """Liest den oeffentlichen Schluessel; leer, wenn keiner eingerichtet ist."""
    try:
        with open(os.path.join(directory, PUBLIC_KEY_FILENAME), encoding="ascii") as handle:
            text = handle.read().strip()
    except FileNotFoundError:
        return ""
    _parse_public(text)
    return text


def _parse_public(text: str) -> X25519PublicKey:
    try:
        return X25519PublicKey.from_public_bytes(base64.b64decode(text, validate=True))
    except ValueError as exc:
        raise SealedFileError("Der öffentliche Sicherungs-Schlüssel ist beschädigt.") from exc


def _file_key(shared: bytes, ephemeral: bytes, recipient: bytes) -> bytes:
    return HKDF(
        algorithm=hashes.SHA256(), length=32, salt=ephemeral + recipient, info=b"archon-backup-v1"
    ).derive(shared)


def _raw_public(key: X25519PublicKey) -> bytes:
    return key.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def _nonce(index: int, last: bool) -> bytes:
    return index.to_bytes(11, "big") + (b"\x01" if last else b"\x00")


def _blocks(handle: BinaryIO, size: int) -> Iterator[Tuple[int, bytes, bool]]:
    index, current = 0, handle.read(size)
    while True:
        following = handle.read(size)
        yield index, current, not following
        if not following:
            return
        index, current = index + 1, following


def _write_atomic(dst: str, chunks: Iterator[bytes]) -> None:
    directory = os.path.dirname(os.path.abspath(dst))
    os.makedirs(directory, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(prefix=".archon_part_", suffix=".tmp", dir=directory)
    try:
        with os.fdopen(fd, "wb") as out:
            for chunk in chunks:
                out.write(chunk)
            out.flush()
            os.fsync(out.fileno())
        os.replace(tmp_path, dst)
    except BaseException:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
        raise


def seal_file(src: str, dst: str, public_key: str) -> None:
    """Versiegelt ``src`` nach ``dst`` (atomar). Ohne Schluessel wird abgebrochen."""
    if not public_key:
        raise BackupKeyMissing(
            "Kein Sicherungs-Schlüssel eingerichtet. Zuerst "
            "`python scripts/backup_mirror.py --setup-key` ausführen."
        )
    recipient = _parse_public(public_key)
    ephemeral = X25519PrivateKey.generate()
    eph_raw = _raw_public(ephemeral.public_key())
    aead = AESGCM(_file_key(ephemeral.exchange(recipient), eph_raw, _raw_public(recipient)))
    header = MAGIC + eph_raw

    def chunks() -> Iterator[bytes]:
        yield header
        with open(src, "rb") as handle:
            for index, block, last in _blocks(handle, _CHUNK):
                yield aead.encrypt(_nonce(index, last), block, header)

    _write_atomic(dst, chunks())


def unseal_file(src: str, dst: str, code: str) -> None:
    """Oeffnet eine versiegelte Datei; ``dst`` entsteht nur bei voller Pruefung."""
    private = _private_from_code(code)

    def chunks() -> Iterator[bytes]:
        with open(src, "rb") as handle:
            header = handle.read(len(MAGIC) + 32)
            if len(header) != len(MAGIC) + 32 or not header.startswith(MAGIC):
                raise SealedFileError(f"{os.path.basename(src)} ist keine versiegelte Archon-Sicherung.")
            eph_raw = header[len(MAGIC):]
            shared = private.exchange(X25519PublicKey.from_public_bytes(eph_raw))
            aead = AESGCM(_file_key(shared, eph_raw, _raw_public(private.public_key())))
            for index, block, last in _blocks(handle, _CHUNK + _TAG):
                try:
                    yield aead.decrypt(_nonce(index, last), block, header)
                except InvalidTag as exc:
                    raise SealedFileError(
                        f"{os.path.basename(src)}: falscher Code oder beschädigte Datei."
                    ) from exc

    _write_atomic(dst, chunks())


def seal_tree(src: str, dst: str, public_key: str) -> int:
    """Versiegelt eine Datei oder einen Ordner rekursiv; liefert die Dateianzahl."""
    if os.path.isfile(src):
        seal_file(src, dst + SEALED_SUFFIX, public_key)
        return 1
    count = 0
    for name in sorted(os.listdir(src)):
        count += seal_tree(os.path.join(src, name), os.path.join(dst, name), public_key)
    return count
