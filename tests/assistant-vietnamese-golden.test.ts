import test from 'node:test';
import assert from 'node:assert/strict';
import { localToolPlan, toolSchemas, writeIntent } from '../src/lib/agent/tools';

test('câu tiếng Việt giữ đúng loại việc và số phút', () => {
  const plan = localToolPlan('Thêm việc học tiếng Trung 30 phút');
  assert.equal(plan?.tool, 'add_task');
  assert.match(String(plan?.args.title), /30 phút/);
  assert.equal(writeIntent('add_task', 'Thêm việc học tiếng Trung 30 phút'), true);
  assert.equal(toolSchemas.add_task.safeParse(plan?.args).success, true);
});
test('ghi học chỉ khi đủ dữ kiện, không ghi phiên ngày mai như đã học', () => {
  const plan = localToolPlan('Ghi 20 phút học tiếng Anh');
  assert.equal(plan?.tool, 'log_study');
  assert.equal(plan?.args.minutes, 20);
  assert.equal(localToolPlan('Ghi 20 phút học tiếng Anh ngày mai'), null);
  assert.equal(localToolPlan('Ghi học tiếng Anh'), null);
});
test('câu hỏi tra cứu không trở thành thao tác ghi', () => {
  assert.equal(localToolPlan('Hôm nay còn gì?')?.tool, 'list_tasks');
  assert.equal(writeIntent('add_task', 'Hôm nay còn gì?'), false);
});
