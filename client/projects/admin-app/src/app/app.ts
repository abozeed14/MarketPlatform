import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Admin app root. It only hosts the router outlet — each feature renders its
 * own layout (the chrome-free login / "not allowed" screens, or the
 * `AdminShell` that frames every authenticated task).
 */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
