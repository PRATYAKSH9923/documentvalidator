describe('cases', () => {
  beforeEach(() => cy.login());

  it('lists the seeded cases', () => {
    cy.visit('/cases');
    cy.get('[data-testid=case-row]').should('have.length.at.least', 5);
    cy.contains('[data-testid=case-row]', 'CASE-1001');
  });

  it('shows all six data sections on the detail page', () => {
    cy.openCase('CASE-1001');
    for (const s of ['profile', 'identity', 'address', 'employment', 'documents', 'risk']) {
      cy.get(`[data-testid=section-${s}]`).should('be.visible');
    }
  });

  it('creates a case with the form and lists it', () => {
    cy.visit('/cases/new');
    cy.get('[data-testid=fill-sample]').click();
    cy.get('[data-testid=field-reference]').invoke('val').then((ref) => {
      cy.get('[data-testid=submit-case]').click();
      cy.get('[data-testid=case-title]').should('contain', String(ref));
      cy.visit('/cases');
      cy.contains('[data-testid=case-row]', String(ref));
    });
  });

  it('shows field errors for an empty form and sends no request', () => {
    cy.intercept('POST', '/api/cases', cy.spy().as('create'));
    cy.visit('/cases/new');
    cy.get('[data-testid=submit-case]').click();
    cy.get('[data-testid=error-reference]').should('be.visible');
    cy.get('@create').should('not.have.been.called');
  });
});
