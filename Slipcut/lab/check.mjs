import fs from 'node:fs'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {extract,scoreFrames} from '../src/features.mjs'
import {analyze,apply} from '../src/engine.mjs'
import {parse} from '../src/captions.mjs'
import model from '../src/model.json' with {type:'json'}
const read=f=>fs.readFileSync(f)
const json=f=>JSON.parse(read(f))
const floats=f=>{const b=read(f);return new Float32Array(b.buffer,b.byteOffset,b.length/4)}
const errors=(cues,ref)=>cues.flatMap(({start,end},i)=>[Math.abs(start-ref[i].start),Math.abs(end-ref[i].end)])
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length
const rounded=x=>Math.round(x*10)/10
const p95=x=>[...x].sort((a,b)=>a-b)[Math.ceil(x.length*.95)-1]
const demo=read('assets/second-tape.wav')
const x=Float32Array.from(new Int16Array(demo.buffer,demo.byteOffset+44,(demo.length-44)/2),s=>s/32768)
const prob=scoreFrames(extract(x),model)
const reference=json('lab/demo-reference.json')
for(const kind of ['cut','late','drift','aligned']){
 const cues=parse(read('assets/'+kind+'.srt').toString())
 const r=analyze({cues,prob,duration:x.length/16})
 console.log('Example',kind,r.kind,r.first,r.second,r.rate,r.split,rounded(mean(errors(r.corrected,reference))),rounded(r.after*100),r.weak)
}
if(!fs.existsSync('.scratch/test.json'))process.exit(0)
const list=json('.scratch/test.json'),py=floats('.scratch/test.proba')
const encoders={
 aligned:(i,t)=>t,offset:(i,t)=>t+1240,
 drift:(i,t)=>Math.round(t*1.043+180),cut:(i,t)=>t+(i<5?440:1680)
}
const cases=[]
let ptr=0,maxError=0
for(const item of list){
 const audio=floats('.scratch/'+item.file)
 const prob=scoreFrames(extract(audio),model)
 for(const p of prob)maxError=Math.max(maxError,Math.abs(p-py[ptr++]))
 const duration=audio.length/16,ref=item.truth
 for(const [name,distort] of Object.entries(encoders)){
  const cues=ref.map((c,i)=>({...c,start:distort(i,c.start),end:distort(i,c.end)}))
  const t=performance.now()
  const fit=analyze({cues,prob,duration})
  const ms=performance.now()-t
  const global=analyze({cues,prob,duration,limit:'shift'})
  const after=fit.kind==='hold'?cues:apply(cues,fit,duration)
  cases.push({case:item.file.split('.')[0],snr:item.snr,mode:item.mode,name,chosen:fit.kind,
    before:errors(cues,ref),after:errors(after,ref),global:errors(global.corrected,ref),ms:rounded(ms)})
 }
}
assert.equal(ptr,py.length)
console.log('Cross-runtime maximum posterior difference',maxError)
assert(maxError<.0001)
const summary=[]
for(const name of ['all',...Object.keys(encoders)]){
 const data=cases.filter(c=>name==='all'||c.name===name)
 const arr=key=>data.flatMap(c=>c[key])
 const timings=['before','global','after'].map(k=>rounded(mean(arr(k))))
 const row={name,n:data.length,before:timings[0],offsetOnly:timings[1],after:timings[2],p95:p95(arr('after')),held:data.filter(d=>d.chosen==='hold').length,
    regressed:data.filter(d=>mean(d.after)>mean(d.before)).length,picked:data.filter(d=>d.name===d.chosen).length}
 console.log(row)
 summary.push(row)
}
for(const b of cases)if(b.chosen!==b.name||mean(b.after)>180)console.log('Check',b.case,b.snr,b.name,b.chosen,rounded(mean(b.after)))
fs.writeFileSync('lab/timing.json',JSON.stringify({summary,cases,maxError},null,2))
