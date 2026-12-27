import { useEffect, useRef } from "react";
import { X } from "lucide-react";

export default function AssistantDrawer({ title, closeLabel, onClose, children }) {
  const closeRef = useRef(null);
  const drawerRef = useRef(null);
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeHandler.current();
      } else if (event.key === "Tab") {
        const focusable = [...drawerRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return <div className="assistant-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside ref={drawerRef} className="assistant-drawer" role="dialog" aria-modal="true" aria-labelledby="assistant-drawer-title">
      <div className="assistant-drawer-heading">
        <h2 id="assistant-drawer-title">{title}</h2>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={closeLabel}><X size={20} /></button>
      </div>
      {children}
    </aside>
  </div>;
}
