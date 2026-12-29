import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FolderTree, LucideAngularModule, Package } from 'lucide-angular';
import { provideIcons } from '@shared/ui';

/**
 * Catalog section frame (`/catalog`) — the tab switch between the products
 * list and the categories manager, both rendered inside the admin shell.
 *
 * The brief allows the categories screen to live either at `/catalog/categories`
 * or as a tab inside `/catalog`; tabs keep a single "الكتالوج" nav entry and let
 * staff jump between the two without leaving the section.
 */
@Component({
  selector: 'mp-catalog-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, LucideAngularModule],
  providers: [provideIcons({ FolderTree, Package })],
  templateUrl: './catalog-shell.html',
  styleUrl: './catalog-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogShell {}
