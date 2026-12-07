import {useCallback, useEffect, useLayoutEffect, useMemo, useState} from "react";
import {indexTrace} from "./traceLinkIndex.js";
import "./e1Links.css";

export function useTraceLinks(data, setTick) {
  const index = useMemo(() => indexTrace(data), [data]);
  const [method, setMethod] = useState(null);
  const [preview, setPreview] = useState(null);
  const [event, setEvent] = useState(null);

  const reset = useCallback(() => {
    setMethod(null);
    setPreview(null);
    setEvent(null);
    setTick(null);
  }, [setTick]);

  useLayoutEffect(() => { reset(); }, [data, reset]);

  useEffect(() => {
    function escape(e) {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (document.querySelector('.wb-settings[aria-expanded="true"]')) return;
      reset();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [reset]);

  function chooseMethod(id) {
    if (!id) setMethod(null);
    else if (index.method(id)) setMethod(old => old === id ? null : id);
  }

  function select(t, row = null) {
    if (!index.step(t)) return;
    setEvent(row);
    setTick(t);
  }

  return {index, method, preview, setPreview, event, select, chooseMethod, reset};
}
