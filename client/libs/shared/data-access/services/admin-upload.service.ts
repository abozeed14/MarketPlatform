import { HttpEventType, HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, filter, map, throwError } from 'rxjs';
import { ApiError, toApiError } from '../api/api-error';
import { ApiService, unwrapData } from '../api/api.service';

/** §2.16 — the admin image-upload endpoint. */
const UPLOAD_ENDPOINT = '/api/v1/admin/uploads/image';

/**
 * One emission of the upload's lifecycle: the percentage so far, and — only on
 * the final emission — the stored public URL.
 */
export interface ImageUploadState {
  /** 0–100. */
  readonly progress: number;
  /** The stored public URL, or `null` while the upload is still in flight. */
  readonly url: string | null;
}

/** The envelope `data` for a successful upload. */
interface UploadData {
  readonly url: string;
}

/**
 * §2.16 — uploads one image file to the platform's own storage and returns the
 * public URL that should be written into `imageUrl`.
 *
 * Emits the upload percentage while the request is in flight and, on success,
 * one final state carrying the URL. Every failure — storage not configured, an
 * unsupported/oversize file, a server error — is normalized to an `ApiError`
 * so callers can show the API's own Arabic `message`.
 *
 * This is the one endpoint that needs raw `FormData` and progress events, so it
 * talks to `HttpClient` directly (via `ApiService.resolveUrl`) instead of the
 * envelope-only helpers on `ApiService`; the interceptor still attaches
 * `X-Correlation-Id` and the bearer token.
 */
@Injectable({ providedIn: 'root' })
export class AdminUploadService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);

  uploadImage(file: File): Observable<ImageUploadState> {
    const form = new FormData();
    form.append('file', file, file.name);

    return this.http
      .request<unknown>('POST', this.api.resolveUrl(UPLOAD_ENDPOINT), {
        body: form,
        observe: 'events',
        reportProgress: true,
      })
      .pipe(
        filter(
          (event) =>
            event.type === HttpEventType.UploadProgress ||
            event.type === HttpEventType.Response,
        ),
        map((event): ImageUploadState => {
          if (event.type === HttpEventType.UploadProgress) {
            const total = event.total ?? 0;
            const progress = total > 0 ? Math.round((event.loaded / total) * 100) : 0;
            return { progress, url: null };
          }
          if (event.type === HttpEventType.Response) {
            const data = unwrapData<UploadData>(event.body);
            return { progress: 100, url: data.url };
          }
          return { progress: 0, url: null };
        }),
        catchError((error: unknown) => throwError((): ApiError => toApiError(error))),
      );
  }
}
