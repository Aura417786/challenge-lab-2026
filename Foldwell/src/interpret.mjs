import {plan} from './paper.mjs'
// A small inspectable on-device intent model. Positive examples were authored for this studio.
const examples = {
 tray:['open top tray','leave it open','a shallow catchall tray','sort small screws into bins','desk organizer','somewhere to put loose parts','no lid','parts tray','uncovered box','organiser for coins','open bin for beads','trinket dish','open top','key dish','敞口托盘','收纳盘'],
 sleeve:['sliding drawer sleeve','a sliding case','matchbox with sliding cover','slide out a deck of cards','a slipcase','card sleeve','sleeve around the tray','pull out drawer','match box','slide my playing cards out of a case','slip cover','slider','抽屉盒','火柴盒'],
 lid:['lidded gift box','a lid on top','lift off lid','closed box','two piece box','gift packaging','present box with a cover','two-piece case','box for a birthday gift','lid','keepsake gift','candy gift carton','带盖盒','礼盒']
}
const grams = text=>{
 const g=new Map()
 for(const s of text.toLowerCase().match(/[\p{L}]+/gu)||[]){
  const word=' '+s+' '
  g.set('*'+s,2.6)
  for(let i=0;i+2<word.length;i++) g.set(word.slice(i,i+3),1)
 }
 return g
}
const corpus = Object.entries(examples).flatMap(([label,rows])=>rows.map(t=>({label,feat:grams(t)})))
const df = new Map()
for(const {feat} of corpus)for(const key of feat.keys())df.set(key,(df.get(key)||0)+1)
function vectorize(feat){
 const vec=new Map()
 let len=0
 for(const [k,v] of feat)if(df.has(k)){
  const w=v*(1+Math.log((corpus.length+1)/(df.get(k)+1)))
  vec.set(k,w);len+=w*w
 }
 for(const [k,v] of vec)vec.set(k,v/Math.sqrt(len))
 return vec
}
const train=corpus.map(t=>({...t,vec:vectorize(t.feat)}))
function classify(text){
 const q=vectorize(grams(text))
 const scores={tray:[],sleeve:[],lid:[]}
 for(const {label,vec} of train){
  let sim=0
  for(const [k,x] of q)sim+=x*(vec.get(k)||0)
  scores[label].push(sim)
 }
 const ranked=Object.entries(scores).map(([s,x])=>{
  const [a,b,c]=x.sort((a,b)=>b-a)
  return [s,.68*a+.22*b+.10*c]
 }).sort((a,b)=>b[1]-a[1])
 const unsure=ranked[0][1]<.22||ranked[0][1]-ranked[1][1]<.038
 return {style:unsure?'tray':ranked[0][0],unsure}
}
const token=String.raw`(\d+(?:\.\d+)?)(?:\s*(mm|cm|inches|inch|in\b|"|″|毫米|厘米))?`
const times=String.raw`\s*(?:[x×*]|by)\s*`
const exp=new RegExp('(?:^|[^0-9.,/\\-])'+token+times+token+times+token+'(?![\\d/]|\\.\\d)','iu')
function mm(value,unit){
 const scale={mm:1,cm:10,'厘米':10,'毫米':1}[unit.toLowerCase()]??25.4
 return Math.round(Number(value)*scale*100)/100
}
export function infer(text){
 if(/\d\s*[/⁄]\s*\d|\d,\d|[¼½¾⅛⅜⅝⅞]|\d\s*(?:feet|ft|yards?|yd|met(?:er|re)s?|m\b|pixels?|px|['′])(?:\W|$)/iu.test(text))throw Error('Use decimal points and mm, cm or inches. Please check all three values.')
 text=text.replace(/([^\d]),(?=\d)/g,'$1, ')
 const match=exp.exec(text)
 if(match){
  const tail=text.slice(match.index+match[0].length)
  if(exp.test(tail)||/^\s*(?:[x×*]|by)\s*\d|^\s*[-+]\s*\d|^[a-z]+/i.test(tail))throw Error('Give just one width, length and height with standard units.')
 }

 if(!match)throw Error('Include three dimensions, e.g. 65 × 92 × 18 mm. Use decimal values.')
 const [,a,u,b,v,c,w]=match
 const common=w||v||u||'mm'
 const mode=/\b(?:without (?:a |the )?lid|no lid|no cover|uncovered|lidless)\b/i.test(text)?{style:'tray',unsure:false}:classify(text.replace(exp,' ').replace(/\b(?:on|paper|a[345]|letter|for|a|with|an|to|x|mm|cm|by|inches)\b/gi,' '))
 const obj={...mode,x:mm(a,u||v||common),y:mm(b,v||u||common),z:mm(c,w||v||u||common),gap:1,stock:.25,paper:text.match(/\ba[345]\b/i)?.[0].toUpperCase()||(/\bletter\b/i.test(text)?'Letter':'A4')}
 try{plan(obj)}catch{throw Error('The base needs at least 15 × 15 mm and the depth at least 5 mm. Maximum 1 m.')}
 return obj
}
export function program(v){
 const p=plan(v)
 const fit={sleeve:'SlideFit',lid:'LidFit',tray:'OpenFit'}[v.style]
 const items=['measure','clearance','stock','paper','output','gauge']
 if(p.blocked) items.push('repair')
 return [
  'root = Workbench(['+items.join(', ')+'])',
  'measure = Size('+[v.x,v.y,v.z].join(', ')+')',
  'clearance = '+fit+'('+v.gap+')',
  'stock = Cardstock('+v.stock+')',
  'paper = Paper("'+v.paper+'")',
  'output = Output('+p.sheets.length+')',
  'gauge = Gauge('+p.calibration+')',
  ...(p.blocked?['repair = Refit("'+v.style+'")']:[])
 ].join('\n')
}
