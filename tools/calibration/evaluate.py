"""Gerbang kalibrasi PRD bagian 4 untuk Hop 1 (Wi-Fi) dan Hop 2 (SiK).

Hanya membaca salinan log riset (SQLite, mode=ro, immutable). Koordinat tidak pernah dibaca ke keluaran:
yang diambil hanya jarak yang sudah dihitung perangkat. Sesi ditulis anonim (S01, S02, ...).

    python -I tools/calibration/evaluate.py <dashboard.sqlite3> tools/calibration/report.json

Tanpa dependensi. Regresi satu peubah dan penyesuaian logistik ditulis langsung.
"""
import json
import math
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BINS = [(0, 10), (10, 25), (25, 50), (50, 100), (100, 1e9)]
MIN_HDOP = 5.0
VERSION = 'sik-gate-v1'


def baseline():
    """Koefisien dibaca dari profil runtime agar tidak ada tabel kedua."""
    text = (ROOT / 'content/sik-synthetic-v1.ts').read_text(encoding='utf-8')
    value = lambda key: float(re.search(rf'\b{key}: (-?[\d.]+)', text)[1])
    return {k: value(k) for k in ('p0Dbm', 'pathLossExponent', 'noiseDbm', 'snr50Db', 'transitionDb')}


def load(db):
    out, dropped, sessions = [], defaultdict(int), {}
    names = [r[0] for r in db.execute('select id from sessions order by captured_at, id')]
    sessions = {s: f'S{i + 1:02d}' for i, s in enumerate(names)}
    seen = set()
    for s, raw in db.execute("select session_id, data from records where record_type = 'uav_ack' order by id"):
        o = json.loads(raw)
        key = (s, o.get('uav_boot_id'), o.get('ack_seq'))
        if key in seen:
            dropped['ack duplikat'] += 1
            continue
        seen.add(key)
        d, rssi = o.get('distance_3d_m'), o.get('sik_rssi_dbm')
        if not d:
            dropped['tanpa jarak 3D'] += 1
        elif not o.get('sik_rssi_valid') or rssi is None:
            dropped['RSSI tidak sah'] += 1
        elif (o.get('hdop') or 99) > MIN_HDOP:
            dropped['HDOP tidak memadai'] += 1
        else:
            out.append({'s': sessions[s], 'boot': o.get('uav_boot_id'), 'd': max(1.0, d), 'rssi': rssi, 'noise': o.get('sik_noise_dbm'),
                        'uniq': o.get('unique_rx'), 'exp': o.get('expected_rx_window')})
    return out, dict(dropped), sessions


def fit_path(rows):
    xs = [-10 * math.log10(r['d']) for r in rows]
    ys = [r['rssi'] for r in rows]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    sxx = sum((x - mx) ** 2 for x in xs)
    n = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx if sxx else 0.0
    return {'p0Dbm': my - n * mx, 'pathLossExponent': n}


rssi_at = lambda p, d: p['p0Dbm'] - 10 * p['pathLossExponent'] * math.log10(d)
mean = lambda v: sum(v) / len(v)
mae = lambda p, rows: mean([abs(rssi_at(p, r['d']) - r['rssi']) for r in rows])


def pdr(p, r):
    z = (rssi_at(p, r['d']) - p['noiseDbm'] - p['snr50Db']) / p['transitionDb']
    return 1 / (1 + math.exp(-max(-60, min(60, z))))


def fit_pdr(path, rows):
    """Pencarian kisi likelihood binomial atas snr50 dan lebar transisi."""
    best = None
    for s50 in range(0, 81, 2):
        for w in (1, 2, 3, 5, 8, 12, 20):
            p = {**path, 'snr50Db': s50, 'transitionDb': w}
            ll = 0.0
            for r in rows:
                q = min(1 - 1e-9, max(1e-9, pdr(p, r)))
                ll += r['uniq'] * math.log(q) + (r['exp'] - r['uniq']) * math.log(1 - q)
            if best is None or ll > best[0]:
                best = (ll, p)
    return best[1]


def pdr_error(p, rows):
    total, err, bins = 0, 0.0, []
    for lo, hi in BINS:
        b = [r for r in rows if lo <= r['d'] < hi]
        exp = sum(r['exp'] for r in b)
        if not exp:
            continue
        seen = 100 * sum(r['uniq'] for r in b) / exp
        want = 100 * sum(pdr(p, r) * r['exp'] for r in b) / exp
        bins.append({'fromM': lo, 'toM': None if hi > 1e8 else hi, 'packets': exp, 'observedPct': round(seen, 1), 'modelPct': round(want, 1)})
        total += exp
        err += abs(seen - want) * exp
    return (err / total if total else None), bins


def windows(rows):
    """Penghitung ACK bersifat kumulatif. Pakai selisih antar-ACK pada boot dan sesi yang sama agar paket tidak dihitung ganda."""
    last, out = {}, []
    for r in rows:
        k = (r['s'], r['boot'])
        prev = last.get(k)
        last[k] = r
        if r['exp'] is None or r['uniq'] is None or prev is None:
            continue
        exp, uniq = r['exp'] - prev['exp'], r['uniq'] - prev['uniq']
        if exp > 0 and 0 <= uniq <= exp:
            out.append({**r, 'exp': exp, 'uniq': uniq})
    return out


def main(source, target):
    db = sqlite3.connect(f'file:{Path(source).as_posix()}?mode=ro&immutable=1', uri=True)
    rows, dropped, names = load(db)
    base = baseline()
    per = defaultdict(list)
    for r in rows:
        per[r['s']].append(r)
    # Validasi silang per sesi: setiap sesi diuji oleh model yang tidak pernah melihatnya.
    folds = []
    for s, test in sorted(per.items()):
        train = [r for r in rows if r['s'] != s]
        noise = [r['noise'] for r in train if r['noise'] is not None]
        path = {**fit_path(train), 'noiseDbm': mean(noise)}
        model = fit_pdr(path, windows(train))
        tw = windows(test)
        e_model, b_model = pdr_error(model, tw)
        e_base, b_base = pdr_error(base, tw)
        folds.append({'session': s, 'samples': len(test), 'packets': sum(r['exp'] for r in tw),
                      'distanceM': [round(min(r['d'] for r in test), 1), round(max(r['d'] for r in test), 1)],
                      'fit': {k: round(v, 2) for k, v in model.items()},
                      'maeDb': {'baseline': round(mae(base, test), 1), 'candidate': round(mae(model, test), 1)},
                      'pdrErrorPp': {'baseline': None if e_base is None else round(e_base, 1), 'candidate': None if e_model is None else round(e_model, 1)},
                      'bins': {'baseline': b_base, 'candidate': b_model}})
    n = sum(f['samples'] for f in folds)
    packets = sum(f['packets'] for f in folds)
    weighted = lambda key, which, w: sum(f[key][which] * f[w] for f in folds if f[key][which] is not None) / max(1, sum(f[w] for f in folds if f[key][which] is not None))
    agg = {'maeDb': {w: round(weighted('maeDb', w, 'samples'), 2) for w in ('baseline', 'candidate')},
           'pdrErrorPp': {w: round(weighted('pdrErrorPp', w, 'packets'), 2) for w in ('baseline', 'candidate')}}
    full = {**fit_path(rows), 'noiseDbm': mean([r['noise'] for r in rows if r['noise'] is not None])}
    better = [agg[k]['candidate'] < agg[k]['baseline'] for k in agg]
    worse = [agg[k]['candidate'] > agg[k]['baseline'] for k in agg]
    wifi = [json.loads(d) for (d,) in db.execute("select data from records where record_type = 'udp_rx'")]
    keys = {k for o in wifi for k in o} | {k for o in wifi if isinstance(o.get('gnss'), dict) for k in o['gnss']}
    report = {
        'version': VERSION, 'source': 'dashboard.sqlite3 (riset, baca saja)', 'researchRevision': '022a0f3',
        'wifi': {'samples': len(wifi), 'withDistance': sum(1 for o in wifi if 'distance_m' in o or 'distance_2d_m' in o),
                 'nodePositionLogged': any('latitude' in k or 'distance' in k for k in keys),
                 'decision': 'SYNTHETIC', 'reason': 'Log tidak memuat posisi node atau jarak, sehingga rugi lintasan tidak dapat diestimasi.'},
        'sik': {'samples': n, 'packets': packets, 'sessions': len(folds), 'dropped': dropped,
                'distanceM': [round(min(r['d'] for r in rows), 1), round(max(r['d'] for r in rows), 1)],
                'baseline': base, 'candidateAll': {k: round(v, 2) for k, v in full.items()}, 'aggregate': agg,
                'numericGate': not any(worse) and any(better), 'folds': folds},
    }
    Path(target).write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(json.dumps({'wifi': report['wifi'], 'sik': {k: v for k, v in report['sik'].items() if k != 'folds'}}, indent=1))
    for f in folds:
        print(f['session'], f['samples'], f['packets'], f['distanceM'], f['fit'], f['maeDb'], f['pdrErrorPp'])


if __name__ == '__main__':
    main(*sys.argv[1:3])
