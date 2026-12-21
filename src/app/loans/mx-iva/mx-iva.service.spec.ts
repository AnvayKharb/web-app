/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { environment } from 'environments/environment';
import { MxIvaResult, MxIvaService } from './mx-iva.service';

describe('MxIvaService', () => {
  const originalFlag = environment.enableMxIva;
  let service: MxIvaService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(MxIvaService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    environment.enableMxIva = originalFlag;
    http.verify();
  });

  function request(): MxIvaResult[] {
    const results: MxIvaResult[] = [];
    service.getBreakdown(7, ['repaymentSchedule']).subscribe((result) => results.push(result));
    return results;
  }

  it('does not call the plugin when the feature is off', () => {
    environment.enableMxIva = false;
    expect(request()).toEqual([{ state: 'idle' }]);
    http.expectNone(() => true);
  });

  it('requests the associations and handles errors locally', () => {
    environment.enableMxIva = true;
    const results = request();
    const call = http.expectOne((req) => req.url === '/iva/calculation/loans/7/iva-summary');
    expect(call.request.params.get('associations')).toBe('repaymentSchedule');
    expect(call.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    call.flush({ configured: true, taxState: 'TAXABLE', notices: [] });
    expect(results[0].state).toBe('ready');
  });

  it.each([
    [
      { configured: false, taxState: 'NOT_CONFIGURED' },
      'notApplicable'
    ],
    [
      { configured: true, taxState: 'EXEMPT' },
      'notApplicable'
    ],
    [
      { configured: true, taxState: 'DISABLED' },
      'ready'
    ]
  ])('maps %j to %s', (body, state) => {
    environment.enableMxIva = true;
    const results = request();
    http.expectOne(() => true).flush({ ...body, notices: [] });
    expect(results[0].state).toBe(state);
  });

  it.each([
    [
      404,
      'unavailable'
    ],
    [
      500,
      'unavailable'
    ],
    [
      403,
      'forbidden'
    ]
  ])('maps HTTP %s to %s', (status, state) => {
    environment.enableMxIva = true;
    const results = request();
    http.expectOne(() => true).flush({}, { status, statusText: 'error' });
    expect(results).toEqual([{ state }]);
  });
});
