/* READi 근태 판정·정산 엔진 v0.3
 * 브라우저(프로토타입)와 서버(Node) 공용. 저장하지 않고 원천 데이터에서 매번 계산한다.
 * 원천: employees, caps(CAPS 원본 행), requests(통합 신청), holidays, settings(기준값)
 */
(function (root) {
  const HHMM = /^\+?\d{1,2}:\d{2}$/;
  const DEAD = ['반려', '취소'];

  /* 기준값 기본: 2026-11 V2 운영 규칙과 같다 */
  const DEFAULTS = {
    work: { flexOptions: ['05:00~14:00','05:30~14:30','06:00~15:00','06:30~15:30','07:00~16:00','07:30~16:30','08:00~17:00','08:30~17:30','09:00~18:00','09:30~18:30','10:00~19:00'],
            defaultFlex: '08:00~17:00', dayMinutes: 540 },
    ot: { unitMin: 60, weekdayBase: 'flexEnd', holidayAll: true, holidayBase: 'actualIn', warnStayMin: 600, inRoundMin: 30 },
    meal: { 사내: 0.5, 외부: 1 },
    leave: { off: ['연차', '리프레시', '공가'], half: ['오전반차', '오후반차'], halfDays: 0.5, halfNeedsRecord: true },
    trip: { types: ['국내출장', '해외출장'], outTypes: ['외근'], otMode: 'request' },
    pay: { flatRanks: ['차장', '부장', '전무', 'CEO'], countOnlyConfirmed: true },
    notice: { template: '[근태 확인 요청] {이름}님, {날짜} 근태가 "{판정}"(으)로 확인됩니다. 근태 포탈 → 신청에서 누락 증빙(Teams 승인 PDF)을 제출해 주세요.' }
  };
  function merge(a, b) {
    if (!b || typeof b !== 'object' || Array.isArray(b)) return b === undefined ? a : b;
    const o = { ...a };
    for (const k of Object.keys(b)) o[k] = (a && typeof a[k] === 'object' && !Array.isArray(a[k])) ? merge(a[k], b[k]) : b[k];
    return o;
  }

  function toMin(t) {
    if (t == null) return null;
    t = String(t).trim();
    if (!HHMM.test(t)) return null;
    const plus = t[0] === '+';
    const [h, m] = t.replace('+', '').split(':').map(Number);
    if (m > 59) return null;
    return (plus ? 1440 : 0) + h * 60 + m;
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(s, n) { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); }
  function weekday(s) { return parseD(s).getDay(); }
  function monday(s) { const w = weekday(s); return addDays(s, w === 0 ? -6 : 1 - w); }
  function flexStart(flex) {
    const m = flex && String(flex).match(/(\d{1,2}):(\d{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }

  /* CAPS 엑셀(시트를 2차원 배열로) → 원본 행 */
  function parseCaps(rows) {
    let h = -1, col = {};
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const r = (rows[i] || []).map(v => String(v ?? '').trim());
      if (r.includes('근무일자') && r.includes('출근')) { h = i; r.forEach((v, j) => { if (!(v in col)) col[v] = j; }); break; }
    }
    if (h < 0) throw new Error('CAPS 형식이 아닙니다: "근무일자", "출근" 열을 찾지 못했습니다');
    const empCol = col['사원번호'] ?? col['사용자ID'];
    const out = [];
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const emp = parseInt(String(r[empCol] ?? '').trim(), 10);
      const dm = String(r[col['근무일자']] ?? '').match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/);
      if (!emp || !dm) continue;
      const val = k => { const v = col[k] == null ? '' : String(r[col[k]] ?? '').trim(); return v || null; };
      out.push({ emp, date: dm[1] + '-' + pad(dm[2]) + '-' + pad(dm[3]), kind: val('근무일명칭'),
        in: val('출근'), out: val('퇴근'), name: val('이름'), dept: val('부서'), rank: val('직급') });
    }
    return out;
  }

  function build(data) {
    const S = merge(DEFAULTS, data.settings || {});
    const OFF = S.leave.off, HALF = S.leave.half, LEAVE = [...OFF, ...HALF], OUTS = S.trip.outTypes || [], TRIPS = (S.trip.types || []).filter(t => !OUTS.includes(t)), TRIP = [...TRIPS, ...OUTS];
    const unit = Math.max(1, +S.ot.unitMin || 60), dayMin = +S.work.dayMinutes || 540;
    const defFs = flexStart(S.work.defaultFlex) ?? 480;
    const meal = m => m ? (+S.meal[m] || 0) : 0;
    const floorH = mins => Math.floor(Math.max(0, mins) / unit) * unit / 60;
    const hol = new Map((data.holidays || []).map(h => [h.date, h.name]));
    const emps = new Map((data.employees || []).map(e => [e.id, { ...e, flat: e.flatOverride != null ? !!e.flatOverride : S.pay.flatRanks.includes(e.rank) }]));
    const caps = new Map();
    for (const c of data.caps || []) caps.set(c.emp + '|' + c.date, c); // 나중에 올린 행이 우선
    const live = (data.requests || []).filter(r => !DEAD.includes(r.status));
    const byDay = new Map();
    for (const r of live) {
      let d = r.from, guard = 0;
      while (d && d <= (r.to || r.from) && guard++ < 400) {
        const k = r.emp + '|' + d;
        (byDay.get(k) || byDay.set(k, []).get(k)).push(r);
        d = addDays(d, 1);
      }
    }
    const isHoliday = d => weekday(d) === 0 || weekday(d) === 6 || hol.has(d);

    function day(emp, date) {
      const k = emp + '|' + date, c = caps.get(k) || null, rs = byDay.get(k) || [];
      const holiday = isHoliday(date);
      const fix = rs.find(r => r.type === '누락' && r.status === '확인');
      let inT = toMin(c?.in) != null ? c.in : null, outT = toMin(c?.out) != null ? c.out : null, fixed = false;
      if (fix) { if (!inT && fix.in) { inT = fix.in; fixed = true; } if (!outT && fix.out) { outT = fix.out; fixed = true; } }
      const tripR = rs.find(r => TRIPS.includes(r.type)), outR = rs.find(r => OUTS.includes(r.type));
      let fromOut = false;   // 외근: CAPS가 비면 외근 신청의 출근·복귀 시각을 쓴다
      if (outR) { if (!inT && toMin(outR.in) != null) { inT = outR.in; fromOut = true; } if (!outT && toMin(outR.out) != null) { outT = outR.out; fromOut = true; } }
      const tripOt = tripR ? (S.trip.otMode === 'include' ? 'caps' : S.trip.otMode || 'request') : null;   // 출장일 잔업: request=신청 시간 그대로(지문 없음), caps=CAPS로 확인, exclude=집계 안 함
      const noOT = tripOt === 'exclude';
      const inM = toMin(inT), outM0 = toMin(outT);
      const outM = outM0 == null ? null : outM0 + (inM > 0 && outM0 < inM ? 1440 : 0);
      const leave = rs.find(r => LEAVE.includes(r.type));
      const trip = tripR || outR || null;
      const ots = rs.filter(r => r.type === '잔업').map(r => {
        const fs = flexStart(r.flex) ?? defFs, endM = toMin(r.end);
        const wkBase = S.ot.weekdayBase === 'actualIn' && inM != null ? Math.max(fs, inM) + dayMin : fs + dayMin;
        const reqBase = holiday && S.ot.holidayAll ? fs : fs + dayMin;
        const reqH = endM == null ? 0 : Math.max(0, floorH(endM - reqBase) - meal(r.meal));
        let capsH = null, finH = 0;
        if (noOT) return { r, reqH, capsH, finH: 0, noOT: true };
        if (tripOt === 'request') return { r, reqH, capsH, finH: reqH, viaTrip: true };
        if (outM != null) {
          const base = holiday && S.ot.holidayAll ? (S.ot.holidayBase === 'actualIn' && inM > 0 ? inM : fs) : wkBase;
          capsH = Math.max(0, floorH(outM - base) - meal(r.meal));
          finH = Math.min(reqH, capsH);
        }
        return { r, reqH, capsH, finH };
      });
      const reqH = ots.reduce((s, o) => s + o.reqH, 0), finH = ots.reduce((s, o) => s + o.finH, 0);
      const has = inM != null || outM != null;
      const em = emps.get(emp), mode = em?.attMode && em.attMode !== '일반' && (!em.attFrom || date >= em.attFrom) && (!em.attTo || date <= em.attTo) ? em.attMode : null;
      let j, cat;
      if (mode === '근태 관리 제외') { j = '관리 제외'; cat = 'off'; }
      else if (mode === '해외상주') {
        if (leave) { j = leave.type; cat = 'leave'; }
        else if (holiday) { j = has || reqH > 0 ? '특근(해외)' : '휴무'; cat = has || reqH > 0 ? 'hol' : 'off'; }
        else { j = '해외상주'; cat = 'abroad'; }
      }
      else if (holiday && tripR) { j = reqH > 0 ? '특근(출장)' : '출장(휴일)'; cat = reqH > 0 ? 'hol' : 'trip'; }
      else if (holiday) {
        if (has) { j = reqH > 0 ? '특근' + (outR ? '(외근)' : '') : '⚠ 특근-신청없음'; cat = reqH > 0 ? 'hol' : 'noreq'; }
        else { j = reqH > 0 ? '⚠ 특근신청-기록없음' : '휴무'; cat = reqH > 0 ? 'miss' : 'off'; }
      } else if (leave) {
        const bad = HALF.includes(leave.type) && S.leave.halfNeedsRecord && !has;
        j = bad ? '⚠ ' + leave.type + '-기록없음' : leave.type; cat = bad ? 'miss' : 'leave';
      } else if (tripR) { j = '정상·' + tripR.type; cat = 'trip'; }
      else if (outR) { j = '정상·' + outR.type; cat = 'trip'; }
      else if (inM != null && outM != null) { j = fixed ? '정상(증빙)' : '정상'; cat = 'ok'; }
      else if (inM != null) { j = '⚠ 퇴근누락'; cat = 'miss'; }
      else if (outM != null) { j = '⚠ 출근누락'; cat = 'miss'; }
      else { j = '⚠ 기록없음' + (c?.in ? '(CAPS표기:' + c.in + ')' : ''); cat = 'miss'; }
      let chk = '', chkCat = '';
      if (noOT) { if (reqH > 0) chk = '출장 중(잔업 집계 안 함)'; }
      else if (tripOt === 'request') { if (reqH > 0) chk = '정상(출장 신청 기준)'; }
      else if (!mode && leave && OFF.includes(leave.type) && !holiday && inM != null && outM != null) { chk = '⚠ 휴가인데 출퇴근 기록'; chkCat = 'conflict'; }
      else if (!mode) {
      const ri = S.ot.inRoundMin > 0 ? Math.ceil(inM / S.ot.inRoundMin) * S.ot.inRoundMin : inM;
      const long = inM != null && outM != null && outM - ri >= S.ot.warnStayMin;
      if (reqH > 0 && finH < reqH) { chk = '⚠ 신청 ' + reqH + 'h > 인정 ' + finH + 'h'; chkCat = 'over'; }
      else if (long && reqH === 0 && !holiday) { chk = '⚠ 잔업 미신청(체류 ' + Math.round(S.ot.warnStayMin / 60 * 10) / 10 + 'h 이상)'; chkCat = 'noreq'; }
      else if (reqH > 0) chk = '정상';
      }
      const pending = rs.filter(r => r.status !== '확인');
      const finConfirmed = S.pay.countOnlyConfirmed ? ots.filter(o => o.r.status === '확인').reduce((s, o) => s + o.finH, 0) : finH;
      return { emp, date, week: monday(date), holiday, holidayName: hol.get(date) || null, caps: c, in: inT, out: outT, fixed,
        judge: j, cat, check: chk, chkCat, fromOut, noOT, isTrip: !!tripR, warn: j[0] === '⚠' || chk[0] === '⚠', reqH, finH, finConfirmed,
        ots, leave: leave || null, trip: trip || null, pending, requests: rs };
    }

    function days(from, to, empFilter) {
      const out = [];
      for (const k of caps.keys()) {
        const i = k.indexOf('|'), e = +k.slice(0, i), d = k.slice(i + 1);
        if (d >= from && d <= to && (!empFilter || empFilter(e))) out.push(day(e, d));
      }
      return out.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.emp - b.emp);
    }

    function monthly(ym) {
      const per = new Map();
      for (const d of days(ym + '-01', ym + '-31')) {
        const e = emps.get(d.emp) || { id: d.emp, name: d.caps?.name || String(d.emp) };
        const p = per.get(d.emp) || per.set(d.emp, { emp: d.emp, name: e.name, dept: e.dept, rank: e.rank, flat: !!e.flat, ot: 0, hol: 0, reqH: 0, warn: 0, pending: 0, tripDays: 0, lines: [] }).get(d.emp);
        p[d.holiday ? 'hol' : 'ot'] += d.finConfirmed; p.reqH += d.reqH; p.warn += d.warn ? 1 : 0; p.pending += d.pending.length; p.tripDays += d.isTrip ? 1 : 0;
        if (d.ots.length) p.lines.push(d);
      }
      return [...per.values()].map(p => ({ ...p, total: p.ot + p.hol, pay: p.flat ? 0 : p.ot + p.hol })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
    }

    function leaveUsed(emp, year) {
      let used = 0;
      for (const r of live) {
        if (r.emp !== emp) continue;
        if (r.type === '연차') { let d = r.from, g = 0; while (d && d <= (r.to || r.from) && g++ < 400) { if (d.slice(0, 4) === String(year) && !isHoliday(d)) used += 1; d = addDays(d, 1); } }
        else if (HALF.includes(r.type) && r.from.slice(0, 4) === String(year)) used += +S.leave.halfDays || 0.5;
      }
      return used;
    }

    return { day, days, monthly, leaveUsed, isHoliday, emps, settings: S, capsCount: caps.size };
  }

  const api = { build, parseCaps, toMin, monday, addDays, ymd, weekday, DEFAULTS, merge, version: '0.7' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
