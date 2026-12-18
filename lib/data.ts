import "server-only";

import { getEmployeeRequests, getPublishedNotices } from "@/lib/store";
import { todayInSeoul } from "@/lib/dates";
import { getTodayVisitorCount } from "@/lib/visitors";
import type { DashboardData, Employee } from "@/lib/types";

export { getEmployeeRequests, getPublishedNotices };

export function publicEmployee(employee: Employee): Omit<Employee, "recordId"> {
  const { recordId: _recordId, ...safeEmployee } = employee;
  void _recordId;
  return safeEmployee;
}

export async function getDashboardData(employee: Employee, today = todayInSeoul()): Promise<DashboardData> {
  const [requests, notices, todayVisitorCount] = await Promise.all([
    getEmployeeRequests(employee.employeeNo),
    getPublishedNotices(),
    getTodayVisitorCount(employee.employeeNo, today).catch((error) => {
      console.error("Visitor notification load failed", error);
      return 0;
    }),
  ]);
  return { employee: publicEmployee(employee), requests, notices, todayVisitorCount };
}

