import { z } from 'zod';
import type { LedgerEntry, MarketSnapshot, MarketNotice, MarketJournal, MarketAlert, BacktestInput } from './types';
import { ledgerEntrySchema, marketRulesSchema, dateSchema } from './schemas';
import { effectiveLedger, projectPortfolio, validateTrade } from './ledger';
import { runBacktest } from './backtest';
import { stableMarketId, canonicalMarketJson } from './identity';
export { stableMarketId } from './identity';

const uuid=z.string().uuid();
export const symbolSchema=z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,12}$/,'Mã gồm 2–12 chữ cái hoặc số.');
const text=z.string().max(10000);
export const journalSchema=z.object({id:uuid,symbol:symbolSchema,date:dateSchema,thesis:text.min(1),risks:text,
  checklist:z.array(z.string().max(300)).max(50),review_date:dateSchema.nullable(),created_at:z.string().datetime(),
  review_trigger:z.enum(['date','price_above','price_below','disclosure']).optional(),review_price:z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  outcome:z.enum(['good','bad','unclear']).optional(),outcome_note:text.optional()}).strict().refine(j=>!['price_above','price_below'].includes(j.review_trigger||'')||j.review_price!=null,'Price reminder needs a threshold');
export const alertSchema=z.object({id:uuid,symbol:symbolSchema,kind:z.enum(['above','below','volume','disclosure']),threshold:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),enabled:z.boolean()}).strict();
export const marketCommandSchema=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('watch'),symbol:symbolSchema,enabled:z.boolean(),exchange:z.enum(['HOSE','HNX','UPCOM']).optional(),name:z.string().max(200).optional()}).strict(),
  z.object({kind:z.literal('ledger'),entry:ledgerEntrySchema.and(z.object({id:uuid,created_at:z.string().datetime(),supersedes:uuid.nullable().optional(),voids:uuid.nullable().optional()}))}).strict(),
  z.object({kind:z.literal('undo'),id:uuid}).strict(),
  z.object({kind:z.literal('journal'),entry:journalSchema}).strict(),
  z.object({kind:z.literal('alert'),entry:alertSchema}).strict(),
  z.object({kind:z.literal('notice'),id:uuid}).strict(),
  z.object({kind:z.literal('note'),id:uuid,symbol:symbolSchema,text}).strict(),
  z.object({kind:z.literal('rules'),rules:marketRulesSchema}).strict(),
  z.object({kind:z.literal('delete'),entity:z.enum(['journal','alert','note']),id:uuid}).strict(),
  z.object({kind:z.literal('backtest'),symbol:symbolSchema,start:dateSchema,end:dateSchema,initial_cash:z.number().int().min(1).max(1_000_000_000_000),fast:z.number().int().min(1).max(200),slow:z.number().int().min(2).max(300),price_mode:z.enum(['raw','adjusted'])}).strict(),
  z.object({kind:z.literal('replay'),id:uuid}).strict(),
]);
export type MarketCommandInput=z.input<typeof marketCommandSchema>;
export type MarketRecord={id:string;kind:'watchlist'|'ledger'|'journal'|'alert'|'notice'|'backtest'|'rules'|'note';payload:Record<string,unknown>;archived?:boolean};
export type MarketNote={id:string;symbol:string;text:string;updated_at:string};
export type MarketState=MarketSnapshot & {data_revision?:string|null;readiness?:{ready:boolean;calendar_complete:boolean;missing_symbols:string[];expected_sessions:Record<string,string>;through:string;detail:string};notes?:MarketNote[];audit?:{id:string;created_at:string;operations:unknown}[];source_status?:string};

export function marketDay(now=new Date().toISOString()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
}
function replace<T extends {id:string}>(rows:T[],entry:T) {return [...rows.filter(r=>r.id!==entry.id),entry];}
export function applyMarketCommand(original:MarketState,raw:unknown,now=new Date().toISOString()) {
  const command=marketCommandSchema.parse(raw);
  const snapshot=structuredClone(original),operations:MarketRecord[]=[];
  const put=(kind:MarketRecord['kind'],id:string,payload:object,archived=false)=>operations.push({kind,id,payload:payload as Record<string,unknown>,archived});
  const today=marketDay(now);
  const portfolioInput=()=>({ledger:snapshot.ledger,bars:snapshot.bars,actions:snapshot.actions,calendar:snapshot.calendar,rules:snapshot.rules,as_of:today});
  let message='Đã lưu.',undo_id:string|undefined;
  switch(command.kind) {
    case 'watch': {
      const exists=snapshot.watchlist.some(w=>w.symbol===command.symbol);
      if(command.enabled&&!exists&&snapshot.watchlist.length>=50)throw new Error('Watchlist tối đa 50 mã.');
      snapshot.watchlist=snapshot.watchlist.filter(w=>w.symbol!==command.symbol);
      if(command.enabled)snapshot.watchlist.push({symbol:command.symbol});
      put('watchlist',stableMarketId('watch:'+command.symbol),{symbol:command.symbol,exchange:command.exchange,name:command.name},!command.enabled);
      message=command.enabled?`Đã theo dõi ${command.symbol}.`:`Đã bỏ theo dõi ${command.symbol}.`;break;
    }
    case 'ledger': {
      const entry=command.entry as LedgerEntry;
      if(snapshot.ledger.some(e=>e.id===entry.id))throw new Error('Bút toán đã tồn tại.');
      if(['buy','sell'].includes(entry.kind)&&!entry.note.trim())throw new Error('Ghi lý do giao dịch để lưu vào nhật ký.');
      const errors=validateTrade(entry,portfolioInput());
      if(errors.length)throw new Error(errors.join(' · '));
      snapshot.ledger.push(entry);put('ledger',entry.id,entry);undo_id=entry.id;
      const labels={deposit:'Nạp vốn',withdrawal:'Rút vốn',buy:'Mua mô phỏng',sell:'Bán mô phỏng'};
      message=`Đã ghi: ${labels[entry.kind]}${entry.symbol?' · '+entry.symbol:''} · ${entry.quantity.toLocaleString('vi-VN')} × ${entry.price.toLocaleString('vi-VN')} đ.`;break;
    }
    case 'undo': {
      const target=effectiveLedger(snapshot.ledger).find(e=>e.id===command.id);
      if(!target)throw new Error('Bút toán không còn hiệu lực hoặc đã được hoàn tác.');
      const entry={...target,id:crypto.randomUUID(),created_at:now,voids:target.id,supersedes:null};
      const ledger=[...snapshot.ledger,entry];projectPortfolio({...portfolioInput(),ledger});
      snapshot.ledger=ledger;put('ledger',entry.id,entry);message='Đã hoàn tác; bút toán gốc vẫn được giữ trong lịch sử.';break;
    }
    case 'journal': snapshot.journal=replace(snapshot.journal,command.entry as MarketJournal);put('journal',command.entry.id,command.entry);message='Đã lưu giả thuyết và lịch xem lại.';break;
    case 'alert': snapshot.alerts=replace(snapshot.alerts,command.entry as MarketAlert);put('alert',command.entry.id,command.entry);message='Đã lưu cảnh báo cuối ngày.';break;
    case 'notice': {
      const item=snapshot.notices.find(n=>n.id===command.id);if(!item)throw new Error('Không tìm thấy thông báo.');
      item.read=true;put('notice',item.id,item);message='Đã đánh dấu xem.';break;
    }
    case 'note': {
      const note={id:command.id,symbol:command.symbol,text:command.text,updated_at:now};
      snapshot.notes=replace(snapshot.notes||[],note);put('note',note.id,note);message='Đã lưu ghi chú mã.';break;
    }
    case 'delete': {
      const key=command.entity==='journal'?'journal':command.entity==='alert'?'alerts':'notes';
      const rows=(snapshot[key]||[]) as {id:string}[];
      const item=rows.find(r=>r.id===command.id);if(!item)throw new Error('Mục không còn tồn tại.');
      if(key==='journal')snapshot.journal=snapshot.journal.filter(r=>r.id!==command.id);
      if(key==='alerts')snapshot.alerts=snapshot.alerts.filter(r=>r.id!==command.id);
      if(key==='notes')snapshot.notes=snapshot.notes?.filter(r=>r.id!==command.id);
      put(command.entity,command.id,item,true);message='Đã lưu trữ mục; bản ghi còn trong nhật ký thao tác.';break;
    }
    case 'rules': snapshot.rules=command.rules;put('rules',stableMarketId('rules'),command.rules);projectPortfolio(portfolioInput());message='Đã lưu quy tắc mô phỏng.';break;
    case 'backtest': {
      const input:BacktestInput={...command,bars:snapshot.bars.filter(b=>b.symbol===command.symbol),actions:snapshot.actions.filter(a=>a.symbol===command.symbol),financials:snapshot.financials.filter(f=>f.symbol===command.symbol),calendar:snapshot.calendar,rules:snapshot.rules,as_of:now};
      const result=runBacktest(input);result.id=stableMarketId('backtest:'+result.id);
      snapshot.backtests=replace(snapshot.backtests,result);put('backtest',result.id,result);
      message='Đã chạy và lưu backtest cùng snapshot đầu vào.';break;
    }
    case 'replay': {
      const saved=snapshot.backtests.find(b=>b.id===command.id);if(!saved)throw new Error('Không tìm thấy snapshot.');
      const result=runBacktest(saved.input);
      if(result.engine_version!==saved.engine_version||result.final_nav!==saved.final_nav||canonicalMarketJson(result.trades)!==canonicalMarketJson(saved.trades)||canonicalMarketJson(result.equity)!==canonicalMarketJson(saved.equity))throw new Error('Kết quả phát lại khác bản đã lưu. Giữ snapshot gốc để kiểm tra phiên bản engine.');
      message='Đã phát lại: NAV, giao dịch và đường vốn khớp snapshot đã lưu.';break;
    }
  }
  return {snapshot,operations,message,undo_id};
}
export function evaluateMarketNotices(s:MarketSnapshot,now=new Date().toISOString()):MarketNotice[] {
  const notices:MarketNotice[]=[];
  const add=(key:string,kind:string,message:string)=>{
    const id=stableMarketId(key);if(!s.notices.some(n=>n.id===id))notices.push({id,kind,message,created_at:now,read:false});
  };
  const today=marketDay(now);
  for(const alert of s.alerts.filter(a=>a.enabled)) {
    if(alert.kind==='disclosure'){
      for(const news of s.news.filter(n=>n.kind==='disclosure'&&n.symbol===alert.symbol&&marketDay(n.published_at)===today))
        add(`news:${alert.id}:${news.id}`,'disclosure',`${alert.symbol} · ${news.title}`);
      continue;
    }
    const rank={raw:0,unverified:1,adjusted:2};
    const all=s.bars.filter(b=>b.symbol===alert.symbol&&b.date<=today).sort((a,b)=>rank[a.price_mode]-rank[b.price_mode]||b.date.localeCompare(a.date)||b.as_of.localeCompare(a.as_of));
    const chosen=all[0];if(!chosen)continue;
    const bars=all.filter(b=>b.source===chosen.source&&b.price_mode===chosen.price_mode).sort((a,b)=>b.date.localeCompare(a.date)||b.as_of.localeCompare(a.as_of));
    const distinct=new Map<string,typeof chosen>();for(const b of bars)if(!distinct.has(b.date))distinct.set(b.date,b);
    const dates=[...distinct.values()],current=dates[0],previous=dates[1];
    if(!current||!previous||current.source!==previous.source||current.price_mode!==previous.price_mode)continue;
    if((alert.kind==='above'&&previous.close<alert.threshold&&current.close>=alert.threshold)||
      (alert.kind==='below'&&previous.close>alert.threshold&&current.close<=alert.threshold))
      add(`alert:${alert.id}:${current.date}`,'price',`${alert.symbol} ${alert.kind==='above'?'vượt':'xuống'} ${alert.threshold.toLocaleString('vi-VN')} đ · phiên ${current.date}.`);
    if(alert.kind==='volume'&&previous.volume>0&&current.volume*100>=previous.volume*alert.threshold)
      add(`alert:${alert.id}:${current.date}`,'volume',`${alert.symbol}: khối lượng ${Math.round(current.volume/previous.volume*100)}% phiên trước · ${current.date}.`);
  }
  for(const journal of s.journal){
    if(journal.outcome&&journal.outcome!=='unclear')continue;
    const trigger=journal.review_trigger||'date';
    if(trigger==='date'&&journal.review_date&&journal.review_date<=today)
      add(`review:${journal.id}:${journal.review_date}`,'review',`Đến lịch xem lại ${journal.symbol}: ${journal.thesis.slice(0,150)}`);
    if(trigger==='price_above'||trigger==='price_below'){
      const bar=s.bars.filter(b=>b.symbol===journal.symbol&&b.date<=today&&b.price_mode==='raw').sort((a,b)=>b.date.localeCompare(a.date)||b.as_of.localeCompare(a.as_of))[0];
      if(bar&&journal.review_price!=null&&(trigger==='price_above'?bar.close>=journal.review_price:bar.close<=journal.review_price))
        add(`review-price:${journal.id}:${trigger}:${journal.review_price}`,'review',`Xem lại ${journal.symbol}: giá đóng cửa ${bar.close.toLocaleString('vi-VN')} đ · ${bar.date}.`);
    }
    if(trigger==='disclosure')for(const news of s.news.filter(n=>n.kind==='disclosure'&&n.symbol===journal.symbol&&n.published_at>=journal.created_at))
      add(`review-event:${journal.id}:${news.id}`,'review',`Xem lại ${journal.symbol}: ${news.title}`);
  }
  return notices;
}
