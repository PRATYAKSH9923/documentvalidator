describe('uploads', () => {
  beforeEach(() => {
    cy.login();
    cy.visit('/cases');
    cy.get('[data-testid=upload-case]').click();
  });

  it('uploads a large file in several chunks and the cases appear', () => {
    cy.intercept('PUT', '/api/uploads/*/chunks/*').as('chunk');
    cy.uploadInChunks('large-cases.json');
    cy.get('[data-testid=upload-state]').should('contain', 'done');
    cy.get('@chunk.all').should('have.length.at.least', 2);
    cy.get('[data-testid=upload-close]').click();
    cy.contains('[data-testid=case-row]', 'LARGE-0001');
  });

  it('shows validation issues for an invalid case file and creates nothing', () => {
    cy.uploadInChunks('invalid-case.json');
    cy.get('[data-testid=upload-error]').should('be.visible');
    cy.get('[data-testid=upload-issues]').should('be.visible');
    cy.get('[data-testid=upload-close]').click();
    cy.contains('[data-testid=case-row]', 'UPLOAD-BAD-1').should('not.exist');
  });

  it('retries a chunk that fails once and completes', () => {
    let failed = false;
    cy.intercept('PUT', '/api/uploads/*/chunks/*', (req) => {
      if (!failed) {
        failed = true;
        req.reply({ statusCode: 500, body: { error: { code: 'INTERNAL', message: 'boom' } } });
      }
    });
    cy.uploadInChunks('clean-case.json');
    cy.get('[data-testid=upload-state]').should('contain', 'done');
    cy.get('[data-testid=upload-close]').click();
    cy.contains('[data-testid=case-row]', 'UPLOAD-CLEAN-1');
  });

  it('attaches a supporting document to a case', () => {
    cy.get('[data-testid=upload-close]').click();
    cy.openCase('CASE-1001');
    cy.get('[data-testid=attach-document]').click();
    cy.uploadInChunks('proof.txt');
    cy.get('[data-testid=upload-state]').should('contain', 'done');
    cy.get('[data-testid=upload-close]').click();
    cy.get('[data-testid=file-item]').should('contain', 'proof.txt');
  });
});
