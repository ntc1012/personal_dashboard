import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { adminDatabase } from '../server/admin';
import { emptyMarketSnapshot } from './demo';
import type { MarketSnapshot, MarketSymbol, MarketBar, MarketAction, MarketFinancial, MarketNews, MarketSession } from './types';
import { marketActionSchema, marketBarSchema, marketFinancialSchema, marketNewsSchema, marketSessionSchema, marketSymbolSchema, marketRulesSchema, ledgerEntrySchema } from './schemas';
import { type MarketState, type MarketRecord, applyMarketCommand, stableMarketId, evaluateMarketNotices, marketDay } from './commands';
import { fetchMarketFeed, marketSourceStatus, type MarketFeed } from './provider';
import { readConsistentPrivate } from './consistency';
import { marketReadiness } from './readiness';
import { classifyCapture } from '../capture';

type DbRecord={id:string;kind:MarketRecord['kind'];payload:Record<string,unknown>;archived:boolean};
type DataRow={kind:string;key:string;payload:Record<string,unknown>;source:string;version:number;fetched_at:string};
async function checked<T>(value:PromiseLike<{data:T;error:unknown}>):Promise<T> {
  const r=await value;if(r.error)throw new Error('Database Thị trường chưa sẵn sàng. Chạy migration market_module rồi thử lại.');return r.data;
}
async function rows<T>(page:(start:number,end:number)=>PromiseLike<{data:T[]|null;error:unknown}>):Promise<T[]> {
  const result:T[]=[];
  for(let start=0;start<100000;start+=1000){const part=await checked(page(start,start+999));result.push(...part||[]);if(!part||part.length<1000)return result;}
  throw new Error('Dữ liệu vượt giới hạn tải an toàn; thu hẹp phạm vi trước khi tiếp tục.');
}
export async function readMarketState(db:SupabaseClient,userId:string):Promise<MarketState> {
  const readRevision=async()=>Number((await checked(db.from('market_accounts').select('revision').eq('user_id',userId).maybeSingle()))?.revision||0);
  const readDataRevision=async()=>String((await checked(db.from('market_sync_runs').select('id').eq('status','done').order('finished_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle()))?.id||'');
  const dataRevision=await readDataRevision();
  const [{revision,records},audit,runs]=await Promise.all([
    readConsistentPrivate(readRevision,()=>rows<DbRecord>((start,end)=>db.from('market_records').select('id,kind,payload,archived').eq('user_id',userId).eq('archived',false).order('sequence').range(start,end))),
    checked(db.from('market_audit').select('id,created_at,operations').eq('user_id',userId).order('id',{ascending:false}).limit(30)),
    checked(db.from('market_sync_runs').select('id,status,detail,started_at,finished_at').order('started_at',{ascending:false}).limit(12)),
  ]);
  const state:MarketState={...emptyMarketSnapshot(),configured:true,revision,data_revision:dataRevision||null,notes:[],source_status:marketSourceStatus(),audit:(audit||[]).map(a=>({...a,id:String(a.id)}))};
  for(const record of records){const p=record.payload;
    switch(record.kind){
      case 'watchlist':state.watchlist.push({symbol:String(p.symbol)});break;
      case 'ledger':state.ledger.push(ledgerEntrySchema.parse(p));break;
      case 'journal':state.journal.push(p as unknown as MarketSnapshot['journal'][number]);break;
      case 'alert':state.alerts.push(p as unknown as MarketSnapshot['alerts'][number]);break;
      case 'notice':state.notices.push(p as unknown as MarketSnapshot['notices'][number]);break;
      case 'backtest':state.backtests.push(p as unknown as MarketSnapshot['backtests'][number]);break;
      case 'rules':state.rules=marketRulesSchema.parse(p);break;
      case 'note':state.notes!.push(p as unknown as NonNullable<MarketState['notes']>[number]);break;
    }
  }
  const tracked=[...new Set([...state.watchlist.map(w=>w.symbol),...state.ledger.filter(e=>e.symbol).map(e=>e.symbol),'VNINDEX','HNX','UPCOM'])];
  const datasets=await rows<DataRow>((start,end)=>db.from('market_data_current').select('kind,key,payload,source,version,fetched_at').or(`symbol.in.(${tracked.join(',')}),symbol.eq.`).order('kind').order('key').order('source').range(start,end));
  // Latest fetched source wins per key; raw/adjusted bars have separate keys.
  const selected=new Map<string,DataRow>();
  for(const row of datasets){const key=row.kind+':'+row.key;const old=selected.get(key);if(!old||row.fetched_at>old.fetched_at)selected.set(key,row);}
  for(const row of selected.values()){
    const p={...row.payload,source:row.source};
    switch(row.kind){
      case 'symbol':state.symbols.push(marketSymbolSchema.parse(p));break;
      case 'bar':state.bars.push(marketBarSchema.parse({...p,version:String(row.version),fetched_at:row.fetched_at}));break;
      case 'action':state.actions.push(marketActionSchema.parse(p));break;
      case 'financial':state.financials.push(marketFinancialSchema.parse(p));break;
      case 'news':state.news.push(marketNewsSchema.parse(p));break;
      case 'calendar':state.calendar.push(marketSessionSchema.parse(p));break;
    }
  }
  for(const record of records.filter(r=>r.kind==='watchlist'))if(!state.symbols.some(s=>s.symbol===record.payload.symbol)){
    state.symbols.push({symbol:String(record.payload.symbol),name:String(record.payload.name||record.payload.symbol),exchange:record.payload.exchange==='HNX'?'HNX':record.payload.exchange==='UPCOM'?'UPCOM':'HOSE',industry:'Chưa phân ngành',type:'stock',active:true});
  }
  for(const [symbol,name,exchange] of [['VNINDEX','VN-Index','HOSE'],['HNX','HNX-Index','HNX']] as const)
    if(!state.symbols.some(s=>s.symbol===symbol))state.symbols.push({symbol,name,exchange,industry:'Chỉ số thị trường',type:'index',active:true});
  state.bars.sort((a,b)=>a.date.localeCompare(b.date)||a.symbol.localeCompare(b.symbol));
  state.runs=(runs||[]).map(run=>({id:run.id,status:run.status,started_at:run.started_at,finished_at:run.finished_at||undefined,error:run.detail}));
  if(dataRevision!==await readDataRevision())throw new Error('Nguồn thị trường vừa được cập nhật. Tải lại snapshot rồi thử lại.');
  state.readiness=marketReadiness(state);
  return state;
}
export async function commitMarketRecords(db:SupabaseClient,userId:string,requestId:string,revision:number,operations:MarketRecord[],command?:unknown,dataRevision:string|null=null) {
  const {data,error}=await db.rpc('market_commit',{p_user:userId,p_request:requestId,p_expected:revision,p_operations:operations,p_command:command||null,p_data_revision:dataRevision});
  if(error){if(/version_conflict/.test(error.message))throw new Error('Dữ liệu vừa đổi ở phiên khác. Tải lại rồi thử lưu lại.');
    if(/request_mismatch/.test(error.message))throw new Error('Mã yêu cầu đã được dùng với nội dung khác.');
    throw new Error('Không ghi được dữ liệu Thị trường; không có thay đổi nào được áp dụng.');}
  return Number(data);
}
export async function replayMarketRequest(db:SupabaseClient,userId:string,requestId:string,command:unknown) {
  const {data,error}=await db.rpc('market_replay',{p_user:userId,p_request:requestId,p_command:command});
  if(error)throw new Error('Mã yêu cầu đã được dùng với nội dung khác.');return data!==null;
}
export function datasetRows(kind:string,data:unknown[]) {
  return data.map(value=>{
    let p=value as Record<string,unknown>;
    if(kind==='news'){
      const normalized=classifyCapture(String(p.url)).normalizedUrl;
      if(!normalized)throw new Error('Liên kết tin không hợp lệ.');
      p={...p,url:normalized,id:stableMarketId('news:'+p.symbol+':'+normalized)};
    }
    const symbol=String(p.symbol||'');
    const key=kind==='bar'?`${symbol}:${p.date}:${p.price_mode}`:kind==='symbol'?symbol:kind==='calendar'?`${p.exchange||'ALL'}:${p.date}`:String(p.id);
    return {key,symbol,date:typeof p.date==='string'?p.date:null,source:String(p.source||'CSV · người dùng'),payload:p};
  });
}
export async function ingestMarketFeed(db:SupabaseClient,runId:string,feed:Partial<MarketFeed>) {
  const kinds={symbols:'symbol',bars:'bar',actions:'action',financials:'financial',news:'news',calendar:'calendar'} as const;
  let imported=0;
  for(const [plural,kind] of Object.entries(kinds)){
    const list=feed[plural as keyof MarketFeed]||[];
    for(let i=0;i<list.length;i+=1500){const count=await checked(db.rpc('market_ingest',{p_run:runId,p_kind:kind,p_rows:datasetRows(kind,list.slice(i,i+1500))}));imported+=Number(count||0);}
  }
  return imported;
}
export async function saveSystemNotices(db:SupabaseClient,userId:string,notices:MarketSnapshot['notices']) {
  if(!notices.length)return;
  for(let attempt=0;attempt<3;attempt++){
    const state=await readMarketState(db,userId);
    const fresh=notices.filter(n=>!state.notices.some(existing=>existing.id===n.id));
    if(!fresh.length)return;
    try{await commitMarketRecords(db,userId,crypto.randomUUID(),state.revision||0,fresh.map(n=>({id:n.id,kind:'notice',payload:{...n}})),undefined,state.data_revision||null);return;}
    catch(e){if(attempt===2||!(e instanceof Error&&e.message.includes('phiên khác')))throw e;}
  }
}
export async function refreshMarketNotices(db:SupabaseClient,userId:string) {
  await saveSystemNotices(db,userId,evaluateMarketNotices(await readMarketState(db,userId)));
}
export async function runMarketSync(force=false) {
  const db=adminDatabase(),userId=process.env.JARVIS_OWNER_ID!;
  const runId=await checked(db.rpc('market_begin_sync',{p_force:force}));
  if(!runId)return 'Lượt đồng bộ đang chạy hoặc chưa đến lần thử tiếp theo.';
  try{
    const state=await readMarketState(db,userId),end=marketDay();
    await saveSystemNotices(db,userId,evaluateMarketNotices(state));
    const start=new Date(Date.parse(end+'T00:00:00Z')-400*86400000).toISOString().slice(0,10);
    const tracked=new Set([...state.watchlist.map(w=>w.symbol),...state.ledger.filter(e=>e.symbol).map(e=>e.symbol)]);
    const symbols=state.symbols.filter(s=>tracked.has(s.symbol)||s.type==='index');
    if(!process.env.MARKET_FEED_URL&&!(process.env.MARKET_DNSE_API_KEY&&process.env.MARKET_DNSE_API_SECRET)){
      const detail='Chưa có nguồn tự động. Đã kiểm tra lịch xem lại; nhập CSV hoặc cấu hình nguồn trên server.';
      await checked(db.rpc('market_finish_sync',{p_run:runId,p_status:'done',p_detail:detail}));return detail;
    }
    if(!process.env.MARKET_FEED_URL&&symbols.length>20)throw new Error('DNSE tối đa 20 mã/lượt tính cả chỉ số; dùng nguồn JSON gom lô cho danh sách lớn hơn.');
    const feed=await fetchMarketFeed(symbols,start,end);
    const imported=await ingestMarketFeed(db,String(runId),feed);
    const watchedBars=feed.bars.filter(b=>tracked.has(b.symbol));
    const candidate={...state,bars:[...state.bars,...feed.bars],calendar:feed.calendar.length?feed.calendar:state.calendar};
    const readiness=marketReadiness(candidate);
    const detail=`Đã lưu ${imported} bản ghi mới/đính chính. ${watchedBars.length?'Phiên mới nhất '+watchedBars.map(b=>b.date).sort().at(-1)+'.':'Chưa có nến cho watchlist.'} ${readiness.detail}`;
    await checked(db.rpc('market_finish_sync',{p_run:runId,p_status:'done',p_detail:detail}));
    try{await refreshMarketNotices(db,userId);}catch{return detail+' Chưa lưu được thông báo; thử Tải lại.';}
    return detail;
  }catch(e){
    // Never retain provider response bodies or key-bearing request details in logs.
    const detail=e instanceof z.ZodError?'Nguồn dữ liệu sai định dạng; bản tốt lần trước được giữ.':e instanceof Error?e.message:'Không kết nối được nguồn thị trường.';
    const safe=detail.includes('https:')?'Không truy cập được nguồn; kiểm tra URL và cấu hình server.':detail.slice(0,500);
    await db.rpc('market_finish_sync',{p_run:runId,p_status:'failed',p_detail:safe});
    await saveSystemNotices(db,userId,[{id:stableMarketId('sync-error:'+marketDay()),kind:'sync',message:`Thị trường: ${safe}`,created_at:new Date().toISOString(),read:false}]).catch(()=>{});
    throw new Error(safe);
  }
}
