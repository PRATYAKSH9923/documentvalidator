const outcome = (decision: string) => cy.get('[data-testid=recommendation-decision]').should('have.text', decision);

describe('autonomy modes', () => {
  beforeEach(() => cy.login());

  it('clean case + exception only → APPROVE auto-executed', () => {
    cy.openCase('CASE-1001');
    cy.startRun('EXCEPTION_ONLY');
    outcome('APPROVE');
    cy.get('[data-testid=gate-outcome]').should('contain', 'Auto-executed');
    cy.get('[data-testid=submit-decision]').should('not.exist');
    cy.get('[data-testid=action-actor]').should('contain', 'system');
  });

  it('clean case + human approval required → waits for a human', () => {
    cy.openCase('CASE-1001');
    cy.startRun('HUMAN_APPROVAL_REQUIRED');
    outcome('APPROVE');
    cy.get('[data-testid=submit-decision]').should('be.visible');
    cy.get('[data-testid=no-action]').should('exist');
  });

  it('sanctions case + exception only → REJECT auto-executed', () => {
    cy.openCase('CASE-1004');
    cy.startRun('EXCEPTION_ONLY');
    outcome('REJECT');
    cy.get('[data-testid=gate-outcome]').should('contain', 'Auto-executed');
    cy.get('[data-testid=submit-decision]').should('not.exist');
  });

  it('sanctions case + human approval required → waits for a human', () => {
    cy.openCase('CASE-1004');
    cy.startRun('HUMAN_APPROVAL_REQUIRED');
    outcome('REJECT');
    cy.get('[data-testid=submit-decision]').should('be.visible');
  });

  for (const mode of ['EXCEPTION_ONLY', 'HUMAN_APPROVAL_REQUIRED'] as const) {
    it(`borderline case → REFER and decision form (${mode})`, () => {
      cy.openCase('CASE-1005');
      cy.startRun(mode);
      outcome('REFER');
      cy.get('[data-testid=submit-decision]').should('be.visible');
    });
  }
});
