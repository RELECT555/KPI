import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CSV_BOM, csvCell, renderResultsCsv } from './csv.js';

describe('csvCell', () => {
  it('leaves a plain value alone', () => {
    assert.equal(csvCell('Ann Lee'), 'Ann Lee');
    assert.equal(csvCell('Разработчик'), 'Разработчик');
  });

  it('defuses every formula starter with an apostrophe', () => {
    for (const starter of ['=', '+', '-', '@']) {
      assert.equal(csvCell(`${starter}SUM(A1)`), `'${starter}SUM(A1)`);
    }
    assert.equal(csvCell('=HYPERLINK("http://evil","x")'), '"\'=HYPERLINK(""http://evil"",""x"")"');
  });

  it('defuses a formula hidden behind a tab or a carriage return', () => {
    assert.equal(csvCell('\t=1+1'), "'\t=1+1");
    assert.equal(csvCell('\r=1+1'), '"\'\r=1+1"');
  });

  it('quotes a comma, a quote and a line break, doubling the quotes', () => {
    assert.equal(csvCell('Lee, Ann'), '"Lee, Ann"');
    assert.equal(csvCell('say "hi"'), '"say ""hi"""');
    assert.equal(csvCell('a\nb'), '"a\nb"');
  });

  it('a formula starter only matters at the start', () => {
    assert.equal(csvCell('a=b'), 'a=b');
    assert.equal(csvCell('Anne-Marie'), 'Anne-Marie');
  });
});

describe('renderResultsCsv', () => {
  it('a BOM, a header, CRLF lines; the percent with a dot, empty while unscored; zero stays zero', () => {
    const csv = renderResultsCsv([
      { displayName: 'Ann', jobTitle: 'Developer', status: 'reviewed', percent: 91.4 },
      { displayName: 'Bob', jobTitle: 'Analyst', status: 'draft', percent: null },
      { displayName: 'Cy', jobTitle: 'Designer', status: 'reviewed', percent: 0 },
    ]);
    assert.ok(csv.startsWith(CSV_BOM));
    assert.equal(
      csv.slice(1),
      'employee,job_title,status,percent\r\nAnn,Developer,reviewed,91.4\r\nBob,Analyst,draft,\r\nCy,Designer,reviewed,0\r\n',
    );
  });

  it('a name that is a formula cannot become one', () => {
    const csv = renderResultsCsv([{ displayName: '=cmd|calc', jobTitle: '+1', status: 'reviewed', percent: 50 }]);
    assert.ok(csv.includes("'=cmd|calc,'+1,reviewed,50"));
  });
});
