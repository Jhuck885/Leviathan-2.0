/** Shared print rules so L1 cannot steal L2 ink or share a page. */

export function printHeadingCss(brandBlue: string): string {
  const blue = brandBlue || '#00468B';
  return `
  h2.om-major-heading, h2.om-major-heading strong {
    color: ${blue} !important;
    font-weight: 700 !important;
  }
  .toc-line.l1, .toc-line.l1 .toc-num, .toc-line.l1 .toc-title, .toc-line.l1 .toc-page {
    color: ${blue} !important;
    font-weight: 700 !important;
  }
  h3.om-sub-heading, h3.om-sub-heading strong,
  h4.om-sub-heading, h4.om-sub-heading strong,
  .toc-line.l2, .toc-line.l2 span, .toc-line.l3, .toc-line.l3 span {
    color: #111111 !important;
    font-weight: 700 !important;
  }
  .om-major-section {
    page-break-before: always !important;
    break-before: page !important;
  }
  .om-major-section:first-of-type {
    page-break-before: auto !important;
    break-before: auto !important;
  }
`;
}
