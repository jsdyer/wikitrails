import test from 'node:test';import assert from 'node:assert/strict';
import {coordinates,distance,validateConfig,normalizePages,nearbyUrl,searchUrl,readSaved,itinerary,browse} from '../web/model.mjs';
test('coordinate validation accepts zero and rejects blanks/range/nonfinite',()=>{assert.deepEqual(coordinates(0,0),{lat:0,lon:0});for(const p of [['',0],[91,1],[0,-181],[NaN,0]])assert.throws(()=>coordinates(...p));});
test('distance handles identical, antimeridian and antipodal points',()=>{assert.equal(distance({lat:0,lon:0},{lat:0,lon:0}),0);assert.ok(distance({lat:0,lon:179.9},{lat:0,lon:-179.9})<23000);assert.ok(Number.isFinite(distance({lat:90,lon:0},{lat:-90,lon:180})));});
test('normalizes only geotagged pages and drops unsafe images',()=>{const rows=normalizePages({query:{pages:{1:{pageid:1,title:'<img>',coordinates:[{lat:44,lon:-63}],extract:'Text',thumbnail:{source:'javascript:bad()'},lastrevid:88},2:{pageid:2,title:'No location'}}}},{lat:44,lon:-63});assert.equal(rows.length,1);assert.equal(rows[0].title,'<img>');assert.equal(rows[0].image,null);assert.equal(rows[0].distance,0);assert.equal(rows[0].revision,88);});
test('queries encode user input and enforce provider radius',()=>{const u=new URL(searchUrl('A&B #x'));assert.equal(u.searchParams.get('gsrsearch'),'A&B #x');assert.throws(()=>nearbyUrl({lat:0,lon:0},11000,40));const n=new URL(nearbyUrl({lat:0,lon:0},1000,90));assert.equal(n.searchParams.get('ggslimit'),'50');});
test('configuration accepts additional places, arbitrary coordinates and lower limit',()=>{const c=validateConfig({language:'en',presets:[{name:'A',lat:0,lon:0},{name:'B',lat:1,lon:1},{name:'C',lat:2,lon:2},{name:'D',lat:3,lon:3}],result_limit:7});assert.equal(c.presets.length,4);assert.equal(c.result_limit,7);});
test('saved data tolerates corruption and blocks unsafe source links',()=>{assert.deepEqual(readSaved('bad'),[]);assert.deepEqual(readSaved(JSON.stringify([{id:1,title:'X',lat:0,lon:0,url:'javascript:alert(1)'}])),[]);assert.equal(readSaved(JSON.stringify([{id:1,title:'X',lat:0,lon:0,url:'https://en.wikipedia.org/?curid=1'}])).length,1);});

import {readFileSync} from 'node:fs';
test('published presets cover BC, NS, Atlantic, major cities and northern Canada without duplicate names',()=>{const c=validateConfig(JSON.parse(readFileSync(new URL('../web/config.json',import.meta.url),'utf8')));assert.ok(c.presets.length>=25);assert.equal(new Set(c.presets.map(p=>p.name)).size,c.presets.length);for(const name of ['Victoria','Dartmouth','Lunenburg','Charlottetown','Saint John','Toronto','Montréal','Whitehorse'])assert.ok(c.presets.some(p=>p.name===name),name);assert.equal(c.presets.filter(p=>p.quick).length,3);});

test('itinerary totals connect only adjacent stops and respect their order',()=>{
  const a={lat:0,lon:0}, b={lat:0,lon:1}, c={lat:0,lon:3};
  assert.deepEqual(itinerary([]),{legs:[],total:0});
  assert.deepEqual(itinerary([a]),{legs:[],total:0});
  const expected=[distance(a,b),distance(b,c)];
  assert.deepEqual(itinerary([a,b,c]),{legs:expected,total:expected[0]+expected[1]});
  assert.ok(itinerary([a,c,b]).total>itinerary([a,b,c]).total);
  assert.equal(itinerary([b,b]).total,0);
});

test('local browsing keeps nearest order intact after sorting and matches accents',()=>{
  const a={title:'Tour',extract:'Une église à Montréal.'}, b={title:'Église',extract:'Stone walls.'};
  const rows=[a,b];
  assert.deepEqual(browse(rows,' eglisE ','name'),[b,a]);
  assert.deepEqual(browse(rows,'ÉgliSe','near'),[a,b]);
  assert.deepEqual(browse(rows,'Montreal','near'),[a]);
  assert.deepEqual(rows,[a,b]);
});
