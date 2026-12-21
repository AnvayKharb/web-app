/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import {
  MX_IVA_NOT_APPLICABLE,
  MX_IVA_UNAVAILABLE,
  addExact,
  amountCell,
  formatExact,
  plainCell,
  sameAmount,
  spreadsheetValue,
  vatCell
} from './mx-iva-amount';
import { MxIvaAmounts } from './mx-iva.model';

const amounts = (overrides: Partial<MxIvaAmounts>): MxIvaAmounts => ({
  amount: '100.00',
  amountStatus: 'AVAILABLE',
  vat: '16.00',
  vatStatus: 'AVAILABLE',
  vatRate: '16',
  basis: 'SCHEDULED',
  ...overrides
});

describe('MX IVA amounts', () => {
  describe('cells', () => {
    it('shows available amounts and their VAT', () => {
      expect(amountCell(amounts({})).value).toBe('100.00');
      expect(vatCell(amounts({})).value).toBe('16.00');
    });

    it('never shows an unavailable amount as zero', () => {
      const cell = vatCell(amounts({ vat: null, vatStatus: 'UNAVAILABLE' }));
      expect(cell.value).toBeNull();
      expect(cell.marker).toBe(MX_IVA_UNAVAILABLE);
      expect(cell.tooltip).toBe('mxIva.unavailable');
    });

    it('marks amounts that do not apply', () => {
      const cell = vatCell(amounts({ vat: null, vatStatus: 'NOT_APPLICABLE' }));
      expect(cell.marker).toBe(MX_IVA_NOT_APPLICABLE);
      expect(cell.tooltip).toBe('mxIva.notApplicable');
    });

    it('treats a missing or malformed value as unavailable', () => {
      expect(amountCell(undefined).marker).toBe(MX_IVA_UNAVAILABLE);
      expect(amountCell(amounts({ amount: 'abc' })).marker).toBe(MX_IVA_UNAVAILABLE);
      expect(plainCell({ amount: null, status: 'AVAILABLE' }).marker).toBe(MX_IVA_UNAVAILABLE);
    });
  });

  describe('formatExact', () => {
    it('shows the currency symbol as the native totals do, keeping every digit', () => {
      expect(formatExact('120000', 'en-US', 2, 'MXN')).toBe('$120,000.00');
      expect(formatExact('98765432109876543.21', 'en-US', 2, 'MXN')).toBe('$98,765,432,109,876,543.21');
      expect(formatExact('-24.5', 'en-US', 2, 'MXN')).toBe('-$24.50');
      expect(formatExact('1234.5', 'de-DE', 2, 'EUR')).toBe('1.234,50\u00a0€');
      expect(formatExact('-0.00', 'en-US', 2, 'MXN')).toBe('$0.00');
    });

    it('keeps the amount without a symbol when the currency code is not valid', () => {
      expect(formatExact('10.00', 'en-US', 2, 'not-a-code')).toBe('10.00');
    });

    it('formats with the locale separators without rounding', () => {
      expect(formatExact('1234567.891', 'en-US', 2)).toBe('1,234,567.891');
      expect(formatExact('1234567.5', 'de-DE', 2)).toBe('1.234.567,50');
      expect(formatExact('0.01', 'en-US', 2)).toBe('0.01');
      expect(formatExact('-250.00', 'en-US', 2)).toBe('-250.00');
    });

    it('keeps every digit of amounts larger than a binary number can hold', () => {
      expect(formatExact('98765432109876543210.12', 'en-US', 2)).toBe('98,765,432,109,876,543,210.12');
    });

    it('returns an empty string for missing values', () => {
      expect(formatExact(null, 'en-US')).toBe('');
      expect(formatExact('n/a', 'en-US')).toBe('');
    });
  });

  describe('addExact', () => {
    it('adds decimal strings exactly', () => {
      expect(addExact('0.10', '0.20')).toBe('0.30');
      expect(addExact('3600.00', '576.000')).toBe('4176.000');
      expect(addExact('99999999999999999.99', '0.01')).toBe('100000000000000000.00');
      expect(addExact('-1.50', '1.25')).toBe('-0.25');
    });

    it('does not treat a missing part as zero', () => {
      expect(addExact('10.00', null)).toBeNull();
      expect(addExact('10.00', undefined)).toBeNull();
    });
  });

  describe('sameAmount', () => {
    it('compares a decimal string with a native amount at the currency scale', () => {
      expect(sameAmount('278.30', 278.3, 2)).toBe(true);
      expect(sameAmount('0.00', 0, 2)).toBe(true);
      expect(sameAmount('0.00', undefined, 2)).toBe(true);
      expect(sameAmount('278.30', 278.31, 2)).toBe(false);
      expect(sameAmount(null, 0, 2)).toBe(false);
    });
  });

  describe('spreadsheetValue', () => {
    it('writes numbers Excel can store exactly and text otherwise', () => {
      expect(spreadsheetValue('1234.56')).toBe(1234.56);
      expect(spreadsheetValue('123456789012345.6')).toBe('123456789012345.6');
      expect(spreadsheetValue(null)).toBeNull();
    });
  });
});
