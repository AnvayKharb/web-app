/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Page, expect, test } from '@playwright/test';

/** Synthetic loan: an opening charge at disbursement and two installments. */
const loan = {
  id: 1592,
  accountNo: 'TEST-1592',
  loanProductId: 1,
  loanProductName: 'Synthetic VAT loan',
  clientId: 1,
  clientName: 'Synthetic borrower',
  status: { id: 300, code: 'loanStatusType.active', value: 'Active', active: true },
  currency: { code: 'MXN', decimalPlaces: 2, displaySymbol: '$' },
  summary: { totalOutstanding: 1126.8, totalOverdue: 0 },
  timeline: {},
  repaymentSchedule: {
    currency: { code: 'MXN', decimalPlaces: 2 },
    totalPrincipalExpected: 1000,
    totalInterestCharged: 30,
    totalFeeChargesCharged: 162.8,
    totalPenaltyChargesCharged: 50,
    totalRepaymentExpected: 1242.8,
    totalRepayment: 116,
    totalPaidInAdvance: 0,
    totalPaidLate: 0,
    totalWaived: 0,
    totalOutstanding: 1126.8,
    periods: [
      { dueDate: [
          2026,
          6,
          1
        ], principalDisbursed: 1000, feeChargesDue: 116, totalDueForPeriod: 116 },
      {
        period: 1,
        fromDate: [
          2026,
          6,
          1
        ],
        dueDate: [
          2026,
          7,
          1
        ],
        daysInPeriod: 30,
        principalDue: 500,
        principalLoanBalanceOutstanding: 500,
        interestOriginalDue: 20,
        feeChargesDue: 3.2,
        penaltyChargesDue: 0,
        totalDueForPeriod: 523.2,
        totalOutstandingForPeriod: 523.2
      },
      {
        period: 2,
        fromDate: [
          2026,
          7,
          1
        ],
        dueDate: [
          2026,
          8,
          1
        ],
        daysInPeriod: 31,
        principalDue: 500,
        principalLoanBalanceOutstanding: 0,
        interestOriginalDue: 10,
        feeChargesDue: 43.6,
        penaltyChargesDue: 50,
        totalDueForPeriod: 603.6,
        totalOutstandingForPeriod: 603.6
      }
    ]
  }
};

const amounts = (amount: string | null, vat: string | null, unavailable = false) => ({
  amount,
  amountStatus: unavailable ? 'UNAVAILABLE' : amount == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
  vat,
  vatStatus: unavailable ? 'UNAVAILABLE' : vat == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
  vatRate: vat == null ? null : '16',
  basis: 'SCHEDULED'
});

const installment = (number: number, native: string[], parts: Record<string, unknown>) => ({
  installment: number,
  downPayment: false,
  additional: false,
  completed: false,
  principal: native[0],
  ordinaryInterest: amounts(native[1], null),
  fees: amounts('0.00', '0.00'),
  moratoryInterest: amounts(null, null),
  otherPenalties: { amount: '0.00', status: 'AVAILABLE' },
  nativeAmounts: {
    principalDue: native[0],
    interestDue: native[1],
    feeChargesDue: native[2],
    penaltyChargesDue: native[3],
    totalDue: native[4],
    totalOutstanding: native[5]
  },
  reconciled: true,
  ...parts
});

const breakdown = {
  loanId: 1592,
  configured: true,
  taxable: true,
  taxState: 'TAXABLE',
  taxRate: '16',
  currencyCode: 'MXN',
  currencyDigits: 2,
  businessDate: '2026-07-15',
  scheduleBasis: 'SCHEDULED',
  dataAvailability: 'PARTIAL',
  repaymentSchedule: [
    installment(
      1,
      [
        '500.00',
        '20.00',
        '3.20',
        '0.00',
        '523.20',
        '523.20'
      ],
      {
        ordinaryInterest: amounts('20.00', '3.20')
      }
    ),
    installment(
      2,
      [
        '500.00',
        '10.00',
        '43.60',
        '50.00',
        '603.60',
        '603.60'
      ],
      {
        ordinaryInterest: amounts('10.00', '1.60'),
        fees: amounts(null, null, true),
        moratoryInterest: amounts('50.00', '8.00')
      }
    )
  ],
  disbursementCharges: {
    date: '2026-06-01',
    fees: amounts('100.00', '16.00'),
    nativeChargesDueAtDisbursement: '116.00',
    reconciled: true
  },
  totals: {
    principal: '1000.00',
    ordinaryInterest: amounts('30.00', '4.80'),
    fees: amounts(null, null, true),
    moratoryInterest: amounts('50.00', '8.00'),
    otherPenalties: { amount: '0.00', status: 'AVAILABLE' },
    loanSummaryReconciled: true
  },
  notices: []
};

/** Opens the schedule with the runtime flag set and the plugin answering as given. */
async function openSchedule(page: Page, flag: boolean, plugin: { status: number; body?: unknown }): Promise<string[]> {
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
    const { pathname } = new URL(request.url());
    requests.push(`${request.method()} ${pathname}`);
    if (pathname.endsWith('/iva/calculation/loans/1592/iva-summary')) {
      return route.fulfill({ status: plugin.status, json: plugin.body ?? {} });
    }
    if (pathname.endsWith('/loans/1592')) return route.fulfill({ json: loan });
    if (pathname.includes('/configurations')) return route.fulfill({ json: { value: 0, enabled: false } });
    if (pathname.includes('/actuator/')) return route.fulfill({ json: { status: 'UP' } });
    if (pathname.endsWith('/notifications')) return route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    return route.fulfill({ json: [] });
  });
  await page.goto('/#/loans/1592/repayment-schedule');
  await expect(page.locator('#repaymentSchedule tbody tr')).toHaveCount(3);
  return requests;
}

test.describe('Repayment schedule VAT breakdown (MX IVA plugin)', () => {
  test('shows the VAT breakdown in grouped columns and exports it', async ({ page }) => {
    const requests = await openSchedule(page, true, { status: 200, body: breakdown });
    const table = page.locator('#repaymentSchedule');
    await expect(page.getByTestId('vat-status')).toHaveAttribute('data-state', 'ready');
    await expect(table.locator('thead tr')).toHaveCount(3);
    await expect(table.locator('thead')).toContainText('Ordinary Interest');
    await expect(table.locator('thead')).toContainText('Late Interest');
    const second = table.locator('tbody tr').nth(2);
    await expect(second.locator('td.mat-column-ivaInterestVat')).toHaveText('1.60');
    await expect(second.locator('td.mat-column-ivaLateInterest')).toHaveText('50.00');
    await expect(second.locator('td.mat-column-ivaLateInterestVat')).toHaveText('8.00');
    await expect(second.locator('td.mat-column-ivaFees')).toHaveText('…');
    await expect(table.locator('tbody tr').first().locator('td.mat-column-ivaFeesVat')).toHaveText('16.00');
    await expect(second.locator('td.mat-column-due')).toHaveText('603.60');
    await expect(page.getByTestId('vat-status')).toContainText('Some VAT details are unavailable.');
    expect(requests.filter((request) => request.includes('iva-summary'))).toEqual([
      'GET /fineract-provider/api/v1/iva/calculation/loans/1592/iva-summary'
    ]);

    const excel = page.waitForEvent('download');
    await page.getByTestId('export-excel').click();
    expect((await excel).suggestedFilename()).toMatch(/^repaymentschedule-.*\.xlsx$/);
    const pdf = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export to PDF' }).click();
    expect((await pdf).suggestedFilename()).toMatch(/^repaymentschedule-.*\.pdf$/);

    await page.getByTestId('vat-breakdown-toggle').getByRole('switch').click();
    await expect(table.locator('thead tr')).toHaveCount(2);
    await expect(second.locator('td.mat-column-fees')).toHaveText('43.60');
  });

  test('keeps the native schedule when the plugin is not available', async ({ page }) => {
    await openSchedule(page, true, { status: 404 });
    await expect(page.getByTestId('vat-status')).toHaveAttribute('data-state', 'unavailable');
    await expect(page.locator('#repaymentSchedule thead tr')).toHaveCount(2);
    await expect(page.locator('#repaymentSchedule tbody tr').nth(2).locator('td.mat-column-fees')).toHaveText('43.60');
    await expect(page.getByTestId('export-excel')).toHaveCount(0);
  });

  test('does not call the plugin when the feature is off', async ({ page }) => {
    const requests = await openSchedule(page, false, { status: 200, body: breakdown });
    await expect(page.locator('#repaymentSchedule thead tr')).toHaveCount(2);
    await expect(page.getByTestId('vat-status')).toHaveCount(0);
    expect(requests.some((request) => request.includes('/iva/'))).toBe(false);
  });
});
