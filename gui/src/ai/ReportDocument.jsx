import {reportBlocks} from "./reportBlocks.mjs";

export default function ReportDocument({text}){
 return <article className="ai-report-document">{reportBlocks(text).map((block,i)=>{
  if(block.type==="heading"){
   const Heading=block.level===1?"h3":block.level===2?"h4":"h5";
   return <Heading key={i}>{block.text}</Heading>;
  }
  if(block.type==="table")return <div key={i} className="r27-table-scroll"><table className="r27-table">
   <thead><tr>{block.columns.map((value,j)=><th key={j} scope="col">{value}</th>)}</tr></thead>
   <tbody>{block.rows.map((row,j)=><tr key={j}>{row.map((value,k)=><td key={k}>{value}</td>)}</tr>)}</tbody>
  </table></div>;
  if(block.type==="list")return <ol key={i}>{block.items.map((item,j)=><li key={j}>{item}</li>)}</ol>;
  return <p key={i}>{block.text}</p>;
 })}</article>;
}
