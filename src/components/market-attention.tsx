'use client';
import { useEffect, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { ArrowUpRight, Check } from 'lucide-react';
import { loadMarketAttention, marketCommand } from '@/app/market-actions';
import type { MarketNotice } from '@/lib/market/types';

export default function MarketAttention({mode,onOpen}:{mode:'demo'|'cloud';onOpen:()=>void}) {
  const [data,setData]=useState<{notices:MarketNotice[];revision:number}>({notices:[],revision:0});
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    if(mode==='demo')return;
    let stopped=false,timer:ReturnType<typeof setTimeout>|undefined;
    async function refresh(){try{const result=await loadMarketAttention();if(!stopped&&result.ok){setData(result.value);setError('');}}catch{/* Keep the last checked notices during a reconnect. */}}
    function schedule(){clearTimeout(timer);timer=setTimeout(()=>void refresh(),600);}
    function visible(){if(!document.hidden)schedule();}
    void refresh();window.addEventListener('jarvis:market-changed',schedule);document.addEventListener('visibilitychange',visible);
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const db=url&&key?createBrowserClient(url,key):null;
    const channel=db?.channel('jarvis-market-attention').on('postgres_changes',{event:'*',schema:'public',table:'market_accounts'},schedule).subscribe();
    return ()=>{stopped=true;clearTimeout(timer);window.removeEventListener('jarvis:market-changed',schedule);document.removeEventListener('visibilitychange',visible);if(channel)void db?.removeChannel(channel);};
  },[mode]);
  if(!data.notices.length)return null;
  return <section className="panel module-panel" aria-label="Cần xem từ Thị trường">
    <div className="module-toolbar"><h2>Cần xem · Thị trường</h2><button className="button secondary" onClick={onOpen}>Mở Thị trường <ArrowUpRight size={16}/></button></div>
    {data.notices.map(notice=><div className="connected-row" key={notice.id}><p>{notice.message}</p><button className="icon-button" disabled={busy} aria-label={'Đã xem: '+notice.message} onClick={async()=>{
      setBusy(true);setError('');try{const result=await marketCommand({kind:'notice',id:notice.id},crypto.randomUUID(),data.revision);if(!result.ok)throw new Error(result.error);setData({notices:result.value.snapshot.notices.filter(n=>!n.read),revision:result.value.snapshot.revision||0});}catch(e){setError(e instanceof Error?e.message:'Chưa đánh dấu được.');}finally{setBusy(false);}
    }}><Check size={16}/></button></div>)}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
