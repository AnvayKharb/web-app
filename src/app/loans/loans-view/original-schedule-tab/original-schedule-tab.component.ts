/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { Currency } from 'app/shared/models/general.model';
import {
  MatTable,
  MatColumnDef,
  MatHeaderCellDef,
  MatHeaderCell,
  MatCellDef,
  MatCell,
  MatFooterCellDef,
  MatFooterCell,
  MatHeaderRowDef,
  MatHeaderRow,
  MatRowDef,
  MatRow,
  MatFooterRowDef,
  MatFooterRow
} from '@angular/material/table';
import { MatSort } from '@angular/material/sort';
import { CurrencyPipe } from '@angular/common';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Subscription } from 'rxjs';
import { MxIvaService } from 'app/loans/mx-iva/mx-iva.service';
import { MxIvaAgreedInstallment } from 'app/loans/mx-iva/mx-iva.model';
import { MxIvaAmountPipe } from 'app/loans/mx-iva/mx-iva-amount.pipe';

@Component({
  selector: 'mifosx-original-schedule-tab',
  templateUrl: './original-schedule-tab.component.html',
  styleUrls: ['./original-schedule-tab.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTable,
    MatSort,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatFooterCellDef,
    MatFooterCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow,
    MatFooterRowDef,
    MatFooterRow,
    CurrencyPipe,
    DateFormatPipe,
    FormatNumberPipe,
    MxIvaAmountPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class OriginalScheduleTabComponent {
  private readonly destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  private mxIvaService = inject(MxIvaService);
  private cdr = inject(ChangeDetectorRef);
  private agreedRequest: Subscription | null = null;

  /** Loan Details Data */
  originalScheduleDetails: any;
  /** Columns to be displayed in original schedule table. */
  displayedColumns: string[] = [
    'number',
    'date',
    'balanceOfLoan',
    'principalDue',
    'interest',
    'fees',
    'penalties',
    'outstanding'
  ];

  currency: Currency | null = null;

  /**
   * Agreed (contractual) calendar kept by the MX IVA plugin (`enableMxIva`), shown apart from the
   * native original schedule: its amounts are the agreed ones and are never mixed with Fineract's.
   */
  agreedCalendar: MxIvaAgreedInstallment[] = [];
  agreedFractionDigits = 2;
  readonly agreedColumns = [
    'agreedNumber',
    'agreedDate',
    'agreedBalance',
    'agreedPrincipal',
    'agreedInterest',
    'agreedVat',
    'agreedTotal'
  ];

  /**
   * Retrieves the loans with associations data from `resolve`.
   * @param {ActivatedRoute} route Activated Route.
   */
  constructor() {
    this.route.parent.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { loanDetailsData: any }) => {
      this.currency = data.loanDetailsData.currency;
      this.originalScheduleDetails = data.loanDetailsData.originalSchedule;
      this.loadAgreedCalendar(data.loanDetailsData.id);
    });
  }

  private loadAgreedCalendar(loanId: number | undefined): void {
    this.agreedRequest?.unsubscribe();
    this.agreedRequest = null;
    this.agreedCalendar = [];
    if (!loanId || !this.mxIvaService.enabled) {
      return;
    }
    this.agreedRequest = this.mxIvaService
      .getBreakdown(loanId, ['contractualCalendar'])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        const calendar = result.breakdown?.contractualCalendar;
        this.agreedCalendar =
          result.state === 'ready' && calendar?.status === 'AVAILABLE' ? (calendar.installments ?? []) : [];
        this.agreedFractionDigits = result.breakdown?.currencyDigits ?? 2;
        this.cdr.markForCheck();
      });
  }
}
