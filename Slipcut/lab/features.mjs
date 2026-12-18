import fs from 'node:fs'
import {extract} from '../src/features.mjs'
for(const name of process.argv.slice(2)){
 const raw=fs.readFileSync(name)
 const samples=new Float32Array(raw.buffer,raw.byteOffset,raw.length/4)
 const matrix=extract(samples)
 const data=Float32Array.from(matrix.flat())
 fs.writeFileSync(name+'.matrix',new Uint8Array(data.buffer))
}
