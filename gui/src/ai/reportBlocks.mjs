export function reportBlocks(text){
 const lines=String(text).split(/\r?\n/),blocks=[];
 const structured=lines.some(line=>line.startsWith("# "));
 const cells=line=>line.trim().slice(1,-1).split("|").map(value=>value.trim());
 const tableLine=line=>/^\s*\|.*\|\s*$/.test(line??"");
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!line)continue;
  const heading=/^(#{1,3})\s+(.+)$/.exec(line);
  if(heading){blocks.push({type:"heading",level:heading[1].length,text:heading[2]});continue;}
  if(tableLine(line)&&tableLine(lines[i+1])&&cells(lines[i+1]).every(v=>/^:?-{3,}:?$/.test(v))){
   const columns=cells(line),rows=[];
   i++;
   while(tableLine(lines[i+1])&&cells(lines[i+1]).length===columns.length)rows.push(cells(lines[++i]));
   blocks.push({type:"table",columns,rows});continue;
  }
  if(/^\d+\.\s+/.test(line)&&blocks.at(-1)?.type==="list"){
   blocks.at(-1).items.push(line.replace(/^\d+\.\s+/,""));continue;
  }
  if(structured&&/^1\.\s+/.test(line)){
   blocks.push({type:"list",items:[line.replace(/^1\.\s+/,"")]});continue;
  }
  blocks.push({type:"paragraph",text:line});
 }
 return blocks;
}
