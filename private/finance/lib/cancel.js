/*
 * cancel.js — where to go to cancel a subscription.
 *
 * Nothing here can cancel anything: each service only takes that from its own
 * signed-in page. So each name maps to the closest page that service
 * publishes, checked against its own help pages in January 2027: the page with
 * the cancel button where its address is public, otherwise its instructions.
 * A name that is not here gets a web search rather than a guess.
 *
 * Names are the ones lib/spending.js gives a known subscription.
 */

const PAGES = {
  Netflix: 'https://www.netflix.com/cancelplan',
  Spotify: 'https://www.spotify.com/account/',
  Hulu: 'https://www.hulu.com/account',
  'Disney+': 'https://www.disneyplus.com/account/cancel-subscription',
  Max: 'https://www.hbomax.com/subscription',
  'Paramount+': 'https://www.paramountplus.com/account/',
  Peacock: 'https://www.peacocktv.com/help/article/cancellation',
  YouTube: 'https://www.youtube.com/paid_memberships',
  'Google One': 'https://one.google.com/',
  Vercel: 'https://vercel.com/docs/plans/pro-plan',
  GitHub: 'https://docs.github.com/en/billing/how-tos/manage-plan-and-licenses/downgrade-plan',
  ChatGPT: 'https://help.openai.com/en/articles/7232927-canceling-your-chatgpt-subscription',
  Claude: 'https://support.claude.com/en/articles/8325617-cancel-your-pro-max-or-ultra-subscription',
  Apple: 'https://account.apple.com/',
  Strava: 'https://www.strava.com/account',
  LinkedIn: 'https://www.linkedin.com/help/linkedin/answer/a545578',
  'Monarch Money': 'https://help.monarch.com/hc/en-us/articles/22342836013204-Canceling-Your-Subscription',
  'DoorDash DashPass': 'https://help.doordash.com/en-us/consumers/article/how-do-i-cancel-my-dashpass-subscription',
  'Uber One': 'https://help.uber.com/en/riders/article/how-can-i-cancel-my-uber-one-membership?nodeId=8f62fc7a-6cc9-4ac7-a59a-3f5627bf616c',
  'Amazon Prime': 'https://www.amazon.com/yourmembershipsandsubscriptions',
  'Kindle Unlimited': 'https://www.amazon.com/kucentral',
  Audible: 'https://help.audible.com/s/article/cancel-membership?language=en_US',
  Dropbox: 'https://help.dropbox.com/plans/downgrade-dropbox-individual-plans',
  Adobe: 'https://helpx.adobe.com/manage-account/using/cancel-subscription.html',
  Microsoft: 'https://account.microsoft.com/services',
  Xbox: 'https://account.microsoft.com/services'
};

/** { url, known }: `known` is false when all there is to offer is a search. */
export function cancelPage(name) {
  if (Object.prototype.hasOwnProperty.call(PAGES, name)) return { url: PAGES[name], known: true };
  return { url: 'https://www.google.com/search?q=' + encodeURIComponent('how to cancel ' + name + ' subscription'), known: false };
}

export const CANCEL_NAMES = Object.keys(PAGES);
