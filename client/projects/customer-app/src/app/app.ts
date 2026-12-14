import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CustomerHeader } from './header/customer-header';
import { BottomNav } from './bottom-nav/bottom-nav';

/**
 * Customer app shell: the persistent browse header, the routed screen and the
 * bottom navigation. The header is presentational only — it no longer owns any
 * category/search navigation.
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CustomerHeader, BottomNav],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
