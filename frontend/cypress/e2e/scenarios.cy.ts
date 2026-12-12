const attempts = (agent: string) => cy.get(`[data-testid=agent-${agent}]`).find('[data-testid=attempt]');

describe('failure scenarios', () => {
  beforeEach(() => {
    cy.login();
    cy.openCase('CASE-1001');
  });

  it('normal run: every agent succeeds on the first attempt', () => {
    cy.startRun('EXCEPTION_ONLY', 'NORMAL');
    cy.get('[data-testid=agent-status]').each(($s) => expect($s.text()).to.eq('OK'));
    cy.get('[data-testid=attempts]').should('not.exist');
  });

  it('recovers after a retry: two attempts, normal outcome', () => {
    cy.startRun('EXCEPTION_ONLY', 'RETRY', 'IDENTITY_CONSISTENCY');
    attempts('IDENTITY_CONSISTENCY').should('have.length', 2);
    cy.get('[data-testid=agent-IDENTITY_CONSISTENCY] [data-testid=agent-status]').should('have.text', 'OK');
    cy.get('[data-testid=recommendation-decision]').should('have.text', 'APPROVE');
  });

  it('malformed output is rejected, then the retry succeeds', () => {
    cy.startRun('EXCEPTION_ONLY', 'MALFORMED', 'RISK_INDICATOR');
    attempts('RISK_INDICATOR').should('have.length', 2).first().should('contain', 'INVALID_OUTPUT');
    cy.get('[data-testid=agent-RISK_INDICATOR] [data-testid=agent-status]').should('have.text', 'OK');
  });

  it('timeout: the attempt times out, the retry succeeds', () => {
    cy.startRun('EXCEPTION_ONLY', 'TIMEOUT', 'DOCUMENT_COMPLETENESS');
    attempts('DOCUMENT_COMPLETENESS').should('have.length', 2).first().should('contain', 'TIMEOUT');
    cy.get('[data-testid=agent-DOCUMENT_COMPLETENESS] [data-testid=agent-status]').should('have.text', 'OK');
  });

  it('permanent failure: agent FAILED, others done, REFER, human asked', () => {
    cy.startRun('EXCEPTION_ONLY', 'PERMANENT', 'IDENTITY_CONSISTENCY');
    cy.get('[data-testid=agent-IDENTITY_CONSISTENCY] [data-testid=agent-status]').should('have.text', 'FAILED');
    cy.get('[data-testid=agent-RISK_INDICATOR] [data-testid=agent-status]').should('have.text', 'OK');
    cy.get('[data-testid=agent-DOCUMENT_COMPLETENESS] [data-testid=agent-status]').should('have.text', 'OK');
    cy.get('[data-testid=recommendation-decision]').should('have.text', 'REFER');
    cy.get('[data-testid=submit-decision]').should('be.visible');
  });
});
