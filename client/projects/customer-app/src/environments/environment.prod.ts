// Production environment for the customer app.
//
// apiBaseUrl: the ONE place to set the deployed API origin for this app.
// Set it to the Monster ASP.NET HTTPS URL once it exists, then redeploy:
//   apiBaseUrl: 'https://<your-site>.monsterasp.net'
// Never place secrets, tokens, or credentials in this file.
export const environment = {
  production: true,
  apiBaseUrl: '',
};
