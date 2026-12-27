import { labels, units, notes, bands, time, keys, dependent } from "./model.js"

// Browser-only OOXML snapshot. ZIP store mode avoids compression dependencies.
function archive(files){
 const bytes=[],dir=[],encoder=new TextEncoder()
 const word=n=>[n&255,n>>>8&255],long=n=>[...word(n),...word(n>>>16)]
 for(const [path,xml] of Object.entries(files)){
  const name=encoder.encode(path),data=encoder.encode(xml)
  let crc=-1
  for(const b of data){
   crc^=b
   for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)
  }
  const body=[...word(20),0,0,0,0,0,0,33,0,...long(~crc),...long(data.length),...long(data.length),...word(name.length),0,0]
  dir.push(80,75,1,2,20,0,...body,...Array(10).fill(0),...long(bytes.length),...name)
  bytes.push(80,75,3,4,...body,...name)
  for(const b of data)bytes.push(b)
 }
 const n=Object.keys(files).length
 return new Uint8Array([...bytes,...dir,80,75,5,6,0,0,0,0,...word(n),...word(n),...long(dir.length),...long(bytes.length),0,0])
}
function workbook({year,months},params){
 const metrics=['Generation','Consumption','RT settled','Bank surplus','Gross draw','Est. bank settled','Est. unsettled','Est. net draw','Est. solar used']
 const vals=r=>[...keys,...dependent].map(k=>r[k])
 const status=r=>r.net===null?'Pending':'Own-band estimate'
 const sheets={
 'Annual summary':[['Period (kWh)',...metrics,'Sum of caps','Above cap','Bank estimate','Reason'],
 ...[year,...months].map(m=>[m.name||'Annual',...vals(m),m.cap,m.excess,status(m),m.reasons?m.reasons.join(', '):months.filter(t=>t.net===null).map(t=>t.name).join(', ')])],
 'Assumptions':[['Scenario snapshot','Value','Unit'],...params.map((p,i)=>[labels[i],p,units[i]]),
 ['Jul 2025 – Jun 2026 · Change inputs in the dashboard and export again to refresh this snapshot.'],
 ['Source · DRAFT - 30 MW solar settlement - banking rules pending.xlsx, monthly J5:J100 (kWh)'],
 ...notes.map(n=>[n])],
 'TOD bands':[['Period (kWh)','Band',...metrics,'Bank estimate'],...[year,...months].flatMap(m=>m.tod.map((r,b)=>[m.name||'Annual',bands[b],...vals(r),status(m)]))]
 }
 for(const m of months)sheets[m.name]=[['Slot','Start','End','TOD','Days','Reference kWh',...metrics.slice(0,5).map(t=>t+' kWh')],...m.slots.map((s,i)=>[i+1,time(i),time(i+1),bands[s.b],m.days,s.j,...keys.map(k=>s[k])])]
 const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
 const relationships=rows=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rows.map(([type,target],i)=>`<Relationship Id="rId${i+1}" Type="${rel}/${type}" Target="${target}"/>`).join('')+'</Relationships>'
 const names=Object.keys(sheets),files={
 '_rels/.rels':relationships([['officeDocument','xl/workbook.xml']]),
 'xl/_rels/workbook.xml.rels':relationships([...names.map((_,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']),['styles','styles.xml']]),
 'xl/workbook.xml':`<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${names.map((name,i)=>`<sheet name="${name}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`,
 'xl/styles.xml':`<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF125D66"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFill="1" applyFont="1"/><xf xfId="0" numFmtId="4" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`
 }
 files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+['workbook','styles',...names.map((_,i)=>'worksheets/sheet'+(i+1))].map((p,i)=>`<Override PartName="/xl/${p}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${['sheet.main','styles'][i]||'worksheet'}+xml"/>`).join('')+'</Types>'
 const esc=v=>String(v??'Pending').replaceAll('&','&amp;').replaceAll('<','&lt;')
 names.forEach((name,n)=>{
  const rows=sheets[name]
  const cols=rows[0].map((h,i)=>`<col min="${i+1}" max="${i+1}" width="${n===1&&!i?140:h==='Reason'?86:Math.max(19,h.length+5)}" customWidth="1"/>`).join('')
  const content=rows.map((r,i)=>`<row r="${i+1}" ht="${i?19:26}" customHeight="1">${r.map((v,j)=>{
   const a=String.fromCharCode(65+j)+(i+1)
   return typeof v==='number'?`<c r="${a}" s="${n===1||n>=3&&j<5?0:2}"><v>${v}</v></c>`:`<c r="${a}" s="${i?0:1}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`
  }).join('')}</row>`).join('')
  files['xl/worksheets/sheet'+(n+1)+'.xml']=`<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${content}</sheetData></worksheet>`
 })
 return archive(files)
}

export { workbook }
