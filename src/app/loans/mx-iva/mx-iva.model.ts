/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * REST contract of the MX IVA plugin VAT breakdown
 * (`GET /v1/iva/calculation/loans/{loanId}/iva-summary?associations=...`).
 *
 * Money values are decimal strings in the loan currency scale. A value the plugin cannot attribute
 * is `null` with status `UNAVAILABLE`; it is never reported as zero.
 */

export type MxIvaAvailability = 'AVAILABLE' | 'NOT_APPLICABLE' | 'UNAVAILABLE';
export type MxIvaBasis = 'CONTRACTUAL' | 'PROJECTED' | 'SCHEDULED' | 'TRANSACTION_ALLOCATION';
export type MxIvaDataAvailability = 'COMPLETE' | 'PARTIAL' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
export type MxIvaTaxState = 'NOT_CONFIGURED' | 'EXEMPT' | 'DISABLED' | 'TAXABLE';
export type MxIvaAssociation = 'repaymentSchedule' | 'transactions' | 'contractualCalendar';

/** An amount and the VAT recorded on it. */
export interface MxIvaAmounts {
  amount: string | null;
  amountStatus: MxIvaAvailability;
  vat: string | null;
  vatStatus: MxIvaAvailability;
  vatRate: string | null;
  basis: MxIvaBasis;
}

/** An amount without VAT. */
export interface MxIvaAmount {
  amount: string | null;
  status: MxIvaAvailability;
}

export interface MxIvaNotice {
  code: string;
  installment?: number;
  transactionId?: number;
  detail?: string;
}

/** Native Fineract amounts the breakdown was built from, to detect a different snapshot. */
export interface MxIvaNativeInstallment {
  principalDue: string;
  interestDue: string;
  feeChargesDue: string;
  penaltyChargesDue: string;
  totalDue: string;
  totalOutstanding: string;
}

export interface MxIvaScheduleInstallment {
  installment: number;
  fromDate: string | null;
  dueDate: string | null;
  downPayment: boolean;
  additional: boolean;
  completed: boolean;
  obligationsMetOnDate: string | null;
  principal: string;
  ordinaryInterest: MxIvaAmounts;
  fees: MxIvaAmounts;
  moratoryInterest: MxIvaAmounts;
  otherPenalties: MxIvaAmount;
  nativeAmounts: MxIvaNativeInstallment;
  reconciled: boolean;
}

export interface MxIvaDisbursementCharges {
  date: string | null;
  fees: MxIvaAmounts;
  nativeChargesDueAtDisbursement: string;
  reconciled: boolean;
}

export interface MxIvaScheduleTotals {
  principal: string;
  ordinaryInterest: MxIvaAmounts;
  fees: MxIvaAmounts;
  moratoryInterest: MxIvaAmounts;
  otherPenalties: MxIvaAmount;
  loanSummaryReconciled: boolean | null;
}

export interface MxIvaNativePortions {
  principalPortion: string;
  interestPortion: string;
  feeChargesPortion: string;
  penaltyChargesPortion: string;
}

export interface MxIvaTransaction {
  id: number;
  externalId: string | null;
  type: { id: number; code: string | null };
  date: string | null;
  amount: string;
  reversed: boolean;
  reversedOnDate: string | null;
  manuallyReversed: boolean;
  principal: string;
  ordinaryInterest: MxIvaAmounts;
  fees: MxIvaAmounts;
  moratoryInterest: MxIvaAmounts;
  otherPenalties: MxIvaAmount;
  overpayment: string;
  outstandingLoanBalance: string | null;
  nativeAmounts: MxIvaNativePortions;
  allocation: { status: string; discardedChargeLines: number };
  accounting: {
    status: 'MATCHED' | 'MISMATCH' | 'REVERSED' | 'NOT_POSTED' | 'NOT_APPLICABLE';
    accountingRelevantVat: string | null;
    postedVat: string | null;
    postedReference: string | null;
    reversalReference: string | null;
  };
}

/** Installment of the agreed (contractual) calendar, as agreed: never recalculated. */
export interface MxIvaAgreedInstallment {
  installment: number;
  dueDate: string | null;
  balance: string | null;
  principal: string | null;
  ordinaryInterest: string | null;
  ordinaryInterestVat: string | null;
  total: string | null;
}

export interface MxIvaContractualCalendar {
  basis: 'CONTRACTUAL';
  status: MxIvaAvailability;
  installments: MxIvaAgreedInstallment[];
}

export interface MxIvaBreakdown {
  loanId: number;
  configured: boolean;
  taxable?: boolean;
  taxState: MxIvaTaxState;
  taxRate?: string;
  currencyCode: string;
  currencyDigits: number;
  businessDate: string;
  scheduleBasis: MxIvaBasis;
  dataAvailability: MxIvaDataAvailability;
  repaymentSchedule?: MxIvaScheduleInstallment[];
  disbursementCharges?: MxIvaDisbursementCharges;
  totals?: MxIvaScheduleTotals;
  transactions?: MxIvaTransaction[];
  contractualCalendar?: MxIvaContractualCalendar;
  notices: MxIvaNotice[];
}

/**
 * Display state of the VAT breakdown.
 * - `idle`: not requested (feature off, editing or preview); the native view is shown as before.
 * - `notApplicable`: the product has no VAT configuration or is exempt.
 * - `unavailable`: the plugin is not installed or disabled (404) or failed.
 * - `forbidden`: the user may not read the breakdown.
 * - `stale`: the breakdown was built from different native amounts than the ones shown.
 */
export type MxIvaViewState = 'idle' | 'loading' | 'ready' | 'notApplicable' | 'unavailable' | 'forbidden' | 'stale';
