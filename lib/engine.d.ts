// lib/engine.js (포탈과 같은 판정 엔진, 브라우저·서버 공용) 타입 선언
export interface EngineEmployee { id: number; name: string; dept: string; rank: string; status: string; attMode?: string; attFrom?: string; attTo?: string; flatOverride?: boolean }
export interface EngineCaps { emp: number; date: string; kind: string | null; in: string | null; out: string | null; name: string | null }
export interface EngineRequest { id: string; emp: number; type: string; from: string; to: string; status: string; flex?: string; end?: string; meal?: string | null; in?: string; out?: string; reason?: string; src?: string }
export interface EngineDay {
  emp: number; date: string; holiday: boolean; holidayName: string | null;
  caps: { in: string | null; out: string | null } | null; in: string | null; out: string | null;
  judge: string; cat: string; check: string; chkCat?: string; warn: boolean;
  reqH: number; finH: number; finConfirmed: number; isTrip: boolean; requests: EngineRequest[]; pending: EngineRequest[];
  ots: Array<{ r: EngineRequest; reqH: number; capsH: number | null; finH: number }>;
}
export interface EngineMonthRow { emp: number; name: string; dept: string; rank: string; flat: boolean; ot: number; hol: number; total: number; reqH: number; warn: number; pending: number; tripDays: number; lines: EngineDay[] }
export interface EngineInstance {
  day(emp: number, date: string): EngineDay;
  days(from: string, to: string, empFilter?: number): EngineDay[];
  isHoliday(date: string): boolean;
  monthly(ym: string): EngineMonthRow[];
}
export function build(data: { employees: EngineEmployee[]; holidays: { date: string; name: string }[]; caps: EngineCaps[]; requests: EngineRequest[]; settings?: object }): EngineInstance;
export function parseCaps(rows: string[][]): Array<EngineCaps & { dept: string | null; rank: string | null }>;
export function addDays(date: string, n: number): string;
export function monday(date: string): string;
export function toMin(time: string | null | undefined): number | null;
export const version: string;
