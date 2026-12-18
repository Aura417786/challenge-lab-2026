import {gapEvidence} from '../src/contrast.mjs'
import {extract,scoreFrames} from '../src/features.mjs'
import {analyze} from '../src/engine.mjs'
import model from '../src/model.json' with {type:'json'}
import fs from 'node:fs'
const rows=JSON.parse(fs.readFileSync('.scratch/readers.json'))
const stats={true:[],wrong:[]}
for(const [idx,{truth,file,offset,shift,drift,cut}] of rows.entries()){
 const buf=fs.readFileSync('.scratch/'+file)
 const a=new Float32Array(buf.buffer,buf.byteOffset,buf.length/4)
 const duration=Math.round(a.length/16),prob=scoreFrames(extract(a),model)
 const modes={aligned:(i,t)=>t,offset:(i,t)=>t+offset,drift:(i,t)=>Math.round(t*(1+drift))+shift,cut:(i,t)=>t+shift+(i<5?0:cut),loose:(i,t,start)=>t+offset+(start?-120:90)}
 for(const [mode,map] of Object.entries(modes)){
  const cues=truth.map((r,i)=>({...r,start:map(i,r.start,true),end:map(i,r.end,false)}))
  const fit=analyze({cues,prob,duration})
  if(fit.kind!=='hold')stats.true.push({idx,mode,...gapEvidence(fit.corrected,prob)})
 }
 for(const gap of [1,12,29]){
  const wrong=rows[(idx+gap)%rows.length].truth
  const scale=(truth.at(-1).end-2200)/(wrong.at(-1).end-2200)
  const stretch=t=>Math.round((t-2200)*scale+2200)
  const cues=wrong.map(c=>({...c,start:stretch(c.start),end:stretch(c.end)}))
  const fit=analyze({cues,prob,duration})
  if(fit.kind!=='hold')stats.wrong.push({idx,gap,...gapEvidence(fit.corrected,prob)})
 }
}
for(const [k,group] of Object.entries(stats)){
 console.log(k,group.length)
 for(const f of ['voice','noise','contrast','hits']){
 const vals=group.map(v=>v[f]).sort((a,b)=>a-b)
 console.log(f,[0,.05,.25,.50,.75,.95,1].map(q=>vals[Math.round(q*(vals.length-1))].toFixed(3)).join(' '))
 }
 for(const min of [.22,.30,.37,.44,.5,.6])console.log(min,group.filter(e=>e.contrast>=min).length)
}
fs.writeFileSync('.scratch/contrast.json',JSON.stringify(stats))
