describe('auth', () => {
  it('redirects a logged-out visit to /login', () => {
    cy.visit('/cases');
    cy.location('pathname').should('eq', '/login');
  });

  it('shows an error for a wrong password and stays on login', () => {
    cy.visit('/login');
    cy.get('[data-testid=username]').type('demo');
    cy.get('[data-testid=password]').type('wrong-password');
    cy.get('[data-testid=login-submit]').click();
    cy.get('[data-testid=login-error]').should('be.visible');
    cy.location('pathname').should('eq', '/login');
  });

  it('logs in, survives a reload, then logs out', () => {
    cy.visit('/login');
    cy.get('[data-testid=username]').type('demo');
    cy.get('[data-testid=password]').type('demo-password');
    cy.get('[data-testid=login-submit]').click();
    cy.location('pathname').should('eq', '/cases');
    cy.reload();
    cy.get('[data-testid=cases-page]').should('exist');
    cy.get('[data-testid=logout]').click();
    cy.location('pathname').should('eq', '/login');
    cy.visit('/cases');
    cy.location('pathname').should('eq', '/login');
  });

  it('returns to login when the API rejects the token', () => {
    cy.login();
    cy.visit('/cases');
    cy.intercept('GET', '/api/cases', { statusCode: 401, body: { error: { code: 'UNAUTHENTICATED', message: 'Session expired' } } });
    cy.reload();
    cy.location('pathname').should('eq', '/login');
  });
});
