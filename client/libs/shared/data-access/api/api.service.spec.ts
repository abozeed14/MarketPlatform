import { HttpErrorResponse } from '@angular/common/http';
import { unwrapData } from './api.service';
import { isApiError, toApiError, toUserMessage } from './api-error';

describe('unwrapData', () => {
  it('returns the data of a success envelope that carries data', () => {
    const data = { id: 1, nameAr: 'خضروات' };
    const payload = { success: true, message: 'تمام', data, errors: null, traceId: 't1' };

    expect(unwrapData(payload)).toBe(data);
  });

  it('returns undefined for a success envelope without a data field', () => {
    const payload = { success: true, message: 'تمام', traceId: 't2' };

    expect(unwrapData(payload)).toBeUndefined();
  });

  it('passes a non-envelope body through unchanged', () => {
    expect(unwrapData([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('throws an ApiError when success is false', () => {
    let caught: unknown;
    try {
      unwrapData({ success: false, message: 'مش متاح', errors: ['NOT_FOUND: الصنف'], traceId: 't3' });
    } catch (error) {
      caught = error;
    }

    expect(isApiError(caught)).toBe(true);
    expect((caught as { message: string }).message).toBe('مش متاح');
  });
});

describe('error normalization', () => {
  it('maps a non-envelope 400 body to a validation ApiError', () => {
    const response = new HttpErrorResponse({
      status: 400,
      statusText: 'Bad Request',
      error: 'Bad Request',
      url: '/api/v1/identity/login',
    });

    const error = toApiError(response);

    expect(error.kind).toBe('validation');
    expect(error.status).toBe(400);
    expect(toUserMessage(error)).toBe('فيه بيانات محتاجة تصحيح. راجع الحقول وحاول تاني.');
  });

  it('keeps the envelope error codes and surfaces the Arabic detail', () => {
    const response = new HttpErrorResponse({
      status: 400,
      statusText: 'Bad Request',
      error: {
        success: false,
        message: 'بيانات الطلب غير صحيحة',
        errors: ['VALIDATION_ERROR: رقم الهاتف غير صحيح'],
        traceId: 't9',
      },
      url: '/api/v1/identity/login',
    });

    const error = toApiError(response);

    expect(error.traceId).toBe('t9');
    expect(error.errors[0]).toContain('VALIDATION_ERROR');
    expect(toUserMessage(error)).toBe('رقم الهاتف غير صحيح');
  });
});
