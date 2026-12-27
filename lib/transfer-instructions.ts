export function transferInstructions(reason: 'sold' | 'traded_in') {
  const path = reason === 'traded_in'
    ? 'Dealer or Supplier inventory → Claim or send asset → Receive an asset'
    : 'Account → Claim or send an asset → Receive an asset';
  return `Sign in to atASSET, open ${path} and enter the identifier and code.`;
}
