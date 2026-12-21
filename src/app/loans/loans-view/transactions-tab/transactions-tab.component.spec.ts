/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanTransaction } from 'app/products/loan-products/models/loan-account.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { MxIvaResult, MxIvaService } from 'app/loans/mx-iva/mx-iva.service';
import { MxIvaAmounts, MxIvaBreakdown, MxIvaTransaction } from 'app/loans/mx-iva/mx-iva.model';
import { MX_IVA_NOT_APPLICABLE, MX_IVA_UNAVAILABLE } from 'app/loans/mx-iva/mx-iva-amount';
import { exportRowsToExcel } from 'app/loans/mx-iva/mx-iva-table-export';
import { TRANSACTION_VAT_COLUMNS, TransactionsTabComponent } from './transactions-tab.component';

jest.mock('app/loans/mx-iva/mx-iva-table-export', () => ({
  exportRowsToExcel: jest.fn().mockResolvedValue(undefined)
}));

describe('TransactionsTabComponent', () => {
  let loansServiceStub: any;
  let accountTransfersServiceStub: any;
  let dialogStub: any;
  let routerStub: any;
  let dialogResult: any;
  let mxIvaServiceStub: any;

  /**
   * Builds a transaction row with only the fields the row actions read.
   * @param typeId Loan transaction type id
   * @param overrides Extra fields, e.g. `manuallyReversed` or relations
   */
  function transaction(typeId: number, overrides: any = {}): LoanTransaction {
    return {
      id: 77,
      date: [
        2026,
        6,
        1
      ],
      type: { id: typeId, code: 'loanTransactionType.any', value: 'Any' },
      manuallyReversed: false,
      transactionRelations: [],
      ...overrides
    } as unknown as LoanTransaction;
  }

  /**
   * Builds the component against stubbed collaborators without running ngOnInit,
   * so row action tests can run without the table setup.
   * @param isWorkingCapital Whether the loan is a Working Capital one
   * @param loanStatusCode Status code of the loan
   * @param loanScheduleTypeCode Schedule type of the loan
   * @param loanDetails Extra loan level fields merged into the resolved loan
   * @param loanTransactionData First resolved page for Working Capital loans
   */
  function createComponent(
    isWorkingCapital = false,
    loanStatusCode = 'loanStatusType.active',
    loanScheduleTypeCode = 'PROGRESSIVE',
    loanDetails: any = {},
    loanTransactionData = { content: [] as LoanTransaction[], totalElements: 0, totalPages: 0 }
  ): TransactionsTabComponent {
    TestBed.resetTestingModule();
    const loanRoute = {
      snapshot: { params: { loanId: '1' } },
      data: of({
        loanDetailsData: {
          status: { code: loanStatusCode, value: 'Active' },
          loanScheduleType: { code: loanScheduleTypeCode },
          transactions: [],
          ...loanDetails
        }
      })
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: { parent: { parent: loanRoute }, data: of({ loanTransactionData }) }
        },
        { provide: Router, useValue: routerStub },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: AccountTransfersService, useValue: accountTransfersServiceStub },
        { provide: MatDialog, useValue: dialogStub },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: MxIvaService, useValue: mxIvaServiceStub },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: !isWorkingCapital,
            isWorkingCapital,
            productType: { value: isWorkingCapital ? 'workingCapital' : 'loan' }
          }
        },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 5, 10), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: { parseDate: () => new Date(2026, 5, 1), formatDate: () => '01 June 2026' }
        }
      ]
    });

    return TestBed.runInInjectionContext(() => new TransactionsTabComponent());
  }

  beforeEach(() => {
    dialogResult = { data: { value: { note: ' Wrong amount ', reversalExternalId: ' rev-1 ' } } };
    loansServiceStub = {
      executeLoansAccountTransactionsCommand: jest.fn().mockReturnValue(of({ resourceId: 77 }))
    };
    accountTransfersServiceStub = { undoAccountTransfer: jest.fn().mockReturnValue(of({ resourceId: 9 })) };
    mxIvaServiceStub = { enabled: false, getBreakdown: jest.fn() };
    dialogStub = { open: jest.fn().mockReturnValue({ afterClosed: () => of(dialogResult) }) };
    routerStub = {
      url: '/clients/1/loans-accounts/1/transactions',
      navigate: jest.fn(),
      navigateByUrl: jest.fn().mockResolvedValue(true)
    };
  });

  describe('transaction filters', () => {
    const accrual = () => transaction(10, { id: 3, type: { id: 10, accrual: true } });

    function startTable(component: TransactionsTabComponent) {
      component.paginator = TestBed.runInInjectionContext(() => new MatPaginator());
      component.paginator.ngOnInit();
      component.sort = new MatSort();
      component.sort.ngOnInit();
      component.ngOnInit();
    }

    it('hides accruals and accrual-like transactions on the first render, keeping repayments and disbursements', () => {
      const disbursement = transaction(1);
      const repayment = transaction(2);
      const reversedRepayment = transaction(2, { manuallyReversed: true });
      const amortization = transaction(45, { type: { id: 45, code: 'loanTransactionType.discountFeeAmortization' } });
      const transactions = [
        disbursement,
        accrual(),
        repayment,
        amortization,
        reversedRepayment
      ];
      const component = createComponent(false, undefined, undefined, { transactions });

      startTable(component);

      expect(component.hideAccrualsParam.value).toBe(true);
      expect(component.hideReversedParam.value).toBe(false);
      expect(component.dataSource.data).toEqual([
        disbursement,
        repayment,
        reversedRepayment
      ]);
      expect(component.transactionsData).toBe(transactions);
      expect(component.transactionsData).toHaveLength(5);
    });

    it.each([
      'Transfer in progress',
      'Transfer on hold'
    ])('keeps accruals visible when the loan is %s', (value) => {
      const transactions = [
        accrual(),
        transaction(2, { reversed: true })
      ];
      const component = createComponent(false, undefined, undefined, { status: { value }, transactions });

      startTable(component);

      expect(component.checkStatus()).toBe(false);
      expect(component.dataSource.data).toEqual(transactions);
    });

    it('toggles each filter independently and in combination without changing the source', () => {
      const accrued = accrual();
      const repayment = transaction(2);
      const reversed = transaction(2, { reversed: true });
      const manuallyReversed = transaction(2, { manuallyReversed: true });
      const transactions = [
        accrued,
        repayment,
        reversed,
        manuallyReversed
      ];
      const component = createComponent(false, undefined, undefined, { transactions });
      startTable(component);
      const normalized = JSON.stringify(transactions);

      component.hideAccrualsParam.setValue(false);
      component.onFilterChange();
      expect(component.dataSource.data).toBe(transactions);

      component.hideReversedParam.setValue(true);
      component.onFilterChange();
      expect(component.dataSource.data).toEqual([
        accrued,
        repayment
      ]);

      component.hideAccrualsParam.setValue(true);
      component.onFilterChange();
      expect(component.dataSource.data).toEqual([repayment]);

      component.hideReversedParam.setValue(false);
      component.onFilterChange();
      expect(component.dataSource.data).toEqual([
        repayment,
        reversed,
        manuallyReversed
      ]);
      expect(component.transactionsData).toBe(transactions);
      expect(JSON.stringify(component.transactionsData)).toBe(normalized);
    });

    it('reapplies the selected filters when the term loan transactions are refreshed', () => {
      const component = createComponent();
      startTable(component);
      component.hideAccrualsParam.setValue(false);
      component.hideReversedParam.setValue(true);
      component.onFilterChange();
      const accrued = accrual();
      component.transactionsData = [
        accrued,
        transaction(2, { reversed: true })
      ];

      component.setLoanTransactions();

      expect(component.dataSource.data).toEqual([accrued]);
      expect(accrued.date).toBeInstanceOf(Date);
    });

    it('keeps Working Capital filters and backend totals when another page arrives', () => {
      const page = new Subject<{ content: LoanTransaction[]; totalElements: number; totalPages: number }>();
      loansServiceStub.getWorkingCapitalTransactions = jest.fn().mockReturnValue(page);
      const firstRepayment = transaction(2);
      const component = createComponent(
        true,
        undefined,
        undefined,
        {},
        {
          content: [
            accrual(),
            firstRepayment
          ],
          totalElements: 101,
          totalPages: 2
        }
      );
      startTable(component);
      expect(component.dataSource.data).toEqual([firstRepayment]);
      expect(loansServiceStub.getWorkingCapitalTransactions).not.toHaveBeenCalled();

      component.paginator.nextPage();
      component.hideReversedParam.setValue(true);
      component.onFilterChange();
      const hiddenPage = [
        accrual(),
        transaction(2, { reversed: true })
      ];
      page.next({ content: hiddenPage, totalElements: 102, totalPages: 2 });

      expect(loansServiceStub.getWorkingCapitalTransactions).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.getWorkingCapitalTransactions).toHaveBeenCalledWith('1', 1, 50);
      expect(component.dataSource.data).toEqual([]);
      expect(component.transactionsData).toBe(hiddenPage);
      expect(component.paginator.pageIndex).toBe(1);
      expect(component.paginator.length).toBe(102);
      expect(component.totalPages).toBe(2);
      expect(component.dataSource.paginator).toBeUndefined();
    });

    it('keeps sorting and moves to a valid term loan page when the row count shrinks', async () => {
      const disbursement = transaction(1, { id: 1 });
      const repayment = transaction(2, { id: 2 });
      const component = createComponent(false, undefined, undefined, {
        transactions: [
          accrual(),
          disbursement,
          repayment
        ]
      });
      startTable(component);
      component.paginator.pageSize = 2;
      component.sort.sort({ id: 'id', start: 'desc', disableClear: false });
      component.hideAccrualsParam.setValue(false);
      component.onFilterChange();
      await Promise.resolve();
      component.paginator.nextPage();
      expect(component.paginator.pageIndex).toBe(1);

      component.hideAccrualsParam.setValue(true);
      component.onFilterChange();
      await Promise.resolve();

      expect(component.paginator.pageIndex).toBe(0);
      expect(component.paginator.length).toBe(2);
      const rendered = jest.fn();
      const subscription = component.dataSource.connect().subscribe(rendered);
      expect(rendered).toHaveBeenLastCalledWith([
        repayment,
        disbursement
      ]);
      subscription.unsubscribe();
    });
  });

  describe('Term Loan row actions', () => {
    it('offers both actions on a repayment', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(2))).toBe(true);
      expect(component.allowAdjustTransaction(transaction(2))).toBe(true);
    });

    it('offers only the reversal on a goodwill credit', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(23))).toBe(true);
      expect(component.allowAdjustTransaction(transaction(23))).toBe(false);
    });

    it('offers no action on types the adjust command rejects', () => {
      const component = createComponent();

      // Charge payment, income posting, interest refund and fee refund used to
      // be offered by the previous blacklist and failed on submit.
      [
        17,
        19,
        33,
        49
      ].forEach((typeId) => {
        expect(component.allowUndoTransaction(transaction(typeId))).toBe(false);
        expect(component.allowAdjustTransaction(transaction(typeId))).toBe(false);
      });
    });

    it('offers Create Fee Refund on MIR without a linked fee refund', () => {
      const component = createComponent();
      component.transactionsData = [
        transaction(21, { id: 10, type: { id: 21, code: 'loanTransactionType.merchantIssuedRefund' } })
      ];

      expect(
        component.canCreateFeeRefund(
          transaction(21, { id: 10, type: { id: 21, code: 'loanTransactionType.merchantIssuedRefund' } })
        )
      ).toBe(true);
    });

    it('hides Create Fee Refund when a non-reversed fee refund already links to the MIR', () => {
      const component = createComponent();
      const mir = transaction(21, {
        id: 10,
        type: { id: 21, code: 'loanTransactionType.merchantIssuedRefund' }
      });
      const feeRefund = transaction(49, {
        id: 11,
        type: { id: 49, code: 'loanTransactionType.feeRefund', feeRefund: true },
        transactionRelations: [{ relationType: 'RELATED', toLoanTransaction: 10 }]
      });
      component.transactionsData = [
        mir,
        feeRefund
      ];

      expect(component.canCreateFeeRefund(mir)).toBe(false);
    });

    it('offers only the reversal on a chargeback of a progressive loan', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(25))).toBe(true);
      expect(component.allowAdjustTransaction(transaction(25))).toBe(false);
    });

    it('offers no action on a chargeback of a cumulative loan', () => {
      const component = createComponent(false, 'loanStatusType.active', 'CUMULATIVE');

      expect(component.allowUndoTransaction(transaction(25))).toBe(false);
      expect(component.allowAdjustTransaction(transaction(25))).toBe(false);
    });

    it('keeps the reversal on a write-off, which has its own command', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(6, { type: { id: 6, writeOff: true } }))).toBe(true);
    });

    it('offers no action on an already reversed transaction', () => {
      const component = createComponent();

      expect(component.allowUndoTransaction(transaction(2, { manuallyReversed: true }))).toBe(false);
      expect(component.allowAdjustTransaction(transaction(2, { manuallyReversed: true }))).toBe(false);
    });

    it('offers no action on a transaction linked to a chargeback', () => {
      const component = createComponent();
      const linked = transaction(2, { transactionRelations: [{ relationType: 'CHARGEBACK', amount: 10 }] });

      expect(component.allowUndoTransaction(linked)).toBe(false);
      expect(component.allowAdjustTransaction(linked)).toBe(false);
    });

    it('names the reversal after the command that performs it', () => {
      const component = createComponent();

      expect(component.undoLabelKey(transaction(2))).toBe('labels.buttons.Reverse');
      expect(component.undoLabelKey(transaction(6, { type: { id: 6, writeOff: true } }))).toBe(
        'tooltips.Undo Transaction'
      );
    });
  });

  describe('Term Loan reversal', () => {
    it('posts the adjust command with a zero amount and the trimmed dialog fields', () => {
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      const [
        loanId,
        command,
        payload,
        transactionId
      ] = loansServiceStub.executeLoansAccountTransactionsCommand.mock.calls[0];
      expect(loanId).toBe('1');
      expect(command).toBe('adjust');
      expect(transactionId).toBe(77);
      expect(payload.transactionAmount).toBe(0);
      expect(payload.note).toBe('Wrong amount');
      expect(payload.reversalExternalId).toBe('rev-1');
    });

    it('omits the optional fields when the dialog is submitted empty', () => {
      dialogResult = { data: { value: { note: '', reversalExternalId: '' } } };
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      const payload = loansServiceStub.executeLoansAccountTransactionsCommand.mock.calls[0][2];
      expect(Object.keys(payload).sort()).toEqual([
        'dateFormat',
        'locale',
        'transactionAmount',
        'transactionDate'
      ]);
    });

    it('warns in the dialog that the reversal reopens an overpaid loan', () => {
      const component = createComponent(false, 'loanStatusType.overpaid');

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(dialogStub.open.mock.calls[0][1].data.warning).toBe(
        'labels.dialogContext.This will reopen the loan account'
      );
    });

    it('shows no warning while the loan is still open', () => {
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(dialogStub.open.mock.calls[0][1].data.warning).toBeUndefined();
    });

    it('sends nothing when the dialog is dismissed', () => {
      dialogResult = undefined;
      const component = createComponent();

      component.undoTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(loansServiceStub.executeLoansAccountTransactionsCommand).not.toHaveBeenCalled();
    });
  });

  describe('Working Capital adjust by difference', () => {
    it('offers the entry on every type the delta based command accepts', () => {
      const component = createComponent(true);

      [
        2,
        22,
        23,
        26
      ].forEach((typeId) => {
        expect(component.allowAdjustByDeltaTransaction(transaction(typeId))).toBe(true);
      });
    });

    it('offers no entry on a type the command rejects or on a reversed transaction', () => {
      const component = createComponent(true);

      expect(component.allowAdjustByDeltaTransaction(transaction(44))).toBe(false);
      expect(component.allowAdjustByDeltaTransaction(transaction(2, { reversed: true }))).toBe(false);
    });

    it('offers no entry on a Term Loan, which has no delta based command', () => {
      expect(createComponent(false).allowAdjustByDeltaTransaction(transaction(2))).toBe(false);
    });

    it('gates the entry with the permission the backend derives for the command', () => {
      expect(createComponent(true).adjustByDeltaPermission).toBe('ADJUSTBYDELTA_WORKINGCAPITALLOANTRANSACTION');
    });

    it('opens the delta route of the adjust form with the product type the resolvers read', () => {
      const component = createComponent(true);

      component.adjustTransactionByDelta(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          77,
          'adjust-by-delta'
        ],
        expect.objectContaining({ queryParams: { productType: 'workingCapital' } })
      );
    });
  });

  describe('Working Capital row actions', () => {
    it('keeps its own reversal rules instead of the adjust command gate', () => {
      const component = createComponent(true);

      // Charge payment is rejected by the Term Loan adjust command but stays
      // available on Working Capital, which reverses through its own endpoint.
      expect(component.allowUndoTransaction(transaction(17))).toBe(true);
      expect(component.allowUndoTransaction(transaction(1, { type: { id: 1, disbursement: true } }))).toBe(false);
    });

    it('offers the adjust action on a repayment', () => {
      const component = createComponent(true);

      expect(component.allowAdjustTransaction(transaction(2))).toBe(true);
    });

    it('offers the adjust action on the other types its adjust command routes', () => {
      const component = createComponent(true);

      // Payout refund, goodwill credit and charge adjustment go through the
      // same repayment like adjustment as a repayment. The charge adjustment
      // entry adjusts the transaction the charge adjustment created, not the
      // charge itself.
      [
        22,
        23,
        26
      ].forEach((typeId) => {
        expect(component.allowAdjustTransaction(transaction(typeId))).toBe(true);
      });
    });

    it('offers no adjust action on a disbursement, a waived charge or a discount fee', () => {
      const component = createComponent(true);

      [
        1,
        9,
        44
      ].forEach((typeId) => {
        expect(component.allowAdjustTransaction(transaction(typeId))).toBe(false);
      });
    });

    it('offers no adjust action on an already reversed repayment', () => {
      const component = createComponent(true);

      expect(component.allowAdjustTransaction(transaction(2, { reversed: true }))).toBe(false);
    });

    it('offers the discount fee adjustment on a discount fee while the pool lasts', () => {
      const component = createComponent(true, 'loanStatusType.active', 'PROGRESSIVE', {
        status: { code: 'loanStatusType.active', value: 'Active', active: true },
        discountFee: 400
      });

      expect(component.allowDiscountFeeAdjustment(transaction(44))).toBe(true);
      // Its own command, so the adjust entry stays hidden for the same row.
      expect(component.allowAdjustTransaction(transaction(44))).toBe(false);
    });

    it('offers no discount fee adjustment once the pool is exhausted', () => {
      const component = createComponent(true, 'loanStatusType.active', 'PROGRESSIVE', {
        status: { code: 'loanStatusType.active', value: 'Active', active: true },
        discountFee: 0
      });

      expect(component.allowDiscountFeeAdjustment(transaction(44))).toBe(false);
    });

    it('opens the discount fee adjustment form with the product type the resolvers read', () => {
      const component = createComponent(true, 'loanStatusType.active', 'PROGRESSIVE', {
        status: { code: 'loanStatusType.active', value: 'Active', active: true },
        discountFee: 400
      });

      component.discountFeeAdjustment(transaction(44), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          77,
          'discount-fee-adjustment'
        ],
        expect.objectContaining({ queryParams: { productType: 'workingCapital' } })
      );
    });

    it('gates the adjust action with the Working Capital permission', () => {
      expect(createComponent(true).adjustPermission).toBe('ADJUST_WORKINGCAPITALLOAN');
      expect(createComponent(false).adjustPermission).toBe('ADJUST_LOAN');
    });

    it('opens the adjust form with the product type the resolvers read', () => {
      const component = createComponent(true);

      component.adjustTransaction(transaction(2), { stopPropagation: jest.fn() } as unknown as MouseEvent);

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          77,
          'edit'
        ],
        expect.objectContaining({ queryParams: { productType: 'workingCapital' } })
      );
    });
  });

  describe('account transfer transactions', () => {
    const transfer = { id: 9, reversed: false };
    const clickEvent = () => ({ stopPropagation: jest.fn() }) as unknown as MouseEvent;

    it('offers neither undo nor adjust on one side of a transfer, which the backend rejects', () => {
      const component = createComponent();
      const row = transaction(2, { transfer });

      expect(component.isAccountTransfer(row)).toBe(true);
      expect(component.allowUndoTransaction(row)).toBe(false);
      expect(component.allowAdjustTransaction(row)).toBe(false);
    });

    it('keeps undo and adjust on a repayment without a transfer', () => {
      const component = createComponent();
      const row = transaction(2, { transfer: null });

      expect(component.isAccountTransfer(row)).toBe(false);
      expect(component.allowUndoTransaction(row)).toBe(true);
      expect(component.allowAdjustTransaction(row)).toBe(true);
      expect(component.allowUndoAccountTransfer(row)).toBe(false);
    });

    it('offers no adjustment by difference on a Working Capital transfer', () => {
      const component = createComponent(true);
      const row = transaction(2, { reversed: false, transfer });

      expect(component.allowAdjustTransaction(row)).toBe(false);
      expect(component.allowAdjustByDeltaTransaction(row)).toBe(false);
    });

    it('offers Undo Account Transfer only while the transfer is in effect', () => {
      const component = createComponent();

      expect(component.allowUndoAccountTransfer(transaction(2, { transfer }))).toBe(true);
      expect(component.allowUndoAccountTransfer(transaction(2, { transfer: { id: 9, reversed: true } }))).toBe(false);
      expect(component.allowUndoAccountTransfer(transaction(2, { transfer, manuallyReversed: true }))).toBe(false);
    });

    it('offers no Undo Account Transfer on a disbursement to savings, which the backend cannot undo', () => {
      const component = createComponent();
      const disbursement = transaction(1, {
        type: { id: 1, code: 'loanTransactionType.disbursement', value: 'Disbursement', disbursement: true },
        transfer
      });

      expect(component.isAccountTransfer(disbursement)).toBe(true);
      expect(component.allowUndoAccountTransfer(disbursement)).toBe(false);
    });

    it('opens the account transfer when a transfer row is clicked', () => {
      const component = createComponent();

      component.openTransaction(transaction(2, { transfer }));

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [
          '../transfer-funds',
          'account-transfers',
          9
        ],
        expect.objectContaining({ relativeTo: expect.anything() })
      );
    });

    it('opens the transaction itself when a row without a transfer is clicked', () => {
      const component = createComponent();

      component.openTransaction(transaction(2));

      expect(routerStub.navigate).toHaveBeenCalledWith(
        [77],
        expect.objectContaining({ relativeTo: expect.anything() })
      );
    });

    it('undoes the whole transfer once confirmed and reloads the loan', () => {
      dialogResult = { confirm: true };
      const component = createComponent();
      const event = clickEvent();

      component.undoAccountTransfer(transaction(2, { transfer }), event);

      expect(event.stopPropagation).toHaveBeenCalled();
      expect(accountTransfersServiceStub.undoAccountTransfer).toHaveBeenCalledWith(9);
      expect(loansServiceStub.executeLoansAccountTransactionsCommand).not.toHaveBeenCalled();
      expect(routerStub.navigateByUrl).toHaveBeenCalled();
    });

    it('does nothing when the confirmation is dismissed', () => {
      dialogResult = undefined;
      const component = createComponent();

      component.undoAccountTransfer(transaction(2, { transfer }), clickEvent());

      expect(accountTransfersServiceStub.undoAccountTransfer).not.toHaveBeenCalled();
    });

    it('stays on the loan when undoing the transfer fails', () => {
      dialogResult = { confirm: true };
      accountTransfersServiceStub.undoAccountTransfer.mockReturnValue(throwError(() => new Error('API error')));
      const component = createComponent();

      expect(() => component.undoAccountTransfer(transaction(2, { transfer }), clickEvent())).not.toThrow();
      expect(routerStub.navigateByUrl).not.toHaveBeenCalled();
    });
  });

  describe('VAT breakdown (MX IVA plugin)', () => {
    const native = (id: number, typeId: number, portions: Partial<Record<string, number>>, extra: any = {}) =>
      transaction(typeId, {
        id,
        type: { id: typeId, code: 'loanTransactionType.any', value: typeId === 1 ? 'Disbursement' : 'Repayment' },
        amount: 0,
        principalPortion: 0,
        interestPortion: 0,
        feeChargesPortion: 0,
        penaltyChargesPortion: 0,
        outstandingLoanBalance: 0,
        ...portions,
        ...extra
      });

    /** Synthetic loan: disbursement, a repayment with interest VAT and late interest, a reversed repayment, an accrual. */
    const nativeTransactions = () => [
      native(1, 1, { amount: 1000, principalPortion: 0, outstandingLoanBalance: 1000 }),
      native(2, 2, {
        amount: 1200.4,
        principalPortion: 1000,
        interestPortion: 100,
        feeChargesPortion: 24.4,
        penaltyChargesPortion: 76,
        outstandingLoanBalance: 0
      }),
      native(3, 2, { amount: 50, principalPortion: 50, outstandingLoanBalance: 950 }, { manuallyReversed: true }),
      native(4, 10, { amount: 3.2, interestPortion: 3.2 }, { type: { id: 10, accrual: true, value: 'Accrual' } })
    ];

    const amounts = (amount: string | null, vat: string | null): MxIvaAmounts => ({
      amount,
      amountStatus: amount == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
      vat,
      vatStatus: vat == null ? 'NOT_APPLICABLE' : 'AVAILABLE',
      vatRate: vat == null ? null : '16',
      basis: 'TRANSACTION_ALLOCATION'
    });

    const row = (id: number, typeId: number, nativeAmounts: string[], parts: Partial<MxIvaTransaction> = {}) =>
      ({
        id,
        externalId: null,
        type: { id: typeId, code: null },
        date: '2026-06-01',
        amount: nativeAmounts[0],
        reversed: false,
        reversedOnDate: null,
        manuallyReversed: false,
        principal: nativeAmounts[1],
        ordinaryInterest: amounts('0.00', '0.00'),
        fees: amounts('0.00', '0.00'),
        moratoryInterest: amounts('0.00', '0.00'),
        otherPenalties: { amount: '0.00', status: 'AVAILABLE' },
        overpayment: '0.00',
        outstandingLoanBalance: null,
        nativeAmounts: {
          principalPortion: nativeAmounts[1],
          interestPortion: nativeAmounts[2],
          feeChargesPortion: nativeAmounts[3],
          penaltyChargesPortion: nativeAmounts[4]
        },
        allocation: { status: 'RECONCILED', discardedChargeLines: 0 },
        accounting: {
          status: 'MATCHED',
          accountingRelevantVat: null,
          postedVat: null,
          postedReference: null,
          reversalReference: null
        },
        ...parts
      }) as MxIvaTransaction;

    const breakdown = (transactions?: MxIvaTransaction[]): MxIvaBreakdown => ({
      loanId: 1,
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
      transactions: transactions ?? [
        row(
          1,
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
          2,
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
        ),
        row(
          3,
          2,
          [
            '50.00',
            '50.00',
            '0.00',
            '0.00',
            '0.00'
          ],
          { reversed: true, manuallyReversed: true }
        )
      ]
    });

    function open(result: MxIvaResult | null, transactions = nativeTransactions(), enabled = true, wc = false) {
      mxIvaServiceStub = { enabled, getBreakdown: jest.fn().mockReturnValue(of(result)) };
      const component = createComponent(wc, undefined, undefined, { transactions });
      component.paginator = TestBed.runInInjectionContext(() => new MatPaginator());
      component.paginator.ngOnInit();
      component.sort = new MatSort();
      component.sort.ngOnInit();
      component.ngOnInit();
      return component;
    }

    it('keeps the native columns and calls nothing when the feature is off', () => {
      const component = open({ state: 'ready', breakdown: breakdown() }, undefined, false);
      expect(mxIvaServiceStub.getBreakdown).not.toHaveBeenCalled();
      expect(component.vatState).toBe('idle');
      expect(component.tableColumns).toBe(component.displayedColumns);
      expect(component.breakdownSpan).toBe(5);
    });

    it('does not request a breakdown for Working Capital loans', () => {
      const component = open({ state: 'ready', breakdown: breakdown() }, undefined, true, true);
      expect(mxIvaServiceStub.getBreakdown).not.toHaveBeenCalled();
      expect(component.vatState).toBe('idle');
    });

    it('shows the VAT columns in place of interest, fees and penalties under Amount Breakdown', () => {
      const component = open({ state: 'ready', breakdown: breakdown() });
      expect(mxIvaServiceStub.getBreakdown).toHaveBeenCalledWith(1, ['transactions']);
      expect(component.vatState).toBe('ready');
      expect(component.tableColumns).toEqual([
        'row',
        'id',
        'externalId',
        'date',
        'transactionType',
        'amount',
        'principal',
        ...TRANSACTION_VAT_COLUMNS,
        'loanBalance',
        'actions'
      ]);
      expect(component.breakdownSpan).toBe(9);
      expect(component.vatLeadSpan + 2 + 2 + 2 + 1 + component.vatTailSpan).toBe(component.tableColumns.length);
      expect(component.vatTailSpan).toBe(2);
    });

    it('maps the plugin amounts exactly and marks what does not apply or is unknown', () => {
      const component = open({ state: 'ready', breakdown: breakdown() });
      const [
        disbursement,
        repayment,
        ,
        accrual
      ] = component.transactionsData;
      const cells = component.vatCellsFor(repayment);
      expect(cells.interest.value).toBe('100.00');
      expect(cells.interestVat.value).toBe('16.00');
      expect(cells.lateInterest.value).toBe('52.50');
      expect(cells.lateInterestVat.value).toBe('8.40');
      expect(cells.otherPenalties.value).toBe('23.50');
      expect(component.vatCellsFor(disbursement).fees.marker).toBe(MX_IVA_NOT_APPLICABLE);
      // Accruals are not broken down: unknown, never zero.
      expect(component.vatCellsFor(accrual).interestVat).toEqual(
        expect.objectContaining({ value: null, marker: MX_IVA_UNAVAILABLE })
      );
    });

    it.each([
      [
        'a native portion differs',
        (rows: MxIvaTransaction[]) => (rows[1].nativeAmounts.interestPortion = '99.00')
      ],
      [
        'a transaction was reversed in between',
        (rows: MxIvaTransaction[]) => (rows[2].reversed = false)
      ],
      [
        'the breakdown has a transaction not listed',
        (rows: MxIvaTransaction[]) =>
          rows.push(
            row(9, 2, [
              '5.00',
              '5.00',
              '0.00',
              '0.00',
              '0.00'
            ])
          )
      ],
      [
        'a listed repayment is missing from the breakdown',
        (rows: MxIvaTransaction[]) => rows.splice(2, 1)
      ]
    ])('keeps the native columns when %s', (_case, change) => {
      const result = breakdown();
      change(result.transactions);
      const component = open({ state: 'ready', breakdown: result });
      expect(component.vatState).toBe('stale');
      expect(component.tableColumns).toBe(component.displayedColumns);
      expect(component.vatCells.size).toBe(0);
    });

    it('accepts accrual, accrual activity and accrual adjustment rows that the plugin leaves out', () => {
      const transactions = [
        ...nativeTransactions(),
        native(5, 32, { amount: 1 }, { type: { id: 32, accrualActivity: true } }),
        native(6, 34, { amount: 1 }, { type: { id: 34, accrualAdjustment: true } })
      ];
      const component = open({ state: 'ready', breakdown: breakdown() }, transactions);
      expect(component.vatState).toBe('ready');
    });

    it.each([
      'unavailable',
      'forbidden',
      'notApplicable'
    ] as const)('keeps the native columns when the breakdown is %s', (state) => {
      const component = open({ state });
      expect(component.vatState).toBe(state);
      expect(component.tableColumns).toBe(component.displayedColumns);
    });

    it('counts transactions whose posted VAT differs from the allocation', () => {
      const result = breakdown();
      result.transactions[1].accounting.status = 'MISMATCH';
      result.transactions[2].accounting.status = 'REVERSED';
      expect(open({ state: 'ready', breakdown: result }).vatAccountingIssues).toBe(1);
    });

    it('lets the user switch back to the native columns', () => {
      const component = open({ state: 'ready', breakdown: breakdown() });
      component.toggleVatBreakdown(false);
      expect(component.vatView).toBe(false);
      expect(component.tableColumns).toBe(component.displayedColumns);
      expect(component.breakdownSpan).toBe(5);
    });

    it('exports every listed transaction with exact amounts, markers and grouped headers', async () => {
      const component = open({ state: 'ready', breakdown: breakdown() });
      (exportRowsToExcel as jest.Mock).mockClear();
      await component.exportVatToExcel();
      const [
        rows,
        sheet,
        fileName
      ] = (exportRowsToExcel as jest.Mock).mock.calls[0];
      expect(sheet).toBe('labels.inputs.Transactions');
      expect(fileName).toMatch(/^transactions-1-.*\.xlsx$/);
      const width = (cells: { colSpan?: number }[]) => cells.reduce((sum, cell) => sum + (cell.colSpan ?? 1), 0);
      expect(rows.slice(0, 3).map((r: { cells: { colSpan?: number }[] }) => width(r.cells))).toEqual([
        15,
        15,
        15
      ]);
      const body = rows.slice(3);
      // Accruals stay hidden as on screen; reversed rows are kept and flagged.
      expect(body.map((r: { cells: { value: unknown }[] }) => r.cells[0].value)).toEqual([
        1,
        2,
        3
      ]);
      const repayment = body[1].cells;
      expect(repayment[5]).toEqual({ value: 1200.4, amount: true });
      expect(repayment.slice(7, 14).map((cell: { value: unknown }) => cell.value)).toEqual([
        '100.00',
        '16.00',
        '0.00',
        '0.00',
        '52.50',
        '8.40',
        '23.50'
      ]);
      expect(body[0].cells[9]).toEqual({ value: MX_IVA_NOT_APPLICABLE });
      expect(body[2].cells[4].value).toBe('labels.inputs.Reversed');
    });
  });
});
