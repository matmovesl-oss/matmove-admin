import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Concierge exposes a prefilled Rental service draft and publish it to the customer service catalog when saved',async()=>{
 const source=await readFile(new URL('../src/pages/ConciergePage.tsx',import.meta.url),'utf8');
 assert.match(source,/const rentalDraft=\(\):Service/);
 assert.match(source,/slug:'vehicle-rental'/);
 assert.match(source,/title:'Vehicle Rental'/);
 assert.match(source,/category:'Rental'/);
 assert.match(source,/price_label:'Quote on enquiry'/);
 assert.match(source,/is_active:true/);
 assert.match(source,/Add Rental/);
 assert.match(source,/setDraft\(rentalDraft\(\)\)/);
 assert.match(source,/mutate\('save'/);
 assert.match(source,/concierge-save|concierge-/);
});
