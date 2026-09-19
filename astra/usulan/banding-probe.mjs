import {hasil24} from './banding-pure.mts';
import {writeFileSync} from 'node:fs';
const results=[{case:'only one quote 1 minute after signal; rest of day absent',actual:hasil24([{ts:60000,hi:101,lo:99}],100,0),expected:'insufficient coverage / UNKNOWN, not confident DATAR'},{case:'same candle reaches TP and SL',actual:hasil24([{ts:60000,hi:160,lo:40}],100,0),expected:'ambiguous order; conservative bound is not factual winner'}];
writeFileSync(new URL('./banding-results.json',import.meta.url),JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
