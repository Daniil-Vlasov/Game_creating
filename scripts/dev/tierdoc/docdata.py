import json,glob,sys,collections
import numpy as np
sys.dont_write_bytecode=True; sys.path.insert(0,'scripts/dev/tierdoc'); import desc
src=sys.argv[1]
S=json.load(open('src/data/spells.json')); R=S['rarities']; S=S['spells']; I={s['id']:s for s in S}; start=set(json.load(open('src/data/unlocks.json'))['start'])
B=json.load(open(src)); out=[]
for b in B:
    key=' '.join(b['ids'])
    if b['theme']: name,(a,c,d)=b['theme'],desc.T[b['theme']]
    else: name,a,c,d=desc.F[key]
    out.append({**b,'name':name,'power':a,'play':c,'weak':d,'arts':[{'id':i,'name':I[i]['name'],'rar':R[I[i]['rarity']]['name'],'deep':bool(I[i].get('where'))} for i in b['ids']],'start':all(i in start for i in b['ids']),'cheap':all(I[i]['rarity'] in('common','uncommon') for i in b['ids']),'deep':any(I[i].get('where') for i in b['ids'])})
out.sort(key=lambda b:-(b['king']+b['lich']+2*b['dor']))
def tier(b):
    k=b['king']; l=b['lich']; d=b['dor']
    return 'S' if d>=.8 else 'A' if d>=.5 else 'B' if k>=.45 else 'C' if l>=.3 else 'D'
for b in out: b['tier']=tier(b)
out.sort(key=lambda b:('SABCD'.index(b['tier']),-b['dor'],-b['king'],-b['lich'],(b['tLich'] or 99)+(b['tKing'] or 99)))
for b in out:
    for k in ('tLich','tKing','tDor'):
        if b.get(k): b[k]=round(b[k])
# сила каждого артефакта: случайные пятерки первого этапа, поровну
runs=[r for f in glob.glob((sys.argv[2] if len(sys.argv)>2 else '.sim/bb/r1-*.json')) for r in json.load(open(f))]; ids=[s['id'] for s in S]; ix={s:i for i,s in enumerate(ids)}
n,m=len(runs),len(ids); X=np.zeros((n,m)); y=np.array([sum(b['won'] for b in r['battles']) for r in runs],float)
for i,r in enumerate(runs): X[i,[ix[s] for s in r['forced']]]=1
C=X-X.mean(0); inv=np.linalg.pinv(C.T@C,rcond=1e-9); beta=inv@C.T@(y-y.mean()); res=y-y.mean()-C@beta; se=np.sqrt(np.diag(inv)*(res**2).sum()/(n-m)); beta-=beta.mean(); sd=np.sqrt(beta.var()-(se**2).mean())
arts=[]
for i,s in enumerate(S):
    v=beta[i]; has=[r for r in runs if s['id'] in r['forced']]; best=next((b for b in out if s['id'] in b['ids']),None)
    arts.append({'id':s['id'],'name':s['name'],'rar':R[s['rarity']]['name'],'deep':bool(s.get('where')),'full':s['full'],'v':v,'lich':sum(r['lich']==2 for r in has)/len(has),'king':sum(r['king'] for r in has)/len(has),'dor':sum(r['won'] for r in has)/len(has),'best':best and best['name'],'tier':'S' if v>1.5*sd else 'A' if v>.6*sd else 'B' if v>-.4*sd else 'C' if v>-1.1*sd else 'D'})
arts.sort(key=lambda a:-a['v'])
assert all(a['best'] for a in arts)
cat=[{'tier':b['tier'],'name':b['name'],'ids':b['ids'],'lich':round(100*b['lich']),'king':round(100*b['king']),'dor':round(100*b['dor']),'power':b['power'],'play':b['play'],'weak':b['weak']} for b in out if b['tier'] in 'SABC']
open('src/data/builds.json','w').write('[\n  '+',\n  '.join(json.dumps(b,ensure_ascii=False) for b in cat)+'\n]\n')
json.dump({'builds':out,'arts':arts,'avg':{'lich':sum(r['lich']==2 for r in runs)/n,'king':sum(r['king'] for r in runs)/n,'dor':sum(r['won'] for r in runs)/n,'n':n}},open('.sim/doc.json','w'),ensure_ascii=False)
for b in out: print(b['tier'],b['name'],f"Лич {b['lich']:.0%} Шимелл {b['king']:.0%} Дор {b['dor']:.0%} ходы {b['tLich']} {b['tKing']} {b['tDor']}",'СТАРТ' if b['start'] else '','ПРОСТЫЕ' if b['cheap'] else '','НИЗ' if b['deep'] else '')
