import React from "react";
import katex from "katex";

// Only authored notation from the manual. Native MathML avoids a duplicate visual DOM and separate web fonts.
const ManualMath = React.memo(function ManualMath({children, number, inline=false}) {
  const expression = children.trim();
  const html = katex.renderToString(expression, {
    displayMode: !inline, output:"mathml", trust:false, throwOnError:true
  });
  const math = <span className="manual-typeset" dangerouslySetInnerHTML={{__html:html}}/>;
  if(inline) return math;
  return <div className="r27-manual-equation" role="group" aria-label={"Формула "+number}>
    <div className="manual-scroll">{math}</div>
    <span className="r27-eq-num">({number})</span>
  </div>;
});
export default ManualMath;
