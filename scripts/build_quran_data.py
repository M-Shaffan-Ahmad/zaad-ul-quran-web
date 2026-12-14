#!/usr/bin/env python3
"""Extract verified Quran, Digital Khatt Uthmani + IndoPak Tajweed spans,
Roman Urdu, WBW, Ruku, and Al-Husary (Muallim) audio data from mushaf2_0 assets
into compact per-Surah JSON files for the Zaad ul Quran web app.
"""

from __future__ import annotations

import difflib
import json
import re
import shutil
import sqlite3
import tempfile
import unicodedata
import zipfile
from html.parser import HTMLParser
from pathlib import Path

SOURCE_ASSETS = Path('/home/shaffan/Ishraaq Labs/Flutter/mushaf2_0/assets')
OUT_ROOT = Path(__file__).resolve().parents[1] / 'public'
OUT_DATA = OUT_ROOT / 'data'
OUT_SURAHS = OUT_DATA / 'surahs'
OUT_TRANS_EN = OUT_DATA / 'trans' / 'en'
OUT_TRANS_UR = OUT_DATA / 'trans' / 'ur'
OUT_FONTS = OUT_ROOT / 'fonts'

FEATURED_SURAHS = {1, 18, 36, 55, 56, 67, *range(78, 115)}
SURAH_NAME_ARABIC_OVERRIDES = {78: 'النبأ', 82: 'الانفطار'}
AYAH_ROMAN_OVERRIDES = {
    (2, 1): 'Alif-Laam-Meem.',
    (36, 3): 'Bilaa-shuba tu yaqiinan bheje huay logon mein se hai.',
    (36, 12): "Be shak ham hii murdon ko zinda karte hain aur ham likh rahe hain jo 'amal unhon ne aage bheje aur un ke chhore huay nishaan bhii aur jo bhii chiiz hai ham ne usse ek waazeh kitaab mein zabt kar rakhaa hai.",
    (36, 14): 'Jab ham ne un kii taraf do (paighambar) bheje to unhon ne un donon ko jhutlaa diyaa, phir ham ne teesre ke saath taqwiyat dii to unhon ne kahaa be shak ham tumhaarii taraf bheje huay hain.',
    (36, 16): 'Unhon ne kahaa hamaaraa rab jaantaa hai ke yaqeenan ham tumhaarii taraf zaruur bheje huay hain.',
    (36, 19): 'Unhon ne kahaa tumhaarii nuhuusat tumhaare saath hai. Kya agar tumhen naseehat kii jaye, balke tum had se barhne waale log ho.',
    (36, 29): 'Wo nahin thii magar ek hii cheekh, pas achaanak wo bujhe huay thay.',
}
WBW_ROMAN_OVERRIDES = {
    (36, 12, 4): 'Murdon ko',
    (36, 14, 7): 'Teesre ke saath',
    (36, 16, 6): 'Yaqeenan bheje huay hain',
    (36, 19, 5): 'Tumhen naseehat kii jaye',
    (36, 29, 4): 'Ek cheekh',
    (94, 5, 2): 'Ke saath',
    (94, 5, 3): 'Tangii / mushkil',
}
# Source ruku_data.db shifted Urdu summaries in Surahs 61-114 (61-73 by +1,
# 74-76 overwritten, 77-114 by -2) and left 15 rukus blank/duplicated.
RUKU_URDU_OVERRIDES: dict[tuple[int, int], str] = {
    (61, 2): 'ایمان والوں کو دردناک عذاب سے نجات دلانے والی کامیاب تجارت کی دعوت: اللہ اور اس کے رسول پر سچا ایمان اور مال و جان سے جہاد۔ اس کے بدلے مغفرت، جنت اور دنیا میں نصرت و فتح کی بشارت، اور حضرت عیسیٰ علیہ السلام کے حواریوں کی طرح اللہ کے دین کے مددگار بننے کی تلقین۔',
    (64, 2): 'تقدیر پر ایمان کا اصول کہ کوئی مصیبت اللہ کے اذن کے بغیر نہیں آتی۔ اللہ اور اس کے رسول کی اطاعت کا حکم، بعض ازواج و اولاد کے آزمائش بننے پر تنبیہ، اور بقدرِ استطاعت تقویٰ، انفاق اور قرضِ حسنہ کی ترغیب۔',
    (66, 2): 'مومنوں کو سچی توبہ (توبۂ نصوح) کی دعوت اور نور و مغفرت کی بشارت۔ کافروں اور منافقوں کے خلاف استقامت، اور انجام کی دو واضح مثالیں: کفر پر نوح و لوط علیہم السلام کی بیویاں، اور ایمان و عفت پر فرعون کی بیوی حضرت آسیہ اور حضرت مریم علیہا السلام۔',
    (67, 2): 'زمین کو انسان کے لیے مسخر کرنے، رزق کی تلاش اور فضا میں پرندوں کو تھامے رکھنے میں اللہ کی قدرت کی نشانیاں۔ کان، آنکھ اور دل کی نعمت پر شکر کی یاددہانی، اور اس تنبیہ پر اختتام کہ اگر زمین کا صاف پانی نیچے اتر جائے تو رحمٰن کے سوا کون اسے واپس لا سکتا ہے۔',
    (69, 2): 'دیکھی اور ان دیکھی تمام چیزوں کی قسم کہ یہ قرآن کسی شاعر یا کاہن کا کلام نہیں بلکہ رب العالمین کی طرف سے رسولِ کریم کے ذریعے نازل کردہ حق اور متقین کے لیے نصیحت ہے، اور آخر میں ربِ عظیم کی تسبیح کا حکم۔',
    (70, 2): 'منکرین کے تمسخر اور جنت میں داخلے کی جھوٹی تمنا کا رد۔ مشرقوں اور مغربوں کے رب کی قسم کہ اللہ ان سے بہتر لوگ لانے پر قادر ہے، اور قیامت کے دن قبروں سے نکل کر ذلت و خوف کے عالم میں دوڑنے کا منظر۔',
    (71, 2): 'حضرت نوح علیہ السلام کی بارگاہِ الٰہی میں عرض کہ قوم نے ان کی نافرمانی کی اور مال و اولاد والے سرداروں کی پیروی کرتے ہوئے اپنے بتوں پر اصرار کیا۔ طوفان کی ہلاکت کا تذکرہ، اور آخر میں اپنے والدین اور تمام مومن مردوں و عورتوں کے لیے مغفرت کی دعا۔',
    (73, 2): 'قیام اللیل (تہجد) کے حکم میں اللہ کی طرف سے آسانی اور تخفیف، کیونکہ اللہ بندوں کی بیماری، سفر اور مشغولیت کو جانتا ہے۔ بقدرِ آسانی قرآن پڑھنے، نماز قائم کرنے، زکوٰۃ ادا کرنے، اللہ کی راہ میں خرچ کرنے اور استغفار کی تلقین۔',
    (74, 1): 'نبی ﷺ کو اٹھ کر لوگوں کو خبردار کرنے، رب کی کبریائی بیان کرنے، پاکیزگی اختیار کرنے اور صبر کا حکم۔ نعمتوں کے باوجود قرآن کو جادو کہنے والے متکبر منکر کا انجام، اور جہنم (سقر) پر مقرر انیس فرشتوں کی حکمت۔',
    (74, 2): 'چاند، ڈھلتی رات اور روشن صبح کی قسم کہ سقر ایک بڑی حقیقت ہے اور ہر نفس اپنے اعمال کا گروی ہے۔ جہنمیوں کے جرائم (نماز نہ پڑھنا، مسکین کو نہ کھلانا، باطل میں پڑنا اور یومِ جزا کو جھٹلانا) کا بیان، اور قرآن کو نصیحت قرار دے کر اختتام۔',
    (75, 1): 'قیامت اور ملامت کرنے والے نفس (نفسِ لوامہ) کی قسم کہ اللہ انسان کے پور پور تک جوڑنے پر قادر ہے۔ وحی کے جمع و بیان کی الٰہی ضمانت، قیامت کے دن مومنوں کے چہروں کی تازگی اور رب کے دیدار کی بشارت، اور جان نکلنے کے وقت کی بے بسی۔',
    (75, 2): 'تکذیب کرنے اور نماز سے منہ موڑ کر اکڑنے والے انسان کا انجام۔ اس سوال پر غور کہ کیا انسان بے مقصد چھوڑ دیا جائے گا، اور نطفے سے مکمل انسان بنانے والی قدرت پر دوبارہ زندہ کیے جانے کی دلیل۔',
    (76, 1): 'انسان کی ابتدا اور آزمائش کے لیے سماعت و بصارت کے ساتھ شکر یا کفر کے دو راستوں کا بیان۔ نیک لوگوں (ابرار) کے اوصاف—نذر پوری کرنا، آخرت سے ڈرنا، اور صرف اللہ کی رضا کے لیے مسکین، یتیم اور قیدی کو کھلانا—اور ان کے لیے جنت کی نعمتیں۔',
    (76, 2): 'قرآن کے بتدریج نزول کی یاددہانی، رب کے حکم پر صبر، صبح و شام اللہ کا ذکر اور رات کو سجدہ و تسبیح کی تلقین۔ آخرت کے مقابلے میں فانی دنیا کی محبت پر تنبیہ اور اللہ کی مشیت و رحمت کا بیان۔',
    (78, 2): 'متقین کے لیے کامیابی، باغات اور امن و سکون کی بشارت جہاں کوئی لغو بات نہ ہوگی۔ یومِ قیامت کی ہیبت جب کوئی رب کی اجازت کے بغیر بات نہ کر سکے گا، اور قریب آنے والے عذاب کے دن کافر کی یہ حسرت کہ کاش میں مٹی ہو جاتا۔',
}


def repair_ruku_urdu_summaries(ruku_map: dict[int, list[dict]]) -> None:
    """Re-align raw ruku_data.db Urdu summaries for Surahs 61-114."""
    raw_ur = {
        (sid, int(portion['rukuNo'])): portion.get('summaryUr', '')
        for sid, portions in ruku_map.items()
        for portion in portions
    }
    for sid in range(61, 115):
        for portion in ruku_map.get(sid, []):
            ruku_no = int(portion['rukuNo'])
            if 61 <= sid <= 73:
                new_ur = RUKU_URDU_OVERRIDES.get(
                    (sid, ruku_no), raw_ur.get((sid + 1, ruku_no), '')
                )
            elif 74 <= sid <= 76:
                new_ur = RUKU_URDU_OVERRIDES[(sid, ruku_no)]
            else:
                new_ur = RUKU_URDU_OVERRIDES.get(
                    (sid, ruku_no), raw_ur.get((sid - 2, ruku_no), '')
                )
            portion['summaryUr'] = new_ur

ARABIC_LETTER_PATTERN = re.compile(r'[\u0621-\u063a\u0641-\u064a\u0671\u0679-\u06d3]')
RULE_TAG_STRIP = re.compile(r'</?rule[^>]*>')
DIACRITIC_PATTERN = re.compile(
    r'[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u08D9\u089C\u089D]'
)

TAKHFEEM_LETTERS = {'\u062E', '\u0635', '\u0636', '\u063A', '\u0637', '\u0642', '\u0638'}

NON_CONNECTING_CHARS = {
    'ا', 'أ', 'إ', 'آ', 'ٱ', 'د', 'ذ', 'ر', 'ز', 'ڑ', 'ژ', 'و', 'ؤ', 'ء',
}

OVERLAY_RULES = {
    'madda_necessary',
    'madda_obligatory_mottasel',
    'madda_obligatory_monfasel',
    'madda_permissible',
    'iqlab',
    'idgham_ghunnah',
}

HIGHER_PRIORITY_DIACRITIC_RULES = {
    'madda_necessary',
    'madda_obligatory_mottasel',
    'madda_obligatory_monfasel',
    'madda_permissible',
    'iqlab',
    'ghunnah',
    'idgham_ghunnah',
    'ikhafa',
    'ikhfa',
    'qalaqah',
}

# Validated mushaf2_0 WBW recital alignment weights
RULE_WEIGHT = {
    'madda_normal': 1.0,
    'madda_permissible': 1.8,
    'madda_obligatory_monfasel': 2.0,
    'madda_obligatory_mottasel': 2.0,
    'madda_necessary': 2.4,
    'ghunnah': 1.1,
    'idgham_ghunnah': 0.8,
    'idgham_wo_ghunnah': 0.5,
    'ikhafa': 0.5,
    'ikhfa': 0.5,
    'ikhafa_shafawi': 0.5,
    'iqlab': 0.5,
    'idgham_shafawi': 0.5,
    'qalaqah': 0.4,
}

STRUCTURAL_SILENT_RULES = {'ham_wasl', 'laam_shamsiyah', 'slnt'}

SKELETON_EQUIVALENTS = str.maketrans({
    'ي': 'ی',
    'ى': 'ی',
    'ی': 'ی',
    'ك': 'ک',
    'ک': 'ک',
    'ٱ': 'ا',
    'أ': 'ا',
    'إ': 'ا',
    'آ': 'ا',
    'ؤ': 'و',
    'ئ': 'ی',
    'ة': 'ه',
})


def is_diacritic(ch: str) -> bool:
    return bool(DIACRITIC_PATTERN.match(ch)) or unicodedata.category(ch) == 'Mn'


def is_cluster_extension(ch: str) -> bool:
    """Marks and tatweel attach to the preceding base letter cluster."""
    return ch == '\u0640' or is_diacritic(ch)


def has_base_char(text: str) -> bool:
    return any(not is_diacritic(ch) and ch.strip() != '' for ch in text)


def first_base_char(text: str) -> str:
    for ch in text:
        if not is_diacritic(ch) and ch.strip() != '':
            return ch
    return ''


def last_base_char(text: str) -> str:
    for ch in reversed(text):
        if not is_diacritic(ch) and ch.strip() != '':
            return ch
    return ''


def can_connect_left(text: str) -> bool:
    last = last_base_char(text)
    if not last:
        return False
    return last not in NON_CONNECTING_CHARS


def can_connect_right(text: str) -> bool:
    first = first_base_char(text)
    if not first or first == 'ء':
        return False
    return True


def is_laam_alif(left: str, right: str) -> bool:
    return last_base_char(left) == 'ل' and first_base_char(right) in {'ا', 'أ', 'إ', 'آ', 'ٱ'}


def normalize_rule_name(rule: str | None) -> str | None:
    if not rule:
        return None
    r = rule.strip().strip("'\"").lower()
    if not r:
        return None
    if r == 'qalqalah':
        return 'qalaqah'
    if r == 'tafkheem':
        return 'takhfeem'
    if r == 'ikhafa':
        return 'ikhfa'
    return r


class TajweedCharParser(HTMLParser):
    """Parse <rule class=...>...</rule> tags into per-character (char, rule_or_none) pairs."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.stack: list[str] = []
        self.chars: list[tuple[str, str | None]] = []
        self.all_rules: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == 'rule':
            cls = ''
            for k, v in attrs:
                if k == 'class' and v:
                    cls = v.strip().strip("'\"")
                    break
            self.stack.append(cls)
            if cls:
                self.all_rules.append(cls)

    def handle_endtag(self, tag: str) -> None:
        if tag == 'rule' and self.stack:
            self.stack.pop()

    def handle_data(self, data: str) -> None:
        if not data:
            return
        active_rule = self.stack[-1] if self.stack else None
        for ch in data:
            self.chars.append((ch, active_rule))


def extract_clusters_and_rules(tagged_text: str) -> tuple[list[tuple[str, str | None]], list[str]]:
    """Split tagged word into base-letter clusters (cluster_text, rule) preserving diacritic rules."""
    cleaned = tagged_text.replace('&zwj;', '').replace('\u200D', '').replace('&gt;', '')
    parser = TajweedCharParser()
    parser.feed(cleaned)
    parser.close()

    clusters: list[tuple[str, str | None]] = []
    for ch, raw_rule in parser.chars:
        rule = normalize_rule_name(raw_rule)
        if is_cluster_extension(ch) and clusters:
            prev_text, prev_rule = clusters[-1]
            merged_rule = prev_rule
            if rule is not None:
                if prev_rule is None or rule in HIGHER_PRIORITY_DIACRITIC_RULES:
                    merged_rule = rule
            clusters[-1] = (prev_text + ch, merged_rule)
        else:
            clusters.append((ch, rule))

    return clusters, parser.all_rules


def skeleton_chars_for_clusters(clusters: list[tuple[str, str | None]]) -> list[tuple[int, str]]:
    """Return [(cluster_idx, normalized_base_char)] for non-whitespace base letters."""
    skel: list[tuple[int, str]] = []
    for idx, (text, _) in enumerate(clusters):
        base = first_base_char(text)
        if base and base not in {'\u0640', '\u202e'}:
            skel.append((idx, base.translate(SKELETON_EQUIVALENTS)))
    return skel


def align_rules_onto_clusters(
    source_clusters: list[tuple[str, str | None]],
    target_clusters: list[tuple[str, str | None]],
    *,
    only_rules: set[str] | None = None,
    overwrite_existing: bool = False,
) -> list[tuple[str, str | None]]:
    """Map Tajweed rules from source_clusters onto target_clusters using skeleton alignment."""
    src_skel = skeleton_chars_for_clusters(source_clusters)
    tgt_skel = skeleton_chars_for_clusters(target_clusters)

    if not src_skel or not tgt_skel:
        return list(target_clusters)

    src_str = ''.join(ch for _, ch in src_skel)
    tgt_str = ''.join(ch for _, ch in tgt_skel)

    matcher = difflib.SequenceMatcher(a=src_str, b=tgt_str, autojunk=False)
    mapped_rules: list[str | None] = [r for _, r in target_clusters]

    for op, s0, s1, t0, t1 in matcher.get_opcodes():
        if op not in ('equal', 'replace'):
            continue
        if s1 == s0 or t1 == t0:
            continue
        for offset in range(t1 - t0):
            s_pos = s0 + min(offset, s1 - s0 - 1)
            src_cluster_idx = src_skel[s_pos][0]
            tgt_cluster_idx = tgt_skel[t0 + offset][0]
            src_rule = source_clusters[src_cluster_idx][1]
            if not src_rule:
                continue
            if only_rules is not None and src_rule not in only_rules:
                continue
            if overwrite_existing or mapped_rules[tgt_cluster_idx] is None:
                mapped_rules[tgt_cluster_idx] = src_rule

    # Protect Laam-Alif ligatures from splitting into two separate rules
    for i in range(len(target_clusters) - 1):
        left_txt = target_clusters[i][0]
        right_txt = target_clusters[i + 1][0]
        if is_laam_alif(left_txt, right_txt) and mapped_rules[i] != mapped_rules[i + 1]:
            if mapped_rules[i] is not None and mapped_rules[i + 1] is None:
                mapped_rules[i + 1] = mapped_rules[i]
            elif mapped_rules[i + 1] is not None and mapped_rules[i] is None:
                mapped_rules[i] = mapped_rules[i + 1]
            else:
                mapped_rules[i] = mapped_rules[i + 1]

    return [(text, mapped_rules[idx]) for idx, (text, _) in enumerate(target_clusters)]


def apply_takhfeem_fallback(clusters: list[tuple[str, str | None]]) -> list[tuple[str, str | None]]:
    """Apply heavy-letter (takhfeem) rule to untagged heavy base letters."""
    out: list[tuple[str, str | None]] = []
    for text, rule in clusters:
        if rule is None and first_base_char(text) in TAKHFEEM_LETTERS:
            out.append((text, 'takhfeem'))
        else:
            out.append((text, rule))
    return out


def clusters_to_segments(clusters: list[tuple[str, str | None]]) -> list[list[str]]:
    """Merge consecutive same-rule clusters and add ZWJ cursive join bridges."""
    merged: list[tuple[str, str | None]] = []
    for text, rule in clusters:
        if not text:
            continue
        if merged and merged[-1][1] == rule:
            merged[-1] = (merged[-1][0] + text, rule)
        else:
            merged.append((text, rule))

    if len(merged) < 2:
        return [[t, r] if r else [t] for t, r in merged]

    out: list[list[str]] = []
    for i, (text, rule) in enumerate(merged):
        span_text = text

        if i > 0:
            prev_text = merged[i - 1][0]
            if (
                not prev_text.endswith(' ')
                and not text.startswith(' ')
                and has_base_char(text)
                and can_connect_left(prev_text)
                and can_connect_right(text)
                and not is_laam_alif(prev_text, text)
                and not span_text.startswith('\u200D')
            ):
                span_text = '\u200D' + span_text

        if i < len(merged) - 1:
            next_text = merged[i + 1][0]
            if (
                not text.endswith(' ')
                and not next_text.startswith(' ')
                and has_base_char(next_text)
                and can_connect_left(text)
                and can_connect_right(next_text)
                and not is_laam_alif(text, next_text)
                and not span_text.endswith('\u200D')
            ):
                span_text = span_text + '\u200D'

        out.append([span_text, rule] if rule else [span_text])

    return out


def primary_gesture_cue(rules: list[str]) -> str | None:
    rule_set = set(rules)
    if 'iqlab' in rule_set:
        return 'iqlab'
    if rule_set & {
        'madda_necessary',
        'madda_obligatory_mottasel',
        'madda_obligatory_monfasel',
        'madda_permissible',
    }:
        return 'madd_long'
    if rule_set & {
        'ghunnah',
        'idgham_ghunnah',
        'ikhafa',
        'ikhfa',
        'ikhafa_shafawi',
        'idgham_shafawi',
    }:
        return 'ghunnah'
    if 'qalaqah' in rule_set:
        return 'qalqalah'
    if 'madda_normal' in rule_set:
        return 'madd'
    return None


def open_zipped_sqlite(zip_path: Path, tmp_dir: Path) -> sqlite3.Connection:
    with zipfile.ZipFile(zip_path) as zf:
        db_name = next(
            n for n in zf.namelist() if n.endswith('.db') or n.endswith('.sqlite')
        )
        extracted = Path(zf.extract(db_name, tmp_dir))
        return sqlite3.connect(extracted)


def clean_whitespace(text: str | None) -> str:
    if not text:
        return ''
    return ' '.join(text.replace('\xa0', ' ').split())


SUP_FOOTNOTE_RE = re.compile(r'<sup[^>]*>.*?</sup>', re.IGNORECASE | re.DOTALL)
HTML_TAG_RE = re.compile(r'<[^>]+>')
SPACE_BEFORE_PUNCT_RE = re.compile(r'\s+([,.;:!?])')
BIDI_CONTROL_RE = re.compile(r'[\u202A-\u202E\u2066-\u2069]')
DIGITS_BEFORE_DISPUTED_EOA_RE = re.compile(r'\s*[\u0660-\u0669\u06F0-\u06F9]+\s*\u08e2')
COMBINING_WAQF_CLASS = (
    r'\u0614\u0615\u0617\u06D6-\u06DC\u06E0\u08D6-\u08D8\u08DA-\u08DC\u08DE-\u08E0'
)
SPACE_BEFORE_WAQF_RE = re.compile(rf'[ \t]+(?=[{COMBINING_WAQF_CLASS}])')
SPACE_AFTER_HIGH_SEEN_RE = re.compile(r'(?<=\u06DC)[ \t]+(?=[\u064B-\u065F\u0670])')
SPACE_AFTER_WAQF_END_RE = re.compile(
    rf'(?<=[{COMBINING_WAQF_CLASS}\u08E2])[ \t]+(?=(?:</rule>)*$)'
)


def sanitize_indopak_text(text: str) -> str:
    """Strip stray bidi/digit artifacts and attach combining waqf marks to their base."""
    if not text:
        return ''
    text = BIDI_CONTROL_RE.sub('', text)
    text = DIGITS_BEFORE_DISPUTED_EOA_RE.sub(' \u08e2', text)
    text = SPACE_BEFORE_WAQF_RE.sub('', text)
    text = SPACE_AFTER_HIGH_SEEN_RE.sub('', text)
    text = SPACE_AFTER_WAQF_END_RE.sub('', text)
    return text


def clean_english_translation(raw: str | None) -> str:
    if not raw:
        return ''
    text = raw.strip()
    if len(text) >= 2 and text.startswith('"') and text.endswith('"'):
        try:
            unwrapped = json.loads(text)
            if isinstance(unwrapped, str):
                text = unwrapped
        except Exception:
            text = text[1:-1]
    text = SUP_FOOTNOTE_RE.sub('', text)
    text = HTML_TAG_RE.sub('', text)
    text = clean_whitespace(text)
    text = SPACE_BEFORE_PUNCT_RE.sub(r'\1', text)
    return text


def main() -> None:
    OUT_SURAHS.mkdir(parents=True, exist_ok=True)
    OUT_TRANS_EN.mkdir(parents=True, exist_ok=True)
    OUT_TRANS_UR.mkdir(parents=True, exist_ok=True)
    OUT_FONTS.mkdir(parents=True, exist_ok=True)

    src_font = SOURCE_ASSETS / 'all mushafs' / 'DigitalKhattQuranicV1.otf'
    dst_font = OUT_FONTS / 'DigitalKhattQuranicV1.otf'
    if src_font.exists() and not dst_font.exists():
        shutil.copy2(src_font, dst_font)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)

        chapters_db = sqlite3.connect(SOURCE_ASSETS / 'quran-metadata-surah-name.sqlite')
        qpc_tajweed_db = sqlite3.connect(SOURCE_ASSETS / 'all mushafs' / 'qpc-hafs-tajweed.db')
        dk_uthmani_db = sqlite3.connect(
            SOURCE_ASSETS / 'all mushafs' / 'uthmani1405' / 'digital-khatt-v1-tajweedi.db'
        )
        dk_indopak_db = sqlite3.connect(
            SOURCE_ASSETS / 'all mushafs' / 'indopak15_16' / 'digital-khatt-indopak-tajweedi.db'
        )
        wbw_db = sqlite3.connect(SOURCE_ASSETS / 'WBWTranslation' / 'quran_wbw.db')
        ruku_db = sqlite3.connect(SOURCE_ASSETS / 'quran-data' / 'ruku_data.db')
        roman_db = open_zipped_sqlite(
            SOURCE_ASSETS / 'Translations' / 'urdu_trans' / 'ur_TarjumaBhatwi_roman.zip',
            tmp_path / 'roman',
        )
        en_db = sqlite3.connect(
            SOURCE_ASSETS / 'Translations' / 'en_trans' / 'en-sahih-international-with-footnote-tags.db'
        )
        audio_db = open_zipped_sqlite(
            SOURCE_ASSETS / 'Recitations' / 'surah-recitation-mahmoud-khalil-al-husary-muallim.db.zip',
            tmp_path / 'audio',
        )

        chapters = chapters_db.execute(
            'SELECT id, name_simple, name_arabic, revelation_place, verses_count, bismillah_pre, translation_name '
            'FROM chapters ORDER BY id'
        ).fetchall()

        audio_urls: dict[int, str] = {
            int(row[0]): f'https://audio-cdn.tarteel.ai/quran/surah/husary/muallim/mp3/{int(row[0]):03d}.mp3'
            for row in audio_db.execute('SELECT surah_number FROM surah_list')
        }

        ayah_audio_map: dict[tuple[int, int], tuple[int, int, dict[int, tuple[int, int]]]] = {}
        for s_no, a_no, ts_from, ts_to, seg_json in audio_db.execute(
            'SELECT surah_number, ayah_number, timestamp_from, timestamp_to, segments FROM segments'
        ):
            word_timings: dict[int, tuple[int, int]] = {}
            if seg_json:
                for entry in json.loads(seg_json):
                    if len(entry) >= 3:
                        word_timings[int(entry[0])] = (
                            round(float(entry[1])),
                            round(float(entry[2])),
                        )
            ayah_audio_map[(int(s_no), int(a_no))] = (
                round(float(ts_from)),
                round(float(ts_to)),
                word_timings,
            )

        ayah_trans: dict[tuple[int, int], tuple[str, str]] = {}
        for sura, ayah, ro_text, ur_text in roman_db.execute(
            'SELECT sura, ayah, text, ur FROM translation WHERE ayah > 0'
        ):
            ayah_trans[(int(sura), int(ayah))] = (
                clean_whitespace(ro_text),
                clean_whitespace(ur_text),
            )

        ayah_en: dict[tuple[int, int], str] = {}
        for sura, ayah, en_text in en_db.execute('SELECT sura, ayah, text FROM translation'):
            ayah_en[(int(sura), int(ayah))] = clean_english_translation(en_text)

        wbw_map: dict[tuple[int, int, int], tuple[str, str, str]] = {}
        for sura, ayah, word, en, ur, ro in wbw_db.execute(
            'SELECT sura, ayah, word, en, ur, ro FROM words'
        ):
            wbw_map[(int(sura), int(ayah), int(word))] = (
                clean_whitespace(ro),
                clean_whitespace(en),
                clean_whitespace(ur),
            )

        ruku_map: dict[int, list[dict]] = {}
        for surah_no, ruku_no, start_ayah, end_ayah, desc_en, desc_ur in ruku_db.execute(
            'SELECT surah_no, ruku_no, start_ayah, end_ayah, description, ur '
            'FROM ruku ORDER BY surah_no, ruku_no'
        ):
            ruku_map.setdefault(int(surah_no), []).append(
                {
                    'rukuNo': int(ruku_no),
                    'startAyah': int(start_ayah),
                    'endAyah': int(end_ayah),
                    'summaryEn': clean_whitespace(desc_en),
                    'summaryUr': clean_whitespace(desc_ur),
                }
            )
        repair_ruku_urdu_summaries(ruku_map)

        qpc_words_by_ayah: dict[tuple[int, int], list[tuple[int, str]]] = {}
        for surah_no, ayah_no, word_no, text in qpc_tajweed_db.execute(
            'SELECT surah, ayah, word, text FROM words ORDER BY surah, ayah, word'
        ):
            qpc_words_by_ayah.setdefault((int(surah_no), int(ayah_no)), []).append(
                (int(word_no), text or '')
            )

        dk_uthmani_map: dict[tuple[int, int, int], tuple[str, str]] = {}
        for surah_no, ayah_no, word_no, plain_t, tj_t in dk_uthmani_db.execute(
            'SELECT surah, ayah, word, text, tajweed_text FROM words'
        ):
            dk_uthmani_map[(int(surah_no), int(ayah_no), int(word_no))] = (
                plain_t or '',
                tj_t or plain_t or '',
            )

        dk_indopak_map: dict[tuple[int, int, int], tuple[str, str]] = {}
        for surah_no, ayah_no, word_no, plain_t, tj_t in dk_indopak_db.execute(
            'SELECT surah, ayah, word, text, tajweed_text FROM words'
        ):
            dk_indopak_map[(int(surah_no), int(ayah_no), int(word_no))] = (
                plain_t or '',
                tj_t or plain_t or '',
            )

        surah_index: list[dict] = []
        total_ayahs = 0
        empty_ro_count = 0
        empty_en_count = 0
        iqlab_word_count = 0
        missing_dk_uthmani = 0
        missing_dk_indopak = 0
        leading_mn_errors = 0

        for cid, name_simple, name_arabic, rev_place, verses_count, bismillah_pre, trans_name in chapters:
            surah_id = int(cid)
            portions = ruku_map.get(surah_id, [])
            if not portions:
                portions = [
                    {
                        'rukuNo': 1,
                        'startAyah': 1,
                        'endAyah': int(verses_count),
                        'summaryEn': f'Complete Surah {name_simple}.',
                        'summaryUr': '',
                    }
                ]

            ayahs_out: list[dict] = []
            en_pack: dict[str, str] = {}
            ur_pack: dict[str, str] = {}
            for ayah_no in range(1, int(verses_count) + 1):
                total_ayahs += 1
                ro_text, ur_text = ayah_trans.get((surah_id, ayah_no), ('', ''))
                ro_text = AYAH_ROMAN_OVERRIDES.get((surah_id, ayah_no), ro_text)
                en_text = ayah_en.get((surah_id, ayah_no), '')
                if not ro_text:
                    empty_ro_count += 1
                if not en_text:
                    empty_en_count += 1
                en_pack[str(ayah_no)] = en_text
                ur_pack[str(ayah_no)] = ur_text

                ts_from, ts_to, word_timings = ayah_audio_map.get(
                    (surah_id, ayah_no), (0, 0, {})
                )

                raw_words = qpc_words_by_ayah.get((surah_id, ayah_no), [])
                spoken_entries: list[dict] = []

                for word_no, qpc_raw_text in raw_words:
                    qpc_clusters, qpc_rules_raw = extract_clusters_and_rules(qpc_raw_text)
                    # Fallback: ensure Madd Lazim (maddah U+0653 followed by shaddah/sukoon) is tagged
                    for ci, (ctext, crule) in enumerate(qpc_clusters):
                        if crule is None and '\u0653' in ctext:
                            nxt_text = qpc_clusters[ci + 1][0] if ci + 1 < len(qpc_clusters) else ''
                            nxt2_text = (
                                qpc_clusters[ci + 2][0]
                                if ci + 2 < len(qpc_clusters) and first_base_char(nxt_text) == 'ل'
                                else ''
                            )
                            if any(m in nxt_text or m in nxt2_text for m in ('\u0651', '\u0652', '\u06e1')):
                                qpc_clusters[ci] = (ctext, 'madda_necessary')
                                if 'madda_necessary' not in qpc_rules_raw:
                                    qpc_rules_raw.append('madda_necessary')
                    qpc_plain = RULE_TAG_STRIP.sub('', qpc_raw_text)
                    letters = len(ARABIC_LETTER_PATTERN.findall(qpc_plain))
                    if letters == 0:
                        continue

                    # 1) Digital Khatt Uthmani: start with plain Digital Khatt text, align QPC rules + takhfeem
                    dk_u_entry = dk_uthmani_map.get((surah_id, ayah_no, word_no))
                    if dk_u_entry is None:
                        missing_dk_uthmani += 1
                        u_plain = qpc_plain
                        u_clusters = apply_takhfeem_fallback(qpc_clusters)
                    else:
                        u_plain_raw, _ = dk_u_entry
                        u_plain = u_plain_raw or qpc_plain
                        u_plain_clusters, _ = extract_clusters_and_rules(u_plain)
                        u_aligned = align_rules_onto_clusters(
                            qpc_clusters, u_plain_clusters, overwrite_existing=True
                        )
                        u_clusters = apply_takhfeem_fallback(u_aligned)
                    u_segs = clusters_to_segments(u_clusters)

                    # 2) Digital Khatt IndoPak: preserve native IndoPak tags + overlay QPC Madd/Iqlab/Idgham + takhfeem
                    dk_i_entry = dk_indopak_map.get((surah_id, ayah_no, word_no))
                    if dk_i_entry is None:
                        missing_dk_indopak += 1
                        i_plain = u_plain
                        i_segs = u_segs
                    else:
                        i_plain_raw, i_tj_raw = dk_i_entry
                        i_plain_clean = sanitize_indopak_text(i_plain_raw)
                        i_tj_clean = sanitize_indopak_text(i_tj_raw)
                        i_plain = i_plain_clean or RULE_TAG_STRIP.sub('', i_tj_clean)
                        i_native_clusters, _ = extract_clusters_and_rules(i_tj_clean)
                        i_aligned = align_rules_onto_clusters(
                            qpc_clusters,
                            i_native_clusters,
                            only_rules=OVERLAY_RULES,
                            overwrite_existing=False,
                        )
                        i_clusters = apply_takhfeem_fallback(i_aligned)
                        i_segs = clusters_to_segments(i_clusters)

                    for seg_list in (u_segs, i_segs):
                        for seg in seg_list:
                            if seg[0] and unicodedata.category(seg[0][0]) == 'Mn':
                                leading_mn_errors += 1

                    tajweed_weight = sum(RULE_WEIGHT.get(rule, 0.25) for rule in qpc_rules_raw)
                    weight = round(max(1.0, letters + tajweed_weight), 2)

                    sig_rules: list[str] = []
                    for r in qpc_rules_raw:
                        norm_r = normalize_rule_name(r) or r
                        if norm_r not in STRUCTURAL_SILENT_RULES and norm_r not in sig_rules:
                            sig_rules.append(norm_r)

                    cue = primary_gesture_cue(qpc_rules_raw)
                    if cue == 'iqlab':
                        iqlab_word_count += 1

                    wbw_ro, wbw_en, _ = wbw_map.get((surah_id, ayah_no, word_no), ('', '', ''))
                    wbw_ro = WBW_ROMAN_OVERRIDES.get((surah_id, ayah_no, word_no), wbw_ro)
                    start_ms, end_ms = word_timings.get(word_no, (-1, -1))

                    spoken_entries.append(
                        {
                            'i': word_no,
                            't': u_plain,
                            's': u_segs,
                            'ti': i_plain,
                            'si': i_segs,
                            'r': sig_rules,
                            'w': weight,
                            'g': cue,
                            'ro': wbw_ro,
                            'en': wbw_en,
                            'a0': start_ms,
                            'a1': end_ms,
                        }
                    )

                if ts_to > ts_from and any(w['a0'] < 0 for w in spoken_entries):
                    total_w = sum(w['w'] for w in spoken_entries) or 1.0
                    acc_w = 0.0
                    dur = ts_to - ts_from
                    for idx, w in enumerate(spoken_entries):
                        if w['a0'] < 0:
                            s_ms = ts_from + round(dur * acc_w / total_w)
                            e_ms = (
                                ts_to
                                if idx == len(spoken_entries) - 1
                                else ts_from + round(dur * (acc_w + w['w']) / total_w)
                            )
                            w['a0'] = s_ms
                            w['a1'] = max(s_ms, e_ms)
                        acc_w += w['w']

                # Skip leading Muallim pause on ayah playback so voice starts immediately
                ayah_start = ts_from
                ayah_end = ts_to
                if spoken_entries and spoken_entries[0]['a0'] >= 0:
                    if spoken_entries[0]['a0'] > ayah_start:
                        ayah_start = spoken_entries[0]['a0']
                if spoken_entries and spoken_entries[-1]['a1'] >= 0:
                    ayah_end = max(ayah_end, spoken_entries[-1]['a1'])

                ayahs_out.append(
                    {
                        'n': ayah_no,
                        'ro': ro_text,
                        'a0': ayah_start,
                        'a1': ayah_end,
                        'w': spoken_entries,
                    }
                )

            is_featured = surah_id in FEATURED_SURAHS
            surah_meta = {
                'id': surah_id,
                'nameSimple': name_simple,
                'nameArabic': SURAH_NAME_ARABIC_OVERRIDES.get(surah_id, name_arabic),
                'translationName': trans_name,
                'revelationPlace': rev_place,
                'versesCount': int(verses_count),
                'bismillahPre': bool(bismillah_pre),
                'portionsCount': len(portions),
                'featured': is_featured,
            }
            surah_index.append(surah_meta)

            surah_payload = {
                **surah_meta,
                'audioUrl': audio_urls.get(surah_id, ''),
                'portions': portions,
                'ayahs': ayahs_out,
            }
            (OUT_SURAHS / f'{surah_id}.json').write_text(
                json.dumps(surah_payload, ensure_ascii=False, separators=(',', ':')),
                encoding='utf-8',
            )
            (OUT_TRANS_EN / f'{surah_id}.json').write_text(
                json.dumps(en_pack, ensure_ascii=False, separators=(',', ':')),
                encoding='utf-8',
            )
            (OUT_TRANS_UR / f'{surah_id}.json').write_text(
                json.dumps(ur_pack, ensure_ascii=False, separators=(',', ':')),
                encoding='utf-8',
            )

        (OUT_DATA / 'surahs.json').write_text(
            json.dumps(surah_index, ensure_ascii=False, separators=(',', ':')),
            encoding='utf-8',
        )

        for conn in (
            chapters_db,
            qpc_tajweed_db,
            dk_uthmani_db,
            dk_indopak_db,
            wbw_db,
            ruku_db,
            roman_db,
            en_db,
            audio_db,
        ):
            conn.close()

    print(
        f'Generated {len(surah_index)} Surahs, {total_ayahs} ayahs, '
        f'{empty_ro_count} empty Roman Urdu, {empty_en_count} empty Sahih Intl, '
        f'{iqlab_word_count} iqlab words, '
        f'missing_u={missing_dk_uthmani}, missing_i={missing_dk_indopak}, '
        f'leading_mn_errors={leading_mn_errors}.'
    )


if __name__ == '__main__':
    main()
