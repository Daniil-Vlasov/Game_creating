#!/usr/bin/env python3
"""Тир-лист артефактов: python3 scripts/dev/tier-list.py файл.json ... (файлы simulate.ts --tier 3 --dump).
Сила - регрессия на закрепленные артефакты: сколько выигранных боев и процентов побед над Личом добавляет каждый сам,
при прочих равных. Погрешность - по той же регрессии. Синергии - пары, где вместе вышло больше суммы."""
import json, sys, collections
import numpy as np
S = json.load(open('src/data/spells.json'))['spells']; ids = [s['id'] for s in S]; ix = {s: i for i, s in enumerate(ids)}
R = [r for f in sys.argv[1:] for r in json.load(open(f))]
n, m = len(R), len(ids)
X = np.zeros((n, m)); y = np.zeros((n, 4))
for i, r in enumerate(R):
    for s in r['forced']: X[i, ix[s]] = 1
    y[i] = [sum(b['won'] for b in r['battles']), r['lich'] == 2, r.get('king', r['won']), r['won']]
C = X - X.mean(0); inv = np.linalg.pinv(C.T @ C, rcond=1e-9)  # в каждом забеге ровно три: сумма столбцов постоянна, сила - против среднего
Y = y - y.mean(0); beta = inv @ C.T @ Y; res = Y - C @ beta
se = np.sqrt(np.outer(np.diag(inv), (res ** 2).sum(0) / (n - m)))
beta -= beta.mean(0)
z = beta[:, 0] / se[:, 0]
sd = np.sqrt(max(1e-9, beta[:, 0].var() - (se[:, 0] ** 2).mean()))
shr = beta[:, 0] * sd ** 2 / (sd ** 2 + se[:, 0] ** 2)  # стянуто к среднему: редкие удачи не считаем силой
def tier(v): return 'S' if v > 1.5 * sd else 'A' if v > .6 * sd else 'B' if v > -.4 * sd else 'C' if v > -1.1 * sd else 'D'
print(f'Забегов {n}, на артефакт около {int(X.sum(0).mean())}. В среднем выиграно боев {y[:,0].mean():.2f}, Лич {100*y[:,1].mean():.1f} %, Шимелл {100*y[:,2].mean():.1f} %, Дор {100*y[:,3].mean():.1f} %. Разброс силы {sd:.2f} боя, погрешность одного {se[:,0].mean():.2f}.')
print('\n| Тир | Артефакт | id | Редкость | Бои | ± | Лич, п.п. | Шимелл, п.п. | Дор, п.п. |\n|---|---|---|---|---|---|---|---|---|')
for i in np.argsort(-shr):
    s = S[i]; print(f'| {tier(shr[i])} | {s["name"]} | {ids[i]} | {s["rarity"]}{" (низ)" if s.get("where") else ""} | {beta[i,0]:+.2f} | {se[i,0]*1.96:.2f} | {100*beta[i,1]:+.0f} | {100*beta[i,2]:+.0f} | {100*beta[i,3]:+.0f} |')
by = collections.defaultdict(list)
for i, s in enumerate(S): by[s['rarity']].append(shr[i])
print('\nПо редкости (среднее, от худшего до лучшего):'); 
for k, v in by.items(): print(f'- {k}: {np.mean(v):+.2f} ({min(v):+.2f} ... {max(v):+.2f})')
