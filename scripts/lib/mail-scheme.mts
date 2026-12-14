/** Match the scheme delimiter too. A sanitizer's list of allowed
 * protocol names has no address and cannot open a mail client. */
export const mailScheme = new RegExp(
  ['mail', 'to'].join('') + String.raw`(?::|%3a|&#0*58;?|&#x0*3a;?|&colon;|\\u003a|\\x3a)`,
  'i',
);
