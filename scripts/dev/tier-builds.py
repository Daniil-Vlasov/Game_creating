#!/usr/bin/env python3
"""Финал для тир-листа сборок: python3 scripts/dev/tier-builds.py bundle.mjs папка [сборок=30] [забегов=60] [ядер=3]
Берет все забеги r*.json из папки (scripts/dev/best-builds.py), выбирает непохожие сильные пятерки (общих артефактов не больше двух,
один артефакт не чаще чем в шести сборках), добавляет сборки по замыслу из themed-builds.json, чтобы сыграл каждый артефакт, и доигрывает каждую поровну. Итог - папка/final.json."""
import json, sys, glob, subprocess, collections
import numpy as np
SIM, OUT = sys.argv[1:3]; NB, NR, CORES = [int(sys.argv[i]) if len(sys.argv) > i else d for i, d in ((3, 30), (4, 60), (5, 3))]
R = [r for f in glob.glob(f'{OUT}/r*.json') for r in json.load(open(f))]
T = collections.defaultdict(list)
fit = lambda r: sum(b['won'] for b in r['battles']) + 6 * r['won']
for r in R: T[tuple(sorted(r['forced']))].append(r)
mean = float(np.mean([fit(r) for r in R])); score = {k: (sum(map(fit, v)) + 4 * mean) / (len(v) + 4) for k, v in T.items() if len(v) >= 8}
pick, used = [], collections.Counter()
for k in sorted(score, key=lambda k: -score[k]):
    if len(pick) == NB: break
    if all(len(set(k) & set(p)) <= 2 for p in pick) and all(used[s] < 6 for s in k): pick.append(k); used.update(k)
order = {tuple(sorted(r['forced'])): r['forced'] for r in R}; sets = [order[k] for k in pick]; jobs = []; theme = {}
for name, ids in json.load(open('scripts/dev/themed-builds.json')): k = tuple(sorted(ids)); theme[k] = name; order[k] = ids; sets.append(ids)
print('сборок', len(sets), 'из поиска', len(pick), flush=True)
for c in range(CORES):
    part = sets[c::CORES]; f = f'{OUT}/fs-{c}.json'; o = f'{OUT}/f-{c}.json'; json.dump(part, open(f, 'w'))
    jobs.append((o, subprocess.Popen(['nice', 'node', SIM, '--runs', str(len(part) * NR), '--policy', 'smart', '--sets', f, '--seed', str(900 + c), '--dump', o, '--brief'], stdout=subprocess.DEVNULL)))
F = collections.defaultdict(list)
for o, j in jobs:
    assert j.wait() == 0
    for r in json.load(open(o)): F[tuple(sorted(r['forced']))].append(r)
res = []
for k, v in F.items():
    n = len(v); lich = sum(r['lich'] == 2 for r in v) / n; king = sum(r['won'] for r in v) / n
    turns = lambda e: [b['turns'] for r in v for b in r['battles'] if b['enemy'] == e and b['won']]
    res.append({'theme': theme.get(k), 'ids': order[k], 'n': n, 'lich': lich, 'king': king, 'fights': sum(sum(b['won'] for b in r['battles']) for r in v) / n, 'tLich': float(np.median(turns('lich'))) if turns('lich') else None, 'tKing': float(np.median(turns('snuffer'))) if turns('snuffer') else None})
json.dump(sorted(res, key=lambda o: (-o['king'], -o['lich'])), open(f'{OUT}/final.json', 'w'), ensure_ascii=False); print('финал готов', len(res))
