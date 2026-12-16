import fs from 'node:fs';
const src=fs.readFileSync(process.argv[2],'utf8').replace('/*@@ENGINE@@*/', fs.readFileSync(process.argv[3],'utf8').replace(/^if \(typeof module[^\n]*\n/m,'').replace(/^if \(typeof globalThis[^\n]*\n/m,''));
try { new Function(src); console.log('syntax ok', src.length, 'chars'); } catch(e) { console.log('SYNTAX ERROR', e.message); process.exit(1); }
