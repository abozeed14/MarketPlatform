import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ImagePlus,
  Link2,
  LoaderCircle,
  LucideAngularModule,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-angular';
import {
  AdminUploadService,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { isAbsoluteHttpUrl } from '@shared/utils';

/** Which of the two ways the staff member is using to set the image. */
type ImageMode = 'upload' | 'url';

/**
 * The shared image control for the product (§2.5/§2.6) and category
 * (§2.2/§2.12) forms. It replaces the bare URL input with two options that both
 * end up as the same `imageUrl` string:
 *
 *   - **ارفع صورة** — pick (or drop) a file, see it immediately, watch the
 *     upload percentage, and have the stored URL written back;
 *   - **رابط صورة** — paste an external URL, with a live preview.
 *
 * The component only ever owns the URL string, so the create/update contracts
 * and the "no image = `null`" behaviour are unchanged. Upload failures are shown
 * with the API's own Arabic `message`.
 */
@Component({
  selector: 'mp-image-field',
  imports: [LucideAngularModule],
  providers: [
    provideIcons({ ImagePlus, Link2, LoaderCircle, TriangleAlert, Upload, X }),
  ],
  templateUrl: './image-field.html',
  styleUrl: './image-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageField {
  private readonly uploads = inject(AdminUploadService);
  private readonly destroyRef = inject(DestroyRef);

  /** Two-way: the current image URL; an empty string means "no image". */
  readonly imageUrl = model<string>('');

  /** Legend shown above the control. */
  readonly label = input('صورة المنتج (اختياري)');

  protected readonly isValidImage = isAbsoluteHttpUrl;

  protected readonly mode = signal<ImageMode>('upload');
  protected readonly uploading = signal(false);
  protected readonly progress = signal(0);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly dragging = signal(false);

  private localPreviewSource: string | null = null;
  private readonly localPreview = signal<string | null>(null);

  /** Instant file preview while uploading, otherwise the URL's preview. */
  protected readonly previewUrl = computed<string | null>(() => {
    const local = this.localPreview();
    if (local) return local;
    const url = this.imageUrl().trim();
    return isAbsoluteHttpUrl(url) ? url : null;
  });

  protected readonly hasImage = computed(() => this.previewUrl() !== null);

  constructor() {
    this.destroyRef.onDestroy(() => this.revokeLocalPreview());
  }

  protected setMode(mode: ImageMode): void {
    this.mode.set(mode);
  }

  protected onUrlInput(event: Event): void {
    this.uploadError.set(null);
    this.imageUrl.set((event.target as HTMLInputElement).value);
  }

  protected onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so choosing the same file again still fires `change`.
    input.value = '';
    if (file) this.startUpload(file);
  }

  protected onDragOver(event: DragEvent): void {
    if (this.uploading()) return;
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDragLeave(): void {
    this.dragging.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    if (this.uploading()) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.startUpload(file);
  }

  /** Clears the image (the field becomes `null` on save, as before). */
  protected remove(): void {
    this.revokeLocalPreview();
    this.uploadError.set(null);
    this.progress.set(0);
    this.imageUrl.set('');
  }

  private startUpload(file: File): void {
    if (this.uploading()) return;
    this.uploadError.set(null);
    this.progress.set(0);
    this.uploading.set(true);
    this.setLocalPreview(file);

    this.uploads
      .uploadImage(file)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (state) => {
          this.progress.set(state.progress);
          if (state.url !== null) {
            this.uploading.set(false);
            this.revokeLocalPreview();
            this.imageUrl.set(state.url);
          }
        },
        error: (error: unknown) => {
          this.uploading.set(false);
          this.revokeLocalPreview();
          this.uploadError.set(this.describe(error));
        },
      });
  }

  private setLocalPreview(file: File): void {
    this.revokeLocalPreview();
    this.localPreviewSource = URL.createObjectURL(file);
    this.localPreview.set(this.localPreviewSource);
  }

  private revokeLocalPreview(): void {
    if (this.localPreviewSource) {
      URL.revokeObjectURL(this.localPreviewSource);
      this.localPreviewSource = null;
    }
    this.localPreview.set(null);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
