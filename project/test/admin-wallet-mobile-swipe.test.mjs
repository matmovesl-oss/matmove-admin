import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Admin wallet overview uses a touch-first snap carousel on phones and a normal grid on wider screens',async()=>{
 const page=await readFile(new URL('../src/pages/FinancialsPage.tsx',import.meta.url),'utf8');
 const css=await readFile(new URL('../src/index.css',import.meta.url),'utf8');
 assert.match(page,/className="mm-wallet-summary-swiper grid gap-4 md:grid-cols-4" role="group"/);
 assert.match(page,/aria-label="Wallet summaries: swipe horizontally on smaller screens"/);
 assert.match(css,/\.mm-wallet-summary-swiper\s*\{/);
 assert.match(css,/scroll-snap-type:x mandatory/);
 assert.match(css,/scroll-snap-align:center/);
 assert.match(css,/scroll-snap-stop:always/);
 assert.match(css,/overscroll-behavior-x:contain/);
 assert.match(css,/-webkit-overflow-scrolling:touch/);
 assert.match(css,/flex:0 0 min\(78vw,320px\)/);
 assert.match(css,/@media \(max-width: 767px\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
});
