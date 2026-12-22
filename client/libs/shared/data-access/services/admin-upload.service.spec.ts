import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { APP_ENVIRONMENT } from '../api/app-environment';
import { ApiError } from '../api/api-error';
import { AdminUploadService, ImageUploadState } from './admin-upload.service';

const UPLOAD_URL = 'https://api.test/api/v1/admin/uploads/image';

describe('AdminUploadService', () => {
  let service: AdminUploadService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: APP_ENVIRONMENT,
          useValue: { production: false, apiBaseUrl: 'https://api.test' },
        },
      ],
    });
    service = TestBed.inject(AdminUploadService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('posts the file as multipart and emits progress, then the stored URL', () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'photo.jpg', { type: 'image/jpeg' });
    const received: ImageUploadState[] = [];

    service.uploadImage(file).subscribe((state) => received.push(state));

    const request = httpMock.expectOne(UPLOAD_URL);
    expect(request.request.method).toBe('POST');
    expect(request.request.body instanceof FormData).toBe(true);
    const sentFile = (request.request.body as FormData).get('file') as File;
    expect(sentFile.name).toBe('photo.jpg');
    expect(sentFile.type).toBe('image/jpeg');
    expect(sentFile.size).toBe(3);

    request.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    request.flush({
      success: true,
      message: 'تم رفع الصورة بنجاح',
      data: { url: 'https://cdn.test/products/abc.webp' },
    });

    expect(received).toEqual([
      { progress: 50, url: null },
      { progress: 100, url: 'https://cdn.test/products/abc.webp' },
    ]);
  });

  it('normalizes an unconfigured-storage failure to an ApiError', () => {
    const file = new File([new Uint8Array([1])], 'photo.png', { type: 'image/png' });
    let error: ApiError | undefined;

    service.uploadImage(file).subscribe({ error: (value: ApiError) => (error = value) });

    httpMock.expectOne(UPLOAD_URL).flush(
      {
        success: false,
        message: 'رفع الصور غير مفعّل حاليًا',
        errors: ['UPLOAD_NOT_CONFIGURED: رفع الصور غير مفعّل حاليًا'],
      },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(error?.status).toBe(503);
    expect(error?.message).toBe('رفع الصور غير مفعّل حاليًا');
  });
});
