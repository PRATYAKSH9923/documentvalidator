const API = (): string => Cypress.env('apiUrl') as string;

interface LoginBody { token: string; expiresAt: string; user: unknown }

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      /** Logs in through the API and stores the session, bypassing the login form. */
      login(): Chainable<void>;
      /** Opens a seeded case by reference. */
      openCase(reference: string): Chainable<void>;
      /** Starts a run from the case page using a scenario card. */
      startRun(mode: 'HUMAN_APPROVAL_REQUIRED' | 'EXCEPTION_ONLY', scenario?: string, agent?: string): Chainable<void>;
      /** Selects a file in the upload dialog's input. */
      uploadInChunks(fixture: string): Chainable<void>;
    }
  }
}

Cypress.Commands.add('login', () => {
  cy.request<LoginBody>('POST', `${API()}/api/auth/login`, { username: 'demo', password: 'demo-password' }).then(({ body }) => {
    cy.visit('/login', {
      onBeforeLoad(win) {
        win.sessionStorage.setItem('dv.session', JSON.stringify({ user: body.user, token: body.token, expiresAt: body.expiresAt }));
      },
    });
  });
});

Cypress.Commands.add('openCase', (reference: string) => {
  cy.visit('/cases');
  cy.contains('[data-testid=case-row]', reference).find('[data-testid=case-link]').click();
  cy.get('[data-testid=case-title]').should('contain', reference);
});

Cypress.Commands.add('startRun', (mode, scenario = 'NORMAL', agent) => {
  cy.get(`[data-testid=mode-${mode}]`).check();
  if (agent) cy.get(`[data-testid=agent-picker-${scenario}]`).select(agent);
  cy.get(`[data-testid=run-${scenario}]`).click();
  cy.get('[data-testid=run-detail-page]').should('exist');
});

Cypress.Commands.add('uploadInChunks', (fixture: string) => {
  cy.get('[data-testid=upload-input]').selectFile(`cypress/fixtures/${fixture}`);
  cy.get('[data-testid=upload-start]').click();
});

export {};
