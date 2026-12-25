#!/usr/bin/env python3
"""Сводка замера: python3 scripts/dev/balance-sum.py файл.json ... (файлы simulate.ts --dump; вместе - один замер)."""
import json, sys, math
from collections import defaultdict
runs = []
for k, f in enumerate(sys.argv[1:]):
    for r in json.load(open(f)): r['profile'] += k * 100000; runs.append(r)
n = len(runs); mean = lambda x: sum(x) / len(x) if x else float('nan')
def p(a, b): return f'{100*a/b:.1f}% ±{196*math.sqrt(max(a*(b-a),1)/b)/b:.1f}' if b else '-'
reach = sum(r['lich'] > 0 for r in runs); beat = sum(r['lich'] == 2 for r in runs); won = sum(r['won'] for r in runs)
print(f'забегов {n} | до Лича дошли {p(reach,n)} | побед над Личом {p(beat,n)} | из дошедших {p(beat,reach)} | Шимелл {p(won,n)} | подземелье из победивших Лича {p(won,beat)} | закалок {mean([r["temper"] for r in runs]):.1f} | спасал фонарь {p(sum(r["saved"] for r in runs),n)}')
bl, be = defaultdict(list), defaultdict(list)
for r in runs:
    for b in r['battles']: bl[b['layer']].append(b); be[b['enemy']].append(b)
def row(k, bs):
    w = [b for b in bs if b['won']]
    print(f'{k:>14} боев {len(bs):5} | ходов {mean([b["turns"] for b in bs]):5.1f} (в проигранных {mean([b["turns"] for b in bs if not b["won"]]):4.1f}) | потеря HP {mean([b["heroDmg"] for b in w]):5.1f} | HP до боя {mean([b["hpBefore"] for b in bs]):5.1f} | поражений {100*(len(bs)-len(w))/len(bs):5.1f}% | с 1 хода {100*sum(b["oneShotKill"] for b in bs)/len(bs):4.1f}%')
print('-- по слоям')
for k in sorted(bl): row(k, bl[k])
print('-- по врагам')
for k in sorted(be, key=lambda k: mean([b['layer'] for b in be[k]])): row(k, be[k])
prof = defaultdict(list)
for r in runs: prof[r['profile']].append(r)
if len(prof) > len(sys.argv) - 1:
    top = max(r['run'] for r in runs)
    for name, ok in (('Лич', lambda r: r['lich'] == 2), ('Шимелл', lambda r: r['won'])):
        at = sorted(min([r['run'] for r in rs if ok(r)] or [999]) for rs in prof.values()); m = len(at)
        got = [a for a in at if a < 999]
        print(f'первая победа, {name}: игроков {m}, медиана {at[m//2]}, четверти {at[m//4]}-{at[3*m//4]}, среднее не меньше {mean([min(a, top) for a in at]):.1f}, не победили за {top}: {m-len(got)}')
