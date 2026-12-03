import test from 'node:test';
import assert from 'node:assert/strict';
import { brokerLink } from '../src/lib/market/links';
test('broker links accept HTTPS templates, encode validated symbols and never carry credentials',()=>{
  assert.equal(brokerLink('https://broker.example/quote?symbol={symbol}','FPT'),'https://broker.example/quote?symbol=FPT');
  assert.equal(brokerLink('https://broker.example/','FPT'),'https://broker.example/');
  for(const url of ['javascript:alert(1)','http://broker.example','https://user:password@broker.example/','https://broker.example/{other}'])assert.equal(brokerLink(url,'FPT'),null);
  assert.equal(brokerLink('https://broker.example/{symbol}','FPT&admin=1'),null);
});
