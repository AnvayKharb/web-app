/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { MxIvaContractualCalendar } from 'app/loans/mx-iva/mx-iva.model';
import { MxIvaResult, MxIvaService } from 'app/loans/mx-iva/mx-iva.service';
import { SettingsService } from 'app/settings/settings.service';
import { OriginalScheduleTabComponent } from './original-schedule-tab.component';

/** Synthetic original schedule: disbursement and one installment. */
const loan = {
  id: 7,
  currency: { code: 'MXN', decimalPlaces: 2 },
  originalSchedule: {
    totalPrincipalExpected: 1000,
    totalInterestCharged: 20,
    totalFeeChargesCharged: 3.2,
    totalPenaltyChargesCharged: 0,
    totalRepaymentExpected: 1023.2,
    periods: [
      { dueDate: [
          2026,
          6,
          1
        ], principalLoanBalanceOutstanding: 1000 },
      {
        period: 1,
        dueDate: [
          2026,
          7,
          1
        ],
        principalLoanBalanceOutstanding: 0,
        principalDue: 1000,
        interestDue: 20,
        feeChargesDue: 3.2,
        penaltyChargesDue: 0,
        totalDueForPeriod: 1023.2
      }
    ]
  }
};

const calendar = (status: MxIvaContractualCalendar['status']): MxIvaContractualCalendar => ({
  basis: 'CONTRACTUAL',
  status,
  installments:
    status === 'AVAILABLE'
      ? [
          {
            installment: 1,
            dueDate: '2026-07-01',
            balance: '0.00',
            principal: '1000.00',
            ordinaryInterest: '20.00',
            ordinaryInterestVat: '3.21',
            total: '1023.21'
          }
        ]
      : []
});

async function setup(enabled: boolean, result: Observable<MxIvaResult>) {
  const getBreakdown = jest.fn((_loanId: number, _associations: string[]) => result);
  TestBed.configureTestingModule({
    imports: [
      OriginalScheduleTabComponent,
      TranslateModule.forRoot()
    ],
    providers: [
      { provide: ActivatedRoute, useValue: { parent: { data: of({ loanDetailsData: loan }) } } },
      { provide: MxIvaService, useValue: { enabled, getBreakdown } },
      {
        provide: SettingsService,
        useValue: { dateFormat: 'dd MMMM yyyy', decimals: 2, language: { code: 'en' } }
      },
      {
        provide: Dates,
        useValue: { angularToMomentFormat: () => 'YYYY-MM-DD', getMomentLocale: () => 'en' }
      },
      { provide: LOCALE_ID, useValue: 'en-US' },
      DecimalPipe
    ]
  });
  const fixture = TestBed.createComponent(OriginalScheduleTabComponent);
  fixture.detectChanges();
  const agreed = () => fixture.nativeElement.querySelector('[data-testid="agreed-calendar"]') as HTMLElement | null;
  return { fixture, component: fixture.componentInstance, getBreakdown, agreed };
}

describe('OriginalScheduleTabComponent agreed calendar (MX IVA plugin)', () => {
  it('shows only the native original schedule and calls nothing when the feature is off', async () => {
    const { component, getBreakdown, agreed } = await setup(false, of({ state: 'idle' }));
    expect(getBreakdown).not.toHaveBeenCalled();
    expect(component.agreedCalendar).toEqual([]);
    expect(agreed()).toBeNull();
  });

  it('shows the agreed calendar apart from the native schedule, with its agreed VAT', async () => {
    const breakdown: any = { currencyDigits: 2, contractualCalendar: calendar('AVAILABLE') };
    const { fixture, getBreakdown, agreed } = await setup(true, of({ state: 'ready', breakdown }));
    expect(getBreakdown).toHaveBeenCalledWith(7, ['contractualCalendar']);
    const section = agreed();
    expect(section).not.toBeNull();
    expect(section.textContent).toContain('3.21');
    expect(section.textContent).toContain('1,023.21');
    // The native table keeps Fineract's amounts: the agreed VAT is not mixed into it.
    const native = fixture.nativeElement.querySelector('table') as HTMLTableElement;
    expect(native.textContent).not.toContain('3.21');
  });

  it.each([
    [
      'there is no agreed calendar',
      of<MxIvaResult>({ state: 'ready', breakdown: { contractualCalendar: calendar('NOT_APPLICABLE') } as any })
    ],
    [
      'the loan is exempt or not configured',
      of<MxIvaResult>({ state: 'notApplicable' })
    ],
    [
      'the user may not read it',
      of<MxIvaResult>({ state: 'forbidden' })
    ],
    [
      'the plugin is not available',
      of<MxIvaResult>({ state: 'unavailable' })
    ]
  ])('shows nothing more when %s', async (_case, result) => {
    const { component, agreed } = await setup(true, result);
    expect(component.agreedCalendar).toEqual([]);
    expect(agreed()).toBeNull();
  });
});
