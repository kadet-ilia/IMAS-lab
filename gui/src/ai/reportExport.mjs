// Self-contained, uncompressed OOXML package. No CDN, external relationships,
// embedded macros, raw HTML or additional dependencies.
import {verifyArchiveRecord} from "./reportArchive.mjs";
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
const details=r=>["Модель: "+r.providerId+" / "+r.modelId,"Подключение: "+r.connectionId+"; класс данных: "+r.dataClass,"Дата: "+r.createdAt,...(r.sourceCommit?["Исходная ревизия: "+r.sourceCommit]:[]),"Хеш записи: "+r.recordSha256,"Научная и эксплуатационная приёмка не установлены.",r.report.text].join("\n");
export function makeDocx(text){
 const paragraphs=String(text).split(/\r?\n/).map(line=>'<w:p><w:r><w:t xml:space="preserve">'+xml(line)+'</w:t></w:r></w:p>').join("");
 return zip([
  ["[Content_Types].xml",header+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ["_rels/.rels",header+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ["word/document.xml",header+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>']
 ]);
}
export async function exportReport(record,format){
 await verifyArchiveRecord(record);
 if(format==="json")return {data:JSON.stringify(record,null,2),mime:"application/json;charset=utf-8",ext:"json"};
 if(format==="md"){
  const text=details(record);let longest=2;for(const m of text.matchAll(/`+/g))longest=Math.max(longest,m[0].length);const fence="`".repeat(longest+1);
  return {data:"# Научное заключение "+record.experiment+"\n\n"+fence+"text\n"+text+"\n"+fence+"\n",mime:"text/markdown;charset=utf-8",ext:"md"};
 }
 if(format==="docx")return {data:makeDocx(details(record)),mime:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",ext:"docx"};
 throw Error("BAD_EXPORT_FORMAT");
}
export async function downloadReport(record,format){
 const {data,mime,ext}=await exportReport(record,format);
 downloadFile("imas-ai-"+record.experiment+"-"+record.id+"."+ext,data,mime);
}
export function downloadFile(filename,data,mime){
 const url=URL.createObjectURL(new Blob([data],{type:mime})),a=document.createElement("a");a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
