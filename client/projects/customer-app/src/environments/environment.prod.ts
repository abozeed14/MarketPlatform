// Production environment for the customer app.
//
// apiBaseUrl: the ONE place to set the API base for this app.
//
// It is the relative `/api/v1` (same origin) on purpose. The API lives on
// MonsterASP over plain HTTP for now, and this app is served over HTTPS by
// Cloudflare Pages, so a direct browser call to the API would be blocked as
// mixed content. The Pages Function in functions/api/[[path]].js proxies
// /api/* server-side to Monster, so the browser only ever talks HTTPS to
// Cloudflare Pages.
//
// When Monster HTTPS is active, remove the proxy and set this to the HTTPS API
// origin instead, e.g.:
//   apiBaseUrl: 'https://<your-site>.monsterasp.net/api/v1'
// Never place secrets, tokens, or credentials in this file.
export const environment = {
  production: true,
  apiBaseUrl: '/api/v1',
};
