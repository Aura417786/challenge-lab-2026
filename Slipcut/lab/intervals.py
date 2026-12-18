"""Paired bootstrap over independent dev-other readers, not caption boundaries."""
import json
from pathlib import Path
import numpy as np
study=json.loads(Path('lab/external-final.json').read_text('utf8'))
readers=sorted(set(r['i'] for r in study['cases']))
assert len(readers)==len(study['provenance'])
matrix=np.asarray([[np.mean([r[key] for r in study['cases'] if r['i']==i]) for key in ('raw','shift','single','repaired')] for i in readers])
draws=np.random.default_rng(4142).integers(0,len(readers),size=(10000,len(readers)))
results=matrix[draws].mean(axis=1)
info={'unit':'reader','draws':10000,'seed':4142}
for name,vector in [('mae',results[:,3]),('gain_over_shift',results[:,1]-results[:,3]),('gain_over_single',results[:,2]-results[:,3])]:
    info[name]=dict(p025=round(float(np.quantile(vector,.025)),1),p975=round(float(np.quantile(vector,.975)),1))
print(info)
Path('lab/intervals.json').write_text(json.dumps(info,indent=2),'utf8')
