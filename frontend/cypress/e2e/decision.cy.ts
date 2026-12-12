describe('human decision', () => {
  beforeEach(() => {
    cy.login();
    cy.openCase('CASE-1002');
    cy.startRun('HUMAN_APPROVAL_REQUIRED');
  });

  it('blocks submission without a comment', () => {
    cy.get('[data-testid=submit-decision]').click();
    cy.get('[data-testid=comment-error]').should('be.visible');
    cy.get('[data-testid=decision-record]').should('not.exist');
  });

  it('records agreement and shows the executed action with the user as actor', () => {
    cy.get('[data-testid=decision-comment]').type('Agree with the AI');
    cy.get('[data-testid=submit-decision]').click();
    cy.get('[data-testid=decision-record]').should('contain', 'demo');
    cy.get('[data-testid=override-record]').should('not.exist');
    cy.get('[data-testid=action-actor]').should('have.text', 'demo');
    cy.get('[data-testid=submit-decision]').should('not.exist');
  });

  it('records an override when choosing differently, and lists audit events and run history', () => {
    cy.get('[data-testid=recommendation-decision]').invoke('text').then((rec) => {
      const other = rec === 'APPROVE' ? 'REJECT' : 'APPROVE';
      cy.get(`[data-testid=decision-${other}]`).check();
      cy.get('[data-testid=override-notice]').should('be.visible');
      cy.get('[data-testid=decision-comment]').type('Overriding for the test');
      cy.get('[data-testid=submit-decision]').click();
    });
    cy.get('[data-testid=override-record]').should('be.visible');
    cy.get('[data-testid=audit-toggle]').click();
    cy.get('[data-testid=audit-event]').should('have.length.at.least', 3);
    cy.get('[data-testid=audit-event]').first().should('contain', 'RUN_CREATED');
    cy.go('back');
    cy.get('[data-testid=run-history-item]').should('have.length.at.least', 1);
  });
});
