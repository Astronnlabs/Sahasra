import { addDays, startOfDay, startOfMonth, startOfQuarter } from 'date-fns';
import { db } from '../db.js';
import { customerOut, employeeOut, vendorOut } from '../lib/mappers.js';
import { num } from '../lib/serialize.js';

export interface SaleRow {
  id: string;
  invoiceNo: string;
  customerId: string | null;
  customerName: string;
  date: Date;
  branch: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  payment: string;
  status: string;
  cashier: string;
  items: { productId: string | null; serviceId: string | null; packageName: string; name: string; hsn: string; qty: number; rate: number; discount: number; gstRate: number; cost: number; staffId: string | null; staff: string }[];
}

export const counted = (s: { status: string }) => s.status !== 'refunded' && s.status !== 'returned' && s.status !== 'draft';

export async function loadSales(tenantId: string, since?: Date): Promise<SaleRow[]> {
  const rows = await db.sale.findMany({ where: { tenantId, ...(since ? { date: { gte: since } } : {}) }, include: { items: true }, orderBy: { date: 'asc' } });
  return rows.map((s) => ({
    id: s.id, invoiceNo: s.invoiceNo, customerId: s.customerId, customerName: s.customerName, date: s.date, branch: s.branch,
    subtotal: num(s.subtotal), discount: num(s.discount), tax: num(s.tax), total: num(s.total), paid: num(s.paid), payment: s.payment, status: s.status, cashier: s.cashier,
    items: s.items.map((i) => ({ productId: i.productId, serviceId: i.serviceId, packageName: i.packageName, name: i.name, hsn: i.hsn, qty: num(i.qty), rate: num(i.rate), discount: num(i.discount), gstRate: num(i.gstRate), cost: num(i.cost), staffId: i.staffId, staff: i.staff })),
  }));
}

export async function loadPurchases(tenantId: string, since?: Date) {
  const rows = await db.purchase.findMany({ where: { tenantId, ...(since ? { date: { gte: since } } : {}) }, include: { items: true } });
  return rows.map((p) => ({ ...p, subtotal: num(p.subtotal), discount: num(p.discount), tax: num(p.tax), total: num(p.total), paid: num(p.paid), items: p.items.map((i) => ({ ...i, qty: num(i.qty), rate: num(i.rate), discount: num(i.discount), gstRate: num(i.gstRate) })) }));
}

export async function loadExpenses(tenantId: string, since?: Date) {
  const rows = await db.expense.findMany({ where: { tenantId, ...(since ? { date: { gte: since } } : {}) } });
  return rows.map((e) => ({ ...e, amount: num(e.amount) }));
}

export async function loadProducts(tenantId: string) {
  const rows = await db.product.findMany({ where: { tenantId, status: { not: 'archived' } } });
  return rows.map((p) => ({ ...p, stock: num(p.stock), minStock: num(p.minStock), purchasePrice: num(p.purchasePrice), sellingPrice: num(p.sellingPrice), tradePrice: num(p.tradePrice), gstRate: num(p.gstRate) }));
}

/** Items that don't track stock (dishes, made-to-order) never count as low or out of stock. */
export const tracksStock = (p: { isSelfProduct: boolean }) => !p.isSelfProduct;
export const isLowStock = (p: { isSelfProduct: boolean; stock: number; minStock: number }) => tracksStock(p) && p.stock <= p.minStock;

export const loadCustomers = async (tenantId: string) => (await db.customer.findMany({ where: { tenantId } })).map(customerOut);
export const loadVendors = async (tenantId: string) => (await db.vendor.findMany({ where: { tenantId } })).map(vendorOut);
export const loadEmployees = async (tenantId: string) => (await db.employee.findMany({ where: { tenantId } })).map(employeeOut);

export interface Window {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
}

function startOfFinancialYear(d: Date) {
  const year = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return new Date(year, 3, 1);
}

/** Current period and the equally long period before it. */
export function periodWindow(range: string, now = new Date()): Window {
  const tomorrow = addDays(startOfDay(now), 1);
  let start: Date;
  let end = tomorrow;
  switch (range) {
    case 'yesterday':
      start = addDays(startOfDay(now), -1);
      end = startOfDay(now);
      break;
    case '7d':
      start = addDays(tomorrow, -7);
      break;
    case '30d':
      start = addDays(tomorrow, -30);
      break;
    case 'month':
      start = startOfMonth(now);
      break;
    case 'quarter':
      start = startOfQuarter(now);
      break;
    case 'year':
      start = startOfFinancialYear(now);
      break;
    default:
      start = startOfDay(now);
  }
  const length = end.getTime() - start.getTime();
  return { start, end, prevStart: new Date(start.getTime() - length), prevEnd: start };
}

export const inWindow = (d: Date, from: Date, to: Date) => d.getTime() >= from.getTime() && d.getTime() < to.getTime();
export const pctChange = (current: number, previous: number) => (previous ? ((current - previous) / previous) * 100 : undefined);
export const sum = <T>(l: T[], f: (x: T) => number) => l.reduce((t, x) => t + f(x), 0);
export const costOf = (sales: SaleRow[]) => sum(sales, (s) => sum(s.items, (i) => i.qty * i.cost));

export interface StaffShare {
  key: string;
  employeeId: string | null;
  name: string;
  designation: string;
  revenue: number;
  netRevenue: number;
  qty: number;
}

export interface EmployeeSaleRow extends StaffShare {
  invoices: number;
}

export function buildEmployeeLookup(employees: { id: string; name: string; designation?: string; status?: string }[]) {
  return {
    byId: new Map(employees.map((e) => [e.id, e])),
    byName: new Map(employees.map((e) => [e.name.trim().toLowerCase(), e])),
  };
}

/** Splits one bill's total and pre-GST net revenue across the staff/cashiers who handled its lines. */
export function saleStaffShares(s: SaleRow, lookup: ReturnType<typeof buildEmployeeLookup>): StaffShare[] {
  const resolve = (staffId: string | null, staff: string) => {
    if (staffId) {
      const e = lookup.byId.get(staffId);
      return { key: `emp:${staffId}`, employeeId: staffId, name: e?.name ?? (staff || 'Former staff'), designation: e?.designation ?? 'Staff' };
    }
    const named = staff.trim();
    if (named) {
      const e = lookup.byName.get(named.toLowerCase());
      return e
        ? { key: `emp:${e.id}`, employeeId: e.id, name: e.name, designation: e.designation ?? 'Staff' }
        : { key: `staff:${named.toLowerCase()}`, employeeId: null, name: named, designation: 'Staff' };
    }
    const cashier = s.cashier.trim();
    if (cashier) {
      const e = lookup.byName.get(cashier.toLowerCase());
      return e
        ? { key: `emp:${e.id}`, employeeId: e.id, name: e.name, designation: e.designation ?? 'Staff' }
        : { key: `cashier:${cashier.toLowerCase()}`, employeeId: null, name: cashier, designation: 'Cashier' };
    }
    return { key: 'unassigned', employeeId: null, name: 'Unassigned', designation: '—' };
  };

  if (!s.items.length) {
    const who = resolve(null, '');
    return [{ ...who, revenue: s.total, netRevenue: s.subtotal - s.discount, qty: 0 }];
  }

  const weights = s.items.map((i) => Math.max(0, i.qty * i.rate - i.discount));
  const weightSum = weights.reduce((t, w) => t + w, 0);
  const perSeller = new Map<string, StaffShare>();
  s.items.forEach((i, idx) => {
    const ratio = weightSum > 0 ? weights[idx] / weightSum : 1 / s.items.length;
    const who = resolve(i.staffId, i.staff);
    const cur = perSeller.get(who.key) ?? { ...who, revenue: 0, netRevenue: 0, qty: 0 };
    cur.revenue += s.total * ratio;
    cur.netRevenue += (s.subtotal - s.discount) * ratio;
    cur.qty += i.qty;
    perSeller.set(who.key, cur);
  });
  return Array.from(perSeller.values());
}

/** Aggregates sales by employee / staff / cashier across a list of counted bills. */
export function aggregateEmployeeSales(
  sales: SaleRow[],
  employees: { id: string; name: string; designation?: string; status?: string }[],
  includeActiveZero = false,
): EmployeeSaleRow[] {
  const lookup = buildEmployeeLookup(employees);
  const map = new Map<string, EmployeeSaleRow>();
  for (const s of sales) {
    for (const part of saleStaffShares(s, lookup)) {
      const cur = map.get(part.key) ?? { ...part, invoices: 0 };
      cur.invoices += 1;
      cur.qty += part.qty;
      cur.revenue += part.revenue;
      cur.netRevenue += part.netRevenue;
      map.set(part.key, cur);
    }
  }
  if (includeActiveZero) {
    for (const e of employees) {
      if (e.status === 'inactive') continue;
      const key = `emp:${e.id}`;
      if (!map.has(key)) {
        map.set(key, { key, employeeId: e.id, name: e.name, designation: e.designation ?? 'Staff', invoices: 0, qty: 0, revenue: 0, netRevenue: 0 });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
}
