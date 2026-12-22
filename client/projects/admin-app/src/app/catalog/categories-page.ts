import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  CircleCheck,
  FolderTree,
  Hash,
  Image,
  LucideAngularModule,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-angular';
import { Observable } from 'rxjs';
import {
  AdminCatalogService,
  AdminCategoryOutcome,
  CategoryDto,
  CreateCategoryRequest,
  UpdateCategoryRequest,
  apiErrorDetail,
  toApiError,
  toUserMessage,
} from '@shared/data-access';
import { provideIcons } from '@shared/ui';
import { formatAmount, isAbsoluteHttpUrl } from '@shared/utils';
import { ImageField } from './image-field';

/** Categories are few; one page holds them all (contract max page size). */
const CATEGORY_PAGE_SIZE = 100;
const TOAST_MS = 5000;

/** One click away from a destructive action, pending an explicit confirm. */
interface ConfirmState {
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly onConfirm: () => void;
}

interface Toast {
  readonly kind: 'ok' | 'err';
  readonly text: string;
}

/** The create/edit dialog's draft. `sortOrder` is a string because it is an input's value. */
interface CategoryEditor {
  readonly mode: 'create' | 'edit';
  readonly id: number | null;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly imageUrl: string;
  readonly sortOrder: string;
}

/**
 * Categories manager (`/catalog/categories`) — `GET` §2.1 plus create §2.2,
 * edit §2.12 and activate/deactivate §2.13.
 *
 * The whole catalog (including inactive categories) is listed via
 * `includeInactive=true`. Every write's success/error copy is the API's own
 * `message`, and the list is re-read from the API afterwards — nothing is
 * patched locally. Deactivating warns that the category's products will
 * disappear from the customer app, because the API's `ProductCount` counts only
 * active products and an inactive category is hidden from the customer app.
 *
 * `sortOrder` is a documented field on **create** only: §2.12 cannot change it,
 * so the field is hidden when editing (with a note saying so).
 */
@Component({
  selector: 'mp-categories-page',
  imports: [LucideAngularModule, ImageField],
  providers: [
    provideIcons({
      CircleCheck,
      FolderTree,
      Hash,
      Image,
      Pencil,
      Plus,
      Power,
      RefreshCw,
      TriangleAlert,
      X,
    }),
  ],
  templateUrl: './categories-page.html',
  styleUrl: './categories-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CategoriesPage {
  private readonly catalog = inject(AdminCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly formatAmount = formatAmount;

  protected readonly loading = signal(false);
  protected readonly errorText = signal<string | null>(null);
  protected readonly categories = signal<readonly CategoryDto[]>([]);
  protected readonly totalCount = signal(0);
  protected readonly busy = signal(false);
  protected readonly toast = signal<Toast | null>(null);
  protected readonly editor = signal<CategoryEditor | null>(null);
  protected readonly confirmState = signal<ConfirmState | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly activeCount = computed(
    () => this.categories().filter((category) => category.isActive).length,
  );

  constructor() {
    this.load();
    this.destroyRef.onDestroy(() => clearTimeout(this.toastTimer));
  }

  protected reload(): void {
    this.load();
  }

  // --- editor --------------------------------------------------------------

  protected openCreate(): void {
    this.editor.set({
      mode: 'create',
      id: null,
      nameAr: '',
      nameEn: '',
      imageUrl: '',
      sortOrder: '0',
    });
  }

  protected openEdit(category: CategoryDto): void {
    this.editor.set({
      mode: 'edit',
      id: category.id,
      nameAr: category.nameAr,
      nameEn: category.nameEn ?? '',
      imageUrl: category.imageUrl ?? '',
      sortOrder: String(category.sortOrder),
    });
  }

  protected closeEditor(): void {
    this.editor.set(null);
  }

  protected onNameArInput(event: Event): void {
    this.patchEditor({ nameAr: (event.target as HTMLInputElement).value });
  }

  protected onNameEnInput(event: Event): void {
    this.patchEditor({ nameEn: (event.target as HTMLInputElement).value });
  }

  /** The `mp-image-field` value: an uploaded URL or a pasted one. */
  protected onEditorImageChange(imageUrl: string): void {
    this.patchEditor({ imageUrl });
  }

  protected onSortOrderInput(event: Event): void {
    this.patchEditor({ sortOrder: (event.target as HTMLInputElement).value });
  }

  protected saveEditor(event: Event): void {
    event.preventDefault();
    const draft = this.editor();
    if (!draft || this.busy()) return;

    const nameAr = draft.nameAr.trim();
    if (!nameAr) {
      this.showToast('err', 'اسم القسم بالعربي مطلوب.');
      return;
    }
    const imageUrl = draft.imageUrl.trim();
    if (imageUrl && !isAbsoluteHttpUrl(imageUrl)) {
      this.showToast('err', 'رابط الصورة لازم يكون رابط كامل يبدأ بـ http أو https.');
      return;
    }
    const nameEn = draft.nameEn.trim();

    if (draft.mode === 'create') {
      const sortOrder = Number.parseInt(draft.sortOrder, 10);
      const request: CreateCategoryRequest = {
        nameAr,
        nameEn: nameEn || null,
        imageUrl: imageUrl || null,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      };
      this.run(() => this.catalog.createCategory(request));
      return;
    }

    const id = draft.id;
    if (id === null) return;
    const request: UpdateCategoryRequest = {
      nameAr,
      nameEn: nameEn || null,
      imageUrl: imageUrl || null,
    };
    this.run(() => this.catalog.updateCategory(id, request));
  }

  // --- activate / deactivate ----------------------------------------------

  protected requestToggleActive(category: CategoryDto): void {
    if (this.busy()) return;
    if (category.isActive) {
      this.confirmState.set({
        title: 'إيقاف القسم',
        body:
          `هتوقف قسم "${category.nameAr}". القسم وكل منتجاته مش هيظهروا في تطبيق العملاء لحد ما ترجّعه. ` +
          `متأكد؟`,
        confirmLabel: 'إيقاف القسم',
        onConfirm: () => this.setActive(category, false),
      });
      return;
    }
    this.confirmState.set({
      title: 'تشغيل القسم',
      body: `هرجّع قسم "${category.nameAr}" يظهر تاني في تطبيق العملاء. متأكد؟`,
      confirmLabel: 'تشغيل القسم',
      onConfirm: () => this.setActive(category, true),
    });
  }

  private setActive(category: CategoryDto, isActive: boolean): void {
    this.run(() => this.catalog.setCategoryActive(category.id, isActive));
  }

  // --- modal / toast -------------------------------------------------------

  protected confirmYes(): void {
    const state = this.confirmState();
    this.confirmState.set(null);
    state?.onConfirm();
  }

  protected confirmNo(): void {
    this.confirmState.set(null);
  }

  protected dismissToast(): void {
    clearTimeout(this.toastTimer);
    this.toast.set(null);
  }

  // --- internals -----------------------------------------------------------

  private patchEditor(patch: Partial<CategoryEditor>): void {
    this.editor.update((draft) => (draft ? { ...draft, ...patch } : draft));
  }

  private load(): void {
    this.loading.set(true);
    this.errorText.set(null);
    this.catalog
      .listCategories({ page: 1, pageSize: CATEGORY_PAGE_SIZE, includeInactive: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.categories.set(data?.items ?? []);
          this.totalCount.set(data?.totalCount ?? 0);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loading.set(false);
          this.categories.set([]);
          this.errorText.set(this.describe(error));
        },
      });
  }

  /**
   * Runs one write: on success it closes the dialog, re-reads the list from the
   * API and toasts the API's own `message`; on failure it toasts the error.
   */
  private run(
    factory: () => Observable<AdminCategoryOutcome>,
    after?: () => void,
  ): void {
    this.busy.set(true);
    factory()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (outcome) => {
          this.busy.set(false);
          this.editor.set(null);
          this.showToast('ok', outcome.message);
          after?.();
          this.load();
        },
        error: (error: unknown) => {
          this.busy.set(false);
          this.showToast('err', this.describe(error));
        },
      });
  }

  private showToast(kind: Toast['kind'], text: string): void {
    clearTimeout(this.toastTimer);
    this.toast.set({ kind, text });
    this.toastTimer = setTimeout(() => this.toast.set(null), TOAST_MS);
  }

  /** The API's own Arabic explanation, else plain-Arabic guidance. */
  private describe(error: unknown): string {
    const apiError = toApiError(error);
    return apiErrorDetail(apiError) ?? toUserMessage(apiError);
  }
}
