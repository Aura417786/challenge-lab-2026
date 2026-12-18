import fs from 'node:fs'
import {extract,scoreFrames} from '../src/features.mjs'
import {analyze,apply} from '../src/engine.mjs'
import {validate} from '../src/captions.mjs'
import model from '../src/model.json' with {type:'json'}
const repeat=process.argv.includes('--repeat')
const recipes=JSON.parse(fs.readFileSync(repeat?'.scratch/repeat.json':'.scratch/readers.json'))
const data=[]
const round=n=>Math.round(n*10)/10
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
function deviation(cues,truth){
 return cues.flatMap((c,i)=>[Math.abs(truth[i].start-c.start),Math.abs(truth[i].end-c.end)])
}
for(const {file,utterances,truth,snr,offset,cut,shift,drift} of recipes){
 const b=fs.readFileSync('.scratch/'+file)
 const x=new Float32Array(b.buffer,b.byteOffset,b.length/4)
 const prob=scoreFrames(extract(x),model)
 const duration=Math.round(x.length/16)
 const values={
   aligned:(i,t)=>t,
   offset:(i,t)=>t+offset,
   drift:(i,t)=>Math.round(t*(1+drift))+shift,
   cut:(i,t)=>t+shift+(i<5?0:cut),
   earlyEnds:(i,t,start)=>t+offset+(start?-120:90)
 }
 for(const [name,map] of Object.entries(values)){
  const cues=truth.map((r,i)=>({...r,start:map(i,r.start,true),end:map(i,r.end,false)}))
  const validity=validate(cues,duration,truth)
  if(!validity.ok)throw Error(JSON.stringify(validity))
  const fit=analyze({cues,prob,duration})
  const global=analyze({cues,prob,duration,limit:'shift'})
  const after=fit.kind==='hold'?cues:apply(cues,fit,duration)
  data.push({reader:file.slice(0,-4),name,utterances,snr,selected:fit.kind,overlap:round(fit.after*100),
    raw:deviation(cues,truth),shift:deviation(global.corrected,truth),repaired:deviation(after,truth)})
 }
}
function stats(rows,name){
 const nums=k=>rows.flatMap(r=>r[k])
 const vector=nums('repaired').sort((a,b)=>a-b)
 return {name,n:rows.length,untouched:rows.filter(r=>['aligned','hold'].includes(r.selected)).length,
     held:rows.filter(r=>r.selected==='hold').length,regressed:rows.filter(r=>mean(r.repaired)>mean(r.raw)).length,
     raw:round(mean(nums('raw'))),shift:round(mean(nums('shift'))),repaired:round(mean(vector)),
     p95:vector[Math.ceil(.95*vector.length)-1],under200:round(100*vector.filter(v=>v<=200).length/vector.length)}
}
const summary=[stats(data,'all'),...['aligned','offset','drift','cut','earlyEnds'].map(name=>stats(data.filter(c=>c.name===name),name))]
const byNoise=(repeat?['clean',19,12,7]:['clean',24,16,9]).map(s=>stats(data.filter(r=>r.snr===s),s))
console.table(summary);console.table(byNoise)
fs.writeFileSync(repeat?'lab/repeat-results.json':'lab/reader-results.json',JSON.stringify({summary,byNoise,data},null,2))
