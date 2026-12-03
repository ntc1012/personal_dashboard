import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMarketCommand, marketCommandSchema, evaluateMarketNotices, stableMarketId } from '../src/lib/market/commands';
import { emptyMarketSnapshot, demoMarketSnapshot } from '../src/lib/market/demo';
const day = '2026-12-02';
const now = day+'T12:00:00Z';
test('market commands reject unknown fields, preserve idempotent watch keys and append ledger undo', () => {
  assert.equal(marketCommandSchema.safeParse({kind:'watch',symbol:'FPT',enabled:true,admin:true}).success,false);
  const s={...emptyMarketSnapshot(),configured:true};
  const first=applyMarketCommand(s,{kind:'watch',symbol:'FPT',enabled:true},now);
  assert.equal(first.snapshot.watchlist[0].symbol,'FPT');
  assert.equal(first.operations[0].id,stableMarketId('watch:FPT'));
  const entry={id:crypto.randomUUID(),date:day,kind:'deposit',symbol:'',quantity:1,price:1000000,fee:0,tax:0,note:'Vốn ban đầu',created_at:now};
  const added=applyMarketCommand(first.snapshot,{kind:'ledger',entry},now);
  assert.equal(added.snapshot.ledger.length,1);
  const undo=applyMarketCommand(added.snapshot,{kind:'undo',id:entry.id},now);
  assert.equal(undo.snapshot.ledger.length,2);
  assert.equal(undo.snapshot.ledger[1].voids,entry.id);
  assert.equal(added.snapshot.ledger.length,1);
  assert.throws(()=>applyMarketCommand(added.snapshot,{kind:'ledger',entry:{...entry,id:crypto.randomUUID(),kind:'withdrawal',price:2000000}},now),/tiền|cash/i);
});
test('price alerts fire on crossing only, preserve acknowledgement and deduplicate by session', () => {
  const s={...emptyMarketSnapshot(),configured:true};
  s.alerts=[{id:crypto.randomUUID(),symbol:'FPT',kind:'above',threshold:100000,enabled:true}];
  s.bars=[{symbol:'FPT',date:'2026-12-01',open:99000,high:99000,low:99000,close:99000,volume:1000,source:'test',price_mode:'raw',version:'1',as_of:now,fetched_at:now},{symbol:'FPT',date:day,open:101000,high:101000,low:101000,close:101000,volume:1000,source:'test',price_mode:'raw',version:'1',as_of:now,fetched_at:now}];
  const notices=evaluateMarketNotices(s,now);
  assert.equal(notices.length,1);
  s.notices=notices.map(n=>({...n,read:true}));
  assert.equal(evaluateMarketNotices(s,now).length,0);
  s.bars[0].close=102000;
  assert.equal(evaluateMarketNotices({...s,notices:[]},now).length,0);
});
test('alerts never mix raw and adjusted price bases on the same date',()=>{
  const s={...emptyMarketSnapshot(),configured:true};
  s.alerts=[{id:crypto.randomUUID(),symbol:'FPT',kind:'above',threshold:100000,enabled:true}];
  const bar={symbol:'FPT',open:101000,high:102000,low:99000,close:101000,volume:1000,source:'test',price_mode:'raw' as const,version:'1',as_of:now,fetched_at:now};
  s.bars=[{...bar,date:'2026-12-01',close:99000},{...bar,date:day},{...bar,date:day,price_mode:'adjusted',close:50000,open:50000,high:50000,low:50000}];
  assert.equal(evaluateMarketNotices(s,now).length,1);
});
test('saved backtest replays immutable input after JSON storage reorders keys',()=>{
  const s=demoMarketSnapshot(now);
  const result=applyMarketCommand(s,{kind:'backtest',symbol:'DEMO',start:s.bars[0].date,end:s.bars.at(-1)!.date,initial_cash:1000000,fast:3,slow:5,price_mode:'raw'},now);
  const saved=result.snapshot.backtests[0];
  const reordered=JSON.parse(JSON.stringify(saved.input),(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>b.localeCompare(a))):value);
  result.snapshot.backtests[0]={...saved,input:reordered};
  const replay=applyMarketCommand(result.snapshot,{kind:'replay',id:saved.id},now);
  assert.equal(replay.operations.length,0);
  assert.match(replay.message,/khớp/);
});
test('disclosure and journal reminders do not require price history',()=>{
  const s={...emptyMarketSnapshot(),configured:true};
  s.alerts=[{id:crypto.randomUUID(),symbol:'FPT',kind:'disclosure',threshold:1,enabled:true}];
  s.news=[{id:'notice-1',symbol:'FPT',title:'Công bố kết quả',url:'https://example.com/disclosure',source:'issuer',kind:'disclosure',published_at:now}];
  assert.equal(evaluateMarketNotices(s,now).length,1);
  s.news[0].kind='press';assert.equal(evaluateMarketNotices(s,now).length,0);
});
test('journal price and disclosure reminders work and a completed review stops reminders',()=>{
  const s=demoMarketSnapshot(now);const id=crypto.randomUUID();
  const row={id,symbol:'DEMO',date:day,thesis:'Kiểm chứng giả thuyết',risks:'',checklist:[],review_date:null,created_at:now,review_trigger:'price_above',review_price:1,outcome:'unclear',outcome_note:''};
  const saved=applyMarketCommand(s,{kind:'journal',entry:row},now).snapshot;
  assert.equal(evaluateMarketNotices(saved,now).length,1);
  saved.journal[0].outcome='good';
  assert.equal(evaluateMarketNotices(saved,now).length,0);
});
