import { Router } from 'express';
import PDFDocument from 'pdfkit';
import prisma from '../config/prisma.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { roundMoney } from '../utils/financialMath.js';
import { computeLedgerBalances } from '../services/ledgerService.js';
import { authenticate, authorizePermissions } from '../middlewares/auth.js';
import { groupScopeWhere } from '../utils/scopeFilters.js';

const router = Router();
router.use(authenticate);
router.use(authorizePermissions('reports:read'));

async function buildGroupReportRows(user) {
  const groups = await prisma.group.findMany({
    where: groupScopeWhere(user),
    orderBy: { groupCode: 'asc' },
    include: {
      village: {
        select: {
          name: true,
          taluka: { select: { name: true, district: { select: { name: true } } } },
        },
      },
      _count: { select: { memberships: { where: { status: 'ACTIVE' } } } },
    },
  });

  const rows = [];
  for (const g of groups) {
    const balances = await computeLedgerBalances({ groupId: g.id });
    rows.push({
      groupId: g.id,
      groupCode: g.groupCode,
      groupName: g.name,
      district: g.village?.taluka?.district?.name || '',
      taluka: g.village?.taluka?.name || '',
      village: g.village?.name || '',
      activeMembers: g._count.memberships,
      totalSavings: balances.MEMBER_SAVINGS_LIABILITY.balance,
      cashBalance: balances.CASH_BALANCE.balance,
      bankBalance: balances.BANK_BALANCE.balance,
      outstandingLoans: balances.OUTSTANDING_LOAN_PRINCIPAL.balance,
      bankExpenses: balances.BANK_EXPENSES.balance,
    });
  }
  return rows;
}

router.get('/financial', async (req, res, next) => {
  try {
    const rows = await buildGroupReportRows(req.user);
    return res.status(200).json(new ApiResponse(200, { items: rows }));
  } catch (err) {
    return next(err);
  }
});

router.get('/financial/csv', async (req, res, next) => {
  try {
    const rows = await buildGroupReportRows(req.user);
    const headers = [
      'Group Code',
      'Group Name',
      'District',
      'Taluka',
      'Village',
      'Active Members',
      'Total Savings',
      'Cash Balance',
      'Bank Balance',
      'Outstanding Loans',
      'Bank Expenses',
    ];

    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.groupCode,
          r.groupName,
          r.district,
          r.taluka,
          r.village,
          r.activeMembers,
          roundMoney(r.totalSavings),
          roundMoney(r.cashBalance),
          roundMoney(r.bankBalance),
          roundMoney(r.outstandingLoans),
          roundMoney(r.bankExpenses),
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gmbk-financial-report.csv"');
    return res.status(200).send(lines.join('\n'));
  } catch (err) {
    return next(err);
  }
});

router.get('/financial/pdf', async (req, res, next) => {
  try {
    const rows = await buildGroupReportRows(req.user);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="gmbk-financial-statement.pdf"');

    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(16).text('Gujarat Mahila Bachat Kendra Management System', { align: 'center' });
    doc.fontSize(11).text('Financial Statement Report', { align: 'center' });
    doc.fontSize(9).text(`Generated: ${new Date().toISOString()}`, { align: 'center' });
    doc.moveDown(1.5);

    if (rows.length === 0) {
      doc.fontSize(10).text('No group financial records available in your authorized scope.');
    } else {
      for (const r of rows) {
        doc
          .fontSize(10)
          .text(`${r.groupCode} - ${r.groupName} (${r.village}, ${r.taluka}, ${r.district})`);
        doc
          .fontSize(9)
          .text(
            `Members: ${r.activeMembers} | Savings: Rs.${r.totalSavings} | Cash: Rs.${r.cashBalance} | Bank: Rs.${r.bankBalance} | Loans: Rs.${r.outstandingLoans} | Charges: Rs.${r.bankExpenses}`
          );
        doc.moveDown(0.6);
      }
    }

    doc.end();
  } catch (err) {
    return next(err);
  }
});

export default router;
