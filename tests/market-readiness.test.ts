import test from 'node:test';
import assert from 'node:assert/strict';
import { marketReadiness } from '../src/lib/market/readiness';
import { emptyMarketSnapshot } from '../src/lib/market/demo';
test('freshness compares explicit latest completed trading session, including closures',()=>{
  const s=emptyMarketSnapshot();s.watchlist=[{symbol:'FPT'}];
  s.symbols=[{symbol:'FPT',name:'FPT',exchange:'HOSE',type:'stock',industry:'',active:true}];
  s.calendar=[{date:'2026-12-01',open:true,source:'exchange'},{date:'2026-12-02',open:false,source:'exchange'}];
  s.bars=[{symbol:'FPT',date:'2026-12-01',open:100000,high:100000,low:100000,close:100000,volume:10,source:'fixture',price_mode:'raw',version:'1',as_of:'2026-12-01T10:00:00Z',fetched_at:'2026-12-01T10:00:00Z'}];
  assert.equal(marketReadiness(s,'2026-12-02T10:00:00Z').ready,true);
  s.calendar[1].open=true;
  assert.deepEqual(marketReadiness(s,'2026-12-02T10:00:00Z').missing_symbols,['FPT']);
  assert.equal(marketReadiness(s,'2026-12-02T01:00:00Z').ready,true);
  s.calendar=[];
  assert.equal(marketReadiness(s,'2026-12-02T10:00:00Z').calendar_complete,false);
});
