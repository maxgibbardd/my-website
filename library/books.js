/*
 * books.js: what's on the shelf, in reading order.
 *
 * One object per book:
 *   title, author  as on the cover
 *   when           the label it sits under on the shelf; books that share one sit together
 *   status         "read", "reading" or "next"
 *   where          optional: how far along ("Almost done", "Halfway")
 *   about          one plain line on what the book is
 *   note           my own take, without quote marks (the page adds them and signs it).
 *                  Shows in place of about. "" until I write one.
 *   height, pages  the real book, in inches and pages. Sets its size on the shelf and desk.
 *   color, ink     the spine and cover, and the text on them
 */
window.BOOKS = [
  {
    title: 'The Dark Side of Innocence',
    author: 'Terri Cheney',
    when: 'Summer 2026',
    status: 'read',
    about: "Terri Cheney's memoir of growing up with bipolar disorder, years before anyone gave it a name.",
    note: "This was the first book I'd read in a very long time. I picked it off the shelf at random at my local library. I found her writing very compelling and her story very moving, and I'd recommend it to anybody.",
    height: 9.25,
    pages: 260,
    color: '#b44a32',
    ink: '#fbefe6'
  },
  {
    title: 'The Martian',
    author: 'Andy Weir',
    when: 'Winter 2026',
    status: 'read',
    about: 'An astronaut left behind on Mars has to work out how to survive until someone can reach him.',
    note: "After seeing the movie repeatedly, it was time to read the book. It definitely scratched that itch I've always had for space and technology, and it was hard to put down.",
    height: 8,
    pages: 384,
    color: '#e0a23a',
    ink: '#2a1d0c'
  },
  {
    title: 'The Transparency Society',
    author: 'Byung-Chul Han',
    when: 'Now',
    status: 'reading',
    about: 'A short essay on what the push for total openness does to people and to a society.',
    note: "David Friedberg inspired me to read this one. So far it's making me look at positivity and transparency differently.",
    height: 7,
    pages: 60,
    color: '#26766f',
    ink: '#eef8f6'
  },
  {
    title: 'Originals',
    author: 'Adam Grant',
    when: 'Now',
    status: 'reading',
    where: 'Halfway',
    about: 'How people with new ideas push them forward and get others to come along.',
    note: "Adam Grant writes amazingly for new readers like me. It's very easy to read, and he gives great examples of ‘original’ people who've made a big difference in the world. The book has given me the confidence to take a different path and think freely.",
    height: 9.5,
    pages: 336,
    color: '#7b3d6c',
    ink: '#f7eaf2'
  },
  {
    title: 'Outliers',
    author: 'Malcolm Gladwell',
    when: 'Now',
    status: 'reading',
    about: 'Why some people end up so successful, and how much of it comes down to timing, culture and practice.',
    note: "A new author to me that's been recommended by friends and family. Bonus points that he's Canadian too.",
    height: 8.25,
    pages: 336,
    color: '#cf2f36',
    ink: '#fff3f0'
  },
  {
    title: 'Project Hail Mary',
    author: 'Andy Weir',
    when: 'Up next',
    status: 'next',
    about: 'A lone astronaut wakes up on a mission to save Earth, with no memory of how he got there.',
    note: '',
    height: 9.5,
    pages: 496,
    color: '#8fb06a',
    ink: '#18220f'
  }
];
