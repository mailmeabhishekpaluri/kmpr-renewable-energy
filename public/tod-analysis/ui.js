import { reference } from "./reference.js"
import { defaults, bands, labels, units, notes, time, validate, keys, dependent, calculate } from "./model.js"
import { workbook } from "./excel.js"

const $=id=>document.getElementById(id)
const fmt=(x,d=0)=>x===null?'Pending':x.toLocaleString('en-US',{maximumFractionDigits:d})
const gwh=x=>(x/1e6).toFixed(2)
const titles=['Generation','Consumption','RT settled','Bank surplus'],colors=['#ffac51','#b6cfea','#1ABEC8','#7ee6ec'],palette=['#f59733','#1ABEC8','#0F2A3F']
const options=a=>a.map((x,i)=>'<option value="'+i+'">'+x+'</option>').join('')
$('month').innerHTML=options(reference.map(m=>m.name))
$('metric').innerHTML=options(titles)
$('filter').innerHTML=options(['All slots',...bands])
document.querySelector('ol').innerHTML=notes.map(t=>'<li>'+t+'</li>').join('')
$('inputs').innerHTML=labels.map((l,i)=>`<label>${l}<span class="field"><input type="number" required step="any" min="${i===2?-100:0}" ${i===4?'max="100"':''} value="${defaults[i]}">${units[i]}</span></label>`).join('')
const fields=[...document.querySelectorAll('input')]
let model,params
function table(head,rows,d=0){
 return '<table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr class="'+(r[0]==='Annual'?'total':'')+'">'+r.map(v=>'<td class="'+(v===null?'pending':'')+'">'+(typeof v==='string'?v:fmt(v,d))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
}
const head=[...titles,'Gross draw','Est. bank settled','Est. unsettled','Est. net draw','Est. solar used']
const values=r=>[...keys,...dependent].map(k=>r[k])
function draw(){
 const {months,year}=model
 $('metrics').innerHTML=titles.map((t,i)=>{
  const k=keys[i],max=Math.max(1,...months.map(m=>m[k]))
  const pts=months.map((m,j)=>j*9+','+(36-32*m[k]/max)).join(' ')
  return `<article><span><em style="color:${colors[i]}">${['☀','ϟ','✓','⇄'][i]}</em>${t}</span><b ${year[k]>=1e9?"data-long":""}>${gwh(year[k])}<small>GWh</small></b><svg viewBox="0 0 100 40" preserveAspectRatio="none"><polygon points="0,40 ${pts} 99,40" fill="${colors[i]}" opacity=".09"/><polyline points="${pts}" fill="none" stroke="${colors[i]}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg></article>`
 }).join('')
 const bad=months.filter(m=>m.net===null)
 $('status').innerHTML=(bad.length?`<b>Pending · ${bad.map(m=>m.name.slice(0,3)).join(', ')}</b> — Bank allocation and annual net draw remain unresolved. ${fmt(year.excess,1)} kWh above monthly caps is deemed unsettled.`:'<b>Own-band estimate</b> · All months fit. Estimated annual net draw is '+fmt(year.net)+' kWh.')+' Current-month estimates only. No opening balance, carry-forward or chronology. <a href="#method">Banking rules →</a>'
 $('summary').innerHTML=table(['Month','Bank estimate',...head.slice(0,5),'Cap','Above cap',...head.slice(5)],[...months,year].map((m,i)=>[i===12?'Annual':`<button data-month="${i}">${m.name} ↗</button>`,m.net===null?null:'Own band',...values(m).slice(0,5),m.cap,m.excess,...values(m).slice(5)]))
 donut();detail();bars()
}
function bars(){
 const w=Math.max(300,$('bars').clientWidth),dx=(w-42)/12,x=i=>36+dx*(i+.5)
 const ms=model.months,max=Math.max(1,Math.ceil(Math.max(...ms.map(m=>Math.max(m.use,m.gen)))/2e6)*2)
 const y=n=>204-190*n/1e6/max
 let s=''
 for(let j=0;j<=4;j++)s+=`<path stroke="#e6ecf3" d="M36 ${204-j*47.5}H${w}"/><text x="30" text-anchor="end" y="${208-j*47.5}">${max*j/4}</text>`
 ms.forEach((m,i)=>{
 const width=dx*.52
 s+=`<g tabindex="0" role="button" aria-label="${m.name}" data-month="${i}"><rect x="${x(i)-dx/2}" width="${dx}" height="205" fill="transparent"/><rect x="${x(i)-width/2}" y="${y(m.gen)}" width="${width}" height="${204-y(m.gen)}" rx="4" fill="#59D4DC"/><rect x="${x(i)-width/2}" y="${y(m.rt)}" width="${width}" height="${204-y(m.rt)}" fill="#0E8A93"/><text x="${x(i)}" text-anchor="middle" style="font-size:${w<400?9:12}px" y="224">${m.name.slice(0,3)}</text></g>`
 })
 $('bars').innerHTML=`<svg viewBox="0 0 ${w} 239">${s}<g pointer-events="none"><polyline points="${ms.map((m,i)=>x(i)+','+y(m.use)).join(' ')}" stroke="#0F2A3F" stroke-width="2" fill="none"/>${ms.map((m,i)=>`<circle cx="${x(i)}" cy="${y(m.use)}" r="3.5" fill="#0F2A3F"/>`).join('')}</g></svg>`
 document.querySelectorAll('[data-month]').forEach(el=>{
 const i=+el.dataset.month,m=ms[i]
 el.onclick=()=>{$('month').value=i;$('filter').value=0;detail();$('monthly').scrollIntoView()}
 if(el.tagName==='g'){
 el.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();el.onclick()}}
 el.onfocus=el.onmouseenter=()=>{$('hover').textContent=m.name+' · '+titles.map((t,j)=>t+' '+gwh(m[keys[j]])).join(' · ')}
 }
 })
}
function donut(){
 const k=keys[$('metric').value],v=model.year[k]
 let a=0
 const parts=model.year.tod.map(t=>v?100*t[k]/v:0)
 const stops=parts.map((p,i)=>palette[i]+' '+a+'% '+(a+=p)+'%')
 $('donut').innerHTML=`<div class="ring" style="background:${v?'conic-gradient('+stops+')':'#eee'}"><div><b>${gwh(v)}</b><small>Annual GWh</small></div></div>`+parts.map((p,i)=>`<div class="item"><i style="background:${palette[i]}"></i>${bands[i]}<b>${gwh(model.year.tod[i][k])} GWh</b><small>${v?p.toFixed(1)+'%':'—'}</small></div>`).join('')
}
function detail(){
 const m=model.months[$('month').value],f=+$('filter').value
 $('info').textContent=m.days+' days · '+fmt(m.gen,2)+' kWh generated · '+fmt(m.bank,2)+' kWh surplus · '+fmt(m.cap,2)+' kWh cap · '+(m.reasons.length?'Pending — '+m.reasons.join(', '):'Own-band estimate')
 $('band').innerHTML=table(['Band (kWh)',...head],m.tod.map((t,i)=>[bands[i],...values(t)]),2)
 const rows=m.slots.map((s,i)=>[time(i),bands[s.b],s.j,...keys.map(k=>s[k])]).filter(r=>!f||r[1]===bands[f-1])
 $('slots').innerHTML=table(['Start','TOD','Reference',...head.slice(0,5)],rows,3)
 $('slots').scrollTop=0
 const max=Math.max(1,...m.slots.map(s=>Math.max(s.gen,s.use)))
 $('profile').innerHTML='<div class="legend"><i></i>RT settled<i></i>Bank surplus<i></i>Consumption · full month</div><svg viewBox="0 0 960 148">'+m.slots.map((s,i)=>`<rect x="${10*i}" width="9" y="${120-110*s.gen/max}" height="${110*s.gen/max}" fill="#59D4DC"/><rect x="${10*i}" width="9" y="${120-110*s.rt/max}" height="${110*s.rt/max}" fill="#0E8A93"/>${i%12?'':'<text y="140" x="'+i*10+'">'+time(i)+'</text>'}`).join('')+`<path d="M0 ${120-110*m.use/max}h960" stroke="#0F2A3F" stroke-width="2"/></svg>`
}
function update(){
 params=fields.map(f=>f.valueAsNumber)
 const errors=validate(params).map((e,i)=>e&&labels[i]+' — '+e).filter(Boolean)
 if(!errors.length&&params.some(x=>Math.abs(x)>1e12||x!==0&&Math.abs(x)<1e-9))errors.push('Use nonzero input magnitudes from 0.000000001 to 1 trillion, or zero where allowed.')
 if(!errors.length){
 model=calculate(params)
 if(keys.some(k=>!Number.isFinite(model.year[k])||model.year[k]>Number.MAX_SAFE_INTEGER))errors.push('Reduce the scale to keep annual kWh within numeric precision.')
 }
 $('error').textContent=errors.join(' · ')
 $('results').hidden=$('download').disabled=!!errors.length
 if(!errors.length){$('hover').textContent='Select a month to inspect its 96 slots.';draw()}
}
$('inputs').oninput=update
$('reset').onclick=()=>{fields.forEach((f,i)=>f.value=defaults[i]);update()}
$('metric').onchange=donut
$('month').onchange=$('filter').onchange=detail
window.onresize=()=>{if(!$('results').hidden){bars();detail()}}
$('download').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([workbook(model,params)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
 a.download='KMPR-Solar-TOD-'+params[1]+'MW.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
update()
