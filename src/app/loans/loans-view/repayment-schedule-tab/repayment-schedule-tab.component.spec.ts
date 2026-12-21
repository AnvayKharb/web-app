/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { LOCALE_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDownload, faFileExcel } from '@fortawesome/free-solid-svg-icons';
import { describe, expect, it, jest } from '@jest/globals';
import { Observable, Subject, of } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { MxIvaAmounts, MxIvaBreakdown, MxIvaScheduleInstallment } from 'app/loans/mx-iva/mx-iva.model';
import { MxIvaResult, MxIvaService } from 'app/loans/mx-iva/mx-iva.service';
import { SettingsService } from 'app/settings/settings.service';
import { RepaymentScheduleTabComponent, SCHEDULE_VAT_COLUMNS } from './repayment-schedule-tab.component';

jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

/** Synthetic schedule: a disbursement row with opening charges and two installments. */
function nativeSchedule() {
  return {
    currency: { code: 'MXN', decimalPlaces: 2 },
    totalPrincipalExpected: 1000,
    totalInterestCharged: 30,
    totalFeeChargesCharged: 162.8,
    totalPenaltyChargesCharged: 50,
    totalRepaymentExpected: 1242.8,
    totalRepayment: 0,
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
        principalDue: 500,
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
        principalDue: 500,
        interestOriginalDue: 10,
        feeChargesDue: 43.6,
        penaltyChargesDue: 50,
        totalDueForPeriod: 603.6,
        totalOutstandingForPeriod: 603.6
      }
    ]
  };
}

const ok = (amount: string | null, vat: string | null): MxIvaAmounts => ({
  amount,
  amountStatus: amount == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
  vat,
  vatStatus: vat == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
  vatRate: vat == null ? null : '16',
  basis: 'SCHEDULED'
});

function row(installment: number, native: [
    string,
    string,
    string,
    string,
    string,
    string
  ], parts: Partial<MxIvaScheduleInstallment>): MxIvaScheduleInstallment {
  const [
    principalDue,
    interestDue,
    feeChargesDue,
    penaltyChargesDue,
    totalDue,
    totalOutstanding
  ] = native;
  return {
    installment,
    fromDate: null,
    dueDate: null,
    downPayment: false,
    additional: false,
    completed: false,
    obligationsMetOnDate: null,
    principal: principalDue,
    ordinaryInterest: ok(interestDue, null),
    fees: ok('0.00', '0.00'),
    moratoryInterest: ok(null, null),
    otherPenalties: { amount: '0.00', status: 'AVAILABLE' },
    nativeAmounts: { principalDue, interestDue, feeChargesDue, penaltyChargesDue, totalDue, totalOutstanding },
    reconciled: true,
    ...parts
  };
}

/** Breakdown of the synthetic schedule: installment 2 has a late charge and an unattributed one. */
function breakdown(overrides: Partial<MxIvaBreakdown> = {}): MxIvaBreakdown {
  return {
    loanId: 7,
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
      row(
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
          ordinaryInterest: ok('20.00', '3.20')
        }
      ),
      row(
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
          ordinaryInterest: ok('10.00', '1.60'),
          fees: { ...ok(null, null), amountStatus: 'UNAVAILABLE', vatStatus: 'UNAVAILABLE' },
          moratoryInterest: ok('50.00', '8.00'),
          otherPenalties: { amount: '0.00', status: 'AVAILABLE' }
        }
      )
    ],
    disbursementCharges: {
      date: '2026-06-01',
      fees: ok('100.00', '16.00'),
      nativeChargesDueAtDisbursement: '116.00',
      reconciled: true
    },
    totals: {
      principal: '1000.00',
      ordinaryInterest: ok('30.00', '4.80'),
      fees: { ...ok(null, null), amountStatus: 'UNAVAILABLE', vatStatus: 'UNAVAILABLE' },
      moratoryInterest: ok('50.00', '8.00'),
      otherPenalties: { amount: '0.00', status: 'AVAILABLE' },
      loanSummaryReconciled: true
    },
    notices: [],
    ...overrides
  };
}

interface Setup {
  fixture: ComponentFixture<RepaymentScheduleTabComponent>;
  component: RepaymentScheduleTabComponent;
  getBreakdown: jest.Mock<(loanId: number, associations: string[]) => Observable<MxIvaResult>>;
}

async function setup(options: {
  enabled: boolean;
  result?: Observable<MxIvaResult>;
  loan?: any;
  render?: boolean;
  /** Schedule passed by an embedding preview or edit dialog. */
  input?: any;
  forEditing?: boolean;
  /** Route data stream, for loans that change while the tab stays open. */
  routeData?: Observable<any>;
  /** Plugin answer per loan, instead of one `result` for every request. */
  resultFor?: (loanId: number) => Observable<MxIvaResult>;
}): Promise<Setup> {
  const getBreakdown = jest.fn(
    (loanId: number, _associations: string[]) =>
      options.resultFor?.(loanId) ?? options.result ?? of<MxIvaResult>({ state: 'idle' })
  );
  const loan = options.loan ?? { id: 7, currency: { code: 'MXN' }, repaymentSchedule: nativeSchedule() };
  TestBed.configureTestingModule({
    imports: [
      RepaymentScheduleTabComponent,
      TranslateModule.forRoot()
    ],
    providers: [
      { provide: ActivatedRoute, useValue: { parent: { data: options.routeData ?? of({ loanDetailsData: loan }) } } },
      { provide: MxIvaService, useValue: { enabled: options.enabled, getBreakdown } },
      {
        provide: SettingsService,
        useValue: {
          businessDate: new Date(2026, 6, 15),
          dateFormat: 'dd MMMM yyyy',
          decimals: 2,
          language: { code: 'en' }
        }
      },
      {
        provide: Dates,
        useValue: {
          parseDate: (value: number[]) => new Date(value[0], value[1] - 1, value[2]),
          formatDate: () => '2026-07-15',
          angularToMomentFormat: () => 'YYYY-MM-DD',
          getMomentLocale: () => 'en'
        }
      },
      { provide: MatDialog, useValue: {} },
      { provide: LOCALE_ID, useValue: 'en-US' },
      DecimalPipe
    ]
  });
  if (!options.render) {
    TestBed.overrideComponent(RepaymentScheduleTabComponent, { set: { template: '', imports: [] } });
  }
  await TestBed.compileComponents();
  TestBed.inject(FaIconLibrary).addIcons(faDownload, faFileExcel);
  const fixture = TestBed.createComponent(RepaymentScheduleTabComponent);
  if (options.input) {
    fixture.componentInstance.repaymentScheduleDetails = options.input;
  }
  fixture.componentInstance.forEditing = options.forEditing ?? false;
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, component: fixture.componentInstance, getBreakdown };
}

const headerTexts = (fixture: ComponentFixture<unknown>) =>
  Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('#repaymentSchedule thead tr')).map((tr) =>
    Array.from(tr.querySelectorAll('th')).map((th) => th.textContent.trim())
  );

describe('RepaymentScheduleTabComponent VAT breakdown', () => {
  it('keeps the native schedule and calls nothing when the feature is off', async () => {
    const { component, getBreakdown } = await setup({ enabled: false });
    expect(getBreakdown).not.toHaveBeenCalled();
    expect(component.vatState).toBe('idle');
    expect(component.scheduleColumns).toEqual(component.displayedColumns);
  });

  it('does not request a breakdown for previews that pass their own schedule', async () => {
    const ready = of<MxIvaResult>({ state: 'ready', breakdown: breakdown() });
    const { component, getBreakdown } = await setup({ enabled: true, result: ready, input: nativeSchedule() });
    expect(getBreakdown).not.toHaveBeenCalled();
    expect(component.vatState).toBe('idle');
    expect(component.scheduleColumns).toEqual(component.displayedColumns);
  });

  it('does not request a breakdown while the schedule is edited', async () => {
    const ready = of<MxIvaResult>({ state: 'ready', breakdown: breakdown() });
    const { component, getBreakdown } = await setup({ enabled: true, result: ready, forEditing: true });
    expect(getBreakdown).not.toHaveBeenCalled();
    expect(component.vatState).toBe('idle');
  });

  it('shows the breakdown columns in place of the native interest, fees and penalties', async () => {
    const { component, getBreakdown } = await setup({
      enabled: true,
      result: of<MxIvaResult>({ state: 'ready', breakdown: breakdown() })
    });
    expect(getBreakdown).toHaveBeenCalledWith(7, ['repaymentSchedule']);
    expect(component.vatState).toBe('ready');
    const columns = component.scheduleColumns;
    expect(columns).toEqual(expect.arrayContaining(SCHEDULE_VAT_COLUMNS));
    expect(columns).not.toContain('interest');
    expect(columns).not.toContain('fees');
    expect(columns).not.toContain('penalties');
    expect(columns).toContain('due');
    expect(columns).toContain('outstanding');
  });

  it('maps the cells, markers and disbursement charges', async () => {
    const { component } = await setup({
      enabled: true,
      result: of<MxIvaResult>({ state: 'ready', breakdown: breakdown() })
    });
    const periods = component.repaymentScheduleDetails.periods;
    const disbursement = component.vatCellsFor(periods[0]);
    expect(disbursement.fees.value).toBe('100.00');
    expect(disbursement.feesVat.value).toBe('16.00');
    expect(disbursement.interest.value).toBeNull();
    const second = component.vatCellsFor(periods[2]);
    expect(second.interestVat.value).toBe('1.60');
    expect(second.lateInterest.value).toBe('50.00');
    expect(second.lateInterestVat.value).toBe('8.00');
    expect(second.fees.value).toBeNull();
    expect(second.fees.marker).toBe('…');
    expect(component.vatTotals.interestVat.value).toBe('4.80');
    // An unavailable installment total is not completed with the disbursement amount.
    expect(component.vatTotals.fees.marker).toBe('…');
  });

  it('adds the disbursement charges to the fee totals exactly', async () => {
    const complete = breakdown({
      totals: { ...breakdown().totals, fees: ok('0.00', '0.00') }
    });
    const { component } = await setup({
      enabled: true,
      result: of<MxIvaResult>({ state: 'ready', breakdown: complete })
    });
    expect(component.vatTotals.fees.value).toBe('100.00');
    expect(component.vatTotals.feesVat.value).toBe('16.00');
  });

  it('does not mix a breakdown taken from different native amounts', async () => {
    const stale = breakdown();
    stale.repaymentSchedule[1].nativeAmounts.totalOutstanding = '303.60';
    const { component } = await setup({ enabled: true, result: of<MxIvaResult>({ state: 'ready', breakdown: stale }) });
    expect(component.vatState).toBe('stale');
    expect(component.scheduleColumns).toEqual(component.displayedColumns);
  });

  it.each([
    ['unavailable'],
    ['forbidden'],
    ['notApplicable']
  ] as const)('keeps the native columns when the breakdown is %s', async (state) => {
    const { component } = await setup({ enabled: true, result: of<MxIvaResult>({ state }) });
    expect(component.vatState).toBe(state);
    expect(component.scheduleColumns).toEqual(component.displayedColumns);
  });

  it('stays loading until the plugin answers', async () => {
    const pending = new Subject<MxIvaResult>();
    const { component } = await setup({ enabled: true, result: pending });
    expect(component.vatState).toBe('loading');
    expect(component.scheduleColumns).toEqual(component.displayedColumns);
    pending.next({ state: 'ready', breakdown: breakdown() });
    expect(component.vatState).toBe('ready');
  });

  it('lets the user switch back to the native columns', async () => {
    const { component } = await setup({
      enabled: true,
      result: of<MxIvaResult>({ state: 'ready', breakdown: breakdown() })
    });
    component.toggleVatBreakdown(false);
    expect(component.scheduleColumns).toEqual(component.displayedColumns);
    component.toggleVatBreakdown(true);
    expect(component.scheduleColumns).toContain('ivaInterestVat');
  });

  it('drops the previous loan breakdown when the loan changes in the open tab', async () => {
    const routeData = new Subject<any>();
    const pending = new Subject<MxIvaResult>();
    const loanSeven = { loanDetailsData: { id: 7, currency: { code: 'MXN' }, repaymentSchedule: nativeSchedule() } };
    const loanEight = { loanDetailsData: { id: 8, currency: { code: 'MXN' }, repaymentSchedule: nativeSchedule() } };
    const { component, fixture, getBreakdown } = await setup({
      enabled: true,
      render: true,
      routeData,
      resultFor: (loanId) => (loanId === 7 ? of<MxIvaResult>({ state: 'ready', breakdown: breakdown() }) : pending)
    });
    const status = () => fixture.nativeElement.querySelector('[data-testid="vat-status"]')?.getAttribute('data-state');

    routeData.next(loanSeven);
    fixture.detectChanges();
    expect(component.vatState).toBe('ready');
    expect(component.vatTotals).not.toBeNull();

    routeData.next(loanEight);
    fixture.detectChanges();
    expect(component.vatState).toBe('loading');
    expect(status()).toBe('loading');
    expect(component.vatCells.size).toBe(0);
    expect(component.vatTotals).toBeNull();
    expect(component.vatBreakdown).toBeNull();
    expect(pending.observed).toBe(true);

    routeData.next(loanEight);
    expect(getBreakdown.mock.calls.map((call) => call[0])).toEqual([
      7,
      8
    ]);

    routeData.next({ loanDetailsData: { ...loanSeven.loanDetailsData, repaymentSchedule: nativeSchedule() } });
    expect(pending.observed).toBe(false);
  });

  describe('rendering', () => {
    it('renders the grouped VAT headers, exact amounts and markers', async () => {
      const { fixture } = await setup({
        enabled: true,
        render: true,
        result: of<MxIvaResult>({ state: 'ready', breakdown: breakdown() })
      });
      const headers = headerTexts(fixture);
      expect(headers).toHaveLength(3);
      expect(headers[1]).toEqual(
        expect.arrayContaining([
          'mxIva.ordinaryInterest',
          'labels.inputs.Fees',
          'mxIva.lateInterest'
        ])
      );
      const element = fixture.nativeElement as HTMLElement;
      const cells = Array.from(element.querySelectorAll('#repaymentSchedule tbody tr')).map((tr) =>
        Array.from(tr.querySelectorAll('td')).map((td) => td.textContent.trim())
      );
      expect(cells[2]).toEqual(
        expect.arrayContaining([
          '1.60',
          '50.00',
          '8.00',
          '…'
        ])
      );
      const exportValue = element.querySelector('#repaymentSchedule tfoot td.mat-column-ivaInterestVat') as HTMLElement;
      expect(exportValue.dataset['value']).toBe('4.80');
      expect(element.querySelector('[data-testid="vat-status"]').getAttribute('data-state')).toBe('ready');
    });

    it('renders the native table unchanged when the feature is off', async () => {
      const { fixture } = await setup({ enabled: false, render: true });
      const headers = headerTexts(fixture);
      expect(headers).toHaveLength(2);
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('[data-testid="vat-status"]')).toBeNull();
      expect(element.querySelector('[data-testid="export-excel"]')).toBeNull();
      expect(element.querySelector('#repaymentSchedule td.mat-column-ivaInterest')).toBeNull();
      expect(headers[1]).toContain('labels.inputs.Interest');
    });

    it('shows why the breakdown is missing without hiding the schedule', async () => {
      const { fixture } = await setup({
        enabled: true,
        render: true,
        result: of<MxIvaResult>({ state: 'unavailable' })
      });
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('[data-testid="vat-status"]').textContent).toContain('mxIva.unavailableService');
      expect(element.querySelectorAll('#repaymentSchedule tbody tr')).toHaveLength(3);
    });
  });
});
