'use server';
import { z } from 'zod';
import { requireOwner } from '@/lib/supabase/server';
import { adminDatabase } from '@/lib/server/admin';
import type { Result } from '@/lib/types';
import type { MarketState } from '@/lib/market/commands';
import { applyMarketCommand, stableMarketId, marketCommandSchema } from '@/lib/market/commands';
import { readMarketState, commitMarketRecords, replayMarketRequest, runMarketSync, ingestMarketFeed, refreshMarketNotices } from '@/lib/market/server';
import { parseMarketCsv, type CsvKind } from '@/lib/market/csv';
import { projectPortfolio } from '@/lib/market/ledger';
import { marketDay } from '@/lib/market/commands';
type CommandResult={snapshot:MarketState;message:string;undo_id?:string};
function failure(e:unknown):{ok:false;error:string} {
  return {ok:false,error:e instanceof z.ZodError?'Dữ liệu không hợp lệ. Kiểm tra ngày, mã và các số tiền.':e instanceof Error?e.message:'Không thực hiện được thao tác Thị trường.'};
}
export async function loadMarket():Promise<Result<MarketState>> {
  try{const {db,userId}=await requireOwner();return {ok:true,value:await readMarketState(db,userId)};}catch(e){return failure(e);}
}
export async function marketCommand(input:unknown,requestId:string,expectedRevision:number):Promise<Result<CommandResult>> {
  try{
    const {db,userId}=await requireOwner();z.uuid().parse(requestId);z.number().int().nonnegative().parse(expectedRevision);
    if(JSON.stringify(input).length>900000)throw new Error('Yêu cầu quá lớn.');
    const command=marketCommandSchema.parse(input),admin=adminDatabase();
    if(await replayMarketRequest(admin,userId,requestId,command))return {ok:true,value:{snapshot:await readMarketState(db,userId),message:'Yêu cầu này đã được lưu trước đó; không ghi trùng.'}};
    const state=await readMarketState(db,userId);
    if((state.revision||0)!==expectedRevision)throw new Error('Dữ liệu vừa đổi ở phiên khác. Tải lại rồi thử lưu lại.');
    const result=applyMarketCommand(state,command);
    if(!result.operations.length)return {ok:true,value:{snapshot:state,message:result.message}};
    await commitMarketRecords(admin,userId,requestId,expectedRevision,result.operations,command,state.data_revision||null);
    return {ok:true,value:{snapshot:await readMarketState(db,userId),message:result.message,undo_id:result.undo_id}};
  }catch(e){return failure(e);}
}
export async function importMarketData(format:CsvKind,text:string,expectedRevision:number,requestId:string):Promise<Result<CommandResult>> {
  try{
    const {db,userId}=await requireOwner();z.uuid().parse(requestId);z.number().int().nonnegative().parse(expectedRevision);
    z.enum(['bars','actions','ledger','symbols','calendar','financials','news']).parse(format);z.string().max(800000).parse(text);
    let state=await readMarketState(db,userId);
    if((state.revision||0)!==expectedRevision)throw new Error('Dữ liệu vừa đổi. Tải lại trước khi nhập.');
    const parsed=parseMarketCsv(text,format);
    if(parsed.length>2000)throw new Error('Mỗi lần nhập tối đa 2.000 hàng.');
    const admin=adminDatabase();
    if(format==='ledger'){
      const operations=[];
      for(const value of parseMarketCsv(text,'ledger')){
        const id=z.uuid().safeParse(value.id).success?value.id:stableMarketId('import-ledger:'+value.id);
        const previous=state.ledger.find(e=>e.id===id);
        const entry={...value,id,supersedes:value.supersedes||null,voids:value.voids||null};
        if(previous){if(['date','kind','symbol','quantity','price','fee','tax','note'].some(k=>previous[k as keyof typeof previous]!==entry[k as keyof typeof entry]))throw new Error('ID bút toán trùng với nội dung khác.');continue;}
        const next=applyMarketCommand(state,{kind:'ledger',entry});state=next.snapshot;operations.push(...next.operations);
      }
      if(operations.length)await commitMarketRecords(admin,userId,requestId,expectedRevision,operations,undefined,state.data_revision||null);
      return {ok:true,value:{snapshot:await readMarketState(db,userId),message:`Đã nhập ${operations.length} bút toán; bỏ qua bản trùng.`}};
    }
    const candidate={...state,[format]:parsed};
    projectPortfolio({ledger:candidate.ledger,bars:candidate.bars,actions:candidate.actions,calendar:candidate.calendar,rules:candidate.rules,as_of:marketDay()});
    const {data:run,error}=await admin.rpc('market_begin_sync',{p_force:true});
    if(error||!run)throw new Error('Đồng bộ đang chạy. Thử nhập lại sau.');
    try{
      const count=await ingestMarketFeed(admin,run,{[format]:parsed});
      const {error:finishError}=await admin.rpc('market_finish_sync',{p_run:run,p_status:'done',p_detail:`CSV: ${count} bản ghi mới/đính chính.`});
      if(finishError)throw new Error('Dữ liệu đã nhập nhưng chưa ghi được trạng thái. Tải lại trước khi thử lại.');
      let noticeError=false;try{await refreshMarketNotices(admin,userId);}catch{noticeError=true;}
      return {ok:true,value:{snapshot:await readMarketState(db,userId),message:`Đã nhập ${count} bản ghi mới/đính chính; bản trùng được giữ nguyên.${noticeError?' Chưa lưu được thông báo.':''}`}};
    }catch(e){await admin.rpc('market_finish_sync',{p_run:run,p_status:'failed',p_detail:'Không nhập được CSV; kiểm tra định dạng.'});throw e;}
  }catch(e){return failure(e);}
}
export async function syncMarket():Promise<Result<string>> {
  try{const {db}=await requireOwner();const {data,error}=await db.rpc('take_rate',{p_bucket:'market-sync',p_limit:3,p_seconds:300});
    if(error||!data)throw new Error('Chờ vài phút trước khi đồng bộ lại.');
    return {ok:true,value:await runMarketSync(true)};
  }catch(e){return failure(e);}
}
export async function loadMarketAttention():Promise<Result<{notices:MarketState['notices'];revision:number}>> {
  try{
    const {db,userId}=await requireOwner();
    const [{data:items,error},{data:account,error:accountError}]=await Promise.all([
      db.from('market_records').select('payload').eq('user_id',userId).eq('kind','notice').eq('archived',false).contains('payload',{read:false}).order('sequence',{ascending:false}).limit(12),
      db.from('market_accounts').select('revision').eq('user_id',userId).maybeSingle(),
    ]);
    if(error||accountError)throw new Error('Thị trường chưa sẵn sàng.');
    return {ok:true,value:{notices:(items||[]).map(item=>item.payload as MarketState['notices'][number]),revision:Number(account?.revision||0)}};
  }catch(e){return failure(e);}
}
