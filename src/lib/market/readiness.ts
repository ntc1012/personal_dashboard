import type { MarketSnapshot } from './types';
import { marketDay } from './commands';

export function marketReadiness(state:MarketSnapshot,now=new Date().toISOString()) {
  const today=marketDay(now);
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',hourCycle:'h23'}).format(new Date(now)));
  // EOD jobs run at17:05; manual morning refresh must not require an unfinished daily candle.
  const through=hour>=16?today:new Date(Date.parse(today+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  const symbols=[...new Set([...state.watchlist.map(w=>w.symbol),...state.ledger.filter(e=>e.symbol).map(e=>e.symbol)])];
  const missing_symbols:string[]=[],expected_sessions:Record<string,string>={};
  let calendar_complete=true;
  for(const symbol of symbols) {
    const exchange=state.symbols.find(s=>s.symbol===symbol)?.exchange;
    const calendar=state.calendar.filter(s=>(!s.exchange||s.exchange===exchange)&&s.date<=through);
    const expected=calendar.filter(s=>s.open).map(s=>s.date).sort().at(-1);
    if(!calendar.some(s=>s.date===through)||!expected){calendar_complete=false;continue;}
    expected_sessions[symbol]=expected;
    if(!state.bars.some(b=>b.symbol===symbol&&b.date===expected))missing_symbols.push(symbol);
  }
  const ready=calendar_complete&&missing_symbols.length===0;
  const detail=!calendar_complete?'Thiếu lịch phiên để xác nhận độ mới.':missing_symbols.length?'Thiếu nến phiên hoàn tất: '+missing_symbols.join(', ')+'.':'Đủ nến theo lịch phiên đã khai báo.';
  return {ready,calendar_complete,missing_symbols,expected_sessions,through,detail};
}
