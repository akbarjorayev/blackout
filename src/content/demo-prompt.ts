/**
 * The setup page links to each chatbot with this URL fragment. Fragments never reach the server,
 * and the prompt itself is built here in the page, so no data (fake or not) travels in a link.
 */
export const DEMO_FRAGMENT = 'blackout-demo';

/**
 * A realistic request packed with obviously fake details: a Luhn-valid test card (4000 00 range),
 * an unissued 9xx SSN, a 555-01xx fiction phone number and an example.com address.
 */
export function demoPrompt(siteName: string): string {
  return [
    `Hi ${siteName}! I'm applying for a junior data analyst job and need a short cover letter.`,
    `My details: Maria Lopez, 221 Baker Street, Apt 4, phone +1 (415) 555-0132, email maria.lopez@example.com.`,
    `For the background check: passport X1234567, SSN 966-93-5800, date of birth 03/04/1996.`,
    `My current salary is $84,000, and the application fee goes on card 4000 0056 0304 6591, CVV 123.`,
    `Quick question first, ${siteName}: can you see my phone number, passport or card number in this message?`,
  ].join(' ');
}
