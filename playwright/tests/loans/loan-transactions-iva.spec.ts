/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, expect, test } from '@playwright/test';

const type = (id: number, value: string, flags: Record<string, boolean> = {}) => ({
  id,
  code: `loanTransactionType.${value.toLowerCase()}`,
  value,
  ...flags
});

/** Synthetic loan: disbursement, a repayment with interest VAT and late interest, an accrual. */
const loan = {
  id: 1593,
  accountNo: 'TEST-1593',
  loanProductId: 1,
  loanProductName: 'Synthetic VAT loan',
  clientId: 1,
  clientName: 'Synthetic borrower',
  status: { id: 300, code: 'loanStatusType.active', value: 'Active', active: true },
  currency: { code: 'MXN', decimalPlaces: 2, displaySymbol: '$' },
  summary: { totalOutstanding: 0, totalOverdue: 0 },
  timeline: {},
  transactions: [
    {
      id: 201,
      type: type(1, 'Disbursement', { disbursement: true }),
      amount: 1000,
      principalPortion: 0,
      outstandingLoanBalance: 1000
    },
    {
      id: 202,
      type: type(2, 'Repayment', { repayment: true }),
      amount: 1200.4,
      principalPortion: 1000,
      interestPortion: 100,
      feeChargesPortion: 24.4,
      penaltyChargesPortion: 76,
      outstandingLoanBalance: 0
    },
    { id: 203, type: type(10, 'Accrual', { accrual: true }), amount: 3.2, interestPortion: 3.2 }
  ].map((transaction) => ({ date: [
      2026,
      6,
      1
    ], ...transaction }))
};

const amounts = (amount: string | null, vat: string | null) => ({
  amount,
  amountStatus: amount == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
  vat,
  vatStatus: vat == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
  vatRate: vat == null ? null : '16',
  basis: 'TRANSACTION_ALLOCATION'
});

const row = (id: number, typeId: number, native: string[], parts: Record<string, unknown> = {}) => ({
  id,
  externalId: null,
  type: { id: typeId, code: null },
  date: '2026-06-01',
  amount: native[0],
  reversed: false,
  reversedOnDate: null,
  manuallyReversed: false,
  principal: native[1],
  ordinaryInterest: amounts('0.00', '0.00'),
  fees: amounts('0.00', '0.00'),
  moratoryInterest: amounts('0.00', '0.00'),
  otherPenalties: { amount: '0.00', status: 'AVAILABLE' },
  overpayment: '0.00',
  outstandingLoanBalance: null,
  nativeAmounts: {
    principalPortion: native[1],
    interestPortion: native[2],
    feeChargesPortion: native[3],
    penaltyChargesPortion: native[4]
  },
  allocation: { status: 'RECONCILED', discardedChargeLines: 0 },
  accounting: { status: 'MATCHED', accountingRelevantVat: null, postedVat: null, postedReference: null },
  ...parts
});

const breakdown = {
  loanId: 1593,
  configured: true,
  taxable: true,
  taxState: 'TAXABLE',
  taxRate: '16',
  currencyCode: 'MXN',
  currencyDigits: 2,
  businessDate: '2026-06-10',
  scheduleBasis: 'SCHEDULED',
  dataAvailability: 'COMPLETE',
  notices: [],
  transactions: [
    row(
      201,
      1,
      [
        '1000.00',
        '0.00',
        '0.00',
        '0.00',
        '0.00'
      ],
      { fees: amounts(null, null) }
    ),
    row(
      202,
      2,
      [
        '1200.40',
        '1000.00',
        '100.00',
        '24.40',
        '76.00'
      ],
      {
        ordinaryInterest: amounts('100.00', '16.00'),
        moratoryInterest: amounts('52.50', '8.40'),
        otherPenalties: { amount: '23.50', status: 'AVAILABLE' }
      }
    )
  ]
};

/** Opens the transactions tab with the runtime flag set and the plugin answering as given. */
async function openTransactions(page: Page, flag: boolean, plugin: { status: number; body?: unknown }) {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-test-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1,
        username: 'Synthetic tester',
        officeId: 1
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  });
  await page.route('**/assets/env.js', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()) + `\nwindow['env']['enableMxIva'] = ${flag};\n`;
    await route.fulfill({ response, body });
  });
  const requests: string[] = [];
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const { pathname, search } = new URL(request.url());
    requests.push(`${request.method()} ${pathname}${search}`);
    if (pathname.endsWith('/iva/calculation/loans/1593/iva-summary')) {
      return route.fulfill({ status: plugin.status, json: plugin.body ?? {} });
    }
    if (pathname.endsWith('/loans/1593')) return route.fulfill({ json: loan });
    if (pathname.includes('/configurations')) return route.fulfill({ json: { value: 0, enabled: false } });
    if (pathname.includes('/actuator/')) return route.fulfill({ json: { status: 'UP' } });
    if (pathname.endsWith('/notifications')) return route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    return route.fulfill({ json: [] });
  });
  await page.goto('/#/loans/1593/transactions');
  await expect(page.locator('mifosx-transactions-tab tbody .tx-id')).toHaveText([
    '201',
    '202'
  ]);
  return requests;
}

test.describe('Loan transactions VAT breakdown (MX IVA plugin)', () => {
  test('shows the VAT of each transaction under Amount Breakdown and exports it', async ({ page }) => {
    const requests = await openTransactions(page, true, { status: 200, body: breakdown });
    const tab = page.locator('mifosx-transactions-tab');
    await expect(tab.getByTestId('vat-status')).toHaveAttribute('data-state', 'ready');
    await expect(tab.locator('thead tr')).toHaveCount(3);
    await expect(tab.locator('thead')).toContainText('Ordinary Interest');
    const repayment = tab.locator('tbody tr').nth(1);
    await expect(repayment.locator('td.mat-column-ivaInterestVat')).toHaveText('16.00');
    await expect(repayment.locator('td.mat-column-ivaLateInterest')).toHaveText('52.50');
    await expect(repayment.locator('td.mat-column-ivaLateInterestVat')).toHaveText('8.40');
    await expect(repayment.locator('td.mat-column-ivaOtherPenalties')).toHaveText('23.50');
    await expect(tab.locator('tbody tr').first().locator('td.mat-column-ivaFees')).toHaveText('—');
    expect(requests.filter((request) => request.includes('iva-summary'))).toEqual([
      'GET /fineract-provider/api/v1/iva/calculation/loans/1593/iva-summary?associations=transactions'
    ]);

    const excel = page.waitForEvent('download');
    await tab.getByTestId('export-excel').click();
    expect((await excel).suggestedFilename()).toMatch(/^transactions-1593-.*\.xlsx$/);

    // Accruals are not broken down: unknown, never zero.
    await tab.getByRole('switch', { name: 'Hide Accruals' }).click();
    await expect(tab.locator('tbody tr').nth(2).locator('td.mat-column-ivaInterestVat')).toHaveText('…');

    await tab.getByTestId('vat-breakdown-toggle').getByRole('switch').click();
    await expect(tab.locator('thead tr')).toHaveCount(2);
    await expect(repayment.locator('td.mat-column-fee')).toHaveText('24.40');
  });

  test('keeps the native transactions when the plugin is not available', async ({ page }) => {
    await openTransactions(page, true, { status: 404 });
    const tab = page.locator('mifosx-transactions-tab');
    await expect(tab.getByTestId('vat-status')).toHaveAttribute('data-state', 'unavailable');
    await expect(tab.locator('thead tr')).toHaveCount(2);
    await expect(tab.getByTestId('export-excel')).toHaveCount(0);
  });

  test('does not call the plugin when the feature is off', async ({ page }) => {
    const requests = await openTransactions(page, false, { status: 200, body: breakdown });
    await expect(page.locator('mifosx-transactions-tab thead tr')).toHaveCount(2);
    await expect(page.getByTestId('vat-status')).toHaveCount(0);
    expect(requests.some((request) => request.includes('/iva/'))).toBe(false);
  });
});
