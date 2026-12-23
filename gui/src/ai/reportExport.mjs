// Self-contained, uncompressed OOXML package. No CDN, external relationships,
// embedded macros, raw HTML or additional dependencies.
import {verifyArchiveRecord} from "./reportArchive.mjs";
import {reportBlocks} from "./reportBlocks.mjs";
import {articleLines} from "../../../ai-gateway/analysis/article.mjs";
const enc=new TextEncoder(),u16=(v,o,n)=>v.setUint16(o,n,true),u32=(v,o,n)=>v.setUint32(o,n>>>0,true);
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
function zip(entries){
 const parts=[],central=[];let offset=0,centralSize=0;
 for(const [name,text] of entries){
  const n=enc.encode(name),data=enc.encode(text),crc=crc32(data);
  const local=new Uint8Array(30+n.length),v=new DataView(local.buffer);
  u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u16(v,12,33);u32(v,14,crc);u32(v,18,data.length);u32(v,22,data.length);u16(v,26,n.length);local.set(n,30);
  const dir=new Uint8Array(46+n.length),d=new DataView(dir.buffer);
  u32(d,0,0x02014b50);u16(d,4,20);u16(d,6,20);u16(d,8,0x800);u16(d,14,33);u32(d,16,crc);u32(d,20,data.length);u32(d,24,data.length);u16(d,28,n.length);u32(d,42,offset);dir.set(n,46);
  parts.push(local,data);central.push(dir);offset+=local.length+data.length;centralSize+=dir.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);u32(e,0,0x06054b50);u16(e,8,entries.length);u16(e,10,entries.length);u32(e,12,centralSize);u32(e,16,offset);
 const result=new Uint8Array(offset+centralSize+22);let p=0;for(const x of [...parts,...central,end]){result.set(x,p);p+=x.length;}return result;
}
const xml=s=>Array.from(String(s)).filter(c=>{const n=c.codePointAt(0);return n===9||n===10||n===13||n>=32&&n<=0xd7ff||n>=0xe000&&n<=0xfffd||n>=0x10000&&n<=0x10ffff;}).join("").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const header='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const details=r=>r.report.presentation==="reader_report"?r.report.text:[r.report.text,"## Сведения о формировании отчёта","Модель: "+r.providerId+" / "+r.modelId,
 "Подключение: "+r.connectionId+"; класс данных: "+r.dataClass+(r.transportSecurity==="plaintext"?"; транспорт: HTTP без шифрования":""),"Дата: "+r.createdAt,
 ...(r.sourceCommit?["Исходная ревизия: "+r.sourceCommit]:[]),"Хеш записи: "+r.recordSha256].join("\n\n");
export function makeDocx(text,experiment){
 // Preserve the original attribution in archived reports. Older records lack it.
 if(experiment&&!/^Авторы статьи — /m.test(text)){
  text+="\n\n## Сведения о статье на дату экспорта\n\n"+articleLines(experiment).join("\n\n");
 }
 const p=(line,level=0,bold=false)=>{
  const title=level===1,heading=level>0;
  const paragraph=heading?'<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="'+(title?0:1)+'"/></w:pPr>':"";
  const run=heading||bold?'<w:rPr><w:b/><w:sz w:val="'+(title?34:heading?26:22)+'"/></w:rPr>':"";
  return '<w:p>'+paragraph+'<w:r>'+run+'<w:t xml:space="preserve">'+xml(line)+'</w:t></w:r></w:p>';
 };
 const paragraphs=reportBlocks(text).map(block=>{
  if(block.type==="heading")return p(block.text,block.level);
  if(block.type==="list")return block.items.map((item,index)=>p((index+1)+". "+item)).join("");
  if(block.type==="table"){
   const row=(values,heading=false)=>'<w:tr>'+(heading?'<w:trPr><w:tblHeader/></w:trPr>':"")+values.map(value=>'<w:tc>'+p(value,0,heading)+'</w:tc>').join("")+'</w:tr>';
   const borders=["top","left","bottom","right","insideH","insideV"].map(side=>'<w:'+side+' w:val="single" w:sz="4" w:color="CBD5E1"/>').join("");
   return '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>'+borders+'</w:tblBorders></w:tblPr><w:tblGrid>'+block.columns.map(()=>'<w:gridCol/>').join("")+'</w:tblGrid>'+row(block.columns,true)+block.rows.map(values=>row(values)).join("")+'</w:tbl>';
  }
  return p(block.text);
 }).join("");
 return zip([
  ["[Content_Types].xml",header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ["_rels/.rels",header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ["word/document.xml",header+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>']
 ]);
}
export async function exportReport(record,format){
 await verifyArchiveRecord(record);
 if(format==="json")return {data:JSON.stringify(record,null,2),mime:"application/json;charset=utf-8",ext:"json"};
 if(format==="md")return {data:details(record)+"\n",mime:"text/markdown;charset=utf-8",ext:"md"};
 if(format==="docx")return {data:makeDocx(details(record),record.experiment),mime:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",ext:"docx"};
 throw Error("BAD_EXPORT_FORMAT");
}
export async function downloadReport(record,format){
 const {data,mime,ext}=await exportReport(record,format);
 downloadFile("imas-ai-"+record.experiment+"-"+record.id+"."+ext,data,mime);
}
export function downloadFile(filename,data,mime){
 const url=URL.createObjectURL(new Blob([data],{type:mime})),a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
