import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { TokenService } from '@shared/auth';
import { APP_ENVIRONMENT } from '@shared/data-access';
import { BottomNav } from './bottom-nav';

@Component({ selector: 'mp-test-stub', template: '' })
class StubComponent {}

function navLinks(fixture: ComponentFixture<BottomNav>): HTMLAnchorElement[] {
  const host = fixture.nativeElement as HTMLElement;
  return Array.from(host.querySelectorAll<HTMLAnchorElement>('.bottomnav-in a'));
}

function accountTab(fixture: ComponentFixture<BottomNav>): HTMLAnchorElement {
  const links = navLinks(fixture);
  return links[links.length - 1];
}

describe('BottomNav', () => {
  let fixture: ComponentFixture<BottomNav>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BottomNav],
      providers: [
        provideRouter([
          { path: '', component: StubComponent },
          { path: 'login', component: StubComponent },
          { path: 'account', component: StubComponent },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: APP_ENVIRONMENT,
          useValue: { production: false, apiBaseUrl: 'http://localhost:5000' },
        },
      ],
    }).compileComponents();

    TestBed.inject(TokenService).clear();
    fixture = TestBed.createComponent(BottomNav);
    await fixture.whenStable();
  });

  it('renders the four navigation tabs with their Arabic labels', () => {
    const labels = navLinks(fixture).map((link) => link.textContent?.trim());
    expect(labels).toEqual(['الرئيسية', 'الأقسام', 'السلة', 'حسابي']);
  });

  it('points "حسابي" at /account for a guest (the page shows the login card)', () => {
    expect(accountTab(fixture).getAttribute('href')).toBe('/account');
  });

  it('points "حسابي" at /account once signed in', async () => {
    TestBed.inject(TokenService).setTokens('access-token', 'refresh-token');
    await fixture.whenStable();
    expect(accountTab(fixture).getAttribute('href')).toBe('/account');
  });

  it('marks "حسابي" active on the login route', async () => {
    await TestBed.inject(Router).navigateByUrl('/login');
    await fixture.whenStable();
    expect(accountTab(fixture).classList.contains('on')).toBe(true);
  });

  it('marks "حسابي" active on the account route', async () => {
    await TestBed.inject(Router).navigateByUrl('/account');
    await fixture.whenStable();
    expect(accountTab(fixture).classList.contains('on')).toBe(true);
  });

  it('does not mark "حسابي" active on the home route', async () => {
    await TestBed.inject(Router).navigateByUrl('/');
    await fixture.whenStable();
    expect(accountTab(fixture).classList.contains('on')).toBe(false);
  });
});
