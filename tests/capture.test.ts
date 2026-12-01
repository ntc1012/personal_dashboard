import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCapture } from '../src/lib/capture';

test('phân loại link, loại bỏ theo dõi và giữ thời điểm video', () => {
  const item = classifyCapture('https://youtube.com/watch?v=abc&t=30&utm_source=chat&fbclid=xyz');
  assert.equal(item.kind, 'video');
  assert.equal(item.normalizedUrl, 'https://youtube.com/watch?v=abc&t=30');
  assert.match(item.url!, /utm_source/);
});
test('tên miền giả và URL chứa thông tin đăng nhập không thành liên kết tin cậy', () => {
  assert.equal(classifyCapture('https://youtube.com.example.org/a').kind, 'article');
  assert.equal(classifyCapture('https://user:pass@example.com/').url, null);
  assert.equal(classifyCapture('javascript:alert(1)').url, null);
  assert.equal(classifyCapture('Một cuốn sách hay').kind, 'note');
});
test('nhận link nhạc và sách', () => {
  assert.equal(classifyCapture('https://open.spotify.com/track/123').kind, 'music');
  assert.equal(classifyCapture('https://openlibrary.org/books/test').kind, 'book');
});
