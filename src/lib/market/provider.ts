import 'server-only';
import { createHmac, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { safeHttp, publicUrl } from '../server/safe-http';
import { marketActionSchema, marketSymbolSchema, marketSessionSchema, marketFinancialSchema, marketNewsSchema, marketBarSchema, dateSchema } from './schemas';
import type { MarketBar, MarketSymbol, MarketSnapshot } from './types';
import { symbolSchema } from './commands';

const feedSchema=z.object({source:z.string().trim().min(1).max(200),as_of:z.string().datetime({offset:true}),
  price_unit:z.enum(['VND','thousand_VND','points']),price_mode:z.enum(['raw','adjusted','unverified']),
  symbols:z.array(marketSymbolSchema).max(10000).default([]),bars:z.array(z.unknown()).max(20000).default([]),
  actions:z.array(marketActionSchema).max(2000).default([]),calendar:z.array(marketSessionSchema).max(5000).default([]),
  financials:z.array(marketFinancialSchema).max(5000).default([]),news:z.array(marketNewsSchema).max(1000).default([])});
export type MarketFeed=Pick<MarketSnapshot,'symbols'|'bars'|'actions'|'calendar'|'financials'|'news'>;
export function sourceVnd(value:unknown,unit:'VND'|'thousand_VND'):number {
  const raw=String(value);if(!/^\d+(\.\d{1,3})?$/.test(raw))throw new Error('Giá nguồn không hợp lệ.');
  const [whole,decimals='']=raw.split('.'),millis=BigInt(whole)*1000n+BigInt(decimals.padEnd(3,'0'));
  const divisor=unit==='VND'?1000n:1n;
  if(millis%divisor)throw new Error('Giá lẻ dưới một đồng không được hỗ trợ.');
  const result=Number(millis/divisor);if(!Number.isSafeInteger(result))throw new Error('Giá vượt giới hạn.');return result;
}
export function normalizeMarketFeed(raw:unknown,now=new Date().toISOString()):MarketFeed {
  const feed=feedSchema.parse(raw);
  if(Date.parse(feed.as_of)>Date.parse(now)+300000)throw new Error('Mốc dữ liệu nguồn nằm trong tương lai.');
  const bars=feed.bars.map(rawBar=>{
    const b=z.object({symbol:symbolSchema,date:dateSchema,open:z.unknown(),high:z.unknown(),low:z.unknown(),close:z.unknown(),volume:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),price_unit:z.enum(['VND','thousand_VND','points']).optional(),reference:z.number().optional(),ceiling:z.number().optional(),floor:z.number().optional(),suspended:z.boolean().optional()}).parse(rawBar);
    const unit=b.price_unit||feed.price_unit;
    const price=(v:unknown)=>unit==='points'?z.number().positive().finite().parse(v):sourceVnd(v,unit);
    return marketBarSchema.parse({...b,unit:unit==='points'?'points':'VND',open:price(b.open),high:price(b.high),low:price(b.low),close:price(b.close),
      reference:b.reference===undefined?undefined:price(b.reference),ceiling:b.ceiling===undefined?undefined:price(b.ceiling),floor:b.floor===undefined?undefined:price(b.floor),
      source:feed.source,price_mode:feed.price_mode,version:'feed-1',as_of:feed.as_of,fetched_at:now});
  });
  const keys=new Set<string>();for(const b of bars){const key=b.symbol+':'+b.date;if(keys.has(key))throw new Error('Nguồn có nến trùng ngày.');keys.add(key);}
  return {...feed,bars};
}
export function dnseRequest({key,secret,symbol,start,end,now=new Date().toISOString(),nonce=randomUUID().replaceAll('-',''),type='STOCK'}:
  {key:string;secret:string;symbol:string;start:string;end:string;now?:string;nonce?:string;type?:'STOCK'|'INDEX'}) {
  symbolSchema.parse(symbol);dateSchema.parse(start);dateSchema.parse(end);
  if(start>end||!/^[a-f\d]{32}$/i.test(nonce))throw new Error('Khoảng thời gian hoặc nonce không hợp lệ.');
  const date=new Date(now).toUTCString(),path='/price/ohlc';
  // Contract: official DNSE authentication guide; query is excluded from request-target.
  const canonical=`(request-target): get ${path}\ndate: ${date}\nnonce: ${nonce}`;
  const signature=encodeURIComponent(createHmac('sha256',secret).update(canonical).digest('base64'));
  const url=new URL(path,'https://openapi.dnse.com.vn');
  for(const [k,v] of Object.entries({symbol,type,resolution:'1D',from:String(Date.parse(start+'T00:00:00+07:00')/1000),to:String(Date.parse(end+'T23:59:59+07:00')/1000)}))url.searchParams.set(k,v);
  return {url:url.href,headers:{'X-API-Key':key,Date:date,'X-Aux-Date':date,
    'X-Signature':`Signature keyId="${key}",algorithm="hmac-sha256",headers="(request-target) date",signature="${signature}",nonce="${nonce}"`}};
}
export function normalizeDnseBars(raw:unknown,symbol:string,now=new Date().toISOString(),type:'STOCK'|'INDEX'='STOCK'):MarketBar[] {
  const data=z.object({t:z.array(z.number().int()),o:z.array(z.number()),h:z.array(z.number()),l:z.array(z.number()),c:z.array(z.number()),v:z.array(z.number().int().nonnegative())}).parse(raw);
  if([data.o,data.h,data.l,data.c,data.v].some(a=>a.length!==data.t.length))throw new Error('Nguồn trả nến thiếu cột.');
  return normalizeMarketFeed({source:'DNSE OpenAPI',as_of:now,price_unit:type==='INDEX'?'points':'thousand_VND',price_mode:'unverified',
    bars:data.t.map((timestamp,i)=>({symbol,date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp*1000)),open:data.o[i],high:data.h[i],low:data.l[i],close:data.c[i],volume:data.v[i]}))},now).bars;
}
export function marketSourceStatus() {
  if(process.env.MARKET_FEED_URL)return 'Nguồn JSON chuẩn hóa · đồng bộ cuối ngày';
  if(process.env.MARKET_DNSE_API_KEY&&process.env.MARKET_DNSE_API_SECRET)return 'DNSE OpenAPI · loại điều chỉnh giá chưa được nguồn xác nhận';
  return 'Chưa cấu hình nguồn tự động · có thể nhập CSV';
}
export async function fetchMarketFeed(symbols:MarketSymbol[],start:string,end:string):Promise<MarketFeed> {
  const now=new Date().toISOString();
  if(process.env.MARKET_FEED_URL) {
    const url=publicUrl(process.env.MARKET_FEED_URL);
    if(url.protocol!=='https:')throw new Error('Nguồn thị trường phải dùng HTTPS.');
    const response=await safeHttp(url.href,{timeout:15000,maxBytes:4_000_000,redirects:0});
    if(response.status!==200)throw new Error(`Nguồn dữ liệu trả HTTP ${response.status}.`);
    return normalizeMarketFeed(JSON.parse(response.body),now);
  }
  const key=process.env.MARKET_DNSE_API_KEY,secret=process.env.MARKET_DNSE_API_SECRET;
  if(!key||!secret)throw new Error('Chưa cấu hình MARKET_FEED_URL hoặc khóa DNSE trên server. CSV vẫn dùng được.');
  if(symbols.length>20)throw new Error('DNSE tối đa 20 mã/lượt, tính cả chỉ số; dùng nguồn JSON gom lô cho danh sách lớn hơn.');
  const bars:MarketBar[]=[];
  const deadline=Date.now()+38000;
  // One server-wide lease and 20 sequential requests cap the provider budget.
  for(const instrument of symbols) {
    if(Date.now()>deadline)throw new Error('Hết thời gian đồng bộ; giảm số mã hoặc dùng nguồn JSON gom lô.');
    const type=instrument.type==='index'?'INDEX':'STOCK';
    let data:unknown;
    for(let attempt=0;attempt<2;attempt++) {
      const request=dnseRequest({key,secret,symbol:instrument.symbol,start,end,type});
      const response=await safeHttp(request.url,{requestHeaders:request.headers,timeout:8000,maxBytes:1_000_000,redirects:0});
      if([429,502,503,504].includes(response.status)&&attempt===0)continue;
      if(response.status!==200)throw new Error(`DNSE trả HTTP ${response.status}; kiểm tra quyền dữ liệu và cấu hình khóa server.`);
      data=JSON.parse(response.body);break;
    }
    bars.push(...normalizeDnseBars(data,instrument.symbol,now,type));
  }
  if(!bars.length)throw new Error('Nguồn chưa trả nến. Thêm mã cổ phiếu vào watchlist trước khi đồng bộ.');
  return {symbols,bars,actions:[],calendar:[],financials:[],news:[]};
}
