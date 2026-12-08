#!/usr/bin/env python3
"""Refine Madd (<rule class=madda_*>) tag boundaries in mushaf2_0 SQLite DBs
so Madd tags wrap only the Madd letter (ا و ي ى ی ٰ ۦ ۥ + ٓ/ٰ), never the
short vowel on the preceding consonant.

Verifies strip_tags(new_val) == strip_tags(old_val) on 100% of rows before commit.
"""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path

ALL_MUSHAFS = Path('/home/shaffan/Ishraaq Labs/Flutter/mushaf2_0/assets/all mushafs')
QPC_DB = ALL_MUSHAFS / 'qpc-hafs-tajweed.db'
QPC_DIGITAL_DB = ALL_MUSHAFS / 'uthmani_digital' / 'qpc-hafs-tajweed.db'
DK_V1_DB = ALL_MUSHAFS / 'uthmani1405' / 'digital-khatt-v1-tajweedi.db'

TAG_STRIP_RE = re.compile(r'</?rule[^>]*>')
MADD_TAG_RE = re.compile(
    r"<rule\s+class=(['\"]?)(madda_[^\s>'\"]+)\1>(.*?)</rule>"
)

SHORT_VOWELS = '\u064e\u064f\u0650\u0651'
MADD_LETTERS = 'اويىیٰۦۥ'


def strip_tags(text: str) -> str:
    return TAG_STRIP_RE.sub('', text)


def fix_madd_markup(
    val: str,
    qpc_madd_rules: list[tuple[str, str]] | None = None,
) -> str:
    """Rewrite madda_* tags so short vowels sit outside and Madd letters sit inside."""
    if not val or 'madda_' not in val:
        return val

    out: list[str] = []
    pos = 0
    stray_rules: list[str] = []

    while pos < len(val):
        m = MADD_TAG_RE.search(val, pos)
        if not m:
            out.append(val[pos:])
            break

        out.append(val[pos:m.start()])
        quote = m.group(1)
        rule = m.group(2)
        inner = m.group(3)
        end_pos = m.end()

        # Split leading short vowels (fatha, damma, kasra, shaddah)
        idx = 0
        while idx < len(inner) and inner[idx] in SHORT_VOWELS:
            idx += 1
        leading_vowels = inner[:idx]
        body = inner[idx:]

        if leading_vowels:
            out.append(leading_vowels)

        if body:
            # Pull immediate trailing maddah above (\u0653) inside the Madd tag
            while end_pos < len(val) and val[end_pos] == '\u0653':
                body += val[end_pos]
                end_pos += 1
            out.append(f'<rule class={quote}{rule}{quote}>{body}</rule>')
        else:
            # Tag had ONLY short vowels. Check if followed immediately by a Madd letter.
            if end_pos < len(val) and val[end_pos] in MADD_LETTERS:
                madd_char = val[end_pos]
                end_pos += 1
                while end_pos < len(val) and val[end_pos] in '\u0653\u0670':
                    madd_char += val[end_pos]
                    end_pos += 1
                out.append(f'<rule class={quote}{rule}{quote}>{madd_char}</rule>')
            else:
                # Stray vowel-only tag (e.g. ٱلْأُمُورُ where و is two chars later)
                stray_rules.append(rule)

        pos = end_pos

    result = ''.join(out)

    # Re-attach any stray Madd rule onto the matching Madd letter if QPC confirms it
    if stray_rules and qpc_madd_rules:
        for rule in stray_rules:
            for q_rule, q_body in qpc_madd_rules:
                if q_rule != rule:
                    continue
                target_char = next((c for c in q_body if c in MADD_LETTERS), None)
                if not target_char:
                    continue
                # Find an untagged occurrence of target_char outside <...> tags
                tokens = re.split(r'(<[^>]+>)', result)
                placed = False
                in_rule = False
                for ti, tok in enumerate(tokens):
                    if tok.startswith('<rule'):
                        in_rule = True
                    elif tok.startswith('</rule>'):
                        in_rule = False
                    elif not in_rule and target_char in tok and not placed:
                        c_idx = tok.index(target_char)
                        end_c = c_idx + 1
                        while end_c < len(tok) and tok[end_c] in '\u0653\u0670':
                            end_c += 1
                        wrapped = f'<rule class={rule}>{tok[c_idx:end_c]}</rule>'
                        tokens[ti] = tok[:c_idx] + wrapped + tok[end_c:]
                        placed = True
                if placed:
                    result = ''.join(tokens)
                    break

    return result


def audit_madd_tags(con: sqlite3.Connection, col: str) -> tuple[int, int, int]:
    total = 0
    starts_vowel = 0
    vowel_only = 0
    for (val,) in con.execute(f'SELECT {col} FROM words'):
        if not val or 'madda_' not in val:
            continue
        for m in MADD_TAG_RE.finditer(val):
            total += 1
            inner = m.group(3)
            if inner and inner[0] in SHORT_VOWELS:
                starts_vowel += 1
                if all(c in SHORT_VOWELS for c in inner):
                    vowel_only += 1
    return total, starts_vowel, vowel_only


def update_qpc_db(path: Path) -> dict[tuple[int, int, int], list[tuple[str, str]]]:
    con = sqlite3.connect(path)
    rows = con.execute('SELECT id, surah, ayah, word, text FROM words').fetchall()
    updates: list[tuple[str, int]] = []
    qpc_madd_by_loc: dict[tuple[int, int, int], list[tuple[str, str]]] = {}

    for row_id, surah, ayah, word, old_text in rows:
        old_s = old_text or ''
        new_s = fix_madd_markup(old_s)
        if strip_tags(new_s) != strip_tags(old_s):
            raise AssertionError(f'Text mismatch in {path.name} {surah}:{ayah}:{word}')
        if new_s != old_s:
            updates.append((new_s, row_id))
        if 'madda_' in new_s:
            qpc_madd_by_loc[(int(surah), int(ayah), int(word))] = [
                (m.group(2), m.group(3)) for m in MADD_TAG_RE.finditer(new_s)
            ]

    con.executemany('UPDATE words SET text = ? WHERE id = ?', updates)
    total, sv, vo = audit_madd_tags(con, 'text')
    if sv != 0 or vo != 0:
        con.rollback()
        raise AssertionError(f'{path.name} audit failed: total={total}, sv={sv}, vo={vo}')
    con.commit()
    con.close()
    print(f'Updated {path.name}: {len(updates)} rows modified; audit total={total}, sv={sv}, vo={vo}')
    return qpc_madd_by_loc


def update_dk_v1_db(
    path: Path, qpc_madd_by_loc: dict[tuple[int, int, int], list[tuple[str, str]]]
) -> None:
    con = sqlite3.connect(path)
    rows = con.execute('SELECT id, surah, ayah, word, text, tajweed_text FROM words').fetchall()
    updates: list[tuple[str, int]] = []

    for row_id, surah, ayah, word, plain_text, old_tj in rows:
        old_s = old_tj or ''
        new_s = fix_madd_markup(old_s, qpc_madd_by_loc.get((int(surah), int(ayah), int(word))))
        if strip_tags(new_s) != strip_tags(old_s):
            raise AssertionError(f'Tag strip mismatch in {path.name} {surah}:{ayah}:{word}')
        if plain_text is not None and strip_tags(new_s) != plain_text:
            raise AssertionError(f'Plain text mismatch in {path.name} {surah}:{ayah}:{word}')
        if new_s != old_s:
            updates.append((new_s, row_id))

    con.executemany('UPDATE words SET tajweed_text = ? WHERE id = ?', updates)
    total, sv, vo = audit_madd_tags(con, 'tajweed_text')
    if sv != 0 or vo != 0:
        con.rollback()
        raise AssertionError(f'{path.name} audit failed: total={total}, sv={sv}, vo={vo}')
    con.commit()
    con.close()
    print(f'Updated {path.name}: {len(updates)} rows modified; audit total={total}, sv={sv}, vo={vo}')


def main() -> None:
    qpc_madd = update_qpc_db(QPC_DB)
    update_qpc_db(QPC_DIGITAL_DB)
    update_dk_v1_db(DK_V1_DB, qpc_madd)


if __name__ == '__main__':
    main()
