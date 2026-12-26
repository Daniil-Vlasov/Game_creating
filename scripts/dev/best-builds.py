#!/usr/bin/env python3
"""Лучшие сборки из пяти артефактов: python3 scripts/dev/best-builds.py bundle.mjs папка [ядер=3]
1) тысячи забегов со случайными пятерками, каждый артефакт поровну; 2) из сильных и сочетающихся собираются новые пятерки, лучшие меняются
по одному-два артефакта; 3) финалисты играют много раз. Итог - папка/builds.json и файлы забегов r*.json (их читает tier-list.py)."""
import json, sys, os, random, subprocess, collections, math
import numpy as np
SIM, OUT, CORES = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 3
os.makedirs(OUT, exist_ok=True); random.seed(7)
ids = [s['id'] for s in json.load(open('src/data/spells.json'))['spells']]; ix = {s: i for i, s in enumerate(ids)}
RUNS = []; stage = [0]
def play(sets, times):
    stage[0] += 1; jobs = []; per = [sets[i::CORES] for i in range(CORES)]
    for c, part in enumerate(per):
        f = f'{OUT}/s{stage[0]}-{c}.json'; r = f'{OUT}/r{stage[0]}-{c}.json'; json.dump(part, open(f, 'w'))
        jobs.append((r, subprocess.Popen(['nice', 'node', SIM, '--runs', str(len(part) * times), '--policy', 'smart', '--sets', f, '--seed', str(stage[0] * 10 + c), '--dump', r, '--brief'], stdout=subprocess.DEVNULL)))
    for r, j in jobs: assert j.wait() == 0; RUNS.extend(json.load(open(r)))
    print('этап', stage[0], 'забегов всего', len(RUNS), flush=True)
def fit(r): return sum(b['won'] for b in r['battles']) + 6 * r['won']
def model():
    n, m = len(RUNS), len(ids); X = np.zeros((n, m)); y = np.array([fit(r) for r in RUNS], float)
    for i, r in enumerate(RUNS): X[i, [ix[s] for s in r['forced']]] = 1
    b = np.linalg.solve(X.T @ X + 8 * np.eye(m), X.T @ (y - y.mean())); res = y - y.mean() - X @ b
    P = collections.defaultdict(list)
    for i, r in enumerate(RUNS):
        f = sorted(r['forced'])
        for a in range(5):
            for c in range(a): P[(f[c], f[a])].append(res[i])
    return b, {k: sum(v) / (len(v) + 12) for k, v in P.items()}
def grow(b, P, must=None):
    s = [must] if must else []; nz = np.random.normal(0, 1.1, len(ids))
    while len(s) < 5:
        best = max((x for x in ids if x not in s), key=lambda x: b[ix[x]] + nz[ix[x]] + 1.6 * sum(P.get(tuple(sorted((x, q))), 0) for q in s)); s.append(best)
    random.shuffle(s); return s
def table():
    T = collections.defaultdict(list)
    for r in RUNS: T[tuple(sorted(r['forced']))].append(r)
    return T
np.random.seed(5)
deal = []
for _ in range(150):
    d = ids[:]; random.shuffle(d); deal += [d[i:i + 5] for i in range(0, len(d) - len(d) % 5, 5)]
play(deal, 1)
b, P = model(); play([grow(b, P, m) for m in ids for _ in range(2)], 9)
for _ in range(2):
    b, P = model(); T = table(); prior = lambda k: float(np.mean([fit(r) for r in RUNS])) + sum(b[ix[s]] for s in k)
    rank = sorted((k for k in T if len(T[k]) > 3), key=lambda k: -(sum(map(fit, T[k])) + 6 * prior(k)) / (len(T[k]) + 6))[:36]
    kids = []
    for k in rank:
        for _ in range(4):
            c = list(k); random.shuffle(c)
            for _ in range(random.choice([1, 1, 2])): c.pop()
            while len(c) < 5: c += [x for x in grow(b, P, None) if x not in c][:1]
            kids.append(c)
    play(kids + [random.sample(list(k), 5) for k in rank], 9)
def top(n, least): T = table(); return sorted((k for k in T if len(T[k]) >= least), key=lambda k: -sum(map(fit, T[k])) / len(T[k]))[:n]
play([list(k) for k in top(45, 9)], 36)
n0 = len(RUNS); play([list(k) for k in top(15, 30)], 120)
F = collections.defaultdict(list)
for r in RUNS[n0:]: F[tuple(sorted(r['forced']))].append(r)
out = [{'ids': k, 'n': len(v), 'king': sum(r['won'] for r in v) / len(v), 'lich': sum(r['lich'] == 2 for r in v) / len(v), 'fights': sum(map(lambda r: sum(b['won'] for b in r['battles']), v)) / len(v)} for k, v in F.items()]
json.dump(sorted(out, key=lambda o: -o['king']), open(f'{OUT}/builds.json', 'w')); print('готово', len(RUNS))
