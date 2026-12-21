import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";

type State = {online:boolean;worker:null|{account_number:string;server:string;symbol:string;received_at:string|null;report:null|{mt5Connected:boolean;localOrdersEnabled:boolean;capabilities?:string[]}};
 scanSession:null|{state:string;expires_at:string;last_reason:string|null};commands:{id:string;kind:string;state:string;result:null|{status:string;reason:string;detail?:string;order:string}}[]};
export function ScalpingControls({preview=false}:{preview?:boolean}) {
 const [state,setState]=useState<State|null>(null),[message,setMessage]=useState(""),[lot,setLot]=useState("0.01"),[busy,setBusy]=useState(false),[reviewed,setReviewed]=useState(false);
 const [clock,setClock]=useState(0);
 async function refresh(){if(preview)return;try{const r=await memberFetch('/api/cb/owner/vps',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error();setState(await r.json());}catch{setState(previous=>previous?{...previous,online:false}:null);}}
 useEffect(()=>{setClock(Date.now());void refresh();const t=setInterval(()=>{setClock(Date.now());void refresh();},5000);return()=>clearInterval(t);},[preview]);
 const w=state?.worker,report=w?.report;
 const online=state?.online===true && Boolean(w?.received_at) && clock-new Date(w!.received_at!).getTime()>=0 && clock-new Date(w!.received_at!).getTime()<45000 && report?.mt5Connected===true;
 const running=state?.scanSession?.state==='scanning' && Date.parse(state.scanSession.expires_at)>clock && online;
 const compatible=report?.capabilities?.includes('bounded-scan-v1')===true;
 async function action(kind:'session'|'stop'){
  if(preview){setMessage('Layout preview only; no worker command sent.');return;}
  if(kind==='session' && !window.confirm('Start scanning for up to 10 minutes and allow the first qualifying order on your DEMO account? It stops after an entry, rejection, connection loss or expiry. Existing positions are not closed by Stop.'))return;
  setBusy(true);setMessage('');try{const r=await memberFetch(`/api/cb/owner/vps/${kind}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(kind==='session'?{requestedLots:Number(lot),confirmDemo:true,sessionAndNewsReviewed:reviewed}:{})});const v=await r.json();if(!r.ok)throw new Error(v.error||'Not confirmed.');setMessage(v.notice||'Request accepted; waiting for worker result.');await refresh();}catch(e){setMessage(e instanceof Error?e.message:'Request failed.');}finally{setBusy(false);setReviewed(false);}}
 return <section className="cw-panel"><header className="cw-panel-heading"><div><h2>Trading bot</h2><p>{w?`Account ••••${w.account_number.slice(-4)} · ${w.server} · ${w.symbol}`:'Your saved trading account'}</p></div><span className="cw-tag">{running?'SCANNING':online?'CONNECTED · STOPPED':'OFFLINE'}</span></header>
 <p className="cw-help">{running?'Checking each completed M1 candle automatically. No need to click Evaluate again.': 'Start scans for up to 10 minutes and stops after the first qualifying entry. A signal is not guaranteed.'}</p>
 <label className="cw-field" style={{maxWidth:280}}><span>Lot size ceiling</span><input type="number" min="0.01" max="1" step="0.01" value={lot} onChange={e=>setLot(e.target.value)} disabled={running}/></label>
 <label className="cw-check-field"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)} disabled={running}/><span>I have reviewed the current session and relevant news for this account test.</span></label>
 <div className="cw-actions"><button className="cw-primary" disabled={preview||busy||running||!online||!compatible||!report?.localOrdersEnabled||!reviewed||!Number.isFinite(Number(lot))||Number(lot)<.01||Number(lot)>1} onClick={()=>void action('session')}>Start bot</button><button className="cw-secondary" disabled={preview||busy||!state?.worker} onClick={()=>void action('stop')}>Stop bot</button><button className="cw-secondary" onClick={()=>{if(preview)setMessage('Layout preview only; no account checked.');else void refresh();}}>Refresh status</button></div>
 {!compatible && <p className="cw-help">The installed worker needs the bounded-scan update before Start is available. Your saved connection and key stay unchanged.</p>}
 {compatible && !report?.localOrdersEnabled && <p className="cw-help">Execution is locally disarmed on Windows. Website Start cannot override that.</p>}
 <p className="cw-help">Account type: Demo. Stop blocks future entries; it does not close an existing position or cancel an already-delivered order. Reconnection/restart never rearms this session.</p>
 {state?.scanSession && <p role="status" className="cw-notice">Session: {running?'scanning':state.scanSession.state==='scanning'?'waiting for fresh worker / expiry':state.scanSession.state} · {state.scanSession.last_reason||'No completed decision yet'}</p>}
 {message&&<p role="status" className="cw-notice">{message}</p>}
 <h3 className="mt-5">Latest decisions</h3>{state?.commands.length?<div className="cw-table-scroll"><table><thead><tr><th>State</th><th>Decision</th><th>Order</th></tr></thead><tbody>{state.commands.slice(0,6).map(c=><tr key={c.id}><td>{c.state}</td><td>{c.result?`${c.result.status} · ${c.result.detail||c.result.reason}`:'Waiting for acknowledgement'}</td><td>{c.result?.order||'—'}</td></tr>)}</tbody></table></div>:<p className="cw-help">No recorded decisions loaded. No simulated fills are shown.</p>}
 </section>;
}
