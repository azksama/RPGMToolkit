import {useState} from 'react';
import {invoke,isTauri} from '@tauri-apps/api/core';
import {Copy,DownloadSimple} from '@phosphor-icons/react';
import {report,type Problem} from './diagnostics';

export function DiagnosticPanel({items}:{items:Problem[]}) {
  const [feedback,setFeedback]=useState(''),[busy,setBusy]=useState(false);
  const content=report(items);
  async function output(action:'copy'|'save') {
    if(busy)return;
    setBusy(true);setFeedback('');
    try {
      if(isTauri())await invoke('diagnostic_output',{action,report:content});
      else if(action==='copy')await navigator.clipboard.writeText(content);
      else {
        const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
        const link=document.createElement('a');link.href=url;link.download='rpgm-toolkit-diagnostic.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      setFeedback(action==='copy'?'Rapport copié.':'Rapport enregistré.');
    }catch(e){if(!String(e).includes('CANCELLED'))setFeedback(action==='copy'?'Copie indisponible. Sélectionnez le texte du rapport.':'Enregistrement impossible.');}
    finally{setBusy(false);}
  }
  return <section className="panel diagnostic-panel">
    <h2>Rapport anonyme</h2>
    {!items.length?<p>Aucun problème enregistré.</p>:<>
      <label htmlFor="diagnostic-report">{items.length===1?'1 problème':items.length+' problèmes'}</label>
      <textarea id="diagnostic-report" readOnly value={content} spellCheck={false}/>
      <div className="diagnostic-actions">
        <button className="primary" disabled={busy} onClick={()=>output('copy')}><Copy size={18}/>Copier le rapport</button>
        <button className="secondary" disabled={busy} onClick={()=>output('save')}><DownloadSimple size={18}/>Exporter en .txt</button>
      </div>
      {feedback&&<p role="status">{feedback}</p>}
    </>}
  </section>;
}
