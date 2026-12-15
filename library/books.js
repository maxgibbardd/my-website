/*
 * books.js: what's on the shelf, in reading order (left to right).
 *
 * To add a book, add an object. Fields:
 *   title, author   as on the cover
 *   when            the timeline label it sits under. Books with the same label
 *                   sit together; labels appear in the order they first show up.
 *   status          "read", "reading" or "next"
 *   where           optional, how far along ("Almost done", "Halfway")
 *   about           one plain line on what the book is
 *   note            my own thoughts, in my words, without quote marks (the page
 *                   adds them, and signs it "– Me"). When there is one, it shows
 *                   in place of the about line. Leave it "" until I write one.
 *   height, pages   the real book, roughly: height in inches and page count.
 *                   The spine's height and thickness (and the cover on the
 *                   desk) are drawn to scale from these.
 *   color           the spine and cover color; ink is the text color on it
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
    color: '#c4533a',
    ink: '#fbefe6'
  },
  {
    title: 'The Martian',
    author: 'Andy Weir',
    when: 'Now',
    status: 'reading',
    where: 'Almost done',
    about: 'An astronaut left behind on Mars has to work out how to survive until someone can reach him.',
    note: "I've seen the movie a bunch of times but had never read the book. I love the detail it goes into about the actual mission. Definitely worth the read.",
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
    color: '#2f8a82',
    ink: '#e9f5f2'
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
