/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { MxIvaAmount, MxIvaAmounts, MxIvaAvailability } from './mx-iva.model';

/** Shown instead of an amount the plugin could not attribute (never shown as zero). */
export const MX_IVA_UNAVAILABLE = '…';
/** Shown where an amount does not apply (exempt, or no such charge). */
export const MX_IVA_NOT_APPLICABLE = '—';

export const MX_IVA_LABELS = {
  unavailable: extract('mxIva.unavailable'),
  notApplicable: extract('mxIva.notApplicable')
};

/** A display cell: either an exact decimal string or a marker with its tooltip. */
export interface MxIvaCell {
  value: string | null;
  marker: string | null;
  tooltip: string | null;
}

const DECIMAL = /^-?\d+(\.\d+)?$/;

function cell(value: string | null, status: MxIvaAvailability | undefined): MxIvaCell {
  if (status === 'AVAILABLE' && value != null && DECIMAL.test(value)) {
    return { value, marker: null, tooltip: null };
  }
  if (status === 'NOT_APPLICABLE') {
    return { value: null, marker: MX_IVA_NOT_APPLICABLE, tooltip: MX_IVA_LABELS.notApplicable };
  }
  return { value: null, marker: MX_IVA_UNAVAILABLE, tooltip: MX_IVA_LABELS.unavailable };
}

export function amountCell(amounts: MxIvaAmounts | undefined | null): MxIvaCell {
  return cell(amounts?.amount ?? null, amounts?.amountStatus);
}

export function vatCell(amounts: MxIvaAmounts | undefined | null): MxIvaCell {
  return cell(amounts?.vat ?? null, amounts?.vatStatus);
}

export function plainCell(amount: MxIvaAmount | undefined | null): MxIvaCell {
  return cell(amount?.amount ?? null, amount?.status);
}

/** Scaled integer representation of a decimal string, for exact arithmetic. */
function scaled(value: string, scale: number): bigint {
  const negative = value.startsWith('-');
  const [
    integer,
    fraction = ''
  ] = value.replace('-', '').split('.');
  const digits = BigInt(integer + fraction.padEnd(scale, '0').slice(0, scale));
  return negative ? -digits : digits;
}

function scaleOf(value: string): number {
  return value.includes('.') ? value.split('.')[1].length : 0;
}

/**
 * Exact sum of decimal strings. Returns null when any value is missing, so an unavailable part is
 * never treated as zero.
 */
export function addExact(...values: (string | null | undefined)[]): string | null {
  if (values.some((value) => value == null || !DECIMAL.test(value))) {
    return null;
  }
  const scale = Math.max(0, ...values.map((value) => scaleOf(value)));
  const total = values.reduce((sum, value) => sum + scaled(value, scale), 0n);
  const negative = total < 0n;
  const digits = (negative ? -total : total).toString().padStart(scale + 1, '0');
  const integer = digits.slice(0, digits.length - scale);
  const fraction = scale ? `.${digits.slice(digits.length - scale)}` : '';
  return `${negative ? '-' : ''}${integer}${fraction}`;
}

/** True when a decimal string and a native amount are the same value at the currency scale. */
export function sameAmount(
  value: string | null | undefined,
  native: number | null | undefined,
  digits: number
): boolean {
  if (value == null || !DECIMAL.test(value)) {
    return false;
  }
  const nativeValue = Number(native ?? 0);
  if (!Number.isFinite(nativeValue)) {
    return false;
  }
  return scaled(value, digits) === scaled(nativeValue.toFixed(digits), digits);
}

/**
 * Formats a decimal string in the given locale without converting it to a binary number: the
 * integer part is formatted as a BigInt, so amounts of any size keep every digit and are never
 * rounded.
 */
export function formatExact(
  value: string | null | undefined,
  locale: string,
  minimumFractionDigits = 2,
  currencyCode?: string
): string {
  if (value == null || !DECIMAL.test(value)) {
    return '';
  }
  if (currencyCode) {
    return withCurrency(
      formatExact(value.replace('-', ''), locale, minimumFractionDigits),
      value,
      locale,
      currencyCode
    );
  }
  const negative = value.startsWith('-');
  const [
    integer,
    fraction = ''
  ] = value.replace('-', '').split('.');
  const parts = new Intl.NumberFormat(locale).formatToParts(1.1);
  const decimalSeparator = parts.find((part) => part.type === 'decimal')?.value ?? '.';
  const grouped = new Intl.NumberFormat(locale, { useGrouping: true }).format(BigInt(integer));
  const digits = fraction.length >= minimumFractionDigits ? fraction : fraction.padEnd(minimumFractionDigits, '0');
  const sign = negative && /[1-9]/.test(integer + fraction) ? '-' : '';
  return `${sign}${grouped}${digits ? decimalSeparator + digits : ''}`;
}

/**
 * Value of an amount cell for a spreadsheet: a number when Excel can keep every digit (at most 15
 * significant digits), otherwise the exact text.
 */
export function spreadsheetValue(value: string | null): number | string | null {
  if (value == null || !DECIMAL.test(value)) {
    return value;
  }
  const significant = value.replace(/[-.]/g, '').replace(/^0+/, '').replace(/0+$/, '');
  return significant.length <= 15 ? Number(value) : value;
}

/**
 * Places a formatted amount in the locale's currency pattern (narrow symbol, as the native totals
 * show it): the symbol and sign come from `Intl`, the digits stay the exact ones given.
 */
function withCurrency(amount: string, value: string, locale: string, currencyCode: string): string {
  const negative = /^-/.test(value) && /[1-9]/.test(value);
  let parts: Intl.NumberFormatPart[];
  try {
    parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol'
    }).formatToParts(negative ? -1 : 1);
  } catch {
    return `${negative ? '-' : ''}${amount}`;
  }
  const numeric = new Set([
    'integer',
    'group',
    'decimal',
    'fraction'
  ]);
  let placed = false;
  return parts
    .map((part) => {
      if (!numeric.has(part.type)) {
        return part.value;
      }
      if (placed) {
        return '';
      }
      placed = true;
      return amount;
    })
    .join('');
}
