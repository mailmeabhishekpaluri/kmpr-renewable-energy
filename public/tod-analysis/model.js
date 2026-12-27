import { reference } from "./reference.js"

const defaults=[80,30,10,3000,30], bands=['Peak','Normal','Off-Peak']
const labels=['Source capacity','Scenario capacity','Generation uplift','Consumption / 15 min','Banking cap'], units=['MW','MW','%','kWh','%']
const notes=[
'Monthly slot totals use one uniform daily profile. These estimates are not daily meter readings.',
'Generation = reference J × scenario MW / source MW × (1 + uplift / 100).',
'The draft mentions 15% loss. Its inclusion is unverified. No extra loss is applied.',
'Consumption = use per 15 minutes × days. Real-time (RT) settlement is the smaller of generation and consumption.',
'Surplus goes to the bank before the cap. Gross draw is consumption less RT.',
'Peak 06–10 and 18–22 can serve all bands. Normal 15–18 and 22–24 can serve Normal and Off-Peak.',
'Off-Peak 00–06 and 10–15 can serve only Off-Peak.',
'Only if total bank fits the monthly consumption cap and each band fits its own gross draw do we estimate own-band settlement.',
'Otherwise allocation within the cap and net draw stay Pending. Above-cap energy is deemed unsettled.',
'Priority, allocation and carry-forward remain unresolved. No opening balance or intra-month sequence is modeled.',
'One pending month makes dependent annual results Pending. Legacy set-offs are excluded.'
]
const time=i=>[Math.floor(i/4),i%4*15].map(v=>String(v).padStart(2,'0')).join(':')
function validate(a){
 return a.map((x,i)=>!Number.isFinite(x)?'Enter a number':i===0&&x<=0?'Must be positive':x<(i===2?-100:0)?(i===2?'Minimum −100%':'Minimum 0'):i===4&&x>100?'Maximum 100%':'')
}
const keys=['gen','use','rt','bank','gross']
function sum(rows,fields=keys){
 return Object.fromEntries(fields.map(k=>[k,rows.some(r=>r[k]===null)?null:rows.reduce((n,r)=>n+r[k],0)]))
}
function settle(r,pending){
 r.settled=pending?null:r.bank
 r.unsettled=pending?null:0
 r.net=pending?null:Math.max(0,r.gross-r.bank)
 r.cover=pending?null:r.rt+r.bank
 return r
}
const dependent=['settled','unsettled','net','cover']
function calculate([source,mw,uplift,load,capPct],data=reference){
 const months=data.map(({name,days,ref})=>{
  const slots=ref.map((j,i)=>{
   const b=i<24?2:i<40?0:i<60?2:i<72?1:i<88?0:1
   const gen=j*mw/source*(1+uplift/100),use=load*days,rt=Math.min(gen,use)
   return {j,b,gen,use,rt,bank:gen-rt,gross:use-rt}
  })
  const tod=bands.map((_,b)=>sum(slots.filter(s=>s.b===b)))
  const total=sum(slots),cap=total.use*capPct/100
  // Ignore only relative summation noise at equality.
  const exceeds=(x,y)=>x-y>1e-13*Math.max(x,y)
  const excess=exceeds(total.bank,cap)?total.bank-cap:0
  const reasons=[...(excess?['Above cap']:[]),...bands.filter((_,b)=>exceeds(tod[b].bank,tod[b].gross)).map(b=>b+' shortfall exceeded')]
  tod.forEach(t=>settle(t,reasons.length))
  return settle({...total,name,days,slots,tod,cap,excess,reasons},reasons.length)
 })
 const year=sum(months,[...keys,...dependent,'cap','excess'])
 year.tod=bands.map((_,b)=>sum(months.map(m=>m.tod[b]),[...keys,...dependent]))
 return {months,year}
}

export { defaults, bands, labels, units, notes, time, validate, keys, dependent, calculate }
