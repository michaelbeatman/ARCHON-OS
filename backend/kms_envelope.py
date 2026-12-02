r"""P21 / M122 — Envelope-DEK- & Audit-Epoch-Modell.

Kernaussage: Audit-Bloecke werden mit der *aktiven* Schluessel-Epoche
signiert. Nach einer Rotation (``rotate_epoch``) bleibt jede aeltere Signatur
mit der alten Epoche weiterhin verifizierbar — Rotation entwertet also nie
die Historie, sondern verengt nur, was *neu* signiert wird.

    ring = KeyEpochRing(initial_secret=b"...", key_id="audit-2026-01")
    tag = ring.sign_with_active_epoch(block)        # {"epoch": 1, ...}
    ring.rotate_epoch(new_secret=b"...", key_id="audit-2026-02")  # -> 2
    ring.verify_with_epoch(block, tag["epoch"], tag["sig_hex"]) is True

stdlib-only (hmac/hashlib), keine ``archon.*``-Importe, keine Persistenz —
der Ring haelt ausschliesslich In-Memory-Material.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import threading
from dataclasses import dataclass, field
from typing import Any, Dict, List

SIG_ALGORITHM = "hmac-sha256"
MIN_SECRET_BYTES = 16
_KEY_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$")
_HEX_RE = re.compile(r"^[0-9a-f]{1,128}$")


class EpochError(ValueError):
    """Ungueltige Epoche, ungueltiges Material oder Signaturformat."""


@dataclass(frozen=True)
class KeyEpoch:
    """Eine versionierte HMAC-Epoche."""

    epoch: int
    key_id: str
    secret_bytes: bytes = field(repr=False)
    active: bool = True


def _check_binding(payload: bytes, epoch: int, key_id: str) -> bytes:
    """Bindet Epoche + key_id in die Nachricht — verhindert Cross-Epoch-Replay."""
    return f"v1|{epoch}|{key_id}|".encode("utf-8") + payload


class KeyEpochRing:
    """Monoton wachsende Epochen mit Verifikation alter Signaturen."""

    def __init__(self, initial_secret: bytes, key_id: str = "epoch-1") -> None:
        self._lock = threading.RLock()
        self._epochs: Dict[int, KeyEpoch] = {}
        self._current: int = 0
        self._add_epoch(1, initial_secret, key_id)

    # -- intern -----------------------------------------------------------
    @staticmethod
    def _validate_secret(secret: bytes) -> bytes:
        if not isinstance(secret, (bytes, bytearray)):
            raise EpochError("secret muss bytes sein")
        raw = bytes(secret)
        if len(raw) < MIN_SECRET_BYTES:
            raise EpochError(f"secret braucht mindestens {MIN_SECRET_BYTES} Bytes")
        return raw

    @staticmethod
    def _validate_key_id(key_id: str) -> str:
        if not isinstance(key_id, str) or not _KEY_ID_RE.match(key_id):
            raise EpochError(f"Ungueltige key_id: {key_id!r}")
        return key_id

    def _add_epoch(self, epoch: int, secret: bytes, key_id: str) -> None:
        self._validate_key_id(key_id)
        self._epochs[epoch] = KeyEpoch(
            epoch=epoch, key_id=key_id, secret_bytes=self._validate_secret(secret), active=True
        )
        self._current = epoch

    def _mac(self, item: KeyEpoch, payload: bytes) -> str:
        return hmac.new(
            item.secret_bytes,
            _check_binding(payload, item.epoch, item.key_id),
            hashlib.sha256,
        ).hexdigest()

    def _require_epoch(self, epoch: int) -> KeyEpoch:
        if not isinstance(epoch, int) or isinstance(epoch, bool):
            raise EpochError(f"epoch muss int sein, war {type(epoch).__name__}")
        item = self._epochs.get(epoch)
        if item is None:
            raise EpochError(f"Unbekannte Epoche {epoch}")
        return item

    # -- oeffentlich ------------------------------------------------------
    @property
    def current_epoch(self) -> int:
        return self._current

    @property
    def active_key_id(self) -> str:
        return self._epochs[self._current].key_id

    def known_epochs(self) -> List[int]:
        """Alle Epochen, aufsteigend (fuer Audit-Reports)."""
        with self._lock:
            return sorted(self._epochs)

    def sign_with_active_epoch(self, payload: bytes) -> Dict[str, Any]:
        """Signiert ``payload`` mit der aktuell aktiven Epoche."""
        if not isinstance(payload, (bytes, bytearray)):
            raise EpochError("payload muss bytes sein")
        with self._lock:
            item = self._epochs[self._current]
            return {
                "epoch": item.epoch,
                "key_id": item.key_id,
                "sig_hex": self._mac(item, bytes(payload)),
                "alg": SIG_ALGORITHM,
            }

    def verify_with_epoch(self, payload: bytes, epoch: int, sig_hex: str) -> bool:
        """Prueft eine Signatur gegen die *angegebene* Epoche.

        Alte Epochen bleiben nach Rotation gueltig. Jede Unstimmigkeit
        (unbekannte Epoche, kaputte Signatur, falsches Format) liefert
        ``False`` statt zu werfen — der Aufrufer soll fail-closed ablehnen.
        """
        if not isinstance(payload, (bytes, bytearray)):
            return False
        if not isinstance(sig_hex, str) or not _HEX_RE.match(sig_hex.lower()):
            return False
        if not isinstance(epoch, int) or isinstance(epoch, bool):
            # bool ist eine int-Subklasse: True wuerde sonst Epoche 1 treffen.
            return False
        with self._lock:
            item = self._epochs.get(epoch)
            if item is None:
                return False
            expected = self._mac(item, bytes(payload))
            return hmac.compare_digest(expected, sig_hex.lower())

    def rotate_epoch(self, new_secret: bytes, key_id: str) -> int:
        """Erhoeht die Epoche monoton; alte Epochen bleiben zur Pruefung da."""
        with self._lock:
            next_epoch = self._current + 1
            self._add_epoch(next_epoch, new_secret, key_id)
            for old in range(1, next_epoch):
                # Ersetzen statt mutieren: KeyEpoch ist frozen.
                previous = self._epochs[old]
                self._epochs[old] = KeyEpoch(
                    epoch=previous.epoch,
                    key_id=previous.key_id,
                    secret_bytes=previous.secret_bytes,
                    active=False,
                )
            return next_epoch

    def is_active(self, epoch: int) -> bool:
        with self._lock:
            return self._epochs.get(epoch) is not None and self._epochs[self._current].epoch == epoch

    def snapshot(self) -> Dict[str, Any]:
        """Audit-tauglicher Zustand — ohne ein einziges Secret-Byte."""
        with self._lock:
            return {
                "current_epoch": self._current,
                "alg": SIG_ALGORITHM,
                "epochs": [
                    {"epoch": e.epoch, "key_id": e.key_id, "active": e.epoch == self._current}
                    for e in (self._epochs[k] for k in sorted(self._epochs))
                ],
            }
