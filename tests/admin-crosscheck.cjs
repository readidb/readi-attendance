/* eslint-disable @typescript-eslint/no-require-imports -- Isolated admin cross-check harness (no network). */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const tables = {
  employees: [{ id: 3, employee_no: '37633', name: '관리자A', position: '주임', status: '재직중', departments: { department_name: 'BSC' } },
    { id: 4, employee_no: '37412', name: '상주직원B', position: '지사장', status: '재직중', att_mode: '해외상주', departments: { department_name: '일본' } },
    { id: 5, employee_no: '37643', name: '출장직원C', position: '사원', status: '재직중', att_mode: '일반', departments: { department_name: 'BDD' } },
    { id: 9, employee_no: 'KIOSK001', name: '키오스크', position: null, status: '재직중', departments: null }],
  holidays: [{ holiday_date: '2026-12-25', name: '성탄절' }],
  overtime_requests: [{ id: 1, employee_id: 3, work_date: '2026-12-16', schedule_code: '10:00 ~ 19:00', planned_end_at: '2026-12-16T12:00:00Z', requested_hours: 1, confirmed_hours: null, meal_internal: false, meal_external: true, is_holiday_work: false, reason: 't', verification_status: null, submitted_at: '2026-12-18T02:05:25Z' }],
  leave_requests: [{ id: 1, employee_id: 3, leave_type: '연차', start_date: '2026-12-17', end_date: '2026-12-17', used_days: 1, reason: 't', status: '신청', submitted_at: 'x' }],
  flexible_work_requests: [{ id: 7, employee_id: 3, work_date: '2026-12-16', schedule_code: '10:00 ~ 19:00', note: null, submitted_at: 'x' }], outside_work: [], overtime_signoffs: [], employee_hr_cards: [{ employee_id: 3, phone: '010-0000-0000', hourly_wage: 12000, flat_override: null }], leave_balances: [{ employee_id: 3, granted_days: 14.5, adjustment_days: 0 }], employee_hr_history: [], departments: [{ department_code: 'BSC' }],
  business_trips: [{ code: 'BT-2612-01', trip_type: '국내출장', start_date: '2026-12-15', end_date: '2026-12-16', depart_time: '07:35:00', return_time: null, purpose: '장비 소싱', place: '화성', memo: '', status: '정상', plan_file: null, report_file: null, created_at: 'x', business_trip_members: [{ employee_id: 5 }] }],
  attendance_records: [
    { employee_id: 3, work_date: '2026-12-15', clock_in_time: '07:55:00', clock_out_time: null, note: '평일' },
    { employee_id: 4, work_date: '2026-12-15', clock_in_time: null, clock_out_time: null, note: '평일' },
    { employee_id: 5, work_date: '2026-12-15', clock_in_time: null, clock_out_time: null, note: '평일' },
    { employee_id: 3, work_date: '2026-12-16', clock_in_time: '09:58:00', clock_out_time: '19:30:00', note: '평일' },
    { employee_id: 3, work_date: '2026-12-17', clock_in_time: '07:50:00', clock_out_time: '17:10:00', note: '평일' },
  ],
};
const updates = [];
const C = (() => { const out = require('typescript').transpileModule(require('fs').readFileSync(require('path').join(__dirname, '..', 'lib/constants.ts'), 'utf8'), { compilerOptions: { module: 1 } }).outputText; const m = { exports: {} }; new Function('module', 'exports', out)(m, m.exports); return m.exports; })();
const air = {
  [C.TABLES.master]: [{ id: 'recA', createdTime: 'x', fields: { [C.FIELDS.master.employeeNo]: 37633, [C.FIELDS.master.mobileKey]: 'new-key' } }],
  [C.TABLES.flexible]: [],
  [C.TABLES.overtime]: [
    { id: 'recO1', createdTime: '2026-12-01T00:00:00Z', fields: { [C.FIELDS.overtime.requestNo]: 'OT-1', [C.FIELDS.overtime.employee]: ['recA'], [C.FIELDS.overtime.date]: '2026-12-01', [C.FIELDS.overtime.endAt]: '2026-12-01T11:00:00Z', [C.FIELDS.overtime.hours]: 2, [C.FIELDS.overtime.schedule]: { name: '08:00 ~ 17:00' } } },
    { id: 'recO2', createdTime: '2026-12-02T00:00:00Z', fields: { [C.FIELDS.overtime.requestNo]: 'OT-2', [C.FIELDS.overtime.employee]: ['recA'], [C.FIELDS.overtime.date]: '2026-12-02', [C.FIELDS.overtime.endAt]: '2026-12-02T11:00:00Z', [C.FIELDS.overtime.hours]: 2, [C.FIELDS.overtime.validationStatus]: '반려' } },
    { id: 'recO3', createdTime: 'x', fields: { [C.FIELDS.overtime.employee]: ['recZ'], [C.FIELDS.overtime.date]: '2026-12-03', [C.FIELDS.overtime.endAt]: '2026-12-03T11:00:00Z' } }],
  [C.TABLES.leave]: [{ id: 'recL1', createdTime: 'x', fields: { [C.FIELDS.leave.requestNo]: 'LV-1', [C.FIELDS.leave.employee]: ['recA'], [C.FIELDS.leave.type]: { name: '오전반차' }, [C.FIELDS.leave.startDate]: '2026-12-05', [C.FIELDS.leave.days]: 0.5 } }],
};
const airtable = { listRecords: async (t) => air[t] || [], selectName: (v) => (typeof v === 'string' ? v : v && v.name) || '' };
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const full = path.join(__dirname, '..', file);
  if (file.endsWith('.js')) { const m = require(full); cache.set(file, m); return m; }
  const out = ts.transpileModule(fs.readFileSync(full, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  const req = (name) => {
    if (name === 'server-only') return {};
    if (name === 'next/server') return { connection: async () => {} };
    if (name === '@/lib/auth') return { sessionRecordId: async () => '3' };
    if (name === 'react') return { cache: (fn) => fn };
    if (name === '@/lib/store') return { backend: 'supabase' };
    if (name === '@/lib/supabase') return {
      eq: (v) => `eq.${v}`,
      select: async (table) => (table === 'employees' && false ? [] : (tables[table] || []).map((r) => (table === 'employees' ? { ...r, system_role: r.id === 3 ? 'admin' : 'user', account_enabled: true } : r))),
      update: async (table, filter, values) => { updates.push({ table, filter, values }); return 1; },
      insert: async (table, row) => { updates.push({ table, row }); return row; },
      signedFileUrl: async () => 'https://x', uploadFile: async () => {}, removeRows: async () => {},
      upsert: async (table, rows) => { updates.push({ table, rows }); return rows.length; },
      insert: async (table, row) => { updates.push({ table, row }); return { id: 1, ...row }; },
    };
    if (name === '@/lib/engine.js') return load('lib/engine.js');
    if (name === '@/lib/airtable') return airtable;
    if (name === '@/lib/constants') return load('lib/constants.ts');
    return name.startsWith('@/') ? load(name.slice(2) + '.ts') : require(name);
  };
  new Function('require', 'module', 'exports', out)(req, mod, mod.exports);
  cache.set(file, mod.exports);
  return mod.exports;
}
(async () => {
  const admin = load('lib/admin.ts');
  assert.ok(await admin.requireAdmin(), 'admin role passes');
  const reqs = await admin.listRequests('2026-12-01', '2026-12-31');
  const ot = reqs.find((r) => r.kind === 'overtime');
  assert.equal(ot.detail, '10:00~19:00 → 21:00 · 1h · 외부식사', 'end time shown in KST');
  assert.equal(ot.status, '신청');
  const { rows, lastCaps } = await admin.crossCheck('2026-12-14', '2026-12-20');
  assert.equal(lastCaps, '2026-12-17');
  const byDate = Object.fromEntries(rows.filter((r) => r.name === '관리자A').map((r) => [r.day.date, r]));
  assert.ok(byDate['2026-12-15'].issues.includes('지문 누락'), '12/15 missing clock-out flagged');
  assert.ok(byDate['2026-12-17'].issues.includes('휴가인데 출근'), '12/17 leave + full clock flagged');
  assert.ok(byDate['2026-12-16'].issues.includes('신청 > 지문'), '12/16 OT to 21:00 but left 19:30 is flagged');
  tables.attendance_records.find((r) => r.employee_id === 3 && r.work_date === '2026-12-16').clock_out_time = '21:10:00';
  const again = await admin.crossCheck('2026-12-14', '2026-12-20');
  assert.ok(!again.rows.some((r) => r.name === '관리자A' && r.day.date === '2026-12-16'), '12/16 OT within clock times is clean');
  assert.ok(!rows.some((r) => r.name === '출장직원C' && r.day.date === '2026-12-15'), 'trip day without fingerprints is normal');
  assert.ok(!rows.some((r) => r.name === '상주직원B'), 'overseas-resident is not flagged');
  const trips = await admin.listTrips();
  assert.equal(admin.tripStage(trips[0], '2026-12-18'), '복명서 대기');
  assert.equal(trips[0].members[0].name, '출장직원C');
  assert.equal(await admin.nextTripCode('2026-12-20'), 'BT-2612-02');
  await assert.rejects(admin.saveTrip({ recordId: '3' }, { tripType: '국내출장', startDate: '2026-12-20', endDate: '2026-12-20', departTime: null, returnTime: null, purpose: '', place: '', memo: '', memberNos: [37643] }, { report: { size: 10 } }), /복명서는/, 'report not allowed at registration');
  const st = await admin.settlement('2026-12');
  const me = st.rows.find((r) => r.emp === 37633);
  assert.ok(me && me.reqH === 1, 'settlement includes app overtime');
  assert.equal(admin.monthEnd('2026-02'), '2026-02-28');
  assert.match(admin.docNo('2026-12', me), /^OT-202612-37633-/);
  const html = load('lib/report.ts').reportHTML([me], '2026-12');
  assert.ok(html.includes('2026년 12월 잔업·특근 확인서') && html.includes('관리자A'), 'report renders');
  assert.equal(st.wages.get(37633), 12000, 'wage flows to settlement');
  const people = load('lib/people.ts');
  const list = await people.listPeople(2026);
  const jong = list.find((p) => p.employeeNo === 37633);
  assert.equal(jong.phone, '010-0000-0000');
  assert.equal(jong.leaveUsed, 1, 'leave used counted from app');
  const n = await people.savePerson({ recordId: '3' }, 37633, { name: '관리자A', department: 'BSC', position: '주임', phone: '010-1111-2222', hourlyWage: '13000' }, { granted: 14.5, adjust: 0 }, 2026);
  assert.ok(n >= 2, 'changes saved');
  const hist = updates.find((u) => u.table === 'employee_hr_cards');
  assert.equal(hist.rows[0].phone, '010-1111-2222');
  await assert.rejects(people.savePerson({ recordId: '3' }, 37633, { name: '관리자A', birthDate: '1990/01/01' }, { granted: 14.5, adjust: 0 }, 2026), /날짜/);
  const rv = await admin.requestReviews('2026-12-14', '2026-12-20');
  assert.equal(rv.get('overtime-1').state, 'auto', 'OT within CAPS passes automatically');
  assert.equal(rv.get('leave-1').state, 'review', 'leave day with clock records needs review');
  assert.equal(rv.get('flexible-7').state, 'auto', 'flex 10:00~19:00 with clock 09:58~21:10 passes');
  process.env.AIRTABLE_TOKEN = 't'; process.env.AIRTABLE_BASE_ID = 'b';
  const sync = load('lib/sync.ts');
  const before = updates.length;
  const res = await sync.syncFromAirtable('2026-12-01');
  assert.equal(res.overtime, 2); assert.equal(res.skipped, 1, 'unknown employee skipped');
  const ups = updates.slice(before).filter((u) => u.table === 'overtime_requests');
  assert.equal(ups.length, 2, 'rows with and without status sent separately');
  assert.ok(ups.some((u) => u.rows.every((r) => !('verification_status' in r))), 'normal rows never overwrite portal status');
  const lvUp = updates.slice(before).find((u) => u.table === 'leave_requests');
  assert.ok(!('status' in lvUp.rows[0]), 'leave status untouched');
  assert.ok(updates.slice(before).some((u) => u.table === 'employees' && u.values.mobile_key === 'new-key'), 'mobile key synced');
  const wages = await load('lib/people.ts').saveWages({ recordId: '3' }, [{ key: '37633', wage: 15000 }, { key: '없는사람', wage: 1 }]);
  assert.equal(wages.saved, 1); assert.deepEqual(wages.unknown, ['없는사람']);
  await admin.setRequestStatus('overtime', 1, '확인', 1);
  assert.deepEqual(updates.at(-1).values, { verification_status: '확인', confirmed_hours: 1 });
  const saved = await admin.saveCaps([{ emp: 37633, date: '2026-12-18', kind: '평일', in: '08:01', out: null, name: '관리자A' }, { emp: 99999, date: '2026-12-18', kind: null, in: null, out: null, name: 'x' }]);
  assert.equal(saved.saved, 1); assert.deepEqual(saved.unknown, [99999]);
  console.log('admin cross-check ok:', rows.map((r) => `${r.day.date} ${r.issues.join('/')}`).join(' | '));
})().catch((e) => { console.error(e); process.exit(1); });
