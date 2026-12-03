import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMarketFeed, dnseRequest, normalizeDnseBars } from '../src/lib/market/provider';
const now='2026-12-02T10:00:00Z';
test('feed requires provenance, validates OHLC and converts thousand VND once',()=>{
  const feed={source:'test-provider',as_of:now,price_unit:'thousand_VND',price_mode:'unverified',bars:[{symbol:'FPT',date:'2026-12-01',open:100.5,high:102,low:99,close:101,volume:1000}]};
  const normalized=normalizeMarketFeed(feed,now);
  assert.equal(normalized.bars[0].open,100500);
  assert.equal(normalized.bars[0].close,101000);
  assert.equal(normalized.bars[0].price_mode,'unverified');
  assert.throws(()=>normalizeMarketFeed({...feed,source:''},now));
  assert.throws(()=>normalizeMarketFeed({...feed,bars:[{...feed.bars[0],low:110}]},now));
  assert.throws(()=>normalizeMarketFeed({...feed,as_of:'2027-01-01T00:00:00Z'},now));
});
test('DNSE request uses documented read-only route, fresh nonce, signed headers and never includes secret in URL',()=>{
  const request=dnseRequest({key:'public-key',secret:'private-secret',symbol:'FPT',start:'2026-11-01',end:'2026-12-02',now,nonce:'12345678901234567890123456789012'});
  assert.match(request.url,/^https:\/\/openapi\.dnse\.com\.vn\/price\/ohlc\?/);
  assert.equal(new URL(request.url).searchParams.get('type'),'STOCK');
  assert.equal(new URL(request.url).searchParams.get('resolution'),'1D');
  assert.ok(request.headers['X-Signature'].includes('signature='));
  assert.ok(!request.url.includes('private-secret'));
  assert.ok(!request.headers['X-Signature'].includes('private-secret'));
  assert.throws(()=>dnseRequest({key:'k',secret:'s',symbol:'FPT?admin=1',start:'2026-11-01',end:'2026-12-02',now}));
  const bars=normalizeDnseBars({t:[1796086800],o:[100],h:[102],l:[99],c:[101],v:[1000]},'FPT',now);
  assert.equal(bars[0].close,101000);
  assert.equal(bars[0].price_mode,'unverified');
  assert.throws(()=>normalizeDnseBars({t:[1796086800],o:[],h:[102],l:[99],c:[101],v:[1000]},'FPT',now));
});
test('index points retain decimals and do not get converted to VND',()=>{
  const feed=normalizeMarketFeed({source:'test',as_of:now,price_unit:'points',price_mode:'unverified',bars:[{symbol:'VNINDEX',date:'2026-12-01',open:1200.25,high:1210.75,low:1190.5,close:1205.34,volume:1000}]},now);
  assert.equal(feed.bars[0].close,1205.34);
  assert.equal(feed.bars[0].unit,'points');
  assert.equal(normalizeDnseBars({t:[1796086800],o:[1200.25],h:[1210.75],l:[1190.5],c:[1205.34],v:[1000]},'VNINDEX',now,'INDEX')[0].close,1205.34);
});
