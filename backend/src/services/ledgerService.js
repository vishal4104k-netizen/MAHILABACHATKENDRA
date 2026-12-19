import prisma from '../config/prisma.js';
import { roundMoney } from '../utils/financialMath.js';

const CREDIT_NORMAL_CATEGORIES = new Set(['MEMBER_SAVINGS_LIABILITY']);

const ALL_CATEGORIES = [
  'MEMBER_SAVINGS_LIABILITY',
  'CASH_BALANCE',
  'BANK_BALANCE',
  'OUTSTANDING_LOAN_PRINCIPAL',
  'INTEREST_RECEIVABLE',
  'PENALTY_RECEIVABLE',
  'BANK_EXPENSES',
];

/**
 * Computes all 7 ledger balances directly from immutable FinancialTransaction rows.
 */
export async function computeLedgerBalances(whereFilter = {}) {
  const grouped = await prisma.financialTransaction.groupBy({
    by: ['accountCategory', 'entryType'],
    where: whereFilter,
    _sum: { amount: true },
  });

  const totals = {};
  for (const cat of ALL_CATEGORIES) {
    totals[cat] = { debit: 0, credit: 0, balance: 0 };
  }

  for (const row of grouped) {
    const cat = row.accountCategory;
    if (!totals[cat]) continue;
    const sum = Number(row._sum.amount || 0);
    if (row.entryType === 'DEBIT') {
      totals[cat].debit = roundMoney(totals[cat].debit + sum);
    } else {
      totals[cat].credit = roundMoney(totals[cat].credit + sum);
    }
  }

  for (const cat of ALL_CATEGORIES) {
    const { debit, credit } = totals[cat];
    totals[cat].balance = CREDIT_NORMAL_CATEGORIES.has(cat)
      ? roundMoney(credit - debit)
      : roundMoney(debit - credit);
  }

  return totals;
}

/**
 * Computes actual bank account balance from BankTransaction rows.
 */
export async function computeBankAccountBalance(bankAccountId) {
  const grouped = await prisma.bankTransaction.groupBy({
    by: ['transactionType'],
    where: { bankAccountId },
    _sum: { amount: true },
  });

  let balance = 0;
  for (const row of grouped) {
    const amt = Number(row._sum.amount || 0);
    if (row.transactionType === 'DEPOSIT' || row.transactionType === 'INTEREST_CREDIT') {
      balance += amt;
    } else if (
      row.transactionType === 'WITHDRAWAL' ||
      row.transactionType === 'CHARGE' ||
      row.transactionType === 'TRANSFER'
    ) {
      balance -= amt;
    }
  }
  return roundMoney(balance);
}
