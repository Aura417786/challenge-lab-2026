"""SQLite is both the receipt book and the source of quota totals."""

import sqlite3
import uuid
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path


class UnknownOutcome(TimeoutError):
    """A client cannot conclude from a timeout whether the write happened."""


class KeyConflict(ValueError):
    pass


@dataclass(frozen=True)
class Hold:
    ink: str
    copies: int

    def __post_init__(self):
        if self.ink not in ("indigo", "coral"):
            raise ValueError("Pick one of the two inks")
        if type(self.copies) is not int or not 1 <= self.copies <= 200:
            raise ValueError("Select between 1 and 200 prints")


class Quota:
    def __init__(self, file: Path):
        self.file = file
        with closing(self._connect()) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS holds(
              intent TEXT PRIMARY KEY NOT NULL,
              ink TEXT NOT NULL CHECK (ink IN ('indigo', 'coral')),
              copies INTEGER NOT NULL CHECK (copies BETWEEN 1 AND 200),
              receipt TEXT NOT NULL UNIQUE) STRICT""")

    def _connect(self):
        db = sqlite3.connect(self.file, timeout=10)
        db.row_factory = sqlite3.Row
        return db

    def lookup(self, key: str):
        with closing(self._connect()) as db:
            item = db.execute("SELECT * FROM holds WHERE intent=?", (key,)).fetchone()
        return dict(item) if item else None

    def reserve(self, hold: Hold, key: str, *, lose_reply: bool = False):
        if not isinstance(key, str) or not key.strip() or len(key) > 120:
            raise ValueError("Missing or invalid intent")
        with closing(self._connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute(
                """INSERT INTO holds VALUES (?,?,?,?)
                      ON CONFLICT(intent) DO NOTHING""",
                (key, hold.ink, hold.copies, uuid.uuid4().hex),
            )
            item = dict(
                db.execute("SELECT * FROM holds WHERE intent=?", (key,)).fetchone()
            )
            if (item["ink"], item["copies"]) != (hold.ink, hold.copies):
                raise KeyConflict("This action is already bound to another reservation")
        # The connection has committed before the lost acknowledgement is injected.
        if lose_reply:
            raise UnknownOutcome("receipt timed out")
        return item

    def total(self):
        with closing(self._connect()) as db:
            return db.execute("SELECT COALESCE(SUM(copies),0) FROM holds").fetchone()[0]
