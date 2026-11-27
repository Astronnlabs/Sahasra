import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { db } from '../db.js';

/**
 * Read-only feed for Astron Command Center (ACC): customer accounts (tenants) and successful plan payments.
 *   GET /api/integration/acc/v1/accounts?since=<ISO>&cursor=<c>
 *   GET /api/integration/acc/v1/payments?since=<ISO>&cursor=<c>
 * Authenticated with `Authorization: Bearer <ACC_INTEGRATION_KEY>` (server setting). Without the setting the
 * endpoints answer 404, so nothing changes until it is configured. Nothing here writes to the database.
 */
export const accIntegrationRouter = Router();

const PAGE = 200;

function requireAccKey(req: Request, res: Response, next: NextFunction) {
  const key = process.env.ACC_INTEGRATION_KEY ?? '';
  if (key.length < 16) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const given = Buffer.from((req.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
  const expected = Buffer.from(key);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  next();
}

const encode = (d: Date, id: string) => Buffer.from(`${d.toISOString()}|${id}`).toString('base64url');
function decode(c: unknown): { at: Date; id: string } | null {
  if (typeof c !== 'string' || !c) return null;
  const [at, id] = Buffer.from(c, 'base64url').toString('utf8').split('|');
  const d = new Date(at);
  return Number.isNaN(d.getTime()) || !id ? null : { at: d, id };
}
const sinceOf = (s: unknown) => {
  const d = typeof s === 'string' ? new Date(s) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

accIntegrationRouter.use(requireAccKey);

accIntegrationRouter.get('/accounts', async (req, res) => {
  const cur = decode(req.query.cursor);
  const since = sinceOf(req.query.since);
  const rows = await db.tenant.findMany({
    where: {
      ...(since ? { updatedAt: { gte: since } } : {}),
      ...(cur ? { OR: [{ updatedAt: { gt: cur.at } }, { updatedAt: cur.at, id: { gt: cur.id } }] } : {}),
    },
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
    take: PAGE,
  });
  const status = (s: string) => (s === 'suspended' ? 'suspended' : s === 'churned' ? 'cancelled' : s === 'trial' ? 'trial' : 'active');
  res.json({
    items: rows.map((t) => ({
      id: t.id,
      name: t.name,
      ownerName: t.ownerName || null,
      email: t.ownerEmail || t.businessEmail || null,
      phone: t.ownerPhone || t.businessPhone || null,
      city: t.city || null,
      state: t.state ?? null,
      gstin: t.gstin ?? null,
      plan: t.plan,
      period: t.planPeriod ?? null,
      status: status(t.status),
      validFrom: (t.planValidFrom ?? t.createdAt).toISOString(),
      validTo: (t.planValidTo ?? t.trialEndsAt)?.toISOString() ?? null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    })),
    next: rows.length === PAGE ? encode(rows[rows.length - 1].updatedAt, rows[rows.length - 1].id) : null,
  });
});

accIntegrationRouter.get('/payments', async (req, res) => {
  const cur = decode(req.query.cursor);
  const since = sinceOf(req.query.since);
  const rows = await db.planPayment.findMany({
    where: {
      status: 'success',
      ...(since ? { updatedAt: { gte: since } } : {}),
      ...(cur ? { OR: [{ updatedAt: { gt: cur.at } }, { updatedAt: cur.at, id: { gt: cur.id } }] } : {}),
    },
    orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
    take: PAGE,
  });
  res.json({
    items: rows.map((p) => ({
      txnid: p.txnid,
      accountId: p.tenantId,
      amount: p.amount.toFixed(2),
      baseAmount: null,
      taxAmount: null,
      plan: p.plan,
      period: p.period,
      mode: p.mode,
      paidAt: (p.paidAt ?? p.updatedAt).toISOString(),
      validFrom: p.validFrom?.toISOString() ?? null,
      validTo: p.validTo?.toISOString() ?? null,
    })),
    next: rows.length === PAGE ? encode(rows[rows.length - 1].updatedAt, rows[rows.length - 1].id) : null,
  });
});
