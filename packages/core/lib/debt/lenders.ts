/**
 * Known lenders: names and patterns used to match transaction payees
 * (e.g. "BARCLAYS CARD", "DD SANTANDER" → Barclays, Santander).
 */

export interface Lender {
  id: string;
  /** Display name */
  name: string;
  /** Patterns to match against transaction description or merchant name (case-insensitive substring) */
  patterns: string[];
}

/** Default list of common UK lenders; can be extended or replaced via config/DB later */
const DEFAULT_LENDERS: Lender[] = [
  { id: 'barclays', name: 'Barclays', patterns: ['barclays', 'barclaycard'] },
  { id: 'hsbc', name: 'HSBC', patterns: ['hsbc'] },
  { id: 'lloyds', name: 'Lloyds', patterns: ['lloyds', 'lloyds bank'] },
  { id: 'natwest', name: 'NatWest', patterns: ['natwest', 'nat west'] },
  { id: 'santander', name: 'Santander', patterns: ['santander'] },
  { id: 'halifax', name: 'Halifax', patterns: ['halifax'] },
  { id: 'nationwide', name: 'Nationwide', patterns: ['nationwide'] },
  { id: 'virgin-money', name: 'Virgin Money', patterns: ['virgin money', 'virginmoney'] },
  { id: 'mbna', name: 'MBNA', patterns: ['mbna'] },
  { id: 'capital-one', name: 'Capital One', patterns: ['capital one', 'capitalone'] },
  { id: 'aqua', name: 'Aqua', patterns: ['aqua card'] },
  { id: 'tesco-bank', name: 'Tesco Bank', patterns: ['tesco bank', 'tesco bank card'] },
  { id: 'sainsburys-bank', name: 'Sainsbury\'s Bank', patterns: ['sainsbury', 'sainsburys'] },
  { id: 'marbles', name: 'Marbles', patterns: ['marbles'] },
  { id: 'newday', name: 'NewDay', patterns: ['newday', 'new day'] },
  { id: 'vanquis', name: 'Vanquis', patterns: ['vanquis'] },
  { id: 'ocean', name: 'Ocean Finance', patterns: ['ocean finance', 'oceanfinance'] },
  { id: 'post-office', name: 'Post Office', patterns: ['post office', 'post office money'] },
  { id: 'morses-club', name: 'Morses Club', patterns: ['morses club', 'morses'] },
  { id: 'provident', name: 'Provident', patterns: ['provident'] },
  { id: 'greenwood', name: 'Greenwood', patterns: ['greenwood'] },
  { id: 'british-gas', name: 'British Gas', patterns: ['british gas', 'british gas energy'] },
  { id: 'sky', name: 'Sky', patterns: ['sky tv', 'sky direct'] },
];

let lendersList: Lender[] = [...DEFAULT_LENDERS];

/**
 * Set the lenders list (e.g. from config or DB). If not called, DEFAULT_LENDERS is used.
 */
export function setLenders(lenders: Lender[]): void {
  lendersList = [...lenders];
}

/**
 * Get the current lenders list.
 */
export function getLenders(): Lender[] {
  return [...lendersList];
}

/**
 * Normalise a payee string for matching: lowercase, collapse spaces.
 */
function normalisePayee(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Match transaction payee (description + merchant name) to a known lender.
 * Returns the first matching lender, or null if none.
 */
export function matchPayeeToLender(payeeText: string): Lender | null {
  if (!payeeText || typeof payeeText !== 'string') return null;
  const normalised = normalisePayee(payeeText);
  for (const lender of lendersList) {
    for (const pattern of lender.patterns) {
      if (normalised.includes(normalisePayee(pattern))) return lender;
    }
  }
  return null;
}

/**
 * Extract a single payee string from a transaction (merchant name or description).
 */
export function getTransactionPayee(transaction: {
  merchantName?: string | null;
  description?: string;
}): string {
  const a = (transaction.merchantName ?? '').trim();
  const b = (transaction.description ?? '').trim();
  return a || b || 'Unknown';
}
