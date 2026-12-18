import fs from 'node:fs'
import {extract,scoreFrames} from '../src/features.mjs'
import {analyze} from '../src/engine.mjs'
import model from '../src/model.json' with {type:'json'}
const repeat=process.argv.includes('--repeat')
const data=JSON.parse(fs.readFileSync(repeat?'.scratch/repeat.json':'.scratch/readers.json'))
const out=[]
for(const [i,row] of data.entries()){
 const raw=fs.readFileSync('.scratch/'+row.file)
 const samples=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4)
 const duration=Math.round(samples.length/16)
 const prob=scoreFrames(extract(samples),model)
 for(const gap of (repeat?[6,17,31]:[1,12,29])){
   const wrong=data[(i+gap)%data.length].truth
   const scale=(row.truth.at(-1).end-2200)/(wrong.at(-1).end-2200)
   const stretch=t=>Math.round((t-2200)*scale+2200)
   const cues=wrong.map(c=>({...c,start:stretch(c.start),end:stretch(c.end)}))
   const fit=analyze({cues,prob,duration})
   out.push({i,gap,before:fit.before,after:fit.after,chosen:fit.kind,reason:fit.reason})
 }
}
const groups=Object.groupBy(out,x=>x.chosen)
for(const [key,rows] of Object.entries(groups))console.log(key,rows.length,Math.max(...rows.map(r=>r.after)))
fs.writeFileSync(repeat?'lab/negative-repeat.json':'lab/negative-results.json',JSON.stringify(out,null,2))
